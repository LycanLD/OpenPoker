let audioContext = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    audioContext = new Context();
  }
  return audioContext;
}

const SOUNDS = {
  card: { frequency: 520, duration: 0.045, type: 'triangle', gain: 0.018 },
  chip: { frequency: 760, duration: 0.055, type: 'sine', gain: 0.022 },
  turn: { frequency: 430, duration: 0.09, type: 'sine', gain: 0.025 },
};

export function playSound(name, enabled = true) {
  if (!enabled) return;
  const config = SOUNDS[name];
  if (!config) return;
  try {
    const context = getAudioContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = config.type;
    oscillator.frequency.value = config.frequency;
    const now = context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(config.gain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + config.duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + config.duration + 0.02);
  } catch {
    // Audio is best-effort and must never break gameplay.
  }
}
