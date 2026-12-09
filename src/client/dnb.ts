/**
 * DJ trên sân thượng: một buổi nhạc drum and bass bất tận, được tổng hợp bằng Web Audio như các
 * giai điệu của máy hát (sound/music.ts). Buổi nhạc gồm các bản dài 96 ô nhịp: mở đầu, dâng cao, cao trào,
 * lắng xuống, dâng cao lần nữa rồi cao trào lần hai. Mỗi bản có giọng, hợp âm, tiết tấu và
 * giai điệu trầm riêng, được chọn dựa trên số thứ tự của bản nhạc.
 *
 * Mọi nốt nhạc đều theo đồng hồ văn phòng (xem djTime), nên mọi người trên mái nghe cùng một ô nhịp
 * vào cùng thời điểm, và đèn trên giàn nháy theo cùng tiếng trống trầm và trống lẫy (xem djFrame),
 * kể cả với người đã tắt nhạc.
 */
import { mulberry32 } from '../shared/rng';
import { biquad } from './sound/dsp';
import { buffers, hash, mtof } from './sound/music';

export const DJ_BPM = 172;
/** Một nốt móc kép, một phách và một ô nhịp, tính bằng giây. */
const STEP = 60 / DJ_BPM / 4;
const BEAT = STEP * 4;
const BAR = STEP * 16;
const TRACK_BARS = 96;
/** Buổi nhạc bắt đầu tại mốc này theo đồng hồ văn phòng; giúp các giá trị số luôn nhỏ. */
const EPOCH = Date.UTC(2026, 0, 1);

/** Thời gian đã trôi qua trong buổi nhạc (giây) tại `officeMs` theo đồng hồ văn phòng. */
export function djTime(officeMs: number): number {
  return (officeMs - EPOCH) / 1000;
}

export type Part = 'intro' | 'build' | 'drop' | 'breakdown';

interface Section {
  part: Part;
  /** Ô nhịp hiện tại trong đoạn này và tổng số ô nhịp của đoạn. */
  bar: number;
  bars: number;
  /** Sau cao trào đầu tiên: đoạn lắng xuống, dâng cao lần hai và cao trào lần hai. */
  second: boolean;
}

const SECTIONS: [Part, number][] = [
  ['intro', 16],
  ['build', 8],
  ['drop', 32],
  ['breakdown', 16],
  ['build', 8],
  ['drop', 16],
];

function sectionOf(barInTrack: number): Section {
  let start = 0;
  let second = false;
  for (const [part, bars] of SECTIONS) {
    if (barInTrack < start + bars) return { part, bar: barInTrack - start, bars, second };
    if (part === 'drop') second = true;
    start += bars;
  }
  return { part: 'drop', bar: 0, bars: 16, second: true };
}

/** Một ô nhịp chia thành các nốt móc kép: x là đánh, o là đánh nhẹ (nốt lướt). */
interface Groove {
  kick: string;
  snare: string;
}

const GROOVES: Groove[] = [
  { kick: 'x.........x.....', snare: '....x..o....x..o' },
  { kick: 'x.........x..x..', snare: '....x.......x.o.' },
  { kick: 'x......x..x.....', snare: '.o..x..o....x...' },
  { kick: 'x.x.......x.....', snare: '....x....o..x..o' },
  { kick: 'x.........xx....', snare: '....x..o....x...' },
];

/** Hợp âm theo bậc của âm giai thứ, mỗi hai ô nhịp một hợp âm. */
const PROGRESSIONS = [
  [0, 5, 2, 6],
  [0, 6, 5, 6],
  [0, 3, 5, 4],
  [5, 3, 0, 6],
  [0, 5, 3, 4],
];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

interface Track {
  /** Nốt trầm thấp nhất (MIDI, khoảng F1). */
  root: number;
  prog: number[];
  groove: Groove;
  /** Các nốt dài gằn tiếng (âm trầm reese), hoặc các nốt ngắn dồn dập. */
  bass: 'reese' | 'roller';
  /** Cách bộ lọc âm trầm thay đổi trong từng ô nhịp, mỗi nốt móc đơn một bước: h mở, l đóng. */
  wah: string;
  /** Nốt hợp âm mà phần rải hợp âm chơi ở mỗi nốt móc kép. */
  arp: number[];
  /** Tiếng còi hơi khi cao trào đầu tiên bắt đầu. */
  horn: boolean;
  /** Màu đèn của bản nhạc này, 0–1 quanh vòng màu. */
  hue: number;
}

