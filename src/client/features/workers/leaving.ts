import * as THREE from 'three';
import { BALCONY, PARACHUTE } from '../../../shared/layout';
import { walkOff, type Pt } from '../../../shared/nav';
import type { Worker } from '../../world/character';
import type { Laptop } from './laptop';
import type { DeskView } from '../../world/types';
import type { Ways } from '../../world/world';
import { mesh, toonUnique } from '../../world/toon';

/** Tốc độ đi ra, tính bằng m/s: không còn gì phải vội. */
const PACE = 2.3;
/** Số giây ngồi tại bàn để xếp đồ vào hộp và đóng máy tính xách tay. */
const PACK = 0.9;
/** Số giây nhảy xuống khỏi ghế (hoặc ghế lười). */
const HOP = 0.55;
/** Chân nhân viên cao hơn gốc tọa độ một khoảng này, nên khi đứng trên vật gì, gốc tọa độ nằm dưới mặt vật đúng khoảng đó. */
const FEET = 0.07;
/** Số giây thu nhỏ rồi biến mất sau khi đi dọc vỉa hè. */
const GONE = 0.6;
/** Số giây để máy tính xách tay đã đóng thu nhỏ rồi biến mất. */
const LAPTOP_GONE = 0.3;

const FAREWELLS = ['😢 chào tạm biệt mọi người', '🥲 đã vui lắm', '📦 thôi vậy', '😞 đang dọn bàn của mình', '🥺 nhưng PR của tôi…', '😶 bảo vệ đang đưa tôi ra ngoài'];

// Rời tầng không có cửa ra bằng cách nhảy dù từ ban công.
/** Số giây leo lên lan can rồi đứng chênh vênh trên đó. */
const CLIMB = 0.6;
const TEETER = 0.8;
/** Số giây rơi trước khi dù mở và vận tốc bật nhảy (m/s, hướng ra ngoài và lên trên). */
const FREEFALL = 0.7;
const LEAP = { out: 2.6, up: 2.4 };
const GRAVITY = 9.8;
/** Tốc độ hạ xuống khi treo dưới dù (m/s): nhanh khi còn ở cao, nhẹ nhàng lúc gần đất. */
const SINK = { min: 2.2, max: 9, per: 4 };
/** Tốc độ xoay vòng xuống điểm tiếp đất (rad/s). */
const TURN = 1.2;
/** Số giây để dù bung mở và xẹp xuống đất sau khi tiếp đất. */
const POP = 0.45;
const CRUMPLE = 1.3;
const JUMPS = ['🪂 nhảy nào!', '🪂 hẹn gặp lại!', '🪂 ú òa!', '🪂 tạm biệt nhé!', '🪂 tôi nghỉ việc đây!'];
const CANOPIES = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#ff8a5b'];

/** Cũng nhìn thấy từ bên dưới, nên cần hiển thị cả hai mặt vải. */
const fabric = new Map<string, THREE.MeshToonMaterial>();
function cloth(color: string): THREE.MeshToonMaterial {
  let m = fabric.get(color);
  if (!m) {
    m = toonUnique(color);
    m.side = THREE.DoubleSide;
    fabric.set(color, m);
  }
  return m;
}
const CORD = new THREE.LineBasicMaterial({ color: '#2b2d42' });

/**
 * Dù treo trên vai nhân viên: các múi vải sọc tạo thành vòm trên đầu, cùng các
 * dây nối xuống vai. Gốc tọa độ ở chỗ đeo dù, nên dù bung mở (và xẹp lại) từ đó.
 */
function parachute(color: string): { group: THREE.Group; dome: THREE.Group } {
  const group = new THREE.Group();
  group.position.y = 0.88;
  const dome = new THREE.Group();
  const R = 1.35;
  const rim = 1.15;
  const gores = 10;
  for (let i = 0; i < gores; i++) {
    const geo = new THREE.SphereGeometry(R, 3, 5, (i / gores) * Math.PI * 2, (Math.PI * 2) / gores, 0, rim);
    dome.add(mesh(geo, cloth(i % 2 ? '#fffaf3' : color), 0, 0, 0, false));
  }
  dome.scale.y = 0.62;
  dome.position.y = 1.25;
  group.add(dome);
  // Một dây từ mỗi đường may ở mép dù nối xuống vai.
  const ends: number[] = [];
  const rimY = 1.25 + R * Math.cos(rim) * 0.62;
  for (let i = 0; i < gores; i++) {
    const a = (i / gores) * Math.PI * 2;
    const x = Math.sin(a) * R * Math.sin(rim);
    const z = Math.cos(a) * R * Math.sin(rim);
    ends.push(x, rimY, z, x < 0 ? -0.24 : 0.24, 0, 0.02);
  }
  const cords = new THREE.BufferGeometry();
  cords.setAttribute('position', new THREE.Float32BufferAttribute(ends, 3));
  group.add(new THREE.LineSegments(cords, CORD));
  return { group, dome };
}

