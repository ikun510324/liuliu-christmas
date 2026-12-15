(() => {
  const currentButton = document.querySelector(".sound-toggle");
  const volumeControl = document.querySelector(".music-volume");
  const volumeValue = document.querySelector(".music-volume-value");
  const musicStatus = document.getElementById("music-status");
  if (!currentButton) return;

  // 96 kbps MP3 of a public-domain Commons recording, trimmed to start on the
  // first audible note so pressing play gives sound immediately.
  // Source: https://commons.wikimedia.org/wiki/File:Anonimo_-_We_Wish_You_a_Merry_Christmas.ogg
  const recordingUrl = new URL("assets/music/we-wish-you-a-merry-christmas.mp3?v=2", document.baseURI).href;
  const button = currentButton.cloneNode(true);
  button.classList.remove("is-on");
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  button.querySelector(".sound-label").textContent = "轻触播放";
  currentButton.replaceWith(button);

  let mediaAudio = null;
  let mode = "idle";
  let generation = 0;
  let playbackPending = false;
  let volume = volumeControl ? Math.max(0, Math.min(1, Number(volumeControl.value) / 100)) : .6;
  let userTookControl = false;
  let gestureArmed = false;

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

  function createPlayer() {
    if (mediaAudio) return mediaAudio;
    mediaAudio = new Audio();
    mediaAudio.preload = "auto";
    mediaAudio.loop = true;
    mediaAudio.volume = volume;
    mediaAudio.setAttribute("playsinline", "");
    mediaAudio.setAttribute("webkit-playsinline", "");
    mediaAudio.src = recordingUrl;
    return mediaAudio;
  }
  // 提前缓冲，避免点下播放后还要等文件下载才有声音。
  createPlayer();

  async function startMusic({ auto = false } = {}) {
    if (mode !== "idle" || playbackPending || document.hidden) return false;
    playbackPending = true;
    mode = "loading";
    const request = ++generation;
    const player = createPlayer();
    player.volume = volume;
    if (!auto) {
      document.documentElement.classList.remove("music-idle");
      setButtonState(false, "正在加载", "正在加载轻量版圣诞音乐…");
    }

    try {
      // Call play directly from the button gesture for mobile browser policies.
      await player.play();
      if (request !== generation || document.hidden) {
        if (request === generation) player.pause();
        return false;
      }
      mode = "media";
      document.documentElement.classList.remove("music-idle");
      setButtonState(true, "正在演奏", volume === 0
        ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
        : "音乐正在播放 · 轻触按钮可暂停。");
      disarmAutoplayStart();
      return true;
    } catch {
      if (request === generation) {
        mode = "idle";
        if (!auto) {
          setButtonState(false, "点击重试", "音乐暂不可用，请检查媒体音量后轻触重试。");
        }
      }
      return false;
    } finally {
      playbackPending = false;
    }
  }

  function stopMusic(label = "轻触播放", detail) {
    generation++;
    mode = "idle";
    playbackPending = false;
    if (mediaAudio) mediaAudio.pause();
    setButtonState(false, label, detail || "音乐已暂停 · 轻触按钮可继续播放。");
  }

  function disarmAutoplayStart() {
    if (!gestureArmed) return;
    gestureArmed = false;
    window.removeEventListener("pointerup", onFirstGesture, true);
    window.removeEventListener("click", onFirstGesture, true);
  }

  function armAutoplayStart() {
    if (gestureArmed || userTookControl) return;
    gestureArmed = true;
    window.addEventListener("pointerup", onFirstGesture, true);
    window.addEventListener("click", onFirstGesture, true);
  }

  function onFirstGesture(event) {
    if (!gestureArmed) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest(".sound-toggle")) {
      // 音乐按钮自己负责开始/暂停，避免一次点击被两个处理函数来回切换。
      disarmAutoplayStart();
      return;
    }
    disarmAutoplayStart();
    if (mode === "idle" && !playbackPending) {
      startMusic({ auto: true }).then((started) => {
        if (!started && !userTookControl) armAutoplayStart();
      });
    }
  }

  async function attemptAutoplay() {
    if (userTookControl || mode !== "idle" || playbackPending) return;
    if (document.hidden) {
      armAutoplayStart();
      return;
    }
    const started = await startMusic({ auto: true });
    if (!started && !userTookControl && mode === "idle" && !playbackPending) armAutoplayStart();
  }

  button.addEventListener("click", () => {
    userTookControl = true;
    disarmAutoplayStart();
    if (mode !== "idle" || playbackPending) stopMusic();
    else startMusic();
  });

  if (volumeControl) {
    volumeControl.addEventListener("input", () => {
      volume = Math.max(0, Math.min(1, Number(volumeControl.value) / 100));
      updateVolumeLabel();
      if (mediaAudio) mediaAudio.volume = volume;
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

  // 先尝试直接自动播放；被浏览器策略拦下时，改为任意一次点击/触摸就开始。
  attemptAutoplay();

  // 微信内置浏览器对自动播放更宽松，借 WeixinJSBridge 再争取一次直接出声的机会。
  if (/MicroMessenger/i.test(navigator.userAgent)) {
    const tryWechatAutoplay = () => {
      if (window.WeixinJSBridge) {
        try {
          window.WeixinJSBridge.invoke("getNetworkType", {}, attemptAutoplay);
        } catch {
          attemptAutoplay();
        }
      } else {
        attemptAutoplay();
      }
    };
    if (window.WeixinJSBridge) {
      tryWechatAutoplay();
    } else {
      document.addEventListener("WeixinJSBridgeReady", tryWechatAutoplay, { once: true });
    }
  }
})();
