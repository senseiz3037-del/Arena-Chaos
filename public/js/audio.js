// All sound is synthesised with the Web Audio API, so there are no audio files.

function load(key) {
  try { return localStorage.getItem(key) !== 'off'; } catch { return true; }
}
function save(key, on) {
  try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* private mode */ }
}

export const settings = { music: load('arena-music'), sfx: load('arena-sfx') };

let ctx = null;
let musicTimer = null;
let nextNoteTime = 0;
let step = 0;

/** Browsers only allow audio after a tap or key press. Call this from one. */
export function unlockAudio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state !== 'running') ctx.resume();
  updateMusic();
}

function tone(freq, duration, { type = 'square', volume = 0.12, slide = 0, at = 0 } = {}) {
  const start = at || ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + duration);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

const SOUNDS = {
  click: () => tone(520, 0.08, { slide: 200 }),
  dash: () => tone(200, 0.18, { type: 'sawtooth', slide: 420, volume: 0.08 }),
  hit: () => { tone(160, 0.2, { slide: -110, volume: 0.2 }); tone(90, 0.15, { type: 'sawtooth' }); },
  block: () => tone(900, 0.15, { type: 'triangle', slide: 300, volume: 0.18 }),
  pickup: () => [660, 880, 1320].forEach((f, i) =>
    tone(f, 0.12, { type: 'triangle', volume: 0.18, at: ctx.currentTime + i * 0.07 })),
  spawn: () => tone(1100, 0.12, { type: 'sine', slide: 300, volume: 0.06 }),
  ko: () => tone(440, 0.55, { type: 'sawtooth', slide: -380, volume: 0.18 }),
  count: () => tone(440, 0.18, { volume: 0.14 }),
  go: () => tone(880, 0.4, { volume: 0.16 }),
  zone: () => [300, 240, 300].forEach((f, i) => tone(f, 0.22, { at: ctx.currentTime + i * 0.2 })),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
    tone(f, 0.22, { type: 'triangle', volume: 0.2, at: ctx.currentTime + i * 0.13 })),
};

export function playSound(name) {
  if (ctx && settings.sfx && ctx.state === 'running') SOUNDS[name]?.();
}

// A bouncy looping tune: one note every eighth.
const MELODY = [72, 0, 76, 79, 0, 76, 74, 0, 69, 0, 72, 76, 0, 72, 74, 0,
  77, 0, 81, 79, 0, 76, 72, 0, 74, 76, 74, 71, 0, 67, 71, 0];
const BASS = [48, 45, 53, 43];
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function scheduleMusic() {
  if (ctx.state !== 'running') return;
  if (nextNoteTime < ctx.currentTime) nextNoteTime = ctx.currentTime + 0.05;
  while (nextNoteTime < ctx.currentTime + 0.3) {
    const note = MELODY[step % MELODY.length];
    if (note) tone(hz(note), 0.16, { type: 'triangle', volume: 0.05, at: nextNoteTime });
    if (step % 2 === 0) {
      const root = BASS[Math.floor(step / 8) % BASS.length];
      tone(hz(root + (step % 4 === 0 ? 0 : 7)), 0.2, { type: 'square', volume: 0.025, at: nextNoteTime });
    }
    step += 1;
    nextNoteTime += 0.18;
  }
}

function updateMusic() {
  const shouldPlay = ctx && settings.music && !document.hidden;
  if (shouldPlay && !musicTimer) musicTimer = setInterval(scheduleMusic, 100);
  if (!shouldPlay && musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}

export function toggle(kind) {
  settings[kind] = !settings[kind];
  save(`arena-${kind}`, settings[kind]);
  updateMusic();
  return settings[kind];
}

document.addEventListener('visibilitychange', updateMusic);
