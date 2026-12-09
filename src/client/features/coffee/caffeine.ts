/**
 * Cà phê từ máy pha trong bếp: đi nhanh hơn và nhảy cao hơn trong một phút. Tiếp tục uống
 * trước khi cốc trước hết tác dụng sẽ khiến bạn bị run trong vài giây.
 * Thời gian tính bằng giây, theo đồng hồ mà bên gọi truyền vào qua `now`.
 */

/** Thời gian tác dụng của một cốc. */
export const BUZZ_SECONDS = 60;
/** Tốc độ đi và chạy khi cà phê còn tác dụng, tính theo hệ số so với bình thường. */
const SPEED = 1.4;
/** Tốc độ nhảy khi cà phê còn tác dụng: nhảy cao hơn khoảng 45%. */
const JUMP = 1.2;
/** Hiệu ứng tăng sức giảm dần trong vài giây cuối thay vì dừng đột ngột. */
const FADE_SECONDS = 4;
/** Số cốc uống liên tiếp gây run. */
const JITTERY_CUP = 3;
const JITTER_SECONDS = 4;

export class Caffeine {
  /** Thời điểm tác dụng cà phê hiện tại kết thúc. */
  private until = 0;
  private jitterUntil = 0;
  /** Số cốc uống liên tiếp, mỗi cốc được uống trước khi cốc trước hết tác dụng. */
  cups = 0;

  /** Uống một cốc, kéo dài tác dụng cà phê trở lại trọn một phút. Trả về liệu có gây run hay không. */
  drink(now: number): boolean {
    this.cups = this.buzzed(now) ? this.cups + 1 : 1;
    this.until = now + BUZZ_SECONDS;
    if (this.cups < JITTERY_CUP) return false;
    this.jitterUntil = now + JITTER_SECONDS;
    return true;
  }

  buzzed(now: number): boolean {
    return now < this.until;
  }

  /** Số giây tác dụng cà phê còn lại. */
  left(now: number): number {
    return Math.max(0, this.until - now);
  }

  /** Tốc độ đi và chạy, tính theo hệ số so với bình thường. */
  speed(now: number): number {
    return 1 + (SPEED - 1) * this.strength(now);
  }

  /** Tốc độ nhảy, tính theo hệ số so với bình thường. */
  jump(now: number): number {
    return 1 + (JUMP - 1) * this.strength(now);
  }

  /** Từ 0 (ổn định) đến 1 (run), giảm dần trong giây cuối. */
  jitter(now: number): number {
    return Math.min(1, Math.max(0, this.jitterUntil - now));
  }

  private strength(now: number): number {
    return Math.min(1, this.left(now) / FADE_SECONDS);
  }
}
