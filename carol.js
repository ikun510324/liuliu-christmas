(() => {
  const currentButton = document.querySelector(".sound-toggle");
  const volumeControl = document.querySelector(".music-volume");
  const volumeValue = document.querySelector(".music-volume-value");
  const musicStatus = document.getElementById("music-status");
  if (!currentButton) return;

  // 96 kbps MP3 of a public-domain Commons recording, trimmed to start on the
  // first audible note. Source:
  // https://commons.wikimedia.org/wiki/File:Anonimo_-_We_Wish_You_a_Merry_Christmas.ogg
  const recordingUrl = new URL("assets/music/we-wish-you-a-merry-christmas.mp3?v=2", document.baseURI).href;
  const FADE_IN_MS = 620;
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
  let fadeFrame = 0;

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

  function cancelVolumeFade() {
    if (fadeFrame) cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
  }

  function createPlayer() {
    if (mediaAudio) return mediaAudio;
    mediaAudio = new Audio();
    mediaAudio.preload = "auto";
    mediaAudio.loop = true;
    mediaAudio.volume = 0;
    mediaAudio.setAttribute("playsinline", "");
    mediaAudio.setAttribute("webkit-playsinline", "");
    mediaAudio.src = recordingUrl;
    return mediaAudio;
  }

  // 音乐不是首屏必要资源：只有鼠标悬停、键盘聚焦或点击按钮时才开始加载。
  function preparePlayer() {
    if (!mediaAudio) createPlayer();
  }
  button.addEventListener("pointerenter", preparePlayer, { passive: true });
  button.addEventListener("focus", preparePlayer);

  function startVolumeFade(player, request) {
    cancelVolumeFade();
    if (request !== generation) return;
    const started = performance.now();
    if (volume <= 0) {
      player.volume = 0;
      return;
    }
    player.volume = 0;
    const step = (now) => {
      fadeFrame = 0;
      if (request !== generation) return;
      const progress = Math.min(1, Math.max(0, (now - started) / FADE_IN_MS));
      const eased = 1 - Math.pow(1 - progress, 3);
      player.volume = Math.max(0, Math.min(1, volume * eased));
      if (progress < 1) fadeFrame = requestAnimationFrame(step);
    };
    fadeFrame = requestAnimationFrame(step);
  }

  async function startMusic() {
    if (mode !== "idle" || playbackPending || document.hidden) return;
    playbackPending = true;
    mode = "loading";
    const request = ++generation;
    const player = createPlayer();
    player.volume = 0;
    document.documentElement.classList.remove("music-idle");
    setButtonState(false, "正在加载", "正在加载轻量版圣诞音乐…");

    try {
      // 在用户点击的同一调用栈里开始播放，严格遵守浏览器的自动播放限制。
      await player.play();
      if (document.hidden) {
        if (request === generation) {
          cancelVolumeFade();
          mode = "idle";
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
      setButtonState(true, "正在演奏", volume === 0
        ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
        : "音乐正在播放 · 轻触按钮可暂停。");
      startVolumeFade(player, request);
    } catch (error) {
      if (request === generation) {
        cancelVolumeFade();
        mode = "idle";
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
        setButtonState(false, "点击重试", detail);
      }
    } finally {
      if (request === generation) playbackPending = false;
    }
  }

  function stopMusic(label = "轻触播放", detail) {
    generation++;
    mode = "idle";
    playbackPending = false;
    cancelVolumeFade();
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
      if (mediaAudio && mode === "media" && !fadeFrame) mediaAudio.volume = volume;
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
