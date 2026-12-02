// Pure Web Audio API tactile micro-SFX synthesizer (zero external assets, < -22 dBFS)

export type SoundEffect = 'slap' | 'confirm' | 'disconnect' | 'grow' | 'synthesize' | 'shake' | 'tick';

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

export function playSound(effect: SoundEffect, enabled: boolean): void {
  if (!enabled) return;
  const audio = getCtx();
  if (!audio) return;

  const now = audio.currentTime;
  switch (effect) {
    case 'slap': {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.065);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.08);
      break;
    }
    case 'confirm': {
      [523.25, 783.99].forEach((freq, idx) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const t = now + idx * 0.045;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0008, t);
        gain.gain.linearRampToValueAtTime(0.05, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.12);
      });
      break;
    }
    case 'disconnect': {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(175, now + 0.075);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.085);
      break;
    }
    case 'grow': {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.038, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.19);
      break;
    }
    case 'synthesize': {
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const t = now + idx * 0.065;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.05, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      });
      break;
    }
    case 'shake': {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.095);
      break;
    }
    case 'tick': {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, now);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.025);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.03);
      break;
    }
  }
}
