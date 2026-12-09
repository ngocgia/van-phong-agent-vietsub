/**
 * Đồ uống từ quầy bar sân thượng: mỗi ly ngấm sau vài giây, rồi tan dần trong khoảng
 * một phút. Tác dụng cộng dồn, càng uống nhiều thì cảnh vật càng chao đảo, thành ảnh kép và nhòe
 * (drunk.ts) và bạn càng loạng choạng (xem sway trong player/effects.ts). Nước giúp tỉnh đôi chút.
 * Thời gian tính bằng giây, theo đồng hồ mà bên gọi truyền vào qua `now`.
 */
import { BOOZE_LIMIT, type Drink } from '../../../shared/rooftop';

/** Đồ uống bắt đầu ngấm trong khoảng thời gian này. */
const KICK_IN = 4;
/** Và tan đi từng này mỗi giây: bia (0.28) trong khoảng nửa phút, một ly rượu nhỏ (0.6) trong một phút. */
const SOBER_RATE = 1 / 95;
/** Bạn cầm ly và nhấp từng ngụm trong khoảng thời gian này sau khi rót. */
const GLASS_SECONDS = 45;

/** Cảm giác từ tỉnh táo (0) trở lên: ngà ngà, say, say bí tỉ. */
export type Stage = 0 | 1 | 2 | 3;
const STAGES = [0.2, 0.65, 1.15];

export class Booze {
  /** Độ say đã ngấm tính đến `at`. */
  private level = 0;
  private at = 0;
  /** Đã uống nhưng chưa cảm nhận được: ngấm dần trong KICK_IN giây. */
  private coming = 0;
  private glass: Drink | null = null;
  private glassUntil = 0;

  /** Uống một ly: bắt đầu ngấm, và bạn cầm ly một lúc. */
  drink(d: Drink, now: number) {
    this.settle(now);
    if (d.strength < 0) this.level = Math.max(0, this.level + d.strength);
    else this.coming += d.strength;
    this.glass = d;
    this.glassUntil = now + GLASS_SECONDS;
  }

  /** Đã uống đủ: người pha chế rót nước cho bạn thay thế. Tính cả phần chưa ngấm. */
  cutOff(now: number): boolean {
    this.settle(now);
    return this.level + this.coming >= BOOZE_LIMIT;
  }

  /** Độ say hiện tại: 0 là tỉnh, khoảng 0.3 là ngà ngà, 1 là say hẳn, tối đa BOOZE_LIMIT. */
  amount(now: number): number {
    this.settle(now);
    return this.level;
  }

  stage(now: number): Stage {
    const a = this.amount(now);
    return a >= STAGES[2] ? 3 : a >= STAGES[1] ? 2 : a >= STAGES[0] ? 1 : 0;
  }

  /** Ly trong tay bạn, nếu bạn vẫn đang cầm. */
  holding(now: number): Drink | null {
    if (this.glass && now > this.glassUntil) this.glass = null;
    return this.glass;
  }

  /** Đặt ly xuống (khi rời sân thượng: đồ uống phải để lại quầy bar). */
  putDown() {
    this.glass = null;
  }

  private settle(now: number) {
    const dt = Math.max(0, now - this.at);
    this.at = now;
    if (!dt) return;
    const soak = this.coming * (1 - Math.exp((-dt * 3) / KICK_IN));
    this.coming = this.coming - soak < 0.001 ? 0 : this.coming - soak;
    this.level = Math.max(0, this.level + soak - SOBER_RATE * dt);
  }
}
