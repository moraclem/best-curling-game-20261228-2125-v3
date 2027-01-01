// Small synthesized rink sounds: granite click, brush swish, score chime.
// No audio files, no network — WebAudio oscillators and filtered noise,
// created lazily on the first user gesture so browsers allow them.

let ctx = null;
let noiseBuffer = null;

function ensureContext() {
  if (ctx) return ctx;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  ctx = new AudioCtor();
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

export function unlockSound() {
  const audio = ensureContext();
  if (audio && audio.state === 'suspended') audio.resume();
}

/** Granite on granite: short bright click, louder for harder hits. */
export function stoneClick(strength) {
  const audio = ensureContext();
  if (!audio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1900 + strength * 700, t);
  osc.frequency.exponentialRampToValueAtTime(700, t + 0.07);
  gain.gain.setValueAtTime(Math.min(0.34, 0.06 + strength * 0.11), t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}

/** Brush on ice while sweeping: soft filtered noise, throttled by caller. */
export function brushSwish() {
  const audio = ensureContext();
  if (!audio || !noiseBuffer) return;
  const t = audio.currentTime;
  const source = audio.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 2600;
  filter.Q.value = 0.7;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.045, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(t);
  source.stop(t + 0.18);
}

/** Two-note chime when an end is scored. */
export function scoreChime(won) {
  const audio = ensureContext();
  if (!audio) return;
  const notes = won ? [660, 880] : [520, 392];
  notes.forEach((freq, i) => {
    const t = audio.currentTime + i * 0.16;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.36);
  });
}