/** Cách xuống khỏi tầng không có cửa ra và tiến độ hiện tại. */
interface Chute {
  /** Đi tới lan can, leo lên, nhảy qua, treo dưới dù mở, tiếp đất rồi rời đi. */
  phase: 'walk' | 'climb' | 'teeter' | 'fall' | 'glide' | 'down' | 'off';
  /** Số giây đã trôi qua trong giai đoạn. */
  t: number;
  color: string;
  /** Sau khi dù đã mở. */
  canopy: { group: THREE.Group; dome: THREE.Group } | null;
  from: THREE.Vector3;
  vel: THREE.Vector3;
  /** Điểm tiếp đất (độ cao gốc tọa độ tại đó), góc xoay hiện tại quanh điểm đó, bán kính lượn và độ cao ban đầu. */
  land: THREE.Vector3;
  angle: number;
  radius: number;
  height: number;
}

interface Leaver {
  model: Worker;
  deskId: string;
  way: Pt[];
  /** Điểm trên `way` đang đi tới; bằng 0 cho tới khi nhảy xuống. */
  next: number;
  /** Số giây kể từ khi được cho về. */
  t: number;
  /** Vị trí đã ngồi. */
  seat: THREE.Vector3;
  /** Hướng đang đi (góc xoay quanh y; 0 là +z). */
  heading: number;
  /** Số giây tới bước chân tiếp theo. */
  stepIn: number;
  /** Ghế ở bàn vừa rời khỏi, còn quay theo đà (null nếu là ghế lười hoặc đã có người mới ngồi). */
  chair: THREE.Object3D | null;
  spin: number;
  scale: number;
  /** 0 → 1 khi thu nhỏ rồi biến mất ở cuối. */
  gone: number;
  /** Rời tầng không có cửa ra: nhảy dù qua lan can ban công. */
  chute: Chute | null;
}

interface Closing {
  laptop: Laptop;
  deskId: string;
  /** 0 → 1 khi thu nhỏ rồi biến mất sau khi đóng nắp. */
  gone: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

/**
 * Các nhân viên được cho về. Mỗi người xếp đồ vào hộp bìa trong lúc máy tính xách tay
 * đóng lại, nhảy xuống khỏi ghế rồi mang hộp ra khỏi tòa nhà (xem wayHome): qua
 * cửa ra, xuống bậc thềm rồi đi dọc vỉa hè và biến mất. Chỉ tầng dưới cùng có
 * cửa ra, nên ở các tầng trên, nhân viên đi ra ban công, leo lên
 * lan can rồi nhảy; dù đưa họ cùng cả hộp đồ xuống khu đất phía trước.
 */
export class Departures {
  private leavers: Leaver[] = [];
  private laptops: Closing[] = [];

  constructor(
    private parent: THREE.Object3D,
    /** Mặt trên của vật dưới chân tại (x, z) khi chân ở `y`: sàn, bậc thềm hoặc đường phố. */
    private ground: (x: number, z: number, y: number) => number,
    private footstep: (x: number, y: number, z: number) => void,
    /** Đã đứng dậy khỏi `deskId`, nên có thể thấy ghế đã trống. */
    private onUp: (deskId: string) => void,
    /** Đường ra khỏi tòa nhà trên bản đồ hiện tại (xem Ways.home). */
    private ways: () => Ways,
  ) {}

