import type { AudioCore } from '../../sound/core';
import { biquad, rand } from '../../sound/dsp';

// ---- Chó ----------------------------------------------------------------------------------

/** Vài tiếng sủa trầm khàn phát ra từ vị trí của chó. */
export function bark(a: AudioCore, x: number, z: number, times: number) {
  const ctx = a.ctx;
  if (!ctx) return;
  a.count('bark');
  const out = a.panner({ x, y: 0.5, z }, 2, 1);
  out.connect(a.ambience);
  let t = ctx.currentTime + 0.03;
  const pitch = rand(0.95, 1.05);
  for (let i = 0; i < times; i++) {
    woof(a, out, t, 300 * pitch * rand(0.95, 1.05), 0.17, 0.55);
    t += rand(0.3, 0.42);
  }
}

/** Một tiếng sủa ngắn, cao và vui vẻ: có người vừa vuốt ve chó. */
export function yip(a: AudioCore, x: number, z: number) {
  const ctx = a.ctx;
  if (!ctx) return;
  a.count('yip');
  const out = a.panner({ x, y: 0.5, z }, 1.5, 1);
  out.connect(a.ambience);
  woof(a, out, ctx.currentTime + 0.02, 620, 0.09, 0.3);
}

/** Một tiếng sủa: giọng rè vút cao rồi hạ xuống, tạo âm "gâu" hơi khàn có tiếng thở. */
function woof(a: AudioCore, out: AudioNode, t: number, f: number, len: number, gain: number) {
  const ctx = a.ctx!;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  voice.frequency.setValueAtTime(f * 0.75, t);
  voice.frequency.exponentialRampToValueAtTime(f * 1.45, t + len * 0.22);
  voice.frequency.exponentialRampToValueAtTime(f * 0.6, t + len);
  const mouth = biquad(ctx, 'bandpass', 950, 1.1);
  mouth.frequency.setValueAtTime(700, t);
  mouth.frequency.linearRampToValueAtTime(1300, t + len * 0.3);
  mouth.frequency.linearRampToValueAtTime(600, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(gain * 0.45, t + len * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  voice.connect(mouth).connect(g).connect(out);
  const breath = a.noise(a.buf.white);
  const rasp = ctx.createGain();
  rasp.gain.value = 0.35;
  breath.connect(biquad(ctx, 'bandpass', 1800, 0.8)).connect(rasp).connect(g);
  voice.start(t);
  voice.stop(t + len + 0.02);
  breath.start(t, rand(0, 4));
  breath.stop(t + len + 0.02);
}
