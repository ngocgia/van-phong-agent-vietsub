// Rổ bóng rổ trên mỗi tầng và quả bóng đi kèm. Văn phòng lưu người giữ bóng và cách bóng
// được ném lần cuối (xem server/court.ts); mỗi trang tự tính phần còn lại, cho bóng bay và nảy
// giống nhau từ cú ném đó (simulate bên dưới), để mọi người trên tầng thấy cùng một cú ném.

import { BALCONY, FLOOR, LOFT, WALL_HEIGHT } from './layout.js';

/**
 * Rổ trên tường phía tây, giữa cửa ra và bếp, hướng vào phòng (+x).
 * `face` là mặt trước bảng rổ, `rim` là tâm vành rổ (`r` tính đến tâm ống vành).
 */
const HOOP_Z = 10.1;
const HOOP_FACE = FLOOR.minX + 0.62;
export const HOOP = {
  z: HOOP_Z,
  face: HOOP_FACE,
  board: { width: 1.4, bottom: 2.88, top: 3.93, thick: 0.05 },
  rim: { x: HOOP_FACE + 0.4, y: 3.05, z: HOOP_Z, r: 0.25, tube: 0.018 },
  /** Độ dài lưới rủ dưới vành rổ và độ rộng đáy lưới. */
  net: { depth: 0.42, r: 0.15 },
  /** Vạch ném phạt, cách bảng rổ một khoảng như sau. */
  line: 4.6,
} as const;

export const BALL = {
  r: 0.12,
  /**
   * Nơi bóng chờ khi không ai giữ (và nơi bóng quay về): trên sàn cạnh rổ,
   * ở phía xa máy pha cà phê, để đi đến lấy bóng không khiến máy rót cà phê.
   */
  home: { x: HOOP.face + 0.7, z: HOOP.z - 0.8 },
  /** Tốc độ ném tối đa, tính bằng m/s. */
  maxSpeed: 16,
} as const;

/** Một cú ném: vị trí bóng rời tay, tốc độ, người ném và thời gian đã qua (ms) do văn phòng gửi. */
export interface BallShot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  by: string;
  elapsed: number;
}

/**
 * Bóng trên một tầng: trong tay ai đó (`holder`, id PeerInfo), hoặc tự do theo vị trí `shot` xác định
 * (đang bay, nảy hoặc đã nằm yên), hoặc không thuộc cả hai: chờ dưới rổ.
 */
export interface BallState {
  holder?: string;
  shot?: BallShot;
}

/** Kiểm tra cú ném từ trang có được văn phòng chuyển tiếp: từ một nơi trên tầng, không vượt tốc độ ném tối đa. */
export function throwOk(s: { x: number; y: number; z: number; vx: number; vy: number; vz: number }): boolean {
  const n = [s.x, s.y, s.z, s.vx, s.vy, s.vz];
  if (!n.every((v) => typeof v === 'number' && Number.isFinite(v))) return false;
  if (Math.hypot(s.vx, s.vy, s.vz) > BALL.maxSpeed + 1e-6) return false;
  return inBounds(s.x, s.y, s.z, 1);
}

/** Trong văn phòng (hoặc ngoài ban công), dưới trần, với sai số `slack` mét. */
function inBounds(x: number, y: number, z: number, slack = 0): boolean {
  if (y < -0.5 - slack || y > WALL_HEIGHT + slack) return false;
  const room = x > FLOOR.minX - slack && x < FLOOR.maxX + slack && z > FLOOR.minZ - slack && z < FLOOR.maxZ + slack;
  const balcony = x > BALCONY.minX - slack && x < BALCONY.maxX + slack && z > BALCONY.minZ - 1 - slack && z < BALCONY.maxZ + slack;
  return room || balcony;
}

// ---- Bóng bay --------------------------------------------------------------------------------------

/** Vật rắn làm bóng nảy: hộp từ `bottom` (0 nếu thiếu) đến `top`. Các khối va chạm của văn phòng có dạng này. */
export interface Solid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
  bottom?: number;
  /** Bảng rổ làm bóng nảy mạnh hơn và tạo cú ném bật bảng. */
  board?: boolean;
}

/** Vật bóng chạm trong một bước, dùng cho âm thanh và lưới. `speed` là độ mạnh, tính bằng m/s. */
export interface BallHit {
  kind: 'bounce' | 'rim' | 'board' | 'score';
  speed: number;
}

/** Bóng đang bay, được `simulate` cập nhật qua từng bước. */
export interface BallSim {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Số giây kể từ khi bóng rời tay. */
  t: number;
  /** Nằm yên: không còn gì làm bóng chuyển động. */
  still: boolean;
  /** Bóng rơi qua trần tầng dưới (hoặc ra khỏi tòa nhà): đưa về dưới rổ. */
  lost: boolean;
  /** Bóng vào rổ (tối đa một lần mỗi cú ném) và những gì đã chạm trên đường: vành rổ, bảng rổ. */
  scored: boolean;
  touched: { rim: boolean; board: boolean };
  /** Bóng đi lên qua vành từ bên dưới, không được tính khi rơi trở lại qua vành. */
  under: boolean;
}

