import * as THREE from 'three';
import { GREEN, ROUND, landing, meterAt, targetFrame, throwSpot, type BarGame, type Toss } from '../../../shared/bargames';
import { isTyping, type PlayerController } from '../../player';
import { $, h, modalOpen } from '../../ui/dom';
import type { Person } from '../../world/character';

// Bước tới vạch ném phi tiêu hoặc vạch ở làn ném rìu trên sân thượng (nhấn E tại đó): bạn đứng
// ở vạch với phi tiêu (hoặc rìu) trong tay, camera nhìn qua vai bạn về phía bia.
// Chuột (hoặc các phím mũi tên) di chuyển điểm ngắm; điểm này hơi dao động theo tay bạn và dao động nhiều hơn
// sau vài ly rượu. Giữ Space (hoặc nút chuột) để lấy đà trong khi thanh lực chạy lên rồi
// xuống; thả ra để ném. Ở vùng xanh, phi tiêu bay chuẩn và rìu xoay vừa đủ để găm vào bia. Nếu ném quá
// nhẹ, phi tiêu rơi xuống; quá mạnh thì bay cao; cả hai trường hợp đều khiến rìu chạm sai góc và bật
// ra. Nhấn E để lùi khỏi vạch ném.

interface Feel {
  /** Thời gian thanh lực chạy từ không đến đầy rồi giảm xuống (vùng xanh lấy từ GREEN). */
  meter: number;
  /** Độ lệch của điểm ngắm (mét) khi tỉnh táo và tốc độ dao động. */
  sway: number;
  swayRate: number;
  /** Phạm vi ngắm tính từ tâm bia (mét: sang hai bên, xuống và lên) và tốc độ di chuyển bằng phím (m/s). */
  reach: { u: number; down: number; up: number };
  keys: number;
  /** Số mét điểm ngắm dịch chuyển ứng với mỗi pixel chuột khi chuột được khóa. */
  mouse: number;
  /** Camera tính từ chỗ đứng: lùi khỏi vạch, lệch sang phải, nâng lên và góc nhìn (độ). */
  cam: { back: number; side: number; up: number; fov: number };
  /** Số giây từ một cú ném đến khi sẵn sàng ném tiếp. */
  between: number;
}

const FEEL: Record<BarGame, Feel> = {
  darts: { meter: 1.05, sway: 0.01, swayRate: 1, reach: { u: 0.32, down: 0.4, up: 0.32 }, keys: 0.12, mouse: 0.0004, cam: { back: 0.5, side: 0.62, up: 1.6, fov: 24 }, between: 0.65 },
  axe: { meter: 1.3, sway: 0.035, swayRate: 0.8, reach: { u: 1.1, down: 1.2, up: 0.95 }, keys: 0.45, mouse: 0.0012, cam: { back: 1.9, side: 0.9, up: 2.35, fov: 36 }, between: 1.35 },
};
/** Thả ra khi thanh lực dưới mức này thì không thực hiện cú ném. */
const MIN_POWER = 0.04;

export type ThrowStage = 'aim' | 'wind' | 'throw' | 'wait';

export interface ThrowHooks {
  /** Bạn bước tới vạch với phi tiêu hoặc rìu (hoặc lùi lại, null): mọi người khác đều thấy. */
  holding(game: BarGame | null): void;
  /** Bạn thả vật ném: nó rời tay tại `from` (rìu xoay góc `turn`, xem AXE trong world.ts), hướng tới vị trí do `toss` chỉ định. */
  toss(toss: Toss, from: THREE.Vector3, turn: number): void;
  /** Điểm bạn đang ngắm trên bia (null: không còn ngắm). */
  aim(game: BarGame | null, u: number, v: number): void;
  /** Đã lùi khỏi vạch ném. */
  done(): void;
}

const want = new THREE.Vector3();
const look = new THREE.Vector3();
const lookAt = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const plane = new THREE.Plane();
const hit = new THREE.Vector3();

