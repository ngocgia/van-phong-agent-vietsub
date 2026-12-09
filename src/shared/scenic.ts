import { ROAD } from './layout.js';

// Tuyến đường vòng ngắm cảnh: con đường quê nối hai đầu phố, vòng một quãng dài rồi
// trở lại. Ra khỏi thị trấn về phía đông, đường đi qua nông trại, rẽ nam vào rừng thông, rồi chạy về tây dọc
// chân núi (qua đường hầm dưới một nhánh núi), rẽ bắc men theo bờ biển qua
// bãi biển và trở lại thị trấn từ phía tây. Phố trước văn phòng là phần còn lại
// của tuyến vòng. Xe có thể chạy toàn tuyến (xem paved trong shared/garage.ts); world/scenic/ vẽ đường và
// mọi thứ dọc đường. Tất cả được bố trí ở đây bằng số để văn phòng và các kiểm thử dùng cùng dữ liệu.

/** Nơi phố kết thúc và tuyến vòng bắt đầu, ở cả hai đầu (x). */
export const STREET_END = 110;
/** Tim đường phố, nơi tuyến vòng xuất phát và quay về. */
export const STREET_Z = (ROAD.minZ + ROAD.maxZ) / 2;
/** Phần nhựa đường mỗi bên tim tuyến vòng (rộng bằng đường phố). */
export const LOOP_HALF = (ROAD.maxZ - ROAD.minZ) / 2;
/** Khoảng cách tối đa xe có thể đi lệch tim đường: lấn một chút lên lề sỏi. */
export const LOOP_PAVED = LOOP_HALF + 0.7;

/** Các đoạn tuyến vòng theo thứ tự lái xe (rời thị trấn về đông, đi vòng, trở lại từ tây). */
export type Place = 'farm' | 'forest' | 'mountains' | 'tunnel' | 'beach' | 'coast' | 'town';

export const PLACES: Record<Place, { name: string; icon: string }> = {
  farm: { name: 'Nông trại Meadowbrook', icon: '🌾' },
  forest: { name: 'Rừng thông thì thầm', icon: '🌲' },
  mountains: { name: 'Đèo Đỉnh Núi', icon: '🏔️' },
  tunnel: { name: 'Đường hầm Đá Hoa Cương', icon: '🚇' },
  beach: { name: 'Bãi biển Hoàng Hôn', icon: '🏖️' },
  coast: { name: 'Mũi Hải Đăng', icon: '🗼' },
  town: { name: 'Trung tâm thị trấn', icon: '🏙️' },
};

/**
 * Tim đường là các nút mà một đường cong trơn đi qua: toàn tuyến vòng, theo chiều kim đồng hồ khi nhìn từ trên
 * (đi về đông dọc phố, rồi nam, tây và trở lại hướng bắc). `place` đánh dấu nơi mỗi đoạn bắt đầu.
 * Các nút hai bên mỗi đầu phố thẳng hàng với phố, nên tuyến vòng rời phố và
 * trở lại phố theo đường thẳng; bốn nút quanh đường hầm cũng vậy.
 */
const KNOTS: { x: number; z: number; place?: Place }[] = [
  { x: -40, z: STREET_Z },
  { x: 0, z: STREET_Z },
  { x: 40, z: STREET_Z },
  { x: 80, z: STREET_Z },
  { x: STREET_END, z: STREET_Z, place: 'farm' },
  { x: 142, z: STREET_Z },
  { x: 172, z: 40 },
  { x: 190, z: 66 },
  { x: 200, z: 96, place: 'forest' },
  { x: 194, z: 128 },
  { x: 204, z: 160 },
  { x: 196, z: 192 },
  { x: 206, z: 222 },
  { x: 199, z: 252 },
  { x: 191, z: 280 },
  { x: 196, z: 306, place: 'mountains' },
  { x: 184, z: 334 },
  { x: 160, z: 352 },
  { x: 130, z: 360 },
  { x: 100, z: 354 },
  { x: 70, z: 366 },
  { x: 44, z: 372 },
  { x: 10, z: 372, place: 'tunnel' },
  { x: -50, z: 372, place: 'mountains' },
  { x: -84, z: 372 },
  { x: -114, z: 364 },
  { x: -144, z: 368 },
  { x: -172, z: 358 },
  { x: -196, z: 340, place: 'beach' },
  { x: -212, z: 314 },
  { x: -220, z: 284 },
  { x: -214, z: 254 },
  { x: -222, z: 224 },
  { x: -216, z: 194 },
  { x: -223, z: 164 },
  { x: -216, z: 134 },
  { x: -208, z: 104, place: 'coast' },
  { x: -196, z: 76 },
  { x: -180, z: 52 },
  { x: -162, z: 36 },
  { x: -142, z: STREET_Z },
  { x: -STREET_END, z: STREET_Z, place: 'town' },
  { x: -80, z: STREET_Z },
];

/** Đường hầm: thẳng theo đường (x) từ `x0` về tây đến `x1`, tại `z`. */
export const TUNNEL = { x0: 10, x1: -50, z: 372, width: 10, wall: 4.4 } as const;

