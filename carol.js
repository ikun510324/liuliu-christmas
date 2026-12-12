(() => {
  const currentButton = document.querySelector(".sound-toggle");
  if (!currentButton) return;

  // Replacing the node removes the earlier synthesized-audio click handler.
  const button = currentButton.cloneNode(true);
  button.classList.remove("is-on");
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  button.querySelector(".sound-label").textContent = "圣诞音乐";
  currentButton.replaceWith(button);

  // Public-domain recording from Wikimedia Commons, performed by Kevin MacLeod.
  const publicRecording = "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b7/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga.mp3";
  const localRecording = "we-wish-you-a-merry-christmas.mp3";
  const isOnline = /^https?:$/.test(location.protocol) && location.hostname.endsWith("github.io");
  const audio = new Audio(isOnline ? publicRecording : localRecording);
  audio.loop = true;
  audio.preload = "metadata";
  audio.volume = 0;

  let fadeFrame = null;
  let requestId = 0;

  function setButtonState(playing) {
    button.classList.toggle("is-on", playing);
    button.setAttribute("aria-pressed", String(playing));
    button.setAttribute("aria-label", playing
      ? "关闭 We Wish You a Merry Christmas 纯音乐"
      : "播放 We Wish You a Merry Christmas 纯音乐");
    button.querySelector(".sound-label").textContent = playing ? "正在演奏" : "圣诞音乐";
  }

  function fadeVolume(target, duration = 700, onDone = null) {
    cancelAnimationFrame(fadeFrame);
    const startVolume = audio.volume;
    const startTime = performance.now();
    const token = ++requestId;

    function step(now) {
      if (token !== requestId) return;
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      audio.volume = startVolume + (target - startVolume) * eased;
      if (progress < 1) {
        fadeFrame = requestAnimationFrame(step);
      } else if (onDone) {
        onDone();
      }
    }

    fadeFrame = requestAnimationFrame(step);
  }

  button.addEventListener("click", async () => {
    if (button.classList.contains("is-on")) {
      setButtonState(false);
      fadeVolume(0, 320, () => audio.pause());
      return;
    }

    const token = ++requestId;
    try {
      audio.volume = 0;
      await audio.play();
      if (token !== requestId) return;
      setButtonState(true);
      fadeVolume(.58, 900);
    } catch {
      setButtonState(false);
      button.querySelector(".sound-label").textContent = "点击重试";
    }
  });

  audio.addEventListener("pause", () => {
    if (audio.volume < .01) setButtonState(false);
  });

  audio.addEventListener("error", () => {
    setButtonState(false);
    button.querySelector(".sound-label").textContent = "音乐加载失败";
  });
})();
