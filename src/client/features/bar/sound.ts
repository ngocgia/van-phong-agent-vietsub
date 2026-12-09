import { DJ_BOOTH } from '../../../shared/layout';
import { DjPlayer } from '../../dnb';
import type { AudioCore } from '../../sound/core';
import { biquad, envelope, rand } from '../../sound/dsp';
import type { Pos } from '../../sound/places';

// Quầy bar sân thượng: nhạc DJ, còi hơi, tiếng rót đồ uống và những lúc quá chén.

/** DJ trên sân thượng, phát qua loa cạnh bàn DJ, theo mức âm lượng nhạc của bạn. */
export class Dj {
  private djIn!: PannerNode;
  private dj: DjPlayer | null = null;
  /** Thời gian đã phát trong buổi nhạc DJ (xem djTime), khi bạn ở trên đó. */
  private djClock: (() => number) | null = null;
  private djTimer = 0;

  constructor(private readonly a: AudioCore) {}

  /** Loa cạnh bàn DJ, nối vào bus âm thanh của máy hát tự động (xem Jukebox.connect). */
  connect(musicBus: GainNode) {
    // Đủ lớn để nghe từ mọi nơi trên sân thượng, lớn nhất ở sàn nhảy.
    this.djIn = this.a.panner({ x: DJ_BOOTH.x, y: 2.2, z: DJ_BOOTH.z }, 7, 0.8);
    this.djIn.connect(musicBus);
  }

  /** Buổi nhạc DJ trên sân thượng, `clock` cho biết thời gian đã phát (xem djTime); null để dừng. */
  setDj(clock: (() => number) | null) {
    const was = !!this.djClock;
    this.djClock = clock;
    if (was !== !!clock) this.applyDj();
  }

  applyDj() {
    const ctx = this.a.ctx;
    if (!ctx) return;
    if (!this.djClock) {
      this.dj?.stop();
      this.dj = null;
      clearInterval(this.djTimer);
      return;
    }
    if (this.dj) return;
    const dj = (this.dj = new DjPlayer(ctx, this.djIn));
    this.a.count('dj');
    // Dùng bộ hẹn giờ thay vì từng khung hình để tiếp tục phát khi thẻ ở nền.
    const tick = () => {
      if (this.djClock) dj.tick(this.djClock());
    };
    tick();
    this.djTimer = window.setInterval(tick, 150);
  }

  /** Ai đó ở bàn DJ đã bấm còi hơi. */
  horn() {
    if (!this.dj) return;
    this.dj.horn();
    this.a.count('horn');
  }

}

/** Rót đồ uống tại quầy bar: đá rơi vào ly, tiếng nước chảy và tiếng leng keng. */
export function pour(a: AudioCore, at: Pos) {
  const ctx = a.ctx;
  if (!ctx) return;
  a.count('pour');
  const out = a.panner(at, 1.2, 1);
  out.connect(a.ambience);
  const t0 = ctx.currentTime + 0.05;
  // Tiếng đá viên rơi vào ly.
  for (let i = 0; i < 3; i++) a.clink(out, t0 + i * rand(0.07, 0.12), rand(2200, 3200), 0.05);
  // Tiếng rót: nhiễu đã lọc có cao độ tăng dần khi ly đầy lên.
  const pour = a.noise(a.buf.white);
  const tone = biquad(ctx, 'bandpass', 700, 1.4);
  tone.frequency.setValueAtTime(700, t0 + 0.35);
  tone.frequency.linearRampToValueAtTime(1500, t0 + 1.15);
  const g = ctx.createGain();
  envelope(g.gain, t0 + 0.35, [
    [0.06, 0.09],
    [0.7, 0.08],
    [0.85, 0],
  ]);
  const wobble = a.noise(a.buf.gurgle, true);
  wobble.playbackRate.value = 4;
  const amp = ctx.createGain();
  amp.gain.value = 0.6;
  wobble.connect(amp.gain);
  pour.connect(tone).connect(amp).connect(g).connect(out);
  pour.start(t0 + 0.35);
  pour.stop(t0 + 1.3);
  wobble.start(t0 + 0.35);
  wobble.stop(t0 + 1.3);
  // Đẩy ly dọc quầy bar về phía bạn.
  a.clink(out, t0 + 1.45, 3900, 0.08);
}

/** Nấc! Quá chén rồi. */
export function hiccup(a: AudioCore) {
  const ctx = a.ctx;
  if (!ctx) return;
  a.count('hiccup');
  const t0 = ctx.currentTime + 0.02;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(260, t0);
  o.frequency.exponentialRampToValueAtTime(420, t0 + 0.06);
  const g = ctx.createGain();
  envelope(g.gain, t0, [
    [0.008, 0.12],
    [0.05, 0.08],
    [0.11, 0],
  ]);
  o.connect(biquad(ctx, 'bandpass', 1100, 2.5)).connect(g).connect(a.ambience);
  o.start(t0);
  o.stop(t0 + 0.14);
  // Tiếng nghẹn trong cổ họng ngay trước tiếng nấc.
  const n = a.noise(a.buf.white);
  const ng = ctx.createGain();
  envelope(ng.gain, t0 - 0.015, [
    [0.004, 0.08],
    [0.02, 0],
  ]);
  n.connect(biquad(ctx, 'bandpass', 1800, 1)).connect(ng).connect(a.ambience);
  n.start(t0 - 0.015);
  n.stop(t0 + 0.02);
}
