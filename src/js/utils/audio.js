/**
 * Web Audio API sound effects + optional Web Speech synthesis.
 */

let audioCtx = null;

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playTone(freq = 520, durationMs = 120, type = 'sine', volume = 0.14) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function playSuccessChime() {
  playTone(523.25, 110, 'triangle', 0.12);
  setTimeout(() => playTone(659.25, 110, 'triangle', 0.12), 100);
  setTimeout(() => playTone(783.99, 180, 'triangle', 0.14), 200);
}

export function playShutterClick() {
  playTone(980, 38, 'square', 0.05);
}

let lastSpokenAt = 0;
let lastSpokenText = '';

export function speakLabel(text) {
  if (!('speechSynthesis' in window)) return;
  const now = Date.now();
  if (text === lastSpokenText && now - lastSpokenAt < 2500) return;
  if (now - lastSpokenAt < 1100) return;
  lastSpokenAt = now;
  lastSpokenText = text;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'es-ES';
    utter.rate = 1.15;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors on restricted browsers
  }
}