/** Số bước chia trong một giây: mọi trang chia giống nhau để thấy bóng nảy giống nhau. */
export const STEP = 1 / 120;
const GRAVITY = 9.8;
/** Thời gian tối đa bóng được nảy trước khi cho nằm yên tại chỗ. */
const MAX_TIME = 25;
/** Tỷ lệ vận tốc hướng vào bề mặt mà bóng giữ lại khi nảy ngược ra. */
const BOUNCE = { floor: 0.7, rim: 0.55, board: 0.62, other: 0.58 } as const;

export function launch(s: { x: number; y: number; z: number; vx: number; vy: number; vz: number }): BallSim {
  return { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, t: 0, still: false, lost: false, scored: false, touched: { rim: false, board: false }, under: false };
}

/** Các vật rắn đủ gần tầng để bóng chạm tới; phần còn lại của tòa nhà (phố, các tầng khác) nằm ngoài tầm. */
export function nearSolids(all: readonly Solid[]): Solid[] {
  return all.filter((c) => c.maxX > FLOOR.minX - 2 && c.minX < FLOOR.maxX + 2 && c.maxZ > FLOOR.minZ - 2 && c.minZ < BALCONY.maxZ + 2 && c.top > -1 && (c.bottom ?? 0) < WALL_HEIGHT + 1);
}

/** Bảng rổ khi bóng chạm vào (các khối va chạm của văn phòng cũng có bảng để xử lý người đi vào). */
export function backboard(): Solid {
  const b = HOOP.board;
  return { minX: HOOP.face - b.thick, maxX: HOOP.face, minZ: HOOP.z - b.width / 2, maxZ: HOOP.z + b.width / 2, bottom: b.bottom, top: b.top, board: true };
}

/** Di chuyển bóng một STEP, cho nảy khỏi `solids` và vành rổ. Ghi va chạm vào `hits` nếu có. */
export function step(s: BallSim, solids: readonly Solid[], hits?: BallHit[]) {
  if (s.still || s.lost) return;
  const y0 = s.y;
  // Tính chính xác khi bóng rơi (không trễ một bước), để cú ném ở idealSpeed đến đúng vị trí.
  s.x += s.vx * STEP;
  s.y += s.vy * STEP - 0.5 * GRAVITY * STEP * STEP;
  s.z += s.vz * STEP;
  s.vy -= GRAVITY * STEP;
  s.t += STEP;

  // Bóng qua vành? Tâm bóng phải đi xuống qua độ cao vành và nằm trong vành.
  const rim = HOOP.rim;
  const off = Math.hypot(s.x - rim.x, s.z - rim.z);
  if (off < rim.r - 0.03) {
    if (y0 >= rim.y && s.y < rim.y && !s.under && !s.scored) {
      s.scored = true;
      hits?.push({ kind: 'score', speed: -s.vy });
      // Lưới giữ bóng lại rồi cho rơi xuống.
      s.vx *= 0.3;
      s.vz *= 0.3;
      s.vy *= 0.55;
    } else if (y0 < rim.y && s.y >= rim.y) s.under = true;
  }
  // Trong lưới, bóng được hướng xuống theo tâm lưới.
  if (s.scored && s.y < rim.y && s.y > rim.y - HOOP.net.depth && off < rim.r) {
    s.vx += (rim.x - s.x) * 30 * STEP;
    s.vz += (rim.z - s.z) * 30 * STEP;
  }

  hitRim(s, hits);
  let grounded = false;
  for (const c of solids) {
    const up = hitBox(s, c, hits);
    if (up) grounded = true;
  }
  if (grounded) {
    // Lăn trên sàn (hoặc bàn), bóng chậm dần rồi dừng.
    const k = Math.max(0, 1 - 1.8 * STEP);
    s.vx *= k;
    s.vz *= k;
    if (Math.hypot(s.vx, s.vz) < 0.06 && Math.abs(s.vy) < 0.3) {
      s.vx = s.vy = s.vz = 0;
      s.still = true;
    }
  }
  if (s.t > MAX_TIME) s.still = true;
  if (!inBounds(s.x, s.y, s.z, 0.5)) s.lost = true;
}

