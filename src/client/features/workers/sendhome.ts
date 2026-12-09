import * as THREE from 'three';
import { levelRoute, type SendHomePlace, type SendHomeStep } from '../../../shared/maps';
import type { Pt } from '../../../shared/nav';
import type { Worker } from '../../world/character';
import type { Drifters } from './adrift';
import { eject, shut } from './eject';
import type { Jail } from './jail';
import type { Laptop } from './laptop';
import { lockUp } from './lockup';
import { behind, pick, wrap, type Guard, type Sendoff, type SendoffSounds, type StepHost, type Walk } from './sendoff';
import type { DeskView } from '../../world/types';
import type { World } from '../../world/world';

/*
 * Nhân viên được cho về trên bản đồ có kịch bản tương ứng (MapPlan.sendHome, xem shared/maps/dungeon.ts),
 * thực hiện lần lượt từng bước: đội cận vệ hoàng gia của lâu đài chạy lên từ ngục tối,
 * nhân viên thu dọn đồ rồi bị áp giải xuống cầu thang với một bàn tay đặt trên vai, bị ném
 * vào phòng giam và cửa đóng sầm lại phía sau. Mỗi bước gồm `begin` (một lần) và `tick` (mỗi
 * khung hình, cho tới khi xong) bên dưới; loại bước mới được thêm vào SEND_HOME_STEPS (dùng chung) và ở đây, còn
 * bước có nhiều diễn biến thì có tệp riêng (lockup.ts cho phòng giam; eject.ts cho khoang khóa khí).
 * Bản đồ không có kịch bản sẽ cho nhân viên ra về theo cách của văn phòng (leaving.ts).
 */

/** Tốc độ (m/s): nhân viên đi bộ (càng kiệt sức càng chậm) hoặc chạy; người hộ tống chạy tới đón rồi đi bộ. */
const WALK = 2.3;
const RUN = 3.8;
const GUARD_RUN = 4.8;
const GUARD_WALK = 2.6;
/** Số giây thu dọn tại ghế, nhảy xuống và thu nhỏ rồi biến mất sau khi rời đi. */
const PACK = 0.9;
const HOP = 0.55;
const GONE = 0.6;
const LAPTOP_GONE = 0.3;
/** Chân nhân viên cao hơn gốc tọa độ một khoảng này (xem leaving.ts). */
const FEET = 0.07;
/** Khoảng cách người hộ tống đi sau nhân viên, với một tay đặt trên vai. */
const BEHIND = 0.8;
/** Số người hộ tống tối đa cùng làm nhiệm vụ: ai được cho về trong lúc đó phải chờ có người rảnh. */
const GUARDS = 4;
const FAREWELLS = ['😢 chào tạm biệt mọi người', '🥲 đã vui lắm', '📦 thôi vậy', '😞 đang dọn bàn của mình', '🥺 nhưng PR của tôi…'];

export class Sendoffs {
  private list: Sendoff[] = [];
  private guards: Guard[] = [];
  private guardsOf: World | null = null;
  /** Những gì được truyền cho các bước có tệp riêng (xem StepHost). */
  private host: StepHost;

  constructor(
    private parent: THREE.Object3D,
    /** Mặt trên của vật dưới chân tại (x, z) khi chân ở `y`. */
    private ground: (x: number, z: number, y: number) => number,
    private sounds: SendoffSounds,
    /** Đã đứng dậy khỏi `deskId`, nên có thể thấy ghế đã trống. */
    private onUp: (deskId: string) => void,
    private world: () => World,
    private jail: Jail,
    private adrift: Drifters,
  ) {
    this.host = { world, sounds, jail, adrift, walkTo: (s, to) => this.walkTo(s, to) };
  }