  /**
   * Tiếp quản mô hình và máy tính xách tay của nhân viên ngay khi được cho về từ `desk`. `from` là nơi
   * đang đứng nếu đã rời ghế (chẳng hạn đang xếp hàng chờ ngai vàng): sẽ khởi hành từ đó.
   */
  add(model: Worker, laptop: Laptop, desk: DeskView, from?: Pt) {
    // Xuống khỏi bàn trước nếu đang nhảy múa trên đó: ngồi vào ghế để thu dọn.
    model.stopDancing();
    const seat = model.root.getWorldPosition(new THREE.Vector3());
    const scale = model.root.getWorldScale(new THREE.Vector3()).x;
    const facing = from ? model.root.getWorldQuaternion(new THREE.Quaternion()) : null;
    this.parent.add(model.root);
    model.root.position.copy(seat);
    // Khi ngồi thì quay mặt về bàn: điểm neo ghế xoay ngược với góc xoay của bàn.
    // Giữ thẳng đứng theo hướng nhìn để khi xoay từ đó không bao giờ bị lật.
    if (facing) model.root.rotation.set(0, new THREE.Euler().setFromQuaternion(facing, 'YXZ').y, 0);
    else model.root.rotation.set(0, desk.def.rotY + Math.PI, 0);
    model.root.scale.setScalar(scale);
    model.leave(pick(FAREWELLS));
    const chair = desk.def.beanbag || from ? null : desk.chair;
    const { way, chute: up } = this.ways().home(desk.def, from);
    const chute: Chute | null = up ? { phase: 'walk', t: 0, color: pick(CANOPIES), canopy: null, from: new THREE.Vector3(), vel: new THREE.Vector3(), land: new THREE.Vector3(), angle: 0, radius: 0, height: 1 } : null;
    this.leavers.push({ model, deskId: desk.def.id, way, next: 0, t: from ? PACK + HOP : 0, seat, heading: model.root.rotation.y, stepIn: 0, chair, spin: 0, scale, gone: 0, chute });
    this.laptops.push({ laptop, deskId: desk.def.id, gone: 0 });
  }

  /** Người được cho về từ `deskId` có còn ngồi đó thu dọn hay không. */
  seated(deskId: string): boolean {
    return this.leavers.some((l) => l.deskId === deskId && l.next === 0);
  }

  /** Người mới ngồi vào `deskId`: máy tính xách tay cũ biến mất ngay, người đang thu dọn đứng dậy. */
  vacate(deskId: string) {
    for (const c of this.laptops) if (c.deskId === deskId) this.dropLaptop(c);
    this.laptops = this.laptops.filter((c) => c.deskId !== deskId);
    for (const l of this.leavers) {
      if (l.deskId !== deskId) continue;
      l.t = Math.max(l.t, PACK + HOP);
      l.chair = null;
    }
  }

  /** Chuyển sang tầng khác: không còn ai ở tầng này đang đi ra. */
  clear() {
    const [laptops, leavers] = [this.laptops, this.leavers];
    this.laptops = [];
    this.leavers = [];
    for (const c of laptops) this.dropLaptop(c);
    for (const l of leavers) this.drop(l);
  }

  /** Vị trí từng người để mở cửa. */
  positions(): THREE.Vector3[] {
    return this.leavers.map((l) => l.model.root.position);
  }

  update(dt: number, t: number) {
    this.laptops = this.laptops.filter((c) => {
      if (!c.laptop.shut(dt)) return true;
      c.gone = Math.min(1, c.gone + dt / LAPTOP_GONE);
      c.laptop.root.scale.setScalar(Math.max(0.001, 1 - c.gone * c.gone));
      if (c.gone < 1) return true;
      this.dropLaptop(c);
      return false;
    });
    this.leavers = this.leavers.filter((l) => {
      const here = this.step(l, dt);
      l.model.update(dt, t);
      if (!here) this.drop(l);
      return here;
    });
  }