export class Thrower {
  private game: BarGame | null = null;
  private stage: ThrowStage = 'aim';
  /** Điểm ngắm trên bia (u sang phải, v lên trên, tính bằng mét từ tâm), trước khi tay làm lệch đi. */
  private aimU = 0;
  private aimV = 0;
  private swayT = 0;
  /** Thời điểm bắt đầu lấy đà (performance.now()) và thời điểm có thể ném tiếp. */
  private windAt = 0;
  private readyAt = 0;
  /** Số cú ném trong vòng này (bắt đầu lại sau cú cuối). */
  private n = 0;
  /** Lực của cú ném gần nhất, được đánh dấu trên thanh lực. */
  private lastPower = -1;
  /** Mức độ say, quyết định độ dao động của tay (xem features/bar/booze.ts). */
  drunk = 0;
  private camPos = new THREE.Vector3();
  private camQuat = new THREE.Quaternion();
  private readonly panel: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly sweet: HTMLElement;
  private readonly mark: HTMLElement;
  private readonly infoEl: HTMLElement;
  private shown = '';
  /** Nội dung dòng cuối bảng: các cú ném trong vòng này tính đến hiện tại (xem setInfo). */
  private info = '';

  constructor(
    private readonly player: PlayerController,
    private readonly me: Person,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly canvas: HTMLElement,
    private readonly hooks: ThrowHooks,
  ) {
    this.titleEl = h('div.throw-title');
    this.fill = h('span.throw-fill');
    this.sweet = h('span.throw-sweet');
    this.mark = h('span.throw-last');
    this.infoEl = h('div.throw-info');
    this.panel = h('div.throw.panel.hidden', { id: 'throw', 'aria-label': 'Ném' }, this.titleEl, h('div.throw-meter', {}, this.sweet, this.fill, this.mark), this.infoEl);
    $('hud').append(this.panel);
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    canvas.addEventListener('pointerdown', (e) => {
      // Ở góc nhìn thứ nhất, cú nhấp để khóa chuột không phải là cú ném.
      const capturing = e.pointerType === 'mouse' && player.canLock && !player.locked;
      if (this.game && e.button === 0 && !modalOpen() && !capturing) this.windUp();
    });
    window.addEventListener('pointerup', (e) => {
      if (this.game && e.button === 0) this.letGo();
    });
    window.addEventListener('pointermove', (e) => this.pointer(e));
    // Chuyển sang cửa sổ khác khi đang lấy đà: không nhận được sự kiện nhả phím, nên hủy cú ném.
    window.addEventListener('blur', () => this.stage === 'wind' && this.putBack());
  }

  get active(): boolean {
    return this.game !== null;
  }

  /** Trò bạn đang ném, nếu đang ở vạch ném. */
  get playing(): BarGame | null {
    return this.game;
  }

  get doing(): ThrowStage | null {
    return this.game ? this.stage : null;
  }

  /** Góc nhìn của camera khi bạn ở vạch ném (độ). */
  get fov(): number {
    return this.game ? FEEL[this.game].cam.fov : 55;
  }

  /** Cú ném tiếp theo là cú thứ mấy trong vòng (từ 1). */
  get next(): number {
    return this.game ? (this.n % ROUND[this.game]) + 1 : 1;
  }

  /** Mức thanh lực hiện tại (0–1) khi bạn lấy đà. */
  get power(): number {
    if (this.stage !== 'wind' || !this.game) return 0;
    return meterAt((performance.now() - this.windAt) / 1000, FEEL[this.game].meter);
  }

  /** Bước tới vạch với phi tiêu (hoặc rìu) trong tay, ngắm vào tâm. */
  start(game: BarGame): void {
    if (this.game) return;
    this.game = game;
    this.stage = 'aim';
    this.aimU = 0;
    this.aimV = game === 'darts' ? 0.103 : 0;
    this.n = 0;
    this.lastPower = -1;
    this.info = '';
    const p = this.player;
    p.rig = () => this.stand();
    p.mouseLook = false;
    this.stand();
    this.camPos.copy(this.camera.position);
    this.camQuat.copy(this.camera.quaternion);
    this.me.setThrowing(game);
    this.hooks.holding(game);
    this.panel.classList.remove('hidden');
    this.shown = '';
  }

