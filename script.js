const $ = id => document.getElementById(id);

let audio = null;
let master = null;
let reverbInput = null;
let dryGain = null;
let wetGain = null;
let convolver = null;
let reverbEnabled = true;
let waveform = "sine";
let voices = new Map();

const noteNames = [
  "C", "C#", "D", "D#", "E", "F",
  "F#", "G", "G#", "A", "A#", "B"
];

/* AUDIO INITIALIZATION */

function initAudio() {
  if (!audio) {
    const AudioContext =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContext) {
      alert("Web Audio API tidak didukung browser ini.");
      return false;
    }

    audio = new AudioContext();

    master = audio.createGain();
    master.gain.value =
      Number($("volume").value) / 100;

    master.connect(audio.destination);
    // Reverb signal chain
reverbInput = audio.createGain();

dryGain = audio.createGain();
wetGain = audio.createGain();

convolver = audio.createConvolver();

reverbInput.connect(dryGain);
dryGain.connect(master);

reverbInput.connect(convolver);
convolver.connect(wetGain);
wetGain.connect(master);

createReverb();
updateReverbMix();
  }

  if (audio.state === "suspended") {
    audio.resume();
  }

  return true;
}

/* MIDI TO FREQUENCY */

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/* MIDI TO NOTE NAME */

function midiToName(midi) {
  const name = noteNames[midi % 12];
  const octave = Math.floor(midi / 12) - 1;

  return name + octave;
}

/* ADSR SETTINGS */

function getEnvelope() {
  return {
    attack: Number($("attack").value),
    decay: Number($("decay").value),
    sustain: Number($("sustain").value) / 100,
    release: Number($("release").value)
  };
}

/* PLAY NOTE */

function playNote(midi, id) {
  if (voices.has(id)) return;
  if (!initAudio()) return;

  const frequency = midiToFrequency(midi);
  const env = getEnvelope();

  const oscillator = audio.createOscillator();
  const gain = audio.createGain();

  const now = audio.currentTime;

  oscillator.type = waveform;
  oscillator.frequency.value = frequency;

  // ADSR envelope
  gain.gain.setValueAtTime(0.0001, now);

  gain.gain.exponentialRampToValueAtTime(
    1,
    now + Math.max(0.002, env.attack)
  );

  gain.gain.exponentialRampToValueAtTime(
    Math.max(0.0001, env.sustain),
    now + env.attack + env.decay
  );

  oscillator.connect(gain);
  gain.connect(reverbInput);

  oscillator.start(now);

  voices.set(id, {
    oscillator: oscillator,
    gain: gain,
    midi: midi
  });

  $("note").textContent = midiToName(midi);
  $("frequency").textContent =
    frequency.toFixed(2) + " Hz";
}

/* STOP NOTE */

function stopNote(id) {
  const voice = voices.get(id);

  if (!voice) return;

  const now = audio.currentTime;
  const release = getEnvelope().release;

  const current = Math.max(
    0.0001,
    voice.gain.gain.value
  );

  voice.gain.gain.cancelScheduledValues(now);

  voice.gain.gain.setValueAtTime(current, now);

  voice.gain.gain.exponentialRampToValueAtTime(
    0.0001,
    now + release
  );

  voice.oscillator.stop(now + release + 0.05);

  voices.delete(id);
}

/* PANIC STOP */

function stopAll() {
  for (const id of [...voices.keys()]) {
    stopNote(id);
  }

  $("note").textContent = "---";
  $("frequency").textContent = "All voices stopped";
}

