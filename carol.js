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
  // 提前缓冲，避免点下播放后还要等文件下载才有声音；播放仍然只由按钮点击触发。
  createPlayer();

  async function startMusic() {
    if (mode !== "idle" || playbackPending || document.hidden) return;
    playbackPending = true;
    mode = "loading";
    const request = ++generation;
    const player = createPlayer();
    player.volume = volume;
    document.documentElement.classList.remove("music-idle");
    setButtonState(false, "正在加载", "正在加载轻量版圣诞音乐…");

    try {
      // Call play directly from the user's click for mobile browser policies.
      await player.play();
      if (request !== generation || document.hidden) {
        // If a stop request superseded this load, make sure the late play() promise
        // cannot leave audio running; a newer play request keeps ownership.
        if (document.hidden || mode === "idle") player.pause();
        return;
      }
      mode = "media";
      setButtonState(true, "正在演奏", volume === 0
        ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
        : "音乐正在播放 · 轻触按钮可暂停。");
    } catch {
      if (request === generation) {
        mode = "idle";
        setButtonState(false, "点击重试", "音乐暂不可用，请检查媒体音量后轻触重试。");
      }
    } finally {
      if (request === generation) playbackPending = false;
    }
  }

  function stopMusic(label = "轻触播放", detail) {
    generation++;
    mode = "idle";
    playbackPending = false;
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
})();