  /** Lùi khỏi vạch, đặt phi tiêu (hoặc rìu) xuống. */
  stop(): void {
    const game = this.game;
    if (!game) return;
    this.game = null;
    const p = this.player;
    p.rig = null;
    p.mouseLook = true;
    // Quay mặt về phía bia: ở góc nhìn thứ ba, camera vòng ra sau bạn.
    p.camYaw = throwSpot(game).facing + Math.PI;
    p.lookPitch = -0.08;
    this.me.setThrowing(null);
    this.hooks.holding(null);
    this.hooks.aim(null, 0, 0);
    this.panel.classList.add('hidden');
    this.hooks.done();
  }

  /** Dòng cuối bảng: kết quả vòng chơi tính đến hiện tại. */
  setInfo(text: string): void {
    this.info = text;
  }

  /** Mỗi khung hình, sau khi người chơi di chuyển: ngắm, lấy đà và camera. */
  update(dt: number): void {
    const game = this.game;
    if (!game) return;
    const f = FEEL[game];
    const p = this.player;
    if (this.stage === 'aim' || this.stage === 'wind') {
      const k = f.keys * dt;
      if (p.holding('KeyA', 'ArrowLeft')) this.aimU -= k;
      if (p.holding('KeyD', 'ArrowRight')) this.aimU += k;
      if (p.holding('KeyW', 'ArrowUp')) this.aimV += k;
      if (p.holding('KeyS', 'ArrowDown')) this.aimV -= k;
      this.clampAim();
    }
    if (this.stage === 'wait' && performance.now() >= this.readyAt) this.stage = 'aim';
    this.swayT += dt * f.swayRate;
    this.me.tossBack(this.stage === 'wind' ? this.power : 0);
    const [su, sv] = this.sway();
    this.hooks.aim(this.stage === 'aim' || this.stage === 'wind' ? game : null, this.aimU + su, this.aimV + sv);
    this.placeCamera(dt, game);
    this.render(game);
  }

  /** Độ lệch hiện tại của tay so với điểm ngắm. */
  private sway(): [number, number] {
    const f = FEEL[this.game!];
    const t = this.swayT;
    const a = f.sway * (1 + 2.5 * Math.min(1.3, this.drunk));
    return [a * (Math.sin(t * 1.3) + 0.5 * Math.sin(t * 2.9 + 1)) * 0.67, a * (Math.cos(t * 1.1 + 2) + 0.5 * Math.sin(t * 2.3)) * 0.67];
  }

  private clampAim() {
    const r = FEEL[this.game!].reach;
    this.aimU = THREE.MathUtils.clamp(this.aimU, -r.u, r.u);
    this.aimV = THREE.MathUtils.clamp(this.aimV, -r.down, r.up);
  }

  /** Ở vạch ném của trò chơi, quay mặt về phía bia. */
  private stand() {
    const s = throwSpot(this.game!);
    const p = this.player;
    p.pos.set(s.x, 0, s.z);
    p.facing = s.facing;
    p.moving = false;
  }

  private key(e: KeyboardEvent, down: boolean) {
    if (!this.game || e.code !== 'Space') return;
    if (down && (e.repeat || isTyping(e) || modalOpen() || e.metaKey || e.ctrlKey || e.altKey)) return;
    if (down) this.windUp();
    else this.letGo();
  }

  private windUp() {
    if (this.stage !== 'aim' || performance.now() < this.readyAt) return;
    this.stage = 'wind';
    this.windAt = performance.now();
  }

