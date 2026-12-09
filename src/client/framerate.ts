// Phát hiện khi máy tính này không đủ sức chạy văn phòng 3D để đề xuất chế độ 2D (/lite).

export interface SlowFramesOptions {
  /** Khung hình có thời gian trung bình từ mức này trở lên (ms) được coi là chậm: 50 là dưới 20 khung hình mỗi giây. */
  slowMs: number;
  /** Khoảng thời gian các khung hình phải chậm như vậy (ms dựng hình) trước khi được tính. */
  spanMs: number;
  /** Không tính lúc đầu (ms kể từ khung hình đầu tiên), khi văn phòng đang tải và các shader đang biên dịch. */
  warmupMs: number;
  /** Khung hình lâu hơn mức này (ms) là khoảng gián đoạn, không phải khung hình chậm: tab bị ẩn, máy bị khựng. Khoảng theo dõi sẽ bắt đầu lại. */
  gapMs: number;
}

export const SLOW_FRAMES: SlowFramesOptions = { slowMs: 50, spanMs: 10_000, warmupMs: 8_000, gapMs: 1_000 };

/**
 * Theo dõi thời gian dựng khung hình. Sau khi văn phòng chạy ổn định, nếu thời gian trung bình từ `slowMs` trở lên
 * trong suốt khoảng `spanMs` thì báo một lần rằng 3D chạy quá chậm trên máy này.
 */
export class SlowFrames {
  private warmUntil: number | null = null;
  private start: number | null = null;
  private total = 0;
  private count = 0;
  private said = false;

  constructor(private opts: SlowFramesOptions = SLOW_FRAMES) {}

  /** Khung hình được dựng tại `now`, sau khung trước `dt` ms. Trả về true lần đầu các khung hình chậm suốt một khoảng theo dõi. */
  frame(now: number, dt: number): boolean {
    if (this.said) return false;
    this.warmUntil ??= now + this.opts.warmupMs;
    if (now < this.warmUntil) return false;
    if (dt >= this.opts.gapMs) {
      this.start = null;
      return false;
    }
    if (this.start === null) {
      this.start = now;
      this.total = 0;
      this.count = 0;
    }
    this.total += dt;
    this.count++;
    if (now - this.start < this.opts.spanMs) return false;
    const slow = this.total / this.count >= this.opts.slowMs;
    this.start = null;
    this.said = slow;
    return slow;
  }
}
