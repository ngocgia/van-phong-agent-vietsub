import type { GongWhy } from '../../../shared/protocol';
import type { AudioCore } from '../../sound/core';
import { biquad, rand } from '../../sound/dsp';
import { GONG_AT } from '../../sound/places';

// ---- Chiêng -----------------------------------------------------------------------------------

/** Bội âm của chiêng không thẳng hàng như dây đàn: [tỉ lệ so với âm thấp nhất, độ lớn, số giây để tắt dần]. */
const GONG_PARTIALS: [number, number, number][] = [
  [1, 0.8, 7],
  [1.51, 0.75, 5.5],
  [2.13, 0.65, 4.6],
  [2.66, 0.55, 3.8],
  [3.19, 0.45, 3.1],
  [3.84, 0.38, 2.5],
  [4.48, 0.3, 2],
  [5.27, 0.22, 1.6],
  [6.35, 0.16, 1.2],
  [7.61, 0.1, 0.9],
  [9.08, 0.07, 0.6],
];

/**
 * Chiêng cạnh bảng PR vang lên: có người gõ, một pull request được merge (một cú đánh mạnh hơn), hoặc
 * hàng đợi tác vụ trống (ba hồi chiêng, hồi sau mạnh hơn hồi trước). Phát từ nơi treo chiêng để bạn nghe
 * được âm thanh đến từ hướng nào.
 */
export function gong(a: AudioCore, why: GongWhy) {
  a.unlock();
  const ctx = a.ctx;
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  a.count(`gong.${why}`);
  // Ai đó gõ chiêng chỉ vang quanh phòng; một lần merge là tin vui cho cả tầng (và cả từ tab khác nữa,
  // giống tiếng chuông báo), nên âm thanh truyền đi xa hơn.
  const at = a.hall ? (a.hall.gong ?? { x: a.listener.x, y: a.listener.y + 2, z: a.listener.z }) : GONG_AT;
  const out = why === 'hit' ? a.panner(at, 4, 0.6) : a.panner(at, 8, 0.45);
  out.connect(why === 'hit' ? a.ambience : a.alerts);
  const t0 = ctx.currentTime + 0.03;
  if (why === 'queue') [0.7, 0.85, 1.1].forEach((strength, i) => strike(a, out, t0 + i * 0.85, strength));
  else strike(a, out, t0, why === 'merged' ? 1 : rand(0.6, 0.8));
}

/** Một cú đánh dùi: tiếng đập nỉ trầm, tiếng kim loại ngân vang, và làn âm sáng bừng lên ngay sau đó. */
function strike(a: AudioCore, out: AudioNode, t0: number, strength: number) {
  const ctx = a.ctx!;
  const f0 = 118 * rand(0.98, 1.02);
  const ring = ctx.createGain();
  ring.gain.value = 0.3 * strength;
  ring.connect(out);
  const long = 0.6 + 0.4 * strength;
  for (const [ratio, amp, decay] of GONG_PARTIALS) {
    const f = f0 * ratio;
    const end = t0 + decay * long;
    // Mỗi tần số dùng hai bộ dao động lệch nhau vài cent để âm sắc lấp lánh khi ngân vang.
    for (const cents of [-1, 1]) {
      const o = ctx.createOscillator();
      // Khi bị đánh mạnh, chiêng hơi cao tông lúc đầu rồi mới ổn định lại.
      o.frequency.setValueAtTime(f * (1 + 0.012 * strength), t0);
      o.frequency.exponentialRampToValueAtTime(f, t0 + 1.2);
      o.detune.value = cents * rand(2, 5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(amp * 0.5, t0 + 0.01 + ratio * 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(ring);
      o.start(t0);
      o.stop(end + 0.05);
    }
  }
  const thump = a.noise(a.buf.white);
  const thumpG = ctx.createGain();
  thumpG.gain.setValueAtTime(0.0001, t0);
  thumpG.gain.exponentialRampToValueAtTime(0.45 * strength, t0 + 0.005);
  thumpG.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
  thump.connect(biquad(ctx, 'lowpass', 420, 0.8)).connect(thumpG).connect(out);
  thump.start(t0);
  thump.stop(t0 + 0.15);
  const wash = a.noise(a.buf.white, true);
  const washG = ctx.createGain();
  washG.gain.setValueAtTime(0, t0);
  washG.gain.linearRampToValueAtTime(0.03 * strength, t0 + 0.45);
  washG.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5 * long);
  wash.connect(biquad(ctx, 'bandpass', 3200, 1.2)).connect(washG).connect(out);
  wash.start(t0);
  wash.stop(t0 + 3.5 * long + 0.05);
}