/** Cho bóng nảy khỏi vành: một ống uốn vòng quanh tâm vành rổ. */
function hitRim(s: BallSim, hits?: BallHit[]) {
  const rim = HOOP.rim;
  const dx0 = s.x - rim.x;
  const dz0 = s.z - rim.z;
  const h = Math.hypot(dx0, dz0);
  // Điểm gần nhất trên vành rổ.
  const kx = h > 1e-9 ? rim.x + (dx0 / h) * rim.r : rim.x + rim.r;
  const kz = h > 1e-9 ? rim.z + (dz0 / h) * rim.r : rim.z;
  const dx = s.x - kx;
  const dy = s.y - rim.y;
  const dz = s.z - kz;
  const d = Math.hypot(dx, dy, dz);
  const min = BALL.r + rim.tube;
  if (d >= min || d < 1e-9) return;
  const nx = dx / d;
  const ny = dy / d;
  const nz = dz / d;
  s.x += nx * (min - d);
  s.y += ny * (min - d);
  s.z += nz * (min - d);
  const speed = bounce(s, nx, ny, nz, BOUNCE.rim);
  if (speed > 0) {
    s.touched.rim = true;
    hits?.push({ kind: 'rim', speed });
  }
}

/** Cho bóng nảy khỏi hộp. Trả về true khi bóng nằm trên mặt hộp (hoặc lăn trên đó). */
function hitBox(s: BallSim, c: Solid, hits?: BallHit[]): boolean {
  const r = BALL.r;
  const minY = c.bottom ?? 0;
  if (s.x < c.minX - r || s.x > c.maxX + r || s.z < c.minZ - r || s.z > c.maxZ + r || s.y < minY - r || s.y > c.top + r) return false;
  const cx = Math.min(Math.max(s.x, c.minX), c.maxX);
  const cy = Math.min(Math.max(s.y, minY), c.top);
  const cz = Math.min(Math.max(s.z, c.minZ), c.maxZ);
  let nx = s.x - cx;
  let ny = s.y - cy;
  let nz = s.z - cz;
  const d2 = nx * nx + ny * ny + nz * nz;
  let depth: number;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    nx /= d;
    ny /= d;
    nz /= d;
    depth = r - d;
  } else {
    // Tâm bóng đã lọt vào trong: đẩy ra qua mặt gần nhất.
    const faces: [number, number, number, number][] = [
      [s.x - c.minX, -1, 0, 0],
      [c.maxX - s.x, 1, 0, 0],
      [s.y - minY, 0, -1, 0],
      [c.top - s.y, 0, 1, 0],
      [s.z - c.minZ, 0, 0, -1],
      [c.maxZ - s.z, 0, 0, 1],
    ];
    let best = faces[0];
    for (const f of faces) if (f[0] < best[0]) best = f;
    [, nx, ny, nz] = best;
    depth = best[0] + r;
  }
  s.x += nx * depth;
  s.y += ny * depth;
  s.z += nz * depth;
  const board = !!c.board;
  const speed = bounce(s, nx, ny, nz, board ? BOUNCE.board : ny > 0.7 ? BOUNCE.floor : BOUNCE.other);
  if (speed > 0.25) {
    if (board) s.touched.board = true;
    hits?.push({ kind: board ? 'board' : 'bounce', speed });
  }
  return ny > 0.7;
}

/** Đẩy bóng bật khỏi bề mặt có hướng (nx, ny, nz): trả về tốc độ bóng lao vào bề mặt. */
function bounce(s: BallSim, nx: number, ny: number, nz: number, keep: number): number {
  const vn = s.vx * nx + s.vy * ny + s.vz * nz;
  if (vn >= 0) return 0;
  // Nếu chỉ hơi hướng vào mặt (đang lăn hoặc sắp dừng), bóng không nảy mà nằm lại.
  const soft = -vn < 0.5;
  const e = soft ? 0 : keep;
  // Một chút ma sát dọc bề mặt khi bóng tiếp đất (bóng lăn tự chậm lại, xem step).
  const grip = soft ? 0 : 0.15;
  const tx = s.vx - vn * nx;
  const ty = s.vy - vn * ny;
  const tz = s.vz - vn * nz;
  s.vx = tx * (1 - grip) - e * vn * nx;
  s.vy = ty * (1 - grip) - e * vn * ny;
  s.vz = tz * (1 - grip) - e * vn * nz;
  return -vn;
}

/** Mô phỏng cú ném đến `seconds` giây sau khi rời tay (hoặc khi bóng nằm yên). */
export function simulate(s: BallSim, seconds: number, solids: readonly Solid[], hits?: BallHit[]) {
  while (s.t + STEP <= seconds && !s.still && !s.lost) step(s, solids, hits);
}

/**
 * Nơi không thể nhặt bóng đã nằm yên: quá cao (trên bảng trắng hoặc mái
 * gác lửng), trừ khi người chơi đang ở gác lửng. Bóng được đưa về dưới rổ, bóng thất lạc cũng vậy.
 */
