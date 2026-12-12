(() => {
  const button = document.querySelector(".sound-toggle");
  if (!button) return;

  // Replace the button node so the page's older ambient-audio listener is removed.
  const replacement = button.cloneNode(true);
  replacement.classList.remove("is-on");
  replacement.setAttribute("aria-pressed", "false");
  replacement.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
  replacement.querySelector(".sound-label").textContent = "圣诞音乐";
  button.replaceWith(replacement);

  const frequencies = {
    G3: 196.00, A3: 220.00, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, "F#4": 369.99,
    G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25,
    G5: 783.99, B5: 987.77, D6: 1174.66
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

  const bassRoots = ["G3", "D3", "G3", "C3", "G3", "E3", "G3", "C3"];
  const melody = [];
  const chords = [];
  const chimes = [];
  let melodyCursor = 0;

  melodyGroups.forEach((group, groupIndex) => {
    const phraseStart = melodyCursor;
    group.forEach((note, noteIndex) => {
      const duration = noteIndex === group.length - 1 ? .82 : .4;
      melody.push([note, duration]);
      melodyCursor += duration;
    });
    const duration = melodyCursor - phraseStart;
    chords.push({ at: phraseStart, duration, notes: [bassRoots[groupIndex]] });
    chimes.push([phraseStart, groupIndex % 2 === 0 ? "G5" : "E5", .012]);
  });

  const loopDuration = melodyCursor + .35;
  let context = null;
  let bus = null;
  let timer = null;
  let generation = 0;

  function createImpulse() {
    const length = Math.floor(context.sampleRate * 1.8);
    const impulse = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.8);
      }
    }
    return impulse;
  }

  function initialize() {
    if (bus) return;
    bus = context.createGain();
    bus.gain.value = .52;

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = .015;
    compressor.release.value = .32;

    const reverb = context.createConvolver();
    reverb.buffer = createImpulse();
    const reverbLevel = context.createGain();
    reverbLevel.gain.value = .16;

    bus.connect(compressor).connect(context.destination);
    bus.connect(reverb).connect(reverbLevel).connect(context.destination);
  }

  function tone(noteName, when, duration, volume, pan = 0, warmth = "sine") {
    const frequency = typeof noteName === "number" ? noteName : frequencies[noteName];
    if (!frequency) return;

    const fundamental = context.createOscillator();
    const overtone = context.createOscillator();
    const gain = context.createGain();
    const overtoneGain = context.createGain();
    const panner = context.createStereoPanner();

    fundamental.type = warmth;
    overtone.type = "sine";
    fundamental.frequency.setValueAtTime(frequency, when);
    overtone.frequency.setValueAtTime(frequency * 2.005, when);
    panner.pan.value = pan;

    gain.gain.setValueAtTime(.0001, when);
    gain.gain.linearRampToValueAtTime(volume, when + .018);
    gain.gain.exponentialRampToValueAtTime(.0001, when + duration);
    overtoneGain.gain.setValueAtTime(.0001, when);
    overtoneGain.gain.linearRampToValueAtTime(volume * .16, when + .012);
    overtoneGain.gain.exponentialRampToValueAtTime(.0001, when + duration * .58);

    fundamental.connect(gain).connect(panner);
    overtone.connect(overtoneGain).connect(panner);
    panner.connect(bus);
    fundamental.start(when);
    overtone.start(when);
    fundamental.stop(when + duration + .08);
    overtone.stop(when + duration * .62 + .08);
  }

  function scheduleLoop(startTime) {
    if (!context || !bus) return;
    const currentGeneration = generation;

    let cursor = startTime;
    melody.forEach(([note, duration], index) => {
      tone(note, cursor, duration + .12, .052, index % 2 ? .12 : -.12, "triangle");
      if (index % 2 === 0) {
        tone(note, cursor + .19, duration * .5, .009, index % 4 ? .22 : -.22);
      }
      cursor += duration;
    });

    chords.forEach((chord) => {
      chord.notes.forEach((note, index) => {
        tone(note, startTime + chord.at + index * .025, chord.duration, .012, (index - 1) * .2);
      });
      tone(frequencies[chord.notes[0]] / 2, startTime + chord.at, chord.duration * .96, .022, 0, "triangle");
    });

    chimes.forEach(([offset, note, volume]) => {
      tone(note, startTime + offset, 1.8, volume, -.2);
      tone(note, startTime + offset + .12, 1.2, volume * .45, .24);
      tone("D6", startTime + offset + .24, .9, volume * .3, .12);
    });

    const nextLoop = startTime + loopDuration;
    const wait = Math.max(180, (nextLoop - context.currentTime - .45) * 1000);
    timer = window.setTimeout(() => {
      if (currentGeneration === generation && replacement.classList.contains("is-on")) {
        scheduleLoop(nextLoop);
      }
    }, wait);
  }

  replacement.addEventListener("click", async () => {
    const shouldPlay = !replacement.classList.contains("is-on");

    if (shouldPlay) {
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (context.state === "suspended") await context.resume();
      initialize();

      clearTimeout(timer);
      generation++;
      const now = context.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(bus.gain.value, .0001), now);
      bus.gain.linearRampToValueAtTime(.52, now + .35);
      scheduleLoop(now + .12);

      replacement.classList.add("is-on");
      replacement.setAttribute("aria-pressed", "true");
      replacement.setAttribute("aria-label", "关闭 We Wish You a Merry Christmas 纯音乐");
      replacement.querySelector(".sound-label").textContent = "正在演奏";
    } else {
      clearTimeout(timer);
      timer = null;
      generation++;
      const now = context.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(bus.gain.value, .0001), now);
      bus.gain.exponentialRampToValueAtTime(.0001, now + .28);

      replacement.classList.remove("is-on");
      replacement.setAttribute("aria-pressed", "false");
      replacement.setAttribute("aria-label", "播放 We Wish You a Merry Christmas 纯音乐");
      replacement.querySelector(".sound-label").textContent = "圣诞音乐";
    }
  });
})();