  /** Di chuyển một người; trả về false khi đã biến mất. */
  private step(l: Leaver, dt: number): boolean {
    l.t += dt;
    const { root } = l.model;
    const pos = root.position;
    l.model.walking = false;
    if (l.chair && l.spin) {
      l.chair.rotation.y += l.spin * dt;
      l.spin *= Math.exp(-dt * 1.4);
      if (Math.abs(l.spin) < 0.05) l.spin = 0;
    }
    if (l.t < PACK) return true;
    const [x0, z0] = l.way[0];
    if (l.next === 0) {
      const floor = this.ground(x0, z0, l.seat.y) - FEET;
      if (l.t < PACK + HOP) {
        // Nhảy xuống khỏi ghế theo một cung nhỏ, đồng thời xoay mặt về hướng đi.
        const p = (l.t - PACK) / HOP;
        if (l.chair && !l.spin) l.spin = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 3);
        pos.set(THREE.MathUtils.lerp(l.seat.x, x0, p), THREE.MathUtils.lerp(l.seat.y, floor, p) + Math.sin(p * Math.PI) * 0.35, THREE.MathUtils.lerp(l.seat.z, z0, p));
        const [x1, z1] = l.way[1];
        root.rotation.y += wrap(Math.atan2(x1 - x0, z1 - z0) - root.rotation.y) * Math.min(1, dt * 7);
        return true;
      }
      pos.set(x0, floor, z0);
      l.next = 1;
      this.onUp(l.deskId);
    }
    const c = l.chute;
    if (c && c.phase !== 'walk' && c.phase !== 'off') return this.jump(l, c, dt);
    let move = PACE * dt;
    while (move > 0 && l.next < l.way.length) {
      const [x, z] = l.way[l.next];
      const dx = x - pos.x;
      const dz = z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) l.heading = Math.atan2(dx, dz);
      if (d <= move) {
        pos.x = x;
        pos.z = z;
        move -= d;
        l.next++;
      } else {
        pos.x += (dx / d) * move;
        pos.z += (dz / d) * move;
        move = 0;
      }
    }
    // Xuống từng bậc thềm.
    const g = this.ground(pos.x, pos.z, pos.y + FEET) - FEET;
    pos.y += (g - pos.y) * Math.min(1, dt * 14);
    root.rotation.y += wrap(l.heading - root.rotation.y) * Math.min(1, dt * 8);
    if (l.next < l.way.length) {
      l.model.walking = true;
      l.stepIn -= dt;
      if (l.stepIn <= 0) {
        l.stepIn += Math.PI / 9;
        this.footstep(pos.x, pos.y, pos.z);
      }
      return true;
    }
    if (c?.phase === 'walk') {
      // Đã tới lan can: leo lên rồi vượt qua.
      c.phase = 'climb';
      c.t = 0;
      c.from.copy(pos);
      return true;
    }
    // Đi dọc vỉa hè rồi biến mất.
    l.gone = Math.min(1, l.gone + dt / GONE);
    root.scale.setScalar(Math.max(0.001, l.scale * (1 - l.gone * l.gone)));
    return l.gone < 1;
  }

  /** Vượt qua lan can ban công và hạ xuống bằng dù, rồi đứng trên khu đất phía trước. */
  private jump(l: Leaver, c: Chute, dt: number): boolean {
    c.t += dt;
    const { root } = l.model;
    const pos = root.position;
    const turn = (to: number, rate: number) => (root.rotation.y += wrap(to - root.rotation.y) * Math.min(1, dt * rate));
    if (c.phase === 'climb') {
      // Nhảy nhẹ lên thanh trên cùng của lan can, xoay mặt ra phía đường.
      const p = Math.min(1, c.t / CLIMB);
      const e = p * p * (3 - 2 * p);
      pos.set(c.from.x, THREE.MathUtils.lerp(c.from.y, PARACHUTE.railTop - FEET, e) + Math.sin(p * Math.PI) * 0.35, THREE.MathUtils.lerp(c.from.z, BALCONY.maxZ - 0.06, e));
      turn(0, 8);
      if (p < 1) return true;
      c.phase = 'teeter';
      c.t = 0;
      l.model.say(pick(JUMPS));
      return true;
    }
    if (c.phase === 'teeter') {
      // Lắc lư trên đó rồi bật nhảy.
      root.rotation.z = Math.sin(c.t * 11) * 0.1 * (1 - c.t / TEETER);
      turn(0, 8);
      if (c.t < TEETER) return true;
      root.rotation.z = 0;
      c.phase = 'fall';
      c.t = 0;
      c.vel.set(0, LEAP.up, LEAP.out);
      return true;
    }
    if (c.phase === 'fall') {
      c.vel.y -= GRAVITY * dt;
      pos.addScaledVector(c.vel, dt);
      // Chúi người về trước một chút khi rơi.
      root.rotation.x = Math.min(0.6, c.t * 0.9);
      if (c.t < FREEFALL) return true;
      // Dù bung mở rồi lượn vòng xuống một điểm trên khu đất.
      const chute = parachute(c.color);
      chute.group.scale.setScalar(0.05);
      root.add(chute.group);
      c.canopy = chute;
      const [e0, e1] = PARACHUTE.east;
      const x = pos.x + e0 + Math.random() * (e1 - e0);
      const z = pos.z + PARACHUTE.out;
      c.land.set(x, this.ground(x, z, pos.y) - FEET, z);
      c.radius = Math.hypot(pos.x - x, pos.z - z);
      c.angle = Math.atan2(pos.x - x, pos.z - z);
      c.height = Math.max(0.1, pos.y - c.land.y);
      c.phase = 'glide';
      c.t = 0;
      return true;
    }
    const canopy = c.canopy!;
    if (c.phase === 'glide') {
      // Bung mở hơi quá cỡ rồi ổn định, sau đó đung đưa bên dưới khi hạ xuống.
      const p = Math.min(1, c.t / POP);
      const u = p - 1;
      canopy.group.scale.setScalar(Math.max(0.05, 1 + 2.7 * u * u * u + 1.7 * u * u));
      canopy.group.rotation.z = Math.sin(c.t * 1.9) * 0.08;
      root.rotation.x *= Math.exp(-dt * 4);
      const h = pos.y - c.land.y;
      const sink = THREE.MathUtils.clamp(h / SINK.per, SINK.min, SINK.max);
      c.vel.y += (-sink - c.vel.y) * Math.min(1, dt * 4);
      pos.y += c.vel.y * dt;
      // Lượn vòng, càng xuống thấp càng tiến gần điểm tiếp đất.
      c.angle += TURN * dt;
      const r = c.radius * THREE.MathUtils.clamp(h / c.height, 0, 1);
      const x = c.land.x + Math.sin(c.angle) * r;
      const z = c.land.z + Math.cos(c.angle) * r;
      const k = Math.min(1, dt * 3);
      const dx = (x - pos.x) * k;
      const dz = (z - pos.z) * k;
      pos.x += dx;
      pos.z += dz;
      if (Math.hypot(dx, dz) > 1e-4) l.heading = Math.atan2(dx, dz);
      turn(l.heading, 3);
      if (pos.y > c.land.y) return true;
      // Tiếp đất đánh bịch.
      pos.y = c.land.y;
      root.rotation.x = 0;
      this.footstep(pos.x, pos.y, pos.z);
      c.phase = 'down';
      c.t = 0;
      return true;
    }
    // Đã tiếp đất: dù xẹp xuống phía sau rồi được thu lại, sau đó tiếp tục rời đi.
    const p = Math.min(1, c.t / CRUMPLE);
    canopy.group.rotation.set(-1.35 * Math.min(1, p * 1.6), 0, 0);
    canopy.dome.scale.y = 0.62 * (1 - 0.65 * p);
    canopy.group.scale.setScalar(Math.max(0.001, 1 - Math.max(0, (p - 0.55) / 0.45) ** 2));
    if (p < 1) return true;
    this.dropChute(c);
    c.phase = 'off';
    l.way = walkOff([pos.x, pos.z]);
    l.next = 1;
    return true;
  }

  private dropChute(c: Chute) {
    if (!c.canopy) return;
    c.canopy.group.removeFromParent();
    c.canopy.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    c.canopy = null;
  }

  private drop(l: Leaver) {
    if (l.next === 0) this.onUp(l.deskId);
    if (l.chute) this.dropChute(l.chute);
    l.model.root.removeFromParent();
    l.model.dispose();
  }

  private dropLaptop(c: Closing) {
    c.laptop.root.removeFromParent();
    c.laptop.dispose();
  }
}