export function outOfReach(s: { x: number; y: number; z: number }): boolean {
  const y = s.y - BALL.r;
  const inLoft = s.x > LOFT.minX && s.x < LOFT.maxX && s.z > LOFT.minZ && s.z < LOFT.maxZ;
  if (inLoft && y > LOFT.y - 0.1 && y < LOFT.y + 1.3) return false;
  return y > 2.3;
}

/** Thời gian từ khi bóng dừng ngoài tầm với (hoặc thất lạc) đến khi xuất hiện lại dưới rổ. */
export const RETURN_AFTER = 3;

// ---- Ném rổ ---------------------------------------------------------------------------------------

/**
 * Tốc độ cần ném từ `from`, chếch lên `pitch` radian so với phương ngang, để bóng rơi qua tâm
 * vành rổ: null nếu không có tốc độ nào đạt được ở góc đó (hoặc quá xa để ném).
 */
export function idealSpeed(from: { x: number; y: number; z: number }, pitch: number): number | null {
  const dx = Math.hypot(HOOP.rim.x - from.x, HOOP.rim.z - from.z);
  const dy = HOOP.rim.y - from.y;
  const c = Math.cos(pitch);
  const lift = dx * Math.tan(pitch) - dy;
  if (c <= 0 || lift <= 0) return null;
  const v = Math.sqrt((GRAVITY * dx * dx) / (2 * c * c * lift));
  return v <= BALL.maxSpeed ? v : null;
}

/**
 * Độ dốc cú ném khi nhìn lên `look` radian so với phương ngang: nhìn ngang cho góc ném 45°, còn nhìn
 * thẳng vào vành cho góc để bóng rơi vào rổ ở 45°, đủ dốc để vượt qua
 * mép trước vành rổ.
 */
export function throwPitch(look: number): number {
  return Math.min(1.4, Math.max(-0.3, Math.atan(1 + 2 * Math.tan(Math.min(1.2, Math.max(-1.2, look))))));
}

/** Nhìn từ `from` thẳng vào tâm vành rổ: góc ngẩng lên (radian). */
export function lookAtRim(from: { x: number; y: number; z: number }): number {
  return Math.atan2(HOOP.rim.y - from.y, Math.hypot(HOOP.rim.x - from.x, HOOP.rim.z - from.z));
}

/**
 * Cú ném vào rổ ở góc `pitch` từ `from`, hạ góc vừa đủ (không hơn) để
 * quỹ đạo nằm dưới trần văn phòng: ném xa với góc cao sẽ chạm trần.
 */
export function underCeiling(from: { x: number; y: number; z: number }, pitch: number): number {
  let p = pitch;
  while (p > 0.5) {
    const v = idealSpeed(from, p);
    if (v !== null && from.y + (v * Math.sin(p)) ** 2 / (2 * GRAVITY) <= WALL_HEIGHT - BALL.r - 0.3) return p;
    p -= 0.02;
  }
  return p;
}

/** Vị trí trên thanh lực để ném trúng (0 là ném bổng, 1 là mạnh tối đa) và toàn bộ độ rộng vùng lực chuẩn. */
export const SWEET = { at: 0.78, width: 0.08 } as const;
/**
 * Cú ném chậm hơn (hoặc nhanh hơn) mức lý tưởng bao nhiêu cho mỗi mét bóng được thả trước
 * (hoặc sau) vùng lực chuẩn. Qua vùng đó, bóng nhanh chóng bay quá rổ: thả hơi muộn thì bật bảng
 * vào rổ, còn ném mạnh tối đa (nơi thanh lực quay lại nên dễ căn) thì trượt.
 */
const SWEET_SLOPE = { short: 0.25, long: 0.8 } as const;
/** Thời gian thanh lực tăng lên rồi giảm xuống, lặp lại cho đến khi thả. */
export const WIND_UP = 1.05;

/** Vị trí thanh lực sau `held` giây giữ: lên đến 1, xuống lại 0, rồi lại lên… */
export function meter(held: number): number {
  const u = (held / WIND_UP) % 2;
  return u <= 1 ? u : 2 - u;
}

/** Cú ném vào rổ thả ở mức `power` trên thanh: tốc độ lý tưởng cho góc ném, điều chỉnh theo độ lệch khỏi vùng lực chuẩn. */
export function shotSpeed(ideal: number, power: number): number {
  const off = power - SWEET.at;
  return Math.min(BALL.maxSpeed, ideal * (1 + off * (off < 0 ? SWEET_SLOPE.short : SWEET_SLOPE.long)));
}

/** Cú ném không nhắm đích cụ thể: từ ném bổng nhẹ đến ném mạnh. */
export function tossSpeed(power: number): number {
  return 2.5 + power * 8.5;
}

/** Khoảng cách từ rổ (m, dọc sàn) để cú ném được ba điểm, bằng khoảng cách vạch ba điểm trên sân thật. */
export const THREE_POINT = 6.75;