export interface RoadPoint {
  x: number;
  z: number;
  /** Số mét dọc tuyến vòng tính từ nơi rời đầu đông của phố. */
  d: number;
  /** Hướng tuyến vòng tiếp tục từ đây (vectơ đơn vị). */
  tx: number;
  tz: number;
  place: Place;
}

/** Điểm ở tỷ lệ `t` (0–1) từ p1 đến p2 trên đường cong Catmull–Rom hướng tâm qua p0..p3. */
function catmull(p0: { x: number; z: number }, p1: { x: number; z: number }, p2: { x: number; z: number }, p3: { x: number; z: number }, t: number) {
  const knot = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)) || 1e-6;
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const lerp = (a: { x: number; z: number }, b: { x: number; z: number }, ta: number, tb: number) => {
    const k = (u - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/** Khoảng cách giữa các điểm của tuyến vòng (m). */
const SPACING = 2;

/**
 * Tuyến vòng từ đầu đông đến đầu tây của phố (đoạn phố ở giữa thuộc thị trấn), với một
 * điểm cách nhau vài mét.
 */
export const LOOP: RoadPoint[] = (() => {
  const n = KNOTS.length;
  const start = KNOTS.findIndex((k) => k.x === STREET_END && k.z === STREET_Z);
  const end = KNOTS.findIndex((k) => k.x === -STREET_END && k.z === STREET_Z);
  // Lấy mẫu dày trên từng đoạn giữa các nút, từ đầu đông vòng đến đầu tây.
  const fine: { x: number; z: number; place: Place }[] = [];
  let place: Place = 'farm';
  for (let i = start; i !== end; i = (i + 1) % n) {
    place = KNOTS[i].place ?? place;
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((o) => KNOTS[(i + o + n) % n]);
    for (let s = 0; s < 40; s++) fine.push({ ...catmull(p0, p1, p2, p3, s / 40), place });
  }
  fine.push({ x: KNOTS[end].x, z: KNOTS[end].z, place: 'town' });
  // Sau đó lấy mẫu đều theo khoảng cách dọc đường.
  const out: RoadPoint[] = [];
  let d = 0;
  let next = 0;
  for (let i = 0; i < fine.length - 1; i++) {
    const a = fine[i];
    const b = fine[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    while (next <= d + len) {
      const k = (next - d) / len;
      out.push({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, d: next, tx: 0, tz: 0, place: a.place });
      next += SPACING;
    }
    d += len;
  }
  const last = fine[fine.length - 1];
  out.push({ x: last.x, z: last.z, d, tx: 0, tz: 0, place: 'town' });
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 1)];
    const b = out[Math.min(out.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.tx = (b.x - a.x) / len;
    p.tz = (b.z - a.z) / len;
  });
  return out;
})();

/** Chiều dài tuyến vòng từ đầu phố này vòng đến đầu kia (m). */
export const LOOP_LENGTH = LOOP[LOOP.length - 1].d;

/**
 * Tuyến vòng và vài mét phố trước mỗi đầu, dùng làm mốc đo (xem
 * nearLoop): lề đường kéo dài đến đó để xe bám mép không mắc vào góc
 * mặt đường phố hẹp hơn tại chỗ hai đường gặp nhau.
 */
const OVERLAP = 8;
const PATH: RoadPoint[] = [
  { x: STREET_END - OVERLAP, z: STREET_Z, d: -OVERLAP, tx: 1, tz: 0, place: 'farm' },
  ...LOOP,
  { x: -STREET_END + OVERLAP, z: STREET_Z, d: LOOP_LENGTH + OVERLAP, tx: 1, tz: 0, place: 'town' },
];

/** Các đoạn tuyến vòng (PATH[i] đến PATH[i + 1]) được xếp vào ô bản đồ để tra cứu nhanh. */
const CELL = 16;
const cells = new Map<string, number[]>();
for (let i = 0; i < PATH.length - 1; i++) {
  const a = PATH[i];
  const b = PATH[i + 1];
  const pad = LOOP_PAVED + 30;
  for (let cx = Math.floor((Math.min(a.x, b.x) - pad) / CELL); cx <= Math.floor((Math.max(a.x, b.x) + pad) / CELL); cx++) {
    for (let cz = Math.floor((Math.min(a.z, b.z) - pad) / CELL); cz <= Math.floor((Math.max(a.z, b.z) + pad) / CELL); cz++) {
      const k = `${cx},${cz}`;
      let list = cells.get(k);
      if (!list) cells.set(k, (list = []));
      list.push(i);
    }
  }
}

/** Điểm trên tim tuyến vòng gần một vị trí nhất: khoảng cách lệch, phía nào (+ là bên trái theo chiều đi vòng) và hướng đường tại đó. */
export interface OnLoop {
  /** Khoảng cách đến tim tuyến vòng (m). */
  off: number;
  /** Phía nào: +1 bên trái theo chiều đi vòng (phía ngoài tuyến vòng), -1 bên phải. */
  side: number;
  /** Quãng đường đã đi quanh tuyến vòng (xem RoadPoint.d). */
  d: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  place: Place;
}

/** Vị trí (x, z) so với tuyến vòng nếu cách đường khoảng 30 m trở xuống (ngoài ra trả về null). */
export function nearLoop(x: number, z: number): OnLoop | null {
  const list = cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (!list) return null;
  let best: OnLoop | null = null;
  let bestSq = Infinity;
  for (const i of list) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const k = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / len2));
    const px = a.x + ex * k;
    const pz = a.z + ez * k;
    const sq = (x - px) ** 2 + (z - pz) ** 2;
    if (sq >= bestSq) continue;
    bestSq = sq;
    const len = Math.sqrt(len2);
    const tx = ex / len;
    const tz = ez / len;
    // Bên trái theo chiều đi vòng, với +z hướng về bạn: dấu của tích có hướng.
    const side = tx * (z - pz) - tz * (x - px) > 0 ? -1 : 1;
    best = { off: Math.sqrt(sq), side, d: a.d + (b.d - a.d) * k, x: px, z: pz, tx, tz, place: a.place };
  }
  return best;
}