function createReverb() {
  if (!audio || !convolver) return;

  const decay = Number($("reverbDecay").value);
  const size = Number($("reverbSize").value) / 100;
  const preset = $("reverbPreset").value;

  const settings = {
    room: {
      decay: 0.65,
      damping: 0.65,
      density: 1.5
    },

    hall: {
      decay: 1.4,
      damping: 0.35,
      density: 2.5
    },

    plate: {
      decay: 1.0,
      damping: 0.9,
      density: 3.5
    },

    shimmer: {
      decay: 1.3,
      damping: 1.0,
      density: 2.8
    }
  };

  const presetData = settings[preset];

  const sampleRate = audio.sampleRate;
  const length = Math.floor(
    sampleRate * decay * presetData.decay
  );

  const impulse = audio.createBuffer(
    2,
    length,
    sampleRate
  );

  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);

    let smooth = 0;

    for (let i = 0; i < length; i++) {
      const progress = i / length;

      const envelope = Math.pow(
        1 - progress,
        presetData.damping + (1 - size) * 2
      );

      const noise = Math.random() * 2 - 1;

      smooth += (noise - smooth) *
        (0.03 + presetData.damping * 0.2);

      const earlyDelay = Math.floor(
        sampleRate * (0.008 + size * 0.045)
      );

      let reflection = 0;

      if (i === earlyDelay || i === earlyDelay * 2) {
        reflection = 0.7;
      }

      data[i] = (
        smooth * presetData.density + reflection
      ) * envelope;
    }
  }

  convolver.buffer = impulse;
}

function updateReverbMix() {
  if (!dryGain || !wetGain) return;

  const mix = Number($("reverbMix").value) / 100;

  dryGain.gain.value = 1;
  wetGain.gain.value = reverbEnabled ? mix : 0;
}

/* WAVEFORM SELECTION */

$("waveform").addEventListener("change", event => {
  waveform = event.target.value;
});

/* AUDIO BUTTON */

$("startAudio").addEventListener("click", () => {
  if (initAudio()) {
    $("startAudio").textContent = "AUDIO READY";
  }
});

/* PANIC BUTTON */

$("panic").addEventListener("click", stopAll);

/* MASTER VOLUME */

$("volume").addEventListener("input", event => {
  if (master && audio) {
    master.gain.setTargetAtTime(
      Number(event.target.value) / 100,
      audio.currentTime,
      0.01
    );
  }
});

$("reverbToggle").addEventListener("click", () => {
  reverbEnabled = !reverbEnabled;

  $("reverbToggle").textContent =
    reverbEnabled ? "Reverb ON" : "Reverb OFF";

  updateReverbMix();
});

$("reverbMix").addEventListener("input", updateReverbMix);

$("reverbDecay").addEventListener("input", createReverb);

$("reverbSize").addEventListener("input", createReverb);

$("reverbPreset").addEventListener(
  "change",
  createReverb
);
/* VIRTUAL PIANO */



function createPiano() {
  const piano = $("piano");
  piano.innerHTML = "";

  const keyboard = document.createElement("div");
  keyboard.className = "piano-keyboard";

  const startMidi = 24; // C1
  const totalKeys = 72;

  const whiteNotes = [0, 2, 4, 5, 7, 9, 11];
  const blackNotes = [1, 3, 6, 8, 10];

  let whiteIndex = 0;

  function addKey(midi, black, left) {
    const key = document.createElement("button");
    const id = "piano_" + midi;

    key.className = black ? "black-key" : "white-key";
    key.textContent = midiToName(midi);
    key.dataset.midi = midi;

    if (black) key.style.left = left + "px";

    keyboard.appendChild(key);

    key.addEventListener("pointerdown", event => {
      event.preventDefault();
      if (voices.has(id)) return;

      key.setPointerCapture(event.pointerId);
      key.classList.add("active");
      playNote(midi, id);
    });

    function release() {
      key.classList.remove("active");
      stopNote(id);
    }

    key.addEventListener("pointerup", release);
    key.addEventListener("pointercancel", release);
    key.addEventListener("lostpointercapture", release);
  }

  for (let i = 0; i < totalKeys; i++) {
    const midi = startMidi + i;
    const note = i % 12;

    if (whiteNotes.includes(note)) {
      addKey(midi, false);
      whiteIndex++;
    } else if (blackNotes.includes(note)) {
      const left = whiteIndex * 42 - 13;
      addKey(midi, true, left);
    }
  }

  piano.appendChild(keyboard);
}


/* START PIANO */

createPiano();


alert("JavaScript berhasil dijalankan!");
