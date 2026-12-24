(() => {
  const currentButton = document.querySelector(".sound-toggle");
  const volumeControl = document.querySelector(".music-volume");
  const volumeValue = document.querySelector(".music-volume-value");
  const musicStatus = document.getElementById("music-status");
  if (!currentButton) return;

  // 56 kbps 32 kHz joint-stereo MP3 of a public-domain Commons recording, trimmed
  // to start on the first audible note (~612 KB for fast mobile/WeChat loading).
  // https://commons.wikimedia.org/wiki/File:Anonimo_-_We_Wish_You_a_Merry_Christmas.ogg
  const recordingUrl = new URL("assets/music/we-wish-you-a-merry-christmas.mp3?v=4", document.baseURI).href;
  const FADE_IN_S = 0.62;
  const FADE_OUT_S = 0.03;
  const PREFETCH_DELAY_MS = 120;
  const button = currentButton.cloneNode(true);
  button.classList.remove("is-on");
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  button.querySelector(".sound-label").textContent = "轻触播放";
  currentButton.replaceWith(button);

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  // Web Audio state (primary engine: dedicated real-time audio thread, gapless loop,
  // immune to DOM / canvas / dialog open frame spikes).
  let audioCtx = null;
  let gainNode = null;
  let bufferSource = null;
  let decodedBuffer = null;
  let decodePromise = null;
  let webAudioFailed = !AudioCtx;
  let webAudioPlaying = false;
  let startCtxTime = 0;
  let pauseOffset = 0;
  let stopTimer = 0;

  // Fallback HTMLMediaElement state (used only if Web Audio is unavailable or fails).
  let mediaAudio = null;
  let warmArrayBuffer = null;
  let warmBlobUrl = "";
  let fallbackFadeFrame = 0;
  let buffering = false;

  // Shared state
  let mode = "idle"; // "idle" | "loading" | "webaudio" | "media"
  let generation = 0;
  let playbackPending = false;
  let volume = volumeControl ? Math.max(0, Math.min(1, Number(volumeControl.value) / 100)) : 0.6;
  let warmTimer = 0;
  let warmFetch = null;
  let fetchPromise = null;

  function updateVolumeLabel() {
    if (volumeValue) volumeValue.textContent = Math.round(volume * 100) + "%";
    if (volumeControl) volumeControl.setAttribute("aria-valuetext", Math.round(volume * 100) + "%");
  }

  function setButtonState(playing, label, detail) {
    button.classList.toggle("is-on", playing);
    button.setAttribute("aria-pressed", String(playing));
    button.setAttribute("aria-label", playing
      ? "暂停 We Wish You a Merry Christmas 纯音乐"
      : "播放 We Wish You a Merry Christmas 纯音乐");
    button.querySelector(".sound-label").textContent = label || (playing ? "正在演奏" : "轻触播放");
    if (musicStatus) {
      musicStatus.textContent = detail || (playing
        ? "音乐正在播放 · 轻触按钮可暂停。"
        : "音乐已暂停 · 轻触按钮可继续播放。");
    }
  }

  function setMusicPlaying(active) {
    document.documentElement.classList.toggle("music-playing", active);
    if (!active) buffering = false;
  }

  function playbackDetail() {
    return volume === 0
      ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
      : "音乐正在播放 · 轻触按钮可暂停。";
  }

  function cancelWarmTimer() {
    if (warmTimer) window.clearTimeout(warmTimer);
    warmTimer = 0;
  }

  function cancelFallbackFade() {
    if (fallbackFadeFrame) cancelAnimationFrame(fallbackFadeFrame);
    fallbackFadeFrame = 0;
  }

  function ensureAudioContext() {
    if (webAudioFailed || !AudioCtx) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AudioCtx();
      } catch {
        webAudioFailed = true;
        return null;
      }
    }
    return audioCtx;
  }

  function unlockAudioContext(ctx) {
    if (!ctx) return;
    try {
      if (ctx.state === "suspended") {
        const res = ctx.resume();
        if (res && typeof res.catch === "function") res.catch(() => {});
      }
      // Play a 1-sample silent buffer synchronously inside the user gesture
      // to reliably unlock iOS Safari / WeChat WKWebView audio output.
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore unlock errors; startPlayback will handle actual failures.
    }
  }

  function decodeWithCompat(ctx, arrayBuffer) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      try {
        const copy = arrayBuffer.slice(0);
        const maybePromise = ctx.decodeAudioData(
          copy,
          (buf) => done(resolve, buf),
          (err) => done(reject, err || new Error("decodeAudioData failed"))
        );
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.then((buf) => done(resolve, buf), (err) => done(reject, err));
        }
      } catch (err) {
        done(reject, err);
      }
    });
  }

  function startBackgroundDecode(arrayBuffer) {
    if (webAudioFailed || decodedBuffer || decodePromise || !arrayBuffer) return decodePromise;
    // Prefer OfflineAudioContext so decoding never opens a hardware audio device
    // or triggers autoplay console notices before the user taps play.
    let decoder = null;
    if (OfflineCtx) {
      try {
        decoder = new OfflineCtx(1, 1, 32000);
      } catch {
        decoder = null;
      }
    }
    if (!decoder && audioCtx) decoder = audioCtx;
    if (!decoder) return null;

    decodePromise = decodeWithCompat(decoder, arrayBuffer)
      .then((buf) => {
        decodedBuffer = buf;
        // Release the raw compressed buffer now that PCM is resident in memory.
        warmArrayBuffer = null;
        return buf;
      })
      .catch(() => {
        webAudioFailed = true;
        decodePromise = null;
        return null;
      });
    return decodePromise;
  }

  // Silently fetch the whole MP3 into memory shortly after the intro finishes.
  // No autoplay, no UI change, no hardware audio device opened until user tap.
  function startWarmFetch() {
    if (decodedBuffer || warmArrayBuffer || warmFetch || mediaAudio) return fetchPromise;
    if (typeof fetch !== "function") {
      prepareFallbackPlayer(false);
      return null;
    }
    const job = { controller: typeof AbortController === "function" ? new AbortController() : null };
    warmFetch = job;
    fetchPromise = fetch(recordingUrl, {
      cache: "force-cache",
      signal: job.controller ? job.controller.signal : undefined
    }).then((response) => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.arrayBuffer();
    }).then((buf) => {
      if (warmFetch !== job) return null;
      warmFetch = null;
      warmArrayBuffer = buf;
      if (!webAudioFailed) {
        startBackgroundDecode(buf);
      }
      return buf;
    }).catch(() => {
      if (warmFetch !== job) return null;
      warmFetch = null;
      fetchPromise = null;
      if (webAudioFailed && !mediaAudio) prepareFallbackPlayer(false);
      return null;
    });
    return fetchPromise;
  }

  function scheduleWarmPlayer() {
    if (decodedBuffer || warmArrayBuffer || warmTimer || warmFetch || mediaAudio) return;
    const connection = navigator.connection;
    // Only skip background warm-up when the user explicitly enabled Save-Data.
    if (connection && connection.saveData) return;
    warmTimer = window.setTimeout(() => {
      warmTimer = 0;
      startWarmFetch();
    }, PREFETCH_DELAY_MS);
  }

  function warmOnIntent() {
    cancelWarmTimer();
    if (decodedBuffer) return;
    if (warmArrayBuffer && !webAudioFailed && !decodePromise) {
      startBackgroundDecode(warmArrayBuffer);
      return;
    }
    if (!warmFetch && !warmArrayBuffer) startWarmFetch();
  }

  button.addEventListener("pointerenter", warmOnIntent, { passive: true });
  button.addEventListener("focus", warmOnIntent);
  // Start downloading silently right after the page scripts parse (instead of
  // waiting ~5s for the intro animation), giving users a big head start.
  scheduleWarmPlayer();

  function stopBufferSource(immediate) {
    if (stopTimer) {
      window.clearTimeout(stopTimer);
      stopTimer = 0;
    }
    if (!bufferSource) {
      webAudioPlaying = false;
      return;
    }
    const src = bufferSource;
    const gn = gainNode;
    const ctx = audioCtx;
    bufferSource = null;
    if (webAudioPlaying && decodedBuffer && ctx) {
      const elapsed = Math.max(0, ctx.currentTime - startCtxTime);
      pauseOffset = (pauseOffset + elapsed) % decodedBuffer.duration;
    }
    webAudioPlaying = false;

    if (immediate || !gn || !ctx) {
      try { src.stop(0); } catch {}
      try { src.disconnect(); } catch {}
      return;
    }
    try {
      const now = ctx.currentTime;
      gn.gain.cancelScheduledValues(now);
      gn.gain.setValueAtTime(gn.gain.value, now);
      gn.gain.linearRampToValueAtTime(0, now + FADE_OUT_S);
      src.stop(now + FADE_OUT_S + 0.01);
      stopTimer = window.setTimeout(() => {
        stopTimer = 0;
        try { src.disconnect(); } catch {}
      }, Math.ceil((FADE_OUT_S + 0.04) * 1000));
    } catch {
      try { src.stop(0); } catch {}
      try { src.disconnect(); } catch {}
    }
  }

  function startWebAudioPlayback(ctx, buf, request) {
    if (request !== generation || document.hidden) return false;
    try {
      stopBufferSource(true);
      if (!gainNode) {
        gainNode = ctx.createGain();
        gainNode.connect(ctx.destination);
      }
      const now = ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      if (volume <= 0) {
        gainNode.gain.setValueAtTime(0, now);
      } else {
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.linearRampToValueAtTime(volume, now + FADE_IN_S);
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gainNode);
      const offset = buf.duration > 0 ? (pauseOffset % buf.duration) : 0;
      src.start(0, offset);

      bufferSource = src;
      startCtxTime = now;
      webAudioPlaying = true;
      mode = "webaudio";
      setButtonState(true, "正在演奏", playbackDetail());
      return true;
    } catch {
      webAudioFailed = true;
      stopBufferSource(true);
      return false;
    }
  }

  // --- HTMLMediaElement fallback helpers ---
  function handleBuffering() {
    if (mode !== "media" || !mediaAudio || mediaAudio.paused) return;
    buffering = true;
    setButtonState(true, "正在演奏", "网络稍慢，正在缓冲，马上继续…");
  }

  function handlePlayingResume() {
    if (mode !== "media" || !mediaAudio || !buffering) return;
    buffering = false;
    setButtonState(true, "正在演奏", playbackDetail());
  }

  function ensureBlobUrl() {
    if (warmBlobUrl) return warmBlobUrl;
    if (warmArrayBuffer && typeof Blob === "function" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      try {
        warmBlobUrl = URL.createObjectURL(new Blob([warmArrayBuffer], { type: "audio/mpeg" }));
      } catch {
        warmBlobUrl = "";
      }
    }
    return warmBlobUrl;
  }

  function prepareFallbackPlayer(cancelWarm = true) {
    if (cancelWarm) cancelWarmTimer();
    if (mediaAudio) return mediaAudio;
    mediaAudio = new Audio();
    mediaAudio.preload = "auto";
    mediaAudio.loop = true;
    mediaAudio.volume = 0;
    mediaAudio.setAttribute("playsinline", "");
    mediaAudio.setAttribute("webkit-playsinline", "");
    mediaAudio.addEventListener("waiting", handleBuffering);
    mediaAudio.addEventListener("stalled", handleBuffering);
    mediaAudio.addEventListener("playing", handlePlayingResume);
    mediaAudio.src = ensureBlobUrl() || recordingUrl;
    return mediaAudio;
  }

  function startFallbackFade(player, request) {
    cancelFallbackFade();
    if (request !== generation) return;
    const started = performance.now();
    if (volume <= 0) {
      player.volume = 0;
      return;
    }
    player.volume = 0;
    const step = (now) => {
      fallbackFadeFrame = 0;
      if (request !== generation) return;
      const progress = Math.min(1, Math.max(0, (now - started) / (FADE_IN_S * 1000)));
      const eased = 1 - Math.pow(1 - progress, 3);
      player.volume = Math.max(0, Math.min(1, volume * eased));
      if (progress < 1) fallbackFadeFrame = requestAnimationFrame(step);
    };
    fallbackFadeFrame = requestAnimationFrame(step);
  }

  async function startFallbackMedia(request) {
    const player = prepareFallbackPlayer(false);
    player.volume = 0;
    try {
      await player.play();
      if (document.hidden) {
        if (request === generation) {
          cancelFallbackFade();
          mode = "idle";
          setMusicPlaying(false);
          player.pause();
          setButtonState(false, "切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
        }
        return;
      }
      if (request !== generation) {
        if (mode === "idle") player.pause();
        return;
      }
      mode = "media";
      setButtonState(true, "正在演奏", playbackDetail());
      startFallbackFade(player, request);
    } catch (error) {
      if (request === generation) {
        cancelFallbackFade();
        mode = "idle";
        setMusicPlaying(false);
        let detail = "音乐暂时不可用，请检查网络或音量后轻触重试。";
        if (error && error.name === "NotAllowedError") {
          detail = "浏览器暂时不允许播放，请轻触按钮再试一次。";
        } else if (error && error.name === "NotSupportedError") {
          detail = "当前浏览器无法播放这段音乐，请换一个浏览器试试。";
        } else if (error && error.name === "AbortError") {
          detail = "音乐加载被中断了，轻触按钮重试一次。";
        } else if (player.error) {
          detail = "音乐加载失败，请检查网络后轻触重试。";
        }
        const blobSourceFailed = Boolean(
          warmBlobUrl && player.currentSrc && player.currentSrc.startsWith("blob:") &&
          (player.error || (error && (error.name === "NotSupportedError" || error.name === "NotReadableError")))
        );
        if (blobSourceFailed) {
          try { player.src = recordingUrl; player.load(); } catch {}
          try { URL.revokeObjectURL(warmBlobUrl); } catch {}
          warmBlobUrl = "";
          detail = "音乐加载波动了一下，轻触按钮再试一次。";
        }
        setButtonState(false, "点击重试", detail);
      }
    }
  }

  async function startMusic() {
    if (mode !== "idle" || playbackPending || document.hidden) return;
    playbackPending = true;
    mode = "loading";
    const request = ++generation;
    cancelWarmTimer();
    document.documentElement.classList.remove("music-idle");
    setMusicPlaying(true);

    try {
      if (!webAudioFailed) {
        // Synchronously create & unlock AudioContext inside the user tap gesture.
        const ctx = ensureAudioContext();
        if (ctx) unlockAudioContext(ctx);

        // Fast path: full track is already decoded into PCM memory.
        if (ctx && decodedBuffer) {
          if (startWebAudioPlayback(ctx, decodedBuffer, request)) return;
        } else if (ctx) {
          setButtonState(false, "正在加载", "正在加载轻量版圣诞音乐…");
          // If still downloading, await the in-flight warm fetch (or start it).
          if (!warmArrayBuffer && !decodePromise) {
            const p = fetchPromise || startWarmFetch();
            if (p) await p;
          }
          if (request !== generation || document.hidden) {
            if (request === generation && document.hidden) {
              mode = "idle";
              setMusicPlaying(false);
              setButtonState(false, "切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
            }
            return;
          }
          let buf = decodedBuffer;
          if (!buf && decodePromise) {
            buf = await decodePromise;
          } else if (!buf && warmArrayBuffer) {
            buf = await startBackgroundDecode(warmArrayBuffer);
          }
          if (request !== generation || document.hidden) {
            if (request === generation && document.hidden) {
              mode = "idle";
              setMusicPlaying(false);
              setButtonState(false, "切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
            }
            return;
          }
          if (buf && startWebAudioPlayback(ctx, buf, request)) {
            if (ctx.state === "suspended") {
              try { await ctx.resume(); } catch {}
            }
            return;
          }
        }
      }

      // Fallback path: HTMLMediaElement
      setButtonState(false, "正在加载", "正在加载轻量版圣诞音乐…");
      await startFallbackMedia(request);
    } finally {
      if (request === generation) playbackPending = false;
    }
  }

  function stopMusic(label = "轻触播放", detail) {
    generation++;
    mode = "idle";
    playbackPending = false;
    cancelFallbackFade();
    setMusicPlaying(false);
    stopBufferSource(document.hidden);
    if (mediaAudio) mediaAudio.pause();
    setButtonState(false, label, detail || "音乐已暂停 · 轻触按钮可继续播放。");
  }

  button.addEventListener("click", () => {
    if (mode !== "idle" || playbackPending) stopMusic();
    else startMusic();
  });

  if (volumeControl) {
    volumeControl.addEventListener("input", () => {
      volume = Math.max(0, Math.min(1, Number(volumeControl.value) / 100));
      updateVolumeLabel();
      if (mode === "webaudio" && gainNode && audioCtx) {
        const now = audioCtx.currentTime;
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setTargetAtTime(volume, now, 0.015);
      } else if (mediaAudio && mode === "media" && !fallbackFadeFrame) {
        mediaAudio.volume = volume;
      }
    });
    updateVolumeLabel();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode !== "idle") {
      stopMusic("切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
    }
  });
  window.addEventListener("pagehide", () => {
    if (mode !== "idle") stopMusic("轻触播放", "页面已离开，音乐已停止。");
  });
})();