let cached: { n: number; track: Track } | null = null;

function trackAt(n: number): Track {
  if (cached?.n === n) return cached.track;
  const r = mulberry32(n * 7919 + 13);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const track: Track = {
    root: pick([28, 29, 30, 31, 33]),
    prog: pick(PROGRESSIONS),
    groove: pick(GROOVES),
    bass: r() < 0.6 ? 'reese' : 'roller',
    wah: Array.from({ length: 8 }, (_, i) => (i === 0 || r() < 0.45 ? 'h' : 'l')).join(''),
    arp: pick([
      [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3],
      [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 1, 3, 2, 4, 3, 5],
      [0, 0, 2, 0, 3, 0, 2, 4, 0, 0, 2, 0, 3, 2, 4, 3],
    ]),
    horn: r() < 0.65,
    hue: r(),
  };
  cached = { n, track };
  return track;
}

/** Một nốt trong âm giai thứ của bản nhạc: cao hơn `root` (MIDI) `degree` bậc. */
function scale(root: number, degree: number): number {
  const d = ((degree % 7) + 7) % 7;
  return root + MINOR[d] + 12 * Math.floor(degree / 7);
}

/** Những gì xảy ra trong một nốt móc kép của buổi nhạc. */
interface Plan {
  track: Track;
  section: Section;
  /** 0–15 trong ô nhịp. */
  s: number;
  /** Bậc của hợp âm. */
  chord: number;
  /** Cường độ mỗi tiếng trống, 0 là không đánh. */
  kick: number;
  snare: number;
  hat: number;
  openHat: boolean;
  shaker: number;
}

function plan(k: number): Plan {
  const bar = Math.floor(k / 16);
  const s = ((k % 16) + 16) % 16;
  const n = Math.floor(bar / TRACK_BARS);
  const b = bar - n * TRACK_BARS;
  const track = trackAt(n);
  const section = sectionOf(b);
  const chord = track.prog[Math.floor(b / 2) % track.prog.length];
  const hit = (p: string) => (p[s] === 'x' ? 1 : p[s] === 'o' ? 0.35 : 0);
  const out: Plan = { track, section, s, chord, kick: 0, snare: 0, hat: 0, openHat: false, shaker: 0 };
  const g = track.groove;
  const { part, bar: sb } = section;
  if (part === 'intro') {
    // Ban đầu chỉ có chũm chọe, rồi toàn bộ tiết tấu trống với âm bị nghẹt (bộ lọc trống mở dần).
    out.hat = s % 2 === 0 ? (s % 4 === 2 ? 0.8 : 0.5) : 0;
    if (sb >= 4) {
      out.kick = hit(g.kick);
      out.snare = hit(g.snare);
    }
  } else if (part === 'build') {
    // Trống trầm đánh đều mỗi phách dưới tiếng trống lẫy dồn nhanh dần sau mỗi vài ô nhịp, rồi im một phách.
    const last = sb === section.bars - 1 && s >= 12;
    if (!last) {
      if (sb < 6 && s % 4 === 0) out.kick = 0.8;
      const every = sb < 3 ? 4 : sb < 5 ? 2 : 1;
      if (s % every === 0) out.snare = 0.35 + 0.65 * ((sb * 16 + s) / (section.bars * 16));
      out.hat = s % 2 === 0 ? 0.4 : 0;
    }
  } else if (part === 'drop') {
    const fill = sb % 8 === 7;
    out.kick = fill && s >= 10 ? 0 : hit(g.kick);
    out.snare = fill && s >= 12 ? 0.55 + (s - 12) * 0.15 : hit(g.snare);
    out.hat = s % 2 === 0 ? (s % 4 === 2 ? 1 : 0.6) : 0;
    out.openHat = s === 14 && sb % 2 === 1;
    out.shaker = s % 2 === 1 ? 0.7 : 0.4;
  } else {
    // Đoạn lắng xuống: chỉ có âm nền và rải hợp âm, rồi tiết tấu chậm bằng nửa dần trở lại.
    if (sb >= 8) {
      out.kick = s === 0 ? 0.8 : 0;
      out.snare = s === 8 ? 0.8 : 0;
      out.hat = s % 4 === 2 ? 0.6 : 0;
    }
  }
  return out;
}