/** Kiểm tra (x, z) có nằm trên tuyến vòng hay không (gồm cả lề đường). */
export function onLoop(x: number, z: number): boolean {
  const at = nearLoop(x, z);
  return !!at && at.off <= LOOP_PAVED;
}

/** Đoạn tuyến vòng gần (x, z), hoặc thị trấn nếu gần phố; null ở các nơi khác. */
export function placeAt(x: number, z: number): Place | null {
  const at = nearLoop(x, z);
  if (at && at.off < 25) return at.place;
  if (Math.abs(x) <= STREET_END && Math.abs(z - STREET_Z) < 25) return 'town';
  return null;
}

// ---- Cảnh vật dọc đường ---------------------------------------------------------------------------

/** Dãy núi phía nam: [x, z, bán kính chân núi, chiều cao]. Núi xa chỉ nhô lên sau núi gần. */
export const MOUNTAINS: [number, number, number, number][] = [
  [-270, 420, 75, 110],
  [-180, 455, 80, 140],
  [-90, 465, 75, 125],
  [5, 480, 90, 170],
  [100, 455, 72, 128],
  [200, 440, 75, 115],
  [290, 360, 62, 95],
  [-130, 590, 110, 200],
  [120, 600, 120, 215],
  [-340, 540, 95, 150],
  [340, 500, 100, 160],
  [0, 690, 130, 240],
];

/** Đồi xanh giữa đường và núi: [x, z, bán kính, chiều cao]. */
export const FOOTHILLS: [number, number, number, number][] = [
  [60, 412, 30, 30],
  [-130, 406, 26, 26],
  [176, 398, 28, 34],
  [-232, 382, 22, 22],
  [276, 262, 30, 30],
];

/** Nhánh núi có đường hầm xuyên qua: độ rộng mỗi bên đường (z) và độ cao sống núi. */
export const RIDGE = { north: 30, south: 40, height: 26 } as const;

/** Hồ bên trong tuyến vòng, dưới chân núi: tâm và hai nửa chiều rộng. */
export const LAKE = { x: 60, z: 306, rx: 38, rz: 17 } as const;

/** Suối xuyên rừng thông, có cầu đường bộ bắc qua: [x, z] dọc tim suối, từ tây sang đông. */
export const CREEK: [number, number][] = [
  [120, 176],
  [150, 186],
  [176, 180],
  [204, 194],
  [232, 188],
  [262, 202],
  [292, 196],
];

/** Nông trại bên đường ra khỏi thị trấn về phía đông: nhà kho, tháp chứa ngũ cốc, cối xay gió và đồng ruộng. */
export const FARM = {
  barn: { x: 96, z: 58, rotY: -0.25 },
  silo: { x: 110, z: 50 },
  windmill: { x: 128, z: -6 },
  fields: [
    { minX: 58, maxX: 132, minZ: 70, maxZ: 104 },
    { minX: 62, maxX: 150, minZ: -40, maxZ: 14 },
  ],
  /** Đồng có hàng rào nuôi bò, cạnh nhà kho. */
  pasture: { minX: 48, maxX: 86, minZ: 38, maxZ: 62 },
} as const;

/**
 * Mép biển phía tây bãi biển: x tại `z`. Vài vịnh thoai thoải, cách xa đường (đường
 * nằm về phía đông của x ≈ -228 dọc bờ biển).
 */
export function shoreX(z: number): number {
  return -254 + 5 * Math.sin(z / 37) + 3 * Math.sin(z / 13 + 1);
}

/** Hải đăng trên mũi đá nhô ra biển và cầu tàu ngoài bãi biển. */
export const LIGHTHOUSE = { x: -274, z: 18 } as const;
export const PIER = { z: 236, length: 44, width: 4 } as const;

/** Các điểm kiểm tra quanh tuyến vòng để tính giờ một vòng: xe phải qua từng điểm (xem LapTimer). */
export const CHECKPOINTS = [0.15, 0.4, 0.65, 0.9].map((k) => k * LOOP_LENGTH);