  private letGo() {
    if (this.stage !== 'wind' || !this.game) return;
    const power = this.power;
    if (power < MIN_POWER) return this.putBack();
    const game = this.game;
    const [su, sv] = this.sway();
    this.n = (this.n % ROUND[game]) + 1;
    const out: Toss = { ...landing(game, this.aimU + su, this.aimV + sv, power, [Math.random() * 2 - 1, Math.random() * 2 - 1]), n: this.n };
    this.lastPower = power;
    this.stage = 'throw';
    this.me.toss((from, turn) => {
      if (this.game !== game) return;
      this.hooks.toss(out, from, turn);
      this.stage = 'wait';
      this.readyAt = performance.now() + FEEL[game].between * 1000;
    });
  }

  /** Đã lấy đà rồi thả ra mà không ném: trở lại ngắm. */
  private putBack() {
    this.stage = 'aim';
    this.me.tossBack(0);
  }

  /** Chuột di chuyển điểm ngắm: theo độ dịch chuyển khi bị khóa, hoặc theo vị trí trỏ trên bia. */
  private pointer(e: PointerEvent) {
    if (!this.game || modalOpen() || this.stage === 'throw') return;
    const f = FEEL[this.game];
    if (this.player.locked) {
      this.aimU += THREE.MathUtils.clamp(e.movementX, -250, 250) * f.mouse;
      this.aimV -= THREE.MathUtils.clamp(e.movementY, -250, 250) * f.mouse;
    } else {
      if (e.target !== this.canvas) return;
      const r = this.canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const t = targetFrame(this.game);
      plane.setFromNormalAndCoplanarPoint(look.set(t.out.x, 0, t.out.z), want.set(t.x, t.y, t.z));
      if (!ray.ray.intersectPlane(plane, hit)) return;
      this.aimU = (hit.x - t.x) * t.right.x + (hit.z - t.z) * t.right.z;
      this.aimV = hit.y - t.y;
    }
    this.clampAim();
  }

  /** Nhìn qua vai phải của bạn về phía tâm bia. */
  private placeCamera(dt: number, game: BarGame) {
    const c = FEEL[game].cam;
    const s = throwSpot(game);
    const t = targetFrame(game);
    const fx = Math.sin(s.facing);
    const fz = Math.cos(s.facing);
    want.set(s.x - fx * c.back + t.right.x * c.side, c.up, s.z - fz * c.back + t.right.z * c.side);
    look.set(t.x, t.y, t.z);
    const k = 1 - Math.exp(-dt * 7);
    this.camPos.lerp(want, k);
    lookAt.lookAt(this.camPos, look, UP);
    turn.setFromRotationMatrix(lookAt);
    this.camQuat.slerp(turn, k);
    this.camera.position.copy(this.camPos);
    this.camera.quaternion.copy(this.camQuat);
  }

  /** Thanh lực (vùng xanh để ném chuẩn), số thứ tự cú ném tiếp theo và kết quả vòng chơi hiện tại. */
  private render(game: BarGame) {
    const g = GREEN[game];
    const power = this.stage === 'wind' ? this.power : 0;
    this.fill.style.width = `${power * 100}%`;
    this.mark.style.left = `${this.lastPower * 100}%`;
    this.mark.classList.toggle('hidden', this.lastPower < 0);
    this.sweet.style.left = `${(g.at - g.width / 2) * 100}%`;
    this.sweet.style.width = `${g.width * 100}%`;
    const next = this.stage === 'aim' || this.stage === 'wind' ? this.next : this.n;
    const title = game === 'darts' ? `🎯 Phi tiêu · lượt ${next} trên ${ROUND.darts}` : `🪓 Ném rìu · lượt ${next} trên ${ROUND.axe}`;
    const text = `${title}|${this.info}`;
    if (text === this.shown) return;
    this.shown = text;
    this.titleEl.textContent = title;
    this.infoEl.textContent = this.info || (game === 'darts' ? 'Ngắm bằng chuột · giữ Space và thả ra ở vùng xanh' : 'Thả ra ở vùng xanh để găm vào bia');
  }
}
