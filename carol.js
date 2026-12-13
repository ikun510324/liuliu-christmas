(() => {
  const currentButton = document.querySelector(".sound-toggle");
  if (!currentButton) return;

  // Cloning removes the earlier audio listener before installing the resilient player.
  const button = currentButton.cloneNode(true);
  button.classList.remove("is-on");
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  button.title = "音乐会在页面首次点击、轻触或按键后自动播放";
  button.querySelector(".sound-label").textContent = "轻触播放";
  currentButton.replaceWith(button);

  const mp3 = "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b7/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga.mp3";
  const ogg = "https://upload.wikimedia.org/wikipedia/commons/b/b7/We_Wish_you_a_Merry_Christmas_%28Kevin_MacLeod_%29_%28ISRC_USUAN1100369%29.oga";
  const localMp3 = "we-wish-you-a-merry-christmas.mp3";
  const online = /^https?:$/.test(location.protocol) && location.hostname.endsWith("github.io");
  const forceSynthFallback = new URLSearchParams(location.search).get("audio") === "fallback";
  const recordingSources = online ? [mp3, ogg] : [localMp3, mp3, ogg];

  const audio = new Audio();
  audio.preload = "metadata";
  audio.loop = true;
  audio.volume = 0;
  audio.setAttribute("playsinline", "");
  audio.setAttribute("webkit-playsinline", "");

  const frequencies = {
    C3: 130.81, D3: 146.83, E3: 164.81,
    G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, "F#4": 369.99,
    G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25,
    G5: 783.99, D6: 1174.66
  };

  const melodyGroups = [
    ["D5", "G4", "G4", "A4", "G4", "F#4", "E4", "E4", "E4"],
    ["A4", "A4", "B4", "A4", "G4", "F#4", "D5", "D5"],
    ["B4", "B4", "C5", "B4", "A4", "G4", "E4", "D5", "D5"],
    ["E4", "A4", "F#4", "G4", "D5"],
    ["G4", "G4", "G4", "F#4", "F#4"],
    ["G4", "F#4", "E4", "D5", "A4"],
    ["B4", "A4", "A4", "G4", "G4", "D5", "D5", "D5"],
    ["E4", "A4", "F#4", "G4"]
  ];

  const melody = [];
  const bassRoots = ["G3", "D3", "G3", "C3", "G3", "E3", "G3", "C3"];
  const bassTrack = [];
  let cursor = 0;

  melodyGroups.forEach((group, groupIndex) => {
    const start = cursor;
    group.forEach((note, noteIndex) => {
      const duration = noteIndex === group.length - 1 ? .82 : .4;
      melody.push([note, duration]);
      cursor += duration;
    });
    bassTrack.push({ at: start, note: bassRoots[groupIndex], duration: cursor - start });
  });

  const loopDuration = cursor + .35;
  let mode = "idle";
  let requestId = 0;
  let fadeFrame = null;
  let audioContext = null;
  let synthMaster = null;
  let synthTimer = null;
  let synthGeneration = 0;

  function setButtonState(playing) {
    button.classList.toggle("is-on", playing);
    button.setAttribute("aria-pressed", String(playing));
    button.setAttribute("aria-label", playing
      ? "关闭 We Wish You a Merry Christmas 纯音乐"
      : "播放 We Wish You a Merry Christmas 纯音乐");
    button.querySelector(".sound-label").textContent = playing ? "正在演奏" : "圣诞音乐";
  }

  function fadeElementVolume(target, duration = 700, onDone = null) {
    cancelAnimationFrame(fadeFrame);
    const startVolume = Number.isFinite(audio.volume) ? audio.volume : target;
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

  function prepareSynth() {
    try {
      if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return false;
        audioContext = new AudioContextClass();
        synthMaster = audioContext.createGain();
        synthMaster.gain.value = .0001;
        synthMaster.connect(audioContext.destination);
      }
      if (audioContext.state === "suspended") {
        audioContext.resume()?.catch(() => {});
      }
      return true;
    } catch {
      audioContext = null;
      synthMaster = null;
      return false;
    }
  }

  function playSynthNote(noteName, when, duration, volume, pan = 0, type = "triangle") {
    const frequency = typeof noteName === "number" ? noteName : frequencies[noteName];
    if (!frequency || !audioContext || !synthMaster) return;

    const oscillator = audioContext.createOscillator();
    const overtone = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const overtoneGain = audioContext.createGain();
    let panner = null;
    try {
      if (typeof audioContext.createStereoPanner === "function") {
        panner = audioContext.createStereoPanner();
      }
    } catch {
      // Continue with a centered mono voice if stereo panning is unavailable.
    }

    oscillator.type = type;
    overtone.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, when);
    overtone.frequency.setValueAtTime(frequency * 2.005, when);
    if (panner) panner.pan.value = pan;

    gain.gain.setValueAtTime(.0001, when);
    gain.gain.linearRampToValueAtTime(volume, when + .018);
    gain.gain.exponentialRampToValueAtTime(.0001, when + duration);
    overtoneGain.gain.setValueAtTime(.0001, when);
    overtoneGain.gain.linearRampToValueAtTime(volume * .15, when + .012);
    overtoneGain.gain.exponentialRampToValueAtTime(.0001, when + duration * .56);

    oscillator.connect(gain);
    overtone.connect(overtoneGain);
    if (panner) {
      gain.connect(panner);
      overtoneGain.connect(panner);
      panner.connect(synthMaster);
    } else {
      // Older Web Audio implementations can still play the melody in mono.
      gain.connect(synthMaster);
      overtoneGain.connect(synthMaster);
    }
    oscillator.start(when);
    overtone.start(when);
    oscillator.stop(when + duration + .08);
    overtone.stop(when + duration * .6 + .08);
  }

  function scheduleSynthLoop(startTime) {
    if (!audioContext || !synthMaster) return;
    const generation = synthGeneration;

    let noteTime = startTime;
    melody.forEach(([note, duration], index) => {
      playSynthNote(note, noteTime, duration + .1, .045, index % 2 ? .12 : -.12);
      if (index % 2 === 0) {
        playSynthNote(note, noteTime + .18, duration * .45, .008, index % 4 ? .2 : -.2, "sine");
      }
      noteTime += duration;
    });

    bassTrack.forEach((bass) => {
      playSynthNote(bass.note, startTime + bass.at, bass.duration, .016, 0, "sine");
      playSynthNote(frequencies[bass.note] / 2, startTime + bass.at, bass.duration * .95, .012, 0, "sine");
    });

    const nextLoop = startTime + loopDuration;
    const wait = Math.max(180, (nextLoop - audioContext.currentTime - .35) * 1000);
    synthTimer = window.setTimeout(() => {
      if (generation === synthGeneration && mode === "synth") {
        scheduleSynthLoop(nextLoop);
      }
    }, wait);
  }

  async function startSynthFallback() {
    if (!prepareSynth()) return false;
    if (audioContext.state === "suspended") {
      try {
        await audioContext.resume();
      } catch {
        return false;
      }
    }

    mode = "synth";
    synthGeneration++;
    clearTimeout(synthTimer);
    const now = audioContext.currentTime;
    synthMaster.gain.cancelScheduledValues(now);
    synthMaster.gain.setValueAtTime(Math.max(synthMaster.gain.value, .0001), now);
    synthMaster.gain.linearRampToValueAtTime(.5, now + .5);
    scheduleSynthLoop(now + .08);
    setButtonState(true);
    return true;
  }

  function stopSynth() {
    synthGeneration++;
    clearTimeout(synthTimer);
    synthTimer = null;
    if (audioContext && synthMaster) {
      const now = audioContext.currentTime;
      synthMaster.gain.cancelScheduledValues(now);
      synthMaster.gain.setValueAtTime(Math.max(synthMaster.gain.value, .0001), now);
      synthMaster.gain.exponentialRampToValueAtTime(.0001, now + .28);
    }
  }

  async function playRecording() {
    for (let index = 0; index < recordingSources.length; index++) {
      const currentRequest = requestId;
      audio.src = recordingSources[index];
      audio.load();
      try {
        const started = await Promise.race([
          audio.play().then(() => true),
          new Promise((resolve) => window.setTimeout(() => resolve(false), 2200))
        ]);
        if (currentRequest !== requestId) return false;
        if (started && !audio.paused && audio.readyState >= 2) return true;
      } catch {
        // Try the next encoded source, then use the built-in instrumental fallback.
      }
    }
    return false;
  }

  async function startPlayback({ automatic = false } = {}) {
    if (button.classList.contains("is-on")) return;

    const token = ++requestId;
    if (!automatic) prepareSynth();
    if (forceSynthFallback) {
      if (automatic) return;
      await startSynthFallback();
      return;
    }
    audio.volume = 0;

    try {
      const recordingStarted = await playRecording();
      if (token !== requestId) return;
      if (recordingStarted) {
        mode = "recording";
        setButtonState(true);
        fadeElementVolume(.58, automatic ? 1500 : 900);
        if (audioContext?.state === "running") audioContext.suspend().catch(() => {});
        return;
      }
    } catch {
      // Continue to the synthesized fallback.
    }

    if (automatic) {
      button.querySelector(".sound-label").textContent = "轻触播放";
      return;
    }

    if (token === requestId) {
      const fallbackStarted = await startSynthFallback();
      if (!fallbackStarted) button.querySelector(".sound-label").textContent = "点击重试";
    }
  }

  function firstInteraction(event) {
    if (event.target.closest(".sound-toggle")) return;
    startPlayback();
    document.removeEventListener("pointerdown", firstInteraction, true);
    document.removeEventListener("keydown", firstInteraction, true);
  }

  button.addEventListener("click", () => {
    if (button.classList.contains("is-on")) {
      setButtonState(false);
      if (mode === "synth") {
        stopSynth();
      } else {
        fadeElementVolume(0, 320, () => audio.pause());
      }
      return;
    }
    startPlayback();
  });

  audio.addEventListener("error", () => {
    if (mode === "recording" && button.classList.contains("is-on")) {
      mode = "idle";
      audio.pause();
      startSynthFallback();
    }
  });

  document.addEventListener("pointerdown", firstInteraction, { capture: true, passive: true });
  document.addEventListener("keydown", firstInteraction, { capture: true });

  // Attempt audible autoplay in browsers that permit it. Otherwise the first
  // interaction listener above starts playback without requiring another click.
  const tryAutoplay = () => startPlayback({ automatic: true });
  if (document.readyState === "complete") {
    window.setTimeout(tryAutoplay, 0);
  } else {
    window.addEventListener("load", tryAutoplay, { once: true });
  }
})();