  /**
   * Tiếp quản mô hình và máy tính xách tay của nhân viên ngay khi được cho về từ `desk`, rồi thực hiện
   * kịch bản của bản đồ. `from` là nơi đang đứng nếu đã rời ghế (đang xếp hàng chờ ngai vàng).
   */
  add(id: string, model: Worker, laptop: Laptop, desk: DeskView, from?: Pt) {
    const plan = this.world().plan.sendHome;
    if (!plan) return;
    model.stopDancing();
    model.setAction(undefined);
    model.setStatus('idle', false);
    const pos = model.root.getWorldPosition(new THREE.Vector3());
    const scale = model.root.getWorldScale(new THREE.Vector3()).x;
    const facing = from ? model.root.getWorldQuaternion(new THREE.Quaternion()) : null;
    this.parent.add(model.root);
    model.root.position.copy(pos);
    if (facing) model.root.rotation.set(0, new THREE.Euler().setFromQuaternion(facing, 'YXZ').y, 0);
    else model.root.rotation.set(0, desk.def.rotY + Math.PI, 0);
    model.root.scale.setScalar(scale);
    const cell = plan.keeps ? this.jail.seatOf(id) : null;
    if (cell) this.jail.hold(id);
    // Chưa trôi dạt ngoài khoang khóa khí cho tới khi bị thổi văng ra.
    if (plan.keeps) this.adrift.hold(id);
    this.list.push({
      id,
      model,
      desk,
      laptop: { laptop, gone: 0, closing: false },
      steps: plan.steps,
      i: 0,
      begun: false,
      t: 0,
      state: from ? 'stand' : 'seated',
      walk: { root: model.root, way: [], next: 0, heading: model.root.rotation.y, stepIn: 0 },
      speed: WALK,
      hop: { from: pos.clone(), t: 0 },
      chair: from || desk.def.beanbag ? null : desk.chair,
      spin: 0,
      scale,
      trail: [],
      guard: null,
      cell,
      jail: null,
      eject: null,
      gone: 0,
      leaving: false,
      said: '',
      over: false,
    });
  }

  /** Người được cho về từ `deskId` có còn ngồi đó hay không. */
  seated(deskId: string): boolean {
    return this.list.some((s) => s.desk.def.id === deskId && (s.state === 'seated' || s.state === 'hop'));
  }

  /** Người mới ngồi vào `deskId`: máy tính xách tay cũ biến mất ngay, người còn ngồi đó đứng dậy. */
  vacate(deskId: string) {
    for (const s of this.list) {
      if (s.desk.def.id !== deskId) continue;
      if (s.laptop) this.dropLaptop(s);
      s.chair = null;
      if (s.state === 'seated') {
        // Đứng dậy và tránh sang bên cạnh ghế để chờ diễn biến tiếp theo.
        const w = this.world();
        const way = w.nav.wayFrom(s.desk.def, [w.plan.door.x, w.plan.door.z]);
        s.walk.way = [way[0]];
        this.getUp(s);
      }
    }
  }

  /** Chuyển sang tầng hoặc bản đồ khác: không còn ai đang được đưa ra, người hộ tống trở về vị trí. */
  clear() {
    for (const s of this.list) this.drop(s);
    this.list = [];
    this.resetGuards();
  }