/** Dữ liệu điều khiển đèn: vị trí trong buổi nhạc và tiếng vừa vang lên. */
export interface DjFrame {
  /** Số phách từ khi buổi nhạc bắt đầu. */
  beats: number;
  /** Bằng 1 ở mỗi phách, giảm về 0 trước phách kế tiếp. */
  beat: number;
  /** Bằng 1 khi trống trầm hoặc trống lẫy vang lên, rồi giảm nhanh. */
  kick: number;
  snare: number;
  /** Mức độ sôi động: thấp ở đoạn lắng xuống, bằng 1 ở cao trào. */
  energy: number;
  part: Part;
  /** 0 → 1 trong đoạn dâng cao. */
  rise: number;
  /** Số giây từ khi cao trào bắt đầu (Infinity khi ngoài cao trào). */
  sinceDrop: number;
  /** Số thứ tự bản nhạc trong buổi nhạc và màu của nó (0–1 quanh vòng màu). */
  track: number;
  hue: number;
}

/** Vị trí trong buổi nhạc tại `at` (xem djTime) và tiếng vừa vang lên. */
export function djFrame(at: number): DjFrame {
  const k = Math.floor(at / STEP);
  const p = plan(k);
  const { part, bar, bars, second } = p.section;
  const beats = at / BEAT;
  const beat = (1 - (beats - Math.floor(beats))) ** 3;
  let kick = 0;
  let snare = 0;
  // Tiếng trống trầm và trống lẫy cuối cùng trong một phách, nhỏ dần từ lúc vang lên.
  for (let j = 0; j < 4 && !(kick && snare); j++) {
    const q = j ? plan(k - j) : p;
    const since = at - (k - j) * STEP;
    if (!kick && q.kick >= 0.5) kick = Math.exp(-since * 9);
    if (!snare && q.snare >= 0.5) snare = Math.exp(-since * 11);
  }
  const through = (bar + (k % 16) / 16) / bars;
  const energy = part === 'drop' ? 1 : part === 'build' ? 0.45 + 0.5 * through : part === 'intro' ? 0.3 + 0.2 * through : bar >= 8 ? 0.35 : 0.18;
  const n = Math.floor(Math.floor(k / 16) / TRACK_BARS);
  return {
    beats,
    beat,
    kick,
    snare,
    energy: second && part === 'drop' ? 1 : energy,
    part,
    rise: part === 'build' ? through : 0,
    sinceDrop: part === 'drop' ? (bar * 16 + (k % 16)) * STEP + (at - k * STEP) : Infinity,
    track: n,
    hue: p.track.hue,
  };
}

/** Thời gian lên lịch nốt nhạc trước (giây): đủ vượt qua một khung hình bận hoặc bộ hẹn giờ chạy trễ. */
const LOOKAHEAD = 1.1;
/** Mức âm lượng của buổi nhạc sau bộ nén. */
const LEVEL = 0.9;

export class DjPlayer {
  /** Thời gian đồng hồ âm thanh trừ thời gian buổi nhạc. */
  private offset = NaN;
  /** Nốt móc kép tiếp theo cần lên lịch. */
  private next = -1;
  private fade: GainNode;
  private master: DynamicsCompressorNode;
  private drums: BiquadFilterNode;
  private hats: AudioNode;
  /** Giảm âm trầm và âm nền mỗi khi trống trầm đánh để tiếng trống nổi bật. */
  private duck: GainNode;
  private reeseBus: AudioNode;
  private padBus: AudioNode;
  private arpBus: AudioNode;
  private reverb: AudioNode;
  private stopped = false;
  /** Số nốt đã lên lịch, để kiểm tra nhanh từ bảng điều khiển. */
  notes = 0;

  constructor(
    private ctx: AudioContext,
    out: AudioNode,
  ) {
    this.fade = ctx.createGain();
    this.fade.gain.setValueAtTime(0, ctx.currentTime);
    this.fade.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 1.2);
    this.fade.connect(out);
    this.master = ctx.createDynamicsCompressor();
    this.master.threshold.value = -16;
    this.master.knee.value = 8;
    this.master.ratio.value = 4;
    this.master.attack.value = 0.005;
    this.master.release.value = 0.12;
    this.master.connect(this.fade);

    const room = ctx.createConvolver();
    room.buffer = buffers(ctx).room;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    room.connect(wet).connect(this.master);
    this.reverb = room;

    this.drums = biquad(ctx, 'lowpass', 16000, 0.7);
    this.drums.connect(this.master);
    this.hats = biquad(ctx, 'highpass', 7000, 0.7);
    this.hats.connect(this.drums);

    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    // Âm trầm reese gằn qua một chút méo tiếng, để dải thấp cho âm siêu trầm.
    const drive = ctx.createWaveShaper();
    drive.curve = driveCurve(2.2);
    drive.oversample = '2x';
    const low = biquad(ctx, 'highpass', 90, 0.7);
    const reeseLevel = ctx.createGain();
    reeseLevel.gain.value = 0.55;
    drive.connect(low).connect(reeseLevel).connect(this.duck);
    this.reeseBus = drive;