interface Arriver {
  model: Worker;
  desk: DeskView;
  way: Pt[];
  /** Điểm trên `way` đang đi tới. */
  next: number;
  /** Số giây trước khi bước ra khỏi thang máy (từng người lần lượt ra), rồi số giây đi bộ. */
  t: number;
  heading: number;
  stepIn: number;
  /** Vị trí bắt đầu nhảy lên ghế khi đã tới bên cạnh. */
  from?: THREE.Vector3;
  hop: number;
}

/** Tốc độ đi vào cuộc họp: nhanh hơn một chút so với lúc đi ra. */
const IN_PACE = 2.8;
/** Số giây giữa hai người liên tiếp bước ra khỏi thang máy. */
const IN_SPACING = 0.9;

/**
 * Các nhân viên được gọi đi họp. Mỗi người bước ra khỏi thang máy, đi vòng qua đồ đạc tới ghế
 * ở bàn họp (xem wayIn), nhảy lên rồi ngồi xuống; từ đó trở thành một
 * nhân viên bình thường tại chỗ ngồi.
 */
export class Arrivals {
  private walkers: Arriver[] = [];
  /** Thời điểm (performance.now(), tính bằng giây) người tiếp theo được bước ra: mỗi lần một người. */
  private nextAt = 0;

  constructor(
    private parent: THREE.Object3D,
    /** Mặt trên của vật dưới chân tại (x, z) khi chân ở `y`. */
    private ground: (x: number, z: number, y: number) => number,
    private footstep: (x: number, y: number, z: number) => void,
    /** Đường vào trên bản đồ hiện tại (xem Ways.in). */
    private ways: () => Ways,
  ) {}