  /** Vị trí từng người và người hộ tống để mở cửa. */
  positions(): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const s of this.list) if (s.state !== 'done') out.push(s.model.root.position);
    for (const g of this.guards) if (g.mode !== 'idle') out.push(g.root.position);
    return out;
  }

  /** Số người hiện đang được đưa ra (để xem từ trang). */
  get busy(): number {
    return this.list.length;
  }

  update(dt: number, t: number) {
    const w = this.world();
    if (w !== this.guardsOf) this.resetGuards();
    for (const s of this.list) this.step(s, dt, t);
    this.list = this.list.filter((s) => {
      if (!s.over || s.laptop) return true;
      // Đã xong: người hộ tống tự trở về vị trí.
      if (s.guard && s.guard.mode !== 'home' && s.guard.mode !== 'idle') this.sendBack(s.guard);
      return false;
    });
    for (const g of this.guards) this.moveGuard(g, dt, t);
  }

  // ---- Kịch bản --------------------------------------------------------------------------------

  private step(s: Sendoff, dt: number, t: number) {
    // Ghế tiếp tục quay theo đà, máy tính xách tay (hoặc sách lớn) đóng khi đang thu dọn hoặc đã đứng dậy.
    if (s.chair && s.spin) {
      s.chair.rotation.y += s.spin * dt;
      s.spin *= Math.exp(-dt * 1.4);
      if (Math.abs(s.spin) < 0.05) s.spin = 0;
    }
    if (s.laptop?.closing && s.laptop.laptop.shut(dt)) {
      s.laptop.gone = Math.min(1, s.laptop.gone + dt / LAPTOP_GONE);
      s.laptop.laptop.root.scale.setScalar(Math.max(0.001, 1 - s.laptop.gone ** 2));
      if (s.laptop.gone >= 1) this.dropLaptop(s);
    }
    if (s.state !== 'done') this.move(s, dt);
    // Thực hiện kịch bản tới mức có thể trong khung hình này. Hết kịch bản thì phần còn lại của nhân viên biến mất.
    let left = dt;
    while (!s.over) {
      if (s.i >= s.steps.length) {
        if (s.state === 'done') s.over = true;
        else s.leaving = true;
        break;
      }
      const step = s.steps[s.i];
      if (!s.begun) {
        s.begun = true;
        s.t = 0;
        this.begin(s, step);
      }
      s.t += left;
      left = 0;
      if (!this.tick(s, step)) break;
      s.i++;
      s.begun = false;
    }
    if (s.state !== 'done') s.model.update(dt, t);
  }

  private begin(s: Sendoff, step: SendHomeStep) {
    switch (step.do) {
      case 'pack': {
        // Lời nói tiếp theo nếu kịch bản có lời thoại, hoặc lời chào tạm biệt riêng.
        const next = s.steps[s.i + 1];
        s.model.leave(next?.do === 'say' && next.who !== 'escort' ? '📦' : pick(FAREWELLS));
        if (s.laptop) s.laptop.closing = true;
        return;
      }
      case 'say': {
        const text = (s.said = pick(step.text as string[]));
        if (step.who === 'escort') (s.guard?.person ?? this.guards[0]?.person)?.say(text, 3.4);
        else s.model.say(text);
        return;
      }
      case 'walk':
        return this.walkTo(s, step.to, step.run);
      case 'leave':
        s.leaving = true;
        return;
      case 'jail':
        if (s.cell) s.jail = { phase: 'go', t: 0, from: new THREE.Vector3(), walked: false };
        return;
      case 'eject':
        s.eject = { phase: 'go', t: 0, from: new THREE.Vector3(), turn: new THREE.Quaternion(), walked: false };
        return;
      case 'return':
        if (s.guard) this.sendBack(s.guard);
        return;
    }
  }

  /** Bước `step` đã hoàn tất hay chưa. */
  private tick(s: Sendoff, step: SendHomeStep): boolean {
    switch (step.do) {
      case 'pack':
        return s.t >= PACK;
      case 'wait':
        return s.t >= step.seconds;
      case 'say':
        return s.t >= Math.min(2.4, 0.9 + s.said.length * 0.025);
      case 'fetch':
        return this.fetch(s, step.run !== false);
      case 'walk':
        return s.state === 'stand';
      case 'jail':
        // Không có chỗ ngồi dưới đó (bản đồ đã thay đổi), nên biến mất luôn.
        if (!s.jail) {
          s.leaving = true;
          return true;
        }
        return lockUp(this.host, s);
      case 'eject':
        return eject(this.host, s);
      case 'leave':
        return s.state === 'done';
      case 'return':
        return true;
    }
  }

  /** Người hộ tống tới đón: trả về true khi đã tới bên cạnh. */
  private fetch(s: Sendoff, run: boolean): boolean {
    if (!s.guard) {
      s.guard = this.freeGuard();
      // Mọi người hộ tống đều bận: chờ tới lượt.
      if (!s.guard) return false;
      const g = s.guard;
      g.speed = run ? GUARD_RUN : GUARD_WALK;
      // Tới bên cạnh chỗ sẽ nhảy xuống (hoặc phía trước nếu đã đứng dậy).
      const p = s.model.root.position;
      let to: Pt;
      if (s.state === 'seated') {
        const way = this.plot(s, this.nextPlace(s));
        to = way[1] ?? way[0] ?? [p.x, p.z];
      } else {
        const a = s.walk.heading;
        to = [p.x + Math.sin(a) * 0.9, p.z + Math.cos(a) * 0.9];
      }
      g.way = this.between(this.at(g.root), this.levelOf(g.root.position.y), to, this.levelOf(p.y));
      g.next = 1;
      g.mode = 'go';
    }
    return s.guard.mode === 'wait';
  }

  // ---- Đi bộ ----------------------------------------------------------------------------------

  /** Điểm đến tiếp theo theo kịch bản (hoặc ra cửa nếu không có). */
  private nextPlace(s: Sendoff): SendHomePlace {
    for (let i = s.i; i < s.steps.length; i++) {
      const st = s.steps[i];
      if (st.do === 'walk') return st.to;
      if (st.do === 'jail') return 'cell';
      if (st.do === 'eject') return 'airlock';
    }
    return 'door';
  }

  /** Vị trí của `to`: một điểm và có nằm dưới ngục tối hay không. */
  private placeOf(s: Sendoff, to: SendHomePlace): { at: Pt; below: boolean } | null {
    const w = this.world();
    const d = w.dungeon?.plan;
    if (typeof to === 'object') return { at: [to.x, to.z], below: !!to.below && !!d };
    switch (to) {
      case 'stairs':
        return d ? { at: d.stairs.top, below: false } : null;
      case 'dungeon':
        return d ? { at: d.stairs.foot, below: true } : null;
      case 'cell': {
        const c = s.cell && d?.cells[s.cell.cell];
        return c ? { at: c.outside, below: true } : d ? { at: d.stairs.foot, below: true } : null;
      }
      case 'airlock':
        return w.airlock ? { at: w.airlock.plan.front, below: false } : null;
      case 'post': {
        const p = w.escort?.post;
        return p ? { at: [p.x, p.z], below: p.below } : null;
      }
      default:
        return null;
    }
  }

  /** Đường từ vị trí hiện tại (ghế hoặc chỗ đứng) tới `to`: điểm đầu là nơi nhảy xuống nếu đang ngồi. */
  private plot(s: Sendoff, to: SendHomePlace): Pt[] {
    const w = this.world();
    const d = w.dungeon;
    const seated = s.state === 'seated';
    const here = this.at(s.model.root);
    const below = this.levelOf(s.model.root.position.y);
    if (to === 'door') {
      if (seated) return w.ways.home(s.desk.def).way;
      if (!below || !d) return w.ways.home(s.desk.def, here).way;
      const up = this.between(here, true, d.plan.stairs.top, false);
      return [...up, ...w.ways.home(s.desk.def, d.plan.stairs.top).way.slice(1)];
    }
    const p = this.placeOf(s, to);
    if (!p) return seated ? w.ways.home(s.desk.def).way : w.ways.home(s.desk.def, here).way;
    if (!seated) return this.between(here, below, p.at, p.below);
    // Rời ghế ở phía có đường ngắn hơn, rồi vòng qua sảnh và xuống cầu thang nếu cần đi xuống.
    const hallTo = p.below && d ? d.plan.stairs.top : p.at;
    const off = w.nav.wayFrom(s.desk.def, hallTo);
    return p.below && d ? [...off, ...this.between(d.plan.stairs.top, false, p.at, true).slice(1)] : off;
  }

  /** Đường giữa hai điểm, đi lên hoặc xuống cầu thang ngục tối nếu ở khác tầng. */
  private between(from: Pt, fromBelow: boolean, to: Pt, toBelow: boolean): Pt[] {
    const w = this.world();
    const d = w.dungeon;
    if (!d) return w.nav.route(from, to);
    return levelRoute(d.plan, w.nav, d.nav, from, fromBelow, to, toBelow);
  }

  private walkTo(s: Sendoff, to: SendHomePlace, run?: boolean) {
    s.speed = (run ? RUN : WALK) * s.model.pace;
    s.walk.way = this.plot(s, to);
    s.walk.next = 1;
    if (s.laptop) s.laptop.closing = true;
    if (s.guard) {
      s.guard.mode = 'follow';
      s.guard.person.holdOn(true);
    }
    if (s.state === 'seated') this.getUp(s);
    else {
      s.state = 'walk';
      s.trail = [this.at(s.model.root)];
    }
  }

  private getUp(s: Sendoff) {
    s.state = 'hop';
    s.hop = { from: s.model.root.position.clone(), t: 0 };
    if (s.chair && !s.spin) s.spin = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 3);
  }

  /** Di chuyển nhân viên: nhảy xuống khỏi ghế, đi theo đường hoặc thu nhỏ rồi biến mất. */
  private move(s: Sendoff, dt: number) {
    const root = s.model.root;
    const pos = root.position;
    if (s.leaving && s.state !== 'hop') {
      s.model.walking = false;
      s.gone = Math.min(1, s.gone + dt / GONE);
      root.scale.setScalar(Math.max(0.001, s.scale * (1 - s.gone * s.gone)));
      if (s.gone >= 1) {
        root.removeFromParent();
        s.model.dispose();
        this.jail.release(s.id);
        this.adrift.release(s.id);
        s.state = 'done';
      }
      return;
    }
    if (s.state === 'hop') {
      s.hop.t = Math.min(1, s.hop.t + dt / HOP);
      const [x0, z0] = s.walk.way[0] ?? [pos.x, pos.z];
      const floor = this.ground(x0, z0, s.hop.from.y) - FEET;
      const p = s.hop.t;
      pos.set(THREE.MathUtils.lerp(s.hop.from.x, x0, p), THREE.MathUtils.lerp(s.hop.from.y, floor, p) + Math.sin(p * Math.PI) * 0.35, THREE.MathUtils.lerp(s.hop.from.z, z0, p));
      const [x1, z1] = s.walk.way[1] ?? s.walk.way[0] ?? [pos.x, pos.z + 1];
      s.walk.heading = Math.atan2(x1 - x0, z1 - z0);
      root.rotation.y += wrap(s.walk.heading - root.rotation.y) * Math.min(1, dt * 7);
      if (p < 1) return;
      this.onUp(s.desk.def.id);
      s.trail = [[x0, z0]];
      s.state = s.walk.way.length > 1 ? 'walk' : 'stand';
      s.walk.next = 1;
      return;
    }
    if (s.state !== 'walk') return;
    const arrived = this.along(s.walk, s.speed, dt);
    s.model.walking = !arrived;
    // Các vị trí đã đi qua để người hộ tống đi theo dấu chân.
    const last = s.trail[s.trail.length - 1];
    if (!last || Math.hypot(pos.x - last[0], pos.z - last[1]) > 0.08) s.trail.push([pos.x, pos.z]);
    if (s.trail.length > 400) s.trail.splice(0, 200);
    if (arrived) s.state = 'stand';
  }

  /** Tiến dọc `m.way` với tốc độ `speed`, lên xuống cầu thang theo mặt đất, có tiếng bước chân: trả về true khi tới cuối đường. */
  private along(m: Walk, speed: number, dt: number): boolean {
    const pos = m.root.position;
    let move = speed * dt;
    while (move > 0 && m.next < m.way.length) {
      const [x, z] = m.way[m.next];
      const dx = x - pos.x;
      const dz = z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) m.heading = Math.atan2(dx, dz);
      if (d <= move) {
        pos.x = x;
        pos.z = z;
        move -= d;
        m.next++;
      } else {
        pos.x += (dx / d) * move;
        pos.z += (dz / d) * move;
        move = 0;
      }
    }
    const g = this.ground(pos.x, pos.z, pos.y + FEET + 0.35) - FEET;
    pos.y += (g - pos.y) * Math.min(1, dt * 14);
    m.root.rotation.y += wrap(m.heading - m.root.rotation.y) * Math.min(1, dt * 8);
    const walking = m.next < m.way.length;
    if (walking) {
      m.stepIn -= dt;
      if (m.stepIn <= 0) {
        m.stepIn += 0.9 / Math.max(1, speed);
        this.sounds.step(pos.x, pos.y, pos.z);
      }
    }
    return !walking;
  }

  // ---- Người hộ tống ------------------------------------------------------------------------------

  private moveGuard(g: Guard, dt: number, t: number) {
    const pos = g.root.position;
    let moving = false;
    if (g.mode === 'go' || g.mode === 'home') {
      moving = !this.along(g, g.speed, dt);
      if (!moving) {
        if (g.mode === 'home') {
          const post = this.world().escort?.post;
          if (post) g.heading = post.rotY;
          g.mode = 'idle';
          g.person.holdOn(false);
          // Người được gọi ra hỗ trợ quay vào; người đang trực vẫn ở vị trí.
          if (!g.posted) g.root.visible = false;
        } else g.mode = 'wait';
      }
    } else if (g.mode === 'follow' || g.mode === 'wait') {
      const s = this.list.find((x) => x.guard === g);
      if (s && g.mode === 'follow' && s.state !== 'fly' && s.state !== 'done') {
        // Đi sau một bước, tới nơi nhân viên vừa đi qua.
        const [tx, tz] = behind(s.trail, BEHIND) ?? this.at(g.root);
        const dx = tx - pos.x;
        const dz = tz - pos.z;
        const d = Math.hypot(dx, dz);
        const step = Math.min(d, Math.max(s.speed, 1) * 1.6 * dt);
        if (d > 0.02) {
          pos.x += (dx / d) * step;
          pos.z += (dz / d) * step;
          moving = step > 0.004;
        }
        const gr = this.ground(pos.x, pos.z, pos.y + FEET + 0.35) - FEET;
        pos.y += (gr - pos.y) * Math.min(1, dt * 14);
      }
      // Quay mặt về người cần đón.
      if (s && s.state !== 'done') {
        const p = s.model.root.position;
        if (Math.hypot(p.x - pos.x, p.z - pos.z) > 0.05) g.heading = Math.atan2(p.x - pos.x, p.z - pos.z);
      }
      if (moving) {
        g.stepIn -= dt;
        if (g.stepIn <= 0) {
          g.stepIn += 0.35;
          this.sounds.step(pos.x, pos.y, pos.z);
        }
      }
    }
    g.root.rotation.y += wrap(g.heading - g.root.rotation.y) * Math.min(1, dt * 8);
    if (g.root.visible) g.person.update(dt, t, moving, false, moving ? Math.max(0.8, g.speed / GUARD_WALK) : 1);
  }

  /** Người hộ tống đang rảnh: người đang trực hoặc người được gọi thêm (tối đa GUARDS người). */
  private freeGuard(): Guard | null {
    const w = this.world();
    if (!w.escort) return null;
    if (w !== this.guardsOf) this.resetGuards();
    let g = this.guards.find((x) => x.mode === 'idle' && !this.list.some((s) => s.guard === x));
    if (!g && this.guards.length < GUARDS) {
      const person = w.escort.make();
      w.group.add(person.root);
      g = { person, root: person.root, posted: false, mode: 'idle', speed: GUARD_WALK, way: [], next: 0, heading: w.escort.post.rotY, stepIn: 0 };
      this.guards.push(g);
    }
    if (!g) return null;
    if (!g.posted) {
      // Ra khỏi phòng bảo vệ, tới vị trí trực.
      const post = w.escort.post;
      g.root.position.set(post.x, post.y, post.z);
      g.root.rotation.y = g.heading = post.rotY;
      g.root.visible = true;
    }
    return g;
  }

  private sendBack(g: Guard) {
    const post = this.world().escort?.post;
    g.person.holdOn(false);
    if (!post) {
      g.mode = 'idle';
      return;
    }
    g.way = this.between(this.at(g.root), this.levelOf(g.root.position.y), [post.x, post.z], post.below);
    g.next = 1;
    g.speed = GUARD_WALK;
    g.mode = 'home';
  }

  /** Những người hộ tống trong thế giới hiện tại đều trở về vị trí: chỉ còn người đang trực. */
  private resetGuards() {
    for (const g of this.guards) {
      g.person.holdOn(false);
      if (!g.posted) g.root.removeFromParent();
    }
    this.guards = [];
    const w = this.world();
    this.guardsOf = w;
    const e = w.escort;
    if (!e) return;
    const g: Guard = { person: e.guard, root: e.guard.root, posted: true, mode: 'idle', speed: GUARD_WALK, way: [], next: 0, heading: e.post.rotY, stepIn: 0 };
    g.root.position.set(e.post.x, e.post.y, e.post.z);
    g.root.rotation.y = e.post.rotY;
    this.guards.push(g);
  }

  // ---- Tiện ích -----------------------------------------------------------------------------------

  private at(o: THREE.Object3D): Pt {
    return [o.position.x, o.position.z];
  }

  /** Chân ở `y` có nằm dưới ngục tối hay không. */
  private levelOf(y: number): boolean {
    const d = this.world().dungeon?.plan;
    return !!d && y < d.ceiling - 0.5;
  }

  private drop(s: Sendoff) {
    if (s.state === 'seated' || s.state === 'hop') this.onUp(s.desk.def.id);
    if (s.laptop) this.dropLaptop(s);
    if (s.state !== 'done') {
      s.model.root.removeFromParent();
      s.model.dispose();
    }
    this.jail.release(s.id);
    this.adrift.release(s.id);
    const d = this.world().dungeon;
    if (s.cell && d) d.swing(s.cell.cell, 0);
    if (s.eject) shut(this.world().airlock);
  }

  private dropLaptop(s: Sendoff) {
    if (!s.laptop) return;
    s.laptop.laptop.root.removeFromParent();
    s.laptop.laptop.dispose();
    s.laptop = null;
  }
}
