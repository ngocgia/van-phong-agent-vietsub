import * as THREE from 'three';

// Cách nhân vật chuyển động theo thời gian: vươn tay, biểu cảm, rít thuốc, đồ vật bật hiện.

/** Thời gian vươn tay ra sử dụng một vật, tính bằng giây. */
export const REACH_TIME = 0.42;

/** 0 → 1 → 0 trong một lần vươn tay (p = 0..1): đưa nhanh ra, giữ một nhịp khi duỗi hết, rồi nhẹ nhàng thu về. */
export function reachCurve(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.28) return 1 - (1 - p / 0.28) ** 3;
  if (p < 0.5) return 1;
  const u = (p - 0.5) / 0.5;
  return 1 - u * u * (3 - 2 * u);
}

/** 0 → 1 → 0 trong một biểu cảm ở giây thứ `t`: tăng nhanh nhưng mượt, rồi giảm chậm hơn một chút khi kết thúc. */
export function emoteEnvelope(t: number, seconds: number): number {
  const k = THREE.MathUtils.clamp(Math.min(t / 0.18, (seconds - t) / 0.3), 0, 1);
  return k * k * (3 - 2 * k);
}

/** Vượt quá 1 một chút trên đường tăng (p = 0..1), dành cho những vật bật hiện. */
export function popCurve(p: number): number {
  const u = Math.min(1, p) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
}

/** Khi nghỉ hút thuốc, cứ sau từng này giây lại rít một hơi. */
export const SMOKE_CYCLE = 6;
/** Thời điểm thở khói ra trong một chu kỳ hút thuốc. */
export const EXHALE_AT = 2.5;

/** Mức độ đưa tay cầm thuốc lên miệng (0..1), ở giây thứ `c` trong một chu kỳ hút thuốc. */
export function dragCurve(c: number): number {
  const ease = (x: number) => x * x * (3 - 2 * x);
  if (c < 0.7) return ease(c / 0.7);
  if (c < 1.7) return 1;
  if (c < 2.3) return 1 - ease((c - 1.7) / 0.6);
  return 0;
}

export const ease = (x: number) => x * x * (3 - 2 * x);
/** 0 → 1 với một chút vượt mức, dành cho đạo cụ bật hiện. */
export const popIn = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