  /** Đưa `model` đi vào chỗ ngồi tại `desk`, ngay sau người vừa bước ra khỏi thang máy. */
  add(model: Worker, desk: DeskView) {
    const now = performance.now() / 1000;
    const delay = Math.max(0, this.nextAt - now);
    this.nextAt = now + delay + IN_SPACING;
    const way = this.ways().in(desk.def);
    const [x, z] = way[0];
    this.parent.add(model.root);
    model.root.position.set(x, this.ground(x, z, 0) - FEET, z);
    model.root.rotation.set(0, 0, 0);
    model.root.scale.setScalar(desk.seatAnchor.getWorldScale(new THREE.Vector3()).x);
    model.root.visible = delay <= 0;
    this.walkers.push({ model, desk, way, next: 1, t: -delay, heading: 0, stepIn: 0, hop: 0 });
  }

  /** Dừng đưa `model` vào: đã được cho về trước khi ngồi xuống hoặc đã biến mất. */
  forget(model: Worker) {
    const w = this.walkers.find((x) => x.model === model);
    if (!w) return;
    model.walking = false;
    model.root.visible = true;
    this.walkers = this.walkers.filter((x) => x !== w);
  }

  /** Chuyển sang tầng khác: người còn đang đi vào sẽ đi cùng các nhân viên khác của tầng đó. */
  clear() {
    for (const w of this.walkers) w.model.walking = false;
    this.walkers = [];
  }

  /** Vị trí từng người để mở cửa. */
  positions(): THREE.Vector3[] {
    return this.walkers.filter((w) => w.t >= 0).map((w) => w.model.root.position);
  }

  update(dt: number) {
    this.walkers = this.walkers.filter((w) => {
      const walking = this.step(w, dt);
      if (!walking) this.sit(w);
      return walking;
    });
  }

  /** Di chuyển một người; trả về false khi đã ngồi vào ghế. */
  private step(w: Arriver, dt: number): boolean {
    w.t += dt;
    const { root } = w.model;
    if (w.t < 0) return true;
    root.visible = true;
    const pos = root.position;
    if (w.from) {
      // Nhảy lên ghế theo một cung nhỏ, đồng thời xoay mặt về bàn.
      w.hop = Math.min(1, w.hop + dt / HOP);
      const seat = w.desk.seatAnchor.getWorldPosition(new THREE.Vector3());
      pos.set(THREE.MathUtils.lerp(w.from.x, seat.x, w.hop), THREE.MathUtils.lerp(w.from.y, seat.y, w.hop) + Math.sin(w.hop * Math.PI) * 0.35, THREE.MathUtils.lerp(w.from.z, seat.z, w.hop));
      root.rotation.y += wrap(w.desk.def.rotY + Math.PI - root.rotation.y) * Math.min(1, dt * 9);
      return w.hop < 1;
    }
    let move = IN_PACE * dt;
    while (move > 0 && w.next < w.way.length) {
      const [x, z] = w.way[w.next];
      const dx = x - pos.x;
      const dz = z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) w.heading = Math.atan2(dx, dz);
      if (d <= move) {
        pos.x = x;
        pos.z = z;
        move -= d;
        w.next++;
      } else {
        pos.x += (dx / d) * move;
        pos.z += (dz / d) * move;
        move = 0;
      }
    }
    const g = this.ground(pos.x, pos.z, pos.y + FEET) - FEET;
    pos.y += (g - pos.y) * Math.min(1, dt * 14);
    root.rotation.y += wrap(w.heading - root.rotation.y) * Math.min(1, dt * 8);
    w.model.walking = w.next < w.way.length;
    if (w.model.walking) {
      w.stepIn -= dt;
      if (w.stepIn <= 0) {
        w.stepIn += Math.PI / 9;
        this.footstep(pos.x, pos.y, pos.z);
      }
    } else w.from = pos.clone();
    return true;
  }

  /** Đã ngồi vào ghế: từ đây ở đúng vị trí ngồi của mọi nhân viên. */
  private sit(w: Arriver) {
    const { root } = w.model;
    w.model.walking = false;
    w.desk.seatAnchor.add(root);
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1);
  }
}