    const padTone = biquad(ctx, 'lowpass', 1700, 0.5);
    padTone.connect(this.duck);
    padTone.connect(room);
    this.padBus = padTone;

    // Phần rải hợp âm có tiếng vọng trễ một nốt móc đơn chấm dôi.
    const arpTone = biquad(ctx, 'lowpass', 3200, 0.8);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = STEP * 3;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.38;
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.45;
    arpTone.connect(this.master);
    arpTone.connect(echo);
    echo.connect(feedback).connect(echo);
    echo.connect(echoLevel).connect(this.master);
    this.arpBus = arpTone;
  }

  /** Lên lịch phần sắp phát. `at` là thời gian đã trôi qua trong buổi nhạc hiện tại (xem djTime). */
  tick(at: number) {
    const ctx = this.ctx;
    // Đồng hồ của ngữ cảnh bị tạm dừng đứng yên: các nốt lên lịch trên đó sẽ phát cùng lúc.
    if (this.stopped || ctx.state !== 'running') return;
    const offset = ctx.currentTime - at;
    const drift = Math.abs(offset - this.offset);
    if (!(drift < 0.03)) {
      this.offset = offset;
      // Khi thời gian nhảy (ngữ cảnh tạm dừng, máy vừa thức, đồng hồ văn phòng vừa đến): tiếp tục từ hiện tại.
      if (!(drift < 0.5)) this.next = -1;
    }
    if (this.next < 0) this.next = Math.ceil(at / STEP);
    const until = at + LOOKAHEAD;
    for (; this.next * STEP < until; this.next++) {
      const t = this.next * STEP;
      if (t >= at - 0.02) this.play(this.next, Math.max(ctx.currentTime, t + this.offset));
    }
  }

  /** Giảm dần âm lượng rồi giải phóng mọi thứ. */
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.ctx.currentTime;
    this.fade.gain.cancelScheduledValues(now);
    this.fade.gain.setValueAtTime(this.fade.gain.value, now);
    this.fade.gain.linearRampToValueAtTime(0, now + 0.5);
    setTimeout(() => this.fade.disconnect(), 2500);
  }

  /** Còi hơi khi DJ (hoặc người ở bàn DJ) thổi hết sức: BAAP, bap bap, BAAAAAP. */
  horn(when = this.ctx.currentTime) {
    const ctx = this.ctx;
    const out = biquad(ctx, 'bandpass', 1300, 0.6);
    const g = ctx.createGain();
    g.gain.value = 0.9;
    out.connect(g).connect(this.master);
    g.connect(this.reverb);
    for (const [t, len] of [
      [0, 0.2],
      [0.26, 0.09],
      [0.4, 0.09],
      [0.55, 0.62],
    ]) {
      const env = ctx.createGain();
      const w = when + t;
      env.gain.setValueAtTime(0, w);
      env.gain.linearRampToValueAtTime(0.22, w + 0.015);
      env.gain.setValueAtTime(0.22, w + len - 0.03);
      env.gain.linearRampToValueAtTime(0, w + len);
      env.connect(out);
      for (const [f, det] of [
        [415, 0],
        [415, 14],
        [523, -8],
        [830, 6],
      ]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.detune.value = det;
        // Mỗi tiếng còi lướt lên đến cao độ của nốt.
        o.frequency.setValueAtTime(f * 0.9, w);
        o.frequency.exponentialRampToValueAtTime(f, w + 0.06);
        o.connect(env);
        o.start(w);
        o.stop(w + len + 0.02);
      }
    }
    this.notes++;
  }

  private play(k: number, when: number) {
    const p = plan(k);
    const { track, section, s, chord } = p;
    const { part, bar, second } = section;
    const len = (n: number) => n * STEP;

    // Trống và độ nghẹt của âm: bộ lọc ở đoạn mở đầu mở dần qua từng ô nhịp.
    if (s === 0) {
      const f = part === 'intro' ? 500 * 24 ** (bar / 15) : 16000;
      this.drums.frequency.setTargetAtTime(f, when, 0.2);
    }
    if (p.kick) this.kick(when, p.kick);
    if (p.snare) this.snare(when, p.snare);
    if (p.hat) this.hat(when, p.hat * (0.75 + 0.25 * hash(k, 3)), false);
    if (p.openHat) this.hat(when, 0.7, true);
    if (p.shaker) this.shaker(when, p.shaker);

    const padNotes = [0, 2, 4, 6].map((i) => scale(track.root + 24, chord + i));
    const twoBars = bar % 2 === 0 && s === 0;
    if (part === 'intro' || part === 'breakdown') {
      if (twoBars) this.pad(when, padNotes, len(32), part === 'breakdown' ? 1 : 0.8);
      // Âm siêu trầm xuất hiện từ giữa đoạn mở đầu.
      if (part === 'intro' && bar >= 8 && s === 0) this.sub(when, this.subNote(track, chord), len(16));
    } else if (part === 'build') {
      if (twoBars && bar < 6) this.pad(when, padNotes, len(32), 0.6);
      if (s === 0) this.riser(when, bar / section.bars, (bar + 1) / section.bars);
    } else if (part === 'drop') {
      if (bar === 0 && s === 0) {
        this.impact(when);
        if (!second && track.horn) this.horn(when + STEP * 2);
      }
      if (twoBars) this.pad(when, padNotes, len(32), 0.4);
      if (s === 0) this.sub(when, this.subNote(track, chord), len(16));
      const reese = scale(track.root + 12, chord);
      if (track.bass === 'reese') {
        // Tiếng gằn dài suốt ô nhịp, cứ cách một ô nhịp lại nhảy lên một quãng tám ở vài nốt móc kép cuối.
        if (s === 0) this.reese(when, reese, len(bar % 2 ? 10 : 16), track.wah);
        if (s === 10 && bar % 2) this.reese(when, reese + 12, len(6), track.wah.slice(5));
      } else {
        const hits: [number, number, number][] = [
          [0, 3, 0],
          [3, 2, 0],
          [6, 3, 12],
          [10, 2, 0],
          [12, 3, 7],
        ];
        for (const [at, n, up] of hits) if (at === s) this.reese(when, reese + up, len(n), 'hl');
      }
    }
    // Phần rải hợp âm: xuyên suốt đoạn lắng xuống sau khi đã vào nhịp, và trên cao trào lần hai.
    if ((part === 'breakdown' && bar >= 4) || (part === 'drop' && second)) {
      const i = track.arp[s];
      this.arp(when, scale(track.root + 48, chord + i * 2 - (i > 3 ? 7 : 0)), part === 'drop' ? 0.8 : 1);
    }
  }

  private subNote(track: Track, chord: number): number {
    const n = scale(track.root, chord);
    return n > track.root + 6 ? n - 12 : n;
  }

  // ---- Nhạc cụ ------------------------------------------------------------------------------

  private noiseAt(when: number, until: number): AudioBufferSourceNode {
    const n = this.ctx.createBufferSource();
    n.buffer = buffers(this.ctx).noise;
    n.start(when, Math.random() * 2);
    n.stop(until);
    return n;
  }

  private env(when: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    return g;
  }

  private kick(when: number, vel: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(190, when);
    o.frequency.exponentialRampToValueAtTime(55, when + 0.045);
    o.frequency.exponentialRampToValueAtTime(42, when + 0.25);
    o.connect(this.env(when, 0.95 * vel, 0.002, 0.34)).connect(this.drums);
    o.start(when);
    o.stop(when + 0.4);
    // Tiếng tách của dùi trống.
    this.noiseAt(when, when + 0.02).connect(biquad(ctx, 'highpass', 2500, 0.7)).connect(this.env(when, 0.25 * vel, 0.001, 0.012)).connect(this.drums);
    // Mọi âm khác giảm xuống để nhường chỗ.
    this.duck.gain.setValueAtTime(0.35, when);
    this.duck.gain.setTargetAtTime(1, when + 0.02, 0.07);
    this.notes++;
  }

  private snare(when: number, vel: number) {
    const ctx = this.ctx;
    const g = this.env(when, 0.55 * vel, 0.002, 0.17);
    this.noiseAt(when, when + 0.22).connect(biquad(ctx, 'highpass', 900, 0.7)).connect(biquad(ctx, 'peaking', 2400, 1)).connect(g);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(230, when);
    o.frequency.exponentialRampToValueAtTime(180, when + 0.06);
    o.connect(this.env(when, 0.4 * vel, 0.002, 0.1)).connect(g);
    o.start(when);
    o.stop(when + 0.14);
    g.connect(this.drums);
    if (vel > 0.5) g.connect(this.reverb);
    this.notes++;
  }

  private hat(when: number, vel: number, open: boolean) {
    this.noiseAt(when, when + (open ? 0.3 : 0.06))
      .connect(this.env(when, (open ? 0.12 : 0.16) * vel, 0.001, open ? 0.24 : 0.035))
      .connect(this.hats);
    this.notes++;
  }

  private shaker(when: number, vel: number) {
    this.noiseAt(when, when + 0.05)
      .connect(biquad(this.ctx, 'bandpass', 9000, 1.2))
      .connect(this.env(when, 0.07 * vel, 0.006, 0.03))
      .connect(this.drums);
  }

  /** Sóng sin trầm nằm dưới mọi âm khác, kéo dài cả ô nhịp. */
  private sub(when: number, midi: number, len: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.value = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.42, when + 0.02);
    g.gain.setValueAtTime(0.42, when + len - 0.04);
    g.gain.linearRampToValueAtTime(0, when + len);
    o.connect(g).connect(this.duck);
    o.start(when);
    o.stop(when + len + 0.02);
    this.notes++;
  }

  /** Sóng răng cưa lệch tông qua bộ lọc cộng hưởng đóng mở theo nốt móc đơn: âm trầm reese. */
  private reese(when: number, midi: number, len: number, wah: string) {
    const ctx = this.ctx;
    const lp = biquad(ctx, 'lowpass', 300, 6);
    const eighth = STEP * 2;
    for (let i = 0; i * eighth < len; i++) lp.frequency.setTargetAtTime(wah[i % wah.length] === 'h' ? 1600 : 260, when + i * eighth, eighth * 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.3, when + 0.01);
    g.gain.setValueAtTime(0.3, when + Math.max(0.02, len - 0.03));
    g.gain.linearRampToValueAtTime(0, when + len);
    lp.connect(g).connect(this.reeseBus);
    for (const det of [-17, 0, 17]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi);
      o.detune.value = det;
      o.connect(lp);
      o.start(when);
      o.stop(when + len + 0.02);
    }
    this.notes++;
  }

  /** Hợp âm chậm, rộng: mỗi nốt có hai sóng răng cưa lệch tông. */
  private pad(when: number, notes: number[], len: number, level: number) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.045 * level, when + 0.5);
    g.gain.setValueAtTime(0.045 * level, when + len);
    g.gain.linearRampToValueAtTime(0, when + len + 0.9);
    g.connect(this.padBus);
    for (const m of notes) {
      for (const det of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        o.connect(g);
        o.start(when);
        o.stop(when + len + 1);
      }
    }
    this.notes++;
  }

  private arp(when: number, midi: number, level: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = mtof(midi);
    o.connect(this.env(when, 0.05 * level, 0.003, 0.16)).connect(this.arpBus);
    o.start(when);
    o.stop(when + 0.2);
    this.notes++;
  }

  /** Một ô nhịp của tiếng nhiễu quét ở đoạn dâng cao, từ `from` đến `to` trong tiến trình đó. */
  private riser(when: number, from: number, to: number) {
    const ctx = this.ctx;
    const bp = biquad(ctx, 'bandpass', 300, 1.4);
    const f = (p: number) => 300 * 28 ** p;
    bp.frequency.setValueAtTime(f(from), when);
    bp.frequency.exponentialRampToValueAtTime(f(to), when + BAR);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.02 + 0.3 * from * from, when);
    g.gain.linearRampToValueAtTime(to >= 1 ? 0 : 0.02 + 0.3 * to * to, when + BAR);
    this.noiseAt(when, when + BAR + 0.01).connect(bp).connect(g).connect(this.master);
    g.connect(this.reverb);
  }

  /** Cao trào bắt đầu: một tiếng chũm chọe và một tiếng trầm vang. */
  private impact(when: number) {
    const ctx = this.ctx;
    const crash = this.env(when, 0.3, 0.004, 2);
    this.noiseAt(when, when + 2.2).connect(biquad(ctx, 'highpass', 4500, 0.6)).connect(crash).connect(this.master);
    crash.connect(this.reverb);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(95, when);
    o.frequency.exponentialRampToValueAtTime(30, when + 0.9);
    o.connect(this.env(when, 0.7, 0.005, 1.2)).connect(this.master);
    o.start(when);
    o.stop(when + 1.3);
  }
}

/** Đường cong cắt mềm tạo độ ráp cho âm trầm. */
function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return c;
}
