(() => {
  const currentButton = document.querySelector(".sound-toggle");
  const volumeControl = document.querySelector(".music-volume");
  const volumeValue = document.querySelector(".music-volume-value");
  const musicStatus = document.getElementById("music-status");
  if (!currentButton) return;

  // Replacing the button drops the legacy inline audio listener cleanly.
  const button = currentButton.cloneNode(true);
  button.classList.remove("is-on");
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  button.querySelector(".sound-label").textContent = "轻触播放";
  currentButton.replaceWith(button);

  const melodyGroups = [
    ["D4", "G4", "G4", "A4", "G4", "F#4", "E4", "E4"],
    ["E4", "A4", "A4", "B4", "A4", "G4", "F#4", "D4"],
    ["F#4", "B4", "B4", "C5", "B4", "A4", "G4", "E4"],
    ["D4", "D4", "E4", "A4", "F#4", "G4"],
    ["D4", "G4", "G4", "A4", "G4", "F#4", "E4", "E4"],
    ["E4", "A4", "A4", "B4", "A4", "G4", "F#4", "D4"],
    ["F#4", "B4", "B4", "C5", "B4", "A4", "G4", "E4"],
    ["D4", "D4", "E4", "A4", "F#4", "G4"]
  ];
  const frequencies = {
    C3: 130.81, D3: 146.83, E3: 164.81,
    G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, "F#4": 369.99,
    G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25,
    G5: 783.99
  };
  const bassRoots = ["G3", "D3", "G3", "D3", "G3", "D3", "G3", "D3"];
  const melody = [];
  const bassTrack = [];
  let cursor = 0;
  melodyGroups.forEach((group, groupIndex) => {
    const start = cursor;
    group.forEach((note, noteIndex) => {
      const duration = noteIndex === group.length - 1 ? .76 : .41;
      melody.push({ note, at: cursor, duration });
      cursor += duration;
    });
    bassTrack.push({ at: start, note: bassRoots[groupIndex], duration: cursor - start });
  });
  const loopDuration = cursor + .35;
  const sequence = [];
  melody.forEach((item, index) => {
    sequence.push({ ...item, level: .045, pan: index % 2 ? .12 : -.12 });
    if (index % 2 === 0) sequence.push({ note: item.note, at: item.at + .18, duration: item.duration * .45, level: .008, pan: index % 4 ? .2 : -.2, type: "sine" });
  });
  bassTrack.forEach((item) => {
    sequence.push({ note: item.note, at: item.at, duration: item.duration, level: .016, pan: 0, type: "sine" });
    sequence.push({ note: frequencies[item.note] / 2, at: item.at, duration: item.duration * .95, level: .012, pan: 0, type: "sine" });
  });
  sequence.sort((a, b) => a.at - b.at);

  let audioContext = null;
  let master = null;
  let mediaAudio = null;
  const mediaSources = [
    "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b7/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga.mp3",
    "https://upload.wikimedia.org/wikipedia/commons/b/b7/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga"
  ];
  let mode = "idle";
  let loopTimer = 0;
  let closeTimer = 0;
  let generation = 0;
  let volume = volumeControl ? Number(volumeControl.value) / 100 : .6;
  let playbackPending = false;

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
        : label === "点击重试"
          ? "播放未启动，请检查设备媒体音量或静音设置后再轻触重试。"
          : label === "切回页面后轻触继续"
            ? "音乐暂时停下了，切回页面后轻触即可继续。"
          : "音乐已暂停 · 轻触按钮可继续播放。");
    }
  }

  function ensureContext() {
    if (audioContext && audioContext.state !== "closed") return true;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return false;
      audioContext = new Context();
      master = audioContext.createGain();
      master.gain.value = .0001;
      const compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 16;
      compressor.ratio.value = 3;
      compressor.attack.value = .015;
      compressor.release.value = .28;
      master.connect(compressor);
      compressor.connect(audioContext.destination);
      audioContext.addEventListener("statechange", () => {
        if (mode === "synth" && audioContext && audioContext.state !== "running") {
          window.clearTimeout(loopTimer);
          mode = "idle";
          setButtonState(false, "切回页面后轻触继续", "音乐被浏览器暂停了，切回页面后轻触即可继续。");
        }
      });
      return true;
    } catch {
      audioContext = null;
      master = null;
      return false;
    }
  }

  function playNote(noteName, when, duration, level, pan = 0, type = "triangle") {
    const frequency = typeof noteName === "number" ? noteName : frequencies[noteName];
    if (!frequency || !audioContext || !master) return;
    const oscillator = audioContext.createOscillator();
    const overtone = audioContext.createOscillator();
    const voiceGain = audioContext.createGain();
    const overtoneGain = audioContext.createGain();
    let panner = null;
    try {
      if (typeof audioContext.createStereoPanner === "function") panner = audioContext.createStereoPanner();
    } catch {
      panner = null;
    }

    oscillator.type = type;
    overtone.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, when);
    overtone.frequency.setValueAtTime(frequency * 2.005, when);
    if (panner) panner.pan.value = pan;

    voiceGain.gain.setValueAtTime(.0001, when);
    voiceGain.gain.linearRampToValueAtTime(level, when + .018);
    voiceGain.gain.exponentialRampToValueAtTime(.0001, when + duration);
    overtoneGain.gain.setValueAtTime(.0001, when);
    overtoneGain.gain.linearRampToValueAtTime(level * .14, when + .014);
    overtoneGain.gain.exponentialRampToValueAtTime(.0001, when + duration * .56);

    oscillator.connect(voiceGain);
    overtone.connect(overtoneGain);
    if (panner) {
      voiceGain.connect(panner);
      overtoneGain.connect(panner);
      panner.connect(master);
    } else {
      voiceGain.connect(master);
      overtoneGain.connect(master);
    }
    oscillator.start(when);
    overtone.start(when);
    oscillator.stop(when + duration + .08);
    overtone.stop(when + duration * .6 + .08);
  }

  function scheduleLoop(startTime) {
    if (!audioContext || !master || mode !== "synth") return;
    const cycle = generation;
    let loopStart = startTime;
    let nextEvent = 0;

    function tick() {
      if (!audioContext || mode !== "synth" || cycle !== generation) return;
      const horizon = audioContext.currentTime + .28;
      while (loopStart + sequence[nextEvent].at <= horizon) {
        const item = sequence[nextEvent];
        playNote(item.note, loopStart + item.at, item.duration + .1, item.level, item.pan, item.type || "triangle");
        nextEvent++;
        if (nextEvent >= sequence.length) {
          nextEvent = 0;
          loopStart += loopDuration;
        }
      }
      loopTimer = window.setTimeout(tick, 80);
    }

    tick();
  }

  async function startMediaRecording(request) {
    if (!mediaAudio) {
      mediaAudio = new Audio();
      mediaAudio.preload = "none";
      mediaAudio.loop = true;
      mediaAudio.setAttribute("playsinline", "");
      mediaAudio.setAttribute("webkit-playsinline", "");
    }
    for (const source of mediaSources) {
      if (request !== generation || document.hidden) return false;
      mediaAudio.src = source;
      mediaAudio.volume = volume;
      mediaAudio.load();
      let sourceTimer = 0;
      try {
        const didStart = await Promise.race([
          mediaAudio.play().then(() => true, () => false),
          new Promise(resolve => {
            sourceTimer = window.setTimeout(() => resolve(false), 3000);
          })
        ]);
        window.clearTimeout(sourceTimer);
        if (!didStart) {
          mediaAudio.pause();
          continue;
        }
        if (request !== generation || document.hidden) {
          mediaAudio.pause();
          return false;
        }
        if (!mediaAudio.paused && mediaAudio.readyState >= 2) {
          mode = "media";
          setButtonState(true, "正在演奏", volume === 0
            ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
            : "音乐正在播放 · 轻触按钮可暂停。");
          return true;
        }
      } catch {
        window.clearTimeout(sourceTimer);
        mediaAudio.pause();
        // Try the second encoding before showing a retry state.
      }
    }
    return false;
  }

  async function startMusic() {
    if (mode !== "idle" || playbackPending || document.hidden) return;
    playbackPending = true;
    window.clearTimeout(closeTimer);
    const request = ++generation;
    setButtonState(false, "正在加载", "正在连接圣诞音乐…");
    const hasContext = ensureContext();
    let resumePromise = null;
    if (hasContext) {
      try {
        resumePromise = audioContext.state === "running"
          ? Promise.resolve(true)
          : audioContext.resume().then(() => audioContext.state === "running", () => false);
      } catch {
        resumePromise = Promise.resolve(false);
      }
    }

    try {
      if (request !== generation) return;
      const recordingStarted = await startMediaRecording(request);
      if (request !== generation) return;
      if (document.hidden) {
        if (audioContext && audioContext.state === "running") audioContext.suspend().catch(() => {});
        setButtonState(false, "切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
        return;
      }
      if (recordingStarted) {
        if (resumePromise) await resumePromise;
        if (audioContext && audioContext.state === "running") audioContext.suspend().catch(() => {});
        return;
      }
      if (!hasContext || !await resumePromise || audioContext.state !== "running") {
        setButtonState(false, "点击重试", "录音暂不可用，请检查网络和媒体音量后再轻触重试。");
        return;
      }

      mode = "synth";
      const now = audioContext.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, .0001), now);
      master.gain.linearRampToValueAtTime(.48 * volume, now + .5);
      scheduleLoop(now + .08);
      setButtonState(true, "正在演奏", volume === 0
        ? "音乐已启动，但音量为 0%；调高音量即可听到声音。"
        : "录音暂不可用，正在播放按原曲旋律制作的简化版。轻触按钮可暂停。");
    } catch {
      if (request === generation) {
        mode = "idle";
        setButtonState(false, "点击重试", "播放未启动，请检查设备媒体音量或静音设置后再轻触重试。");
      }
    } finally {
      playbackPending = false;
    }
  }

  function stopMusic(label = "轻触播放", detail) {
    const previousMode = mode;
    generation++;
    window.clearTimeout(loopTimer);
    loopTimer = 0;
    mode = "idle";
    playbackPending = false;
    setButtonState(false, label, detail);
    if (mediaAudio && previousMode === "media") {
      mediaAudio.pause();
      return;
    }
    if (!audioContext || !master || audioContext.state === "closed") return;

    const context = audioContext;
    const gain = master.gain;
    const now = context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(gain.value, .0001), now);
    gain.linearRampToValueAtTime(.0001, now + .28);
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      if (mode !== "idle" || audioContext !== context || context.state !== "running") return;
      context.suspend().catch(() => {});
    }, 320);
  }

  button.addEventListener("click", () => {
    if (mode !== "idle") stopMusic("轻触播放", "音乐已暂停 · 轻触按钮可继续播放。");
    else startMusic();
  });

  if (volumeControl) {
    volumeControl.addEventListener("input", () => {
      volume = Math.max(0, Math.min(1, Number(volumeControl.value) / 100));
      updateVolumeLabel();
      if (audioContext && master && mode === "synth") {
        master.gain.setTargetAtTime(.48 * volume, audioContext.currentTime, .035);
      }
      if (mediaAudio && mode === "media") mediaAudio.volume = volume;
    });
    updateVolumeLabel();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && mode !== "idle") stopMusic("切回页面后轻触继续", "音乐暂时停下了，切回页面后轻触即可继续。");
  });
  window.addEventListener("pagehide", () => {
    if (mode !== "idle") stopMusic("轻触播放", "页面已离开，音乐已停止。");
  });
  document.addEventListener("christmas:finale-close", () => {
    if (mode !== "idle") stopMusic("轻触播放", "最终信件已收起，音乐已停止。");
  });
})();
