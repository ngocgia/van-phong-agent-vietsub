import * as THREE from 'three';
import type { Theme, WorkerAction, WorkerStatus, WorkerTask } from '../../../shared/protocol';
import { isAsleep, type WorkerPr } from '../../../shared/status';
import { beard, grime, peasantGarb, type Beard, type PeasantGarb } from '../costumes';
import { disposeSprite, mesh, textSprite, toon, toonUnique } from '../toon';
import type { WorkerRig } from './rig';
import { ease, popIn } from './curves';
import { undress } from './props';
import { ACT_MIN, DESPAIR_MIN, TWIRL_TIME, WAIT_CYCLE, WAIT_HOPS, blendStance, type Act, type Stance } from './worker-stance';
import { STATUS_BULB, bubbleFor } from './worker-badges';
import { globe, papers } from './worker-props';
import { DANCE, groove, type Dancing, type Stage } from './worker-dance';
import { DEAD, STARVED, bones, crossedEyes, slump } from './worker-jail';
import { packUp, waddle, type Leaving } from './worker-leave';
import { dressUp, growBeard, wearGarb } from './worker-dress';

/** Nhân viên Claude nhỏ ngồi ở bàn. Phía trước là +z. */
export class Worker {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  /** Các bộ phận chuyển động, dành cho các tệp khác ở đây tạo tư thế (nhảy múa, phòng giam, trang phục). */
  private rig: WorkerRig;
  private bulb: THREE.MeshToonMaterial;
  private bulbMesh: THREE.Mesh;
  private armL: THREE.Object3D;
  private armR: THREE.Object3D;
  private bubble: THREE.Sprite | null = null;
  private bubbleKey = '';
  /** Bong bóng là thẻ nhiệm vụ: treo từ đuôi thay vì lơ lửng. */
  private bubbleIsCard = false;
  private task: WorkerTask | undefined;
  /** Yêu cầu hợp nhất đang mở hoặc đã hợp nhất: bong bóng có viền (và nhãn khi nghỉ) tương ứng. */
  private pr: WorkerPr | undefined;
  /** Worktree bị xóa bên ngoài văn phòng (WorkerInfo.lost): bong bóng báo điều đó cho đến khi được khắc phục. */
  private lost = false;
  private nameTag: THREE.Sprite | null = null;
  private eyes: THREE.Mesh[] = [];
  private blinkAt = Math.random() * 4;
  status: WorkerStatus = 'starting';
  bouncing = false;
  /** Bạn đủ gần để đọc thẻ: nhân viên hoàn tất cú nhảy hiện tại rồi đứng yên đến khi bạn đi xa. */
  held = false;
  private bounceT = 0;
  private spawnT = 0;
  /** Số giây nhảy mừng còn lại (yêu cầu hợp nhất vừa được hợp nhất). */
  private cheerT = 0;
  /** Đứng trên bàn nhảy múa (một yêu cầu hợp nhất đã được hợp nhất): vị trí và số giây đã trôi qua. */
  private dancing: Dancing | null = null;
  private pupils: THREE.Mesh[] = [];
  private feet: THREE.Mesh[] = [];
  /** Được cho về: hộp đồ trong tay và tiến độ bước đi lạch bạch. */
  private leaving: Leaving | null = null;
  /** Đang đi ra (được cho về) hoặc đi vào (được gọi họp): bước lạch bạch thay vì đứng yên. */
  walking = false;
  /** Lần gọi công cụ gần nhất (xem setAction) và hành động đang được diễn hoạt. */
  private nextAction: WorkerAction | undefined;
  private action: WorkerAction | undefined;
  private actionT = 0;
  /** Tỷ lệ của từng hành động trong tư thế hiện tại, hòa trộn từ hành động này sang hành động khác. */
  private acts = new Map<Act, number>();
  private stance = {} as Stance;
  private blend = {} as Stance;
  /** Số giây đã chờ bạn, dùng cho chu kỳ nhảy / gõ chân. */
  private waitT = 0;
  private turnY = 0;
  /** Số giây đã trôi qua trong vòng xoay kết thúc, hoặc -1. */
  private twirlT = -1;
  private flipT = 0;
  private papers: ReturnType<typeof papers>;
  private globe: ReturnType<typeof globe>;
  /** Cạnh máy tính xách tay, nơi quả địa cầu lơ lửng (xem setPropSpot). */
  private spot = new THREE.Vector3(-1, 1.1, 1.3);
  private skin: THREE.MeshToonMaterial;
  /** Hóa trang dịp lễ (xem setCostume) và những món đang mặc. */
  private costume: Theme | null = null;
  private outfit: THREE.Object3D[] = [];
  /** Pha chuyển động lảo đảo riêng, để cả phòng thây ma không đung đưa cùng nhịp. */
  private phase = Math.random() * Math.PI * 2;
  /** Tiến độ sải bước khi đi vào. */
  private stride = 0;
  /** Tốc độ bước so với đi bộ: chạy nhiều hơn, lê bước ít hơn (xem Court). */
  gait = 1;
  /** Bộ tai nghe mà nông dân không đeo. */
  private headset: THREE.Object3D[] = [];
  /** Trang phục theo bản đồ hiện tại (xem setOutfit): áo rộng và mũ trùm của nông dân, hoặc chỉ có da gốc. */
  private garb: PeasantGarb | null = null;
  /** Vẻ mệt mỏi, 0–1 (xem setAge), cùng bộ râu, lông mày và vết bẩn thể hiện điều đó. */
  private age = 0;
  private whiskers: Beard | null = null;
  private dirt: { part: THREE.Object3D; at: number }[] = [];
  /** Bị giam trong ngục (xem setJailed): mức gầy gò, đã chết đói chưa và mức phân hủy kể từ đó. */
  private jailed: { thin: number; dead: boolean; rot: number } | null = null;
  /** Hướng ngã khi chết và những gì còn lại sau đó: mắt hình chữ X và bộ xương. */
  private fell = 1;
  private crosses: THREE.Object3D[] = [];
  private skeleton: THREE.Group | null = null;
  /** Điều đang lẩm bẩm trong phòng giam và số giây còn lại. */
  private mutterT = 0;
  private label = '';

  constructor(
    name: string,
    private color: string,
  ) {
    const skin = (this.skin = toonUnique(color));
    const white = toon('#ffffff');
    const ink = toon('#1d1d1d');

    this.root.add(this.body);
    // Cơ thể hình hạt đậu
    const bean = mesh(new THREE.CapsuleGeometry(0.28, 0.3, 8, 16), skin, 0, 0.55, 0);
    this.body.add(bean);
    // Đôi mắt hoạt hình to
    for (const sx of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.09, 12, 10), white, sx * 0.11, 0.7, 0.23, false);
      eye.scale.z = 0.6;
      this.body.add(eye);
      const pupil = mesh(new THREE.SphereGeometry(0.045, 10, 8), ink, sx * 0.11, 0.7, 0.29, false);
      this.body.add(pupil);
      this.eyes.push(eye, pupil);
      this.pupils.push(pupil);
    }
    // Bộ tai nghe: vòng đeo + micrô
    const band = mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 20, Math.PI), toon('#2b2d42'), 0, 0.72, 0, false);
    band.rotation.y = Math.PI / 2;
    this.body.add(band);
    this.headset.push(band);
    for (const sx of [-1, 1]) {
      const cup = mesh(new THREE.SphereGeometry(0.07, 10, 8), toon('#2b2d42'), sx * 0.29, 0.72, 0, false);
      this.body.add(cup);
      this.headset.push(cup);
    }
    // Ăng-ten có đèn trạng thái
    this.body.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), toon('#2b2d42'), 0, 1.07, 0, false));
    this.bulb = toonUnique(STATUS_BULB.starting);
    this.bulb.emissive = new THREE.Color(STATUS_BULB.starting).multiplyScalar(0.6);
    this.bulbMesh = mesh(new THREE.SphereGeometry(0.075, 12, 10), this.bulb, 0, 1.2, 0, false);
    this.body.add(this.bulbMesh);

    const arm = (x: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.55, 0.05);
      pivot.add(mesh(new THREE.CapsuleGeometry(0.055, 0.16, 4, 8), skin, 0, -0.12, 0));
      this.body.add(pivot);
      return pivot;
    };
    this.armL = arm(-0.3);
    this.armR = arm(0.3);
    for (const sx of [-1, 1]) {
      const foot = mesh(new THREE.CapsuleGeometry(0.06, 0.1, 4, 8), skin, sx * 0.12, 0.2, 0.05);
      this.body.add(foot);
      this.feet.push(foot);
    }

    // Đạo cụ để diễn hoạt: giấy tờ trong tay và quả địa cầu cạnh máy tính xách tay.
    this.papers = papers();
    this.papers.group.position.set(0, 0.86, 0.4);
    this.papers.group.rotation.x = 0.35;
    this.body.add(this.papers.group);
    this.globe = globe();
    for (const prop of [this.papers.group, this.globe.group]) prop.visible = false;
    this.root.add(this.globe.group);

    this.rig = { root: this.root, body: this.body, skin: this.skin, armL: this.armL, armR: this.armR, feet: this.feet, pupils: this.pupils, bulb: this.bulb, bulbMesh: this.bulbMesh, props: [this.papers.group, this.globe.group] };
    this.setName(name);
  }

  /** Vị trí quả địa cầu lơ lửng trong không gian riêng: cạnh máy tính xách tay, nơi thẻ trên đầu không che khuất. */
  setPropSpot(at: THREE.Vector3) {
    this.spot.copy(at);
  }

  /** Lần gọi công cụ gần nhất, để diễn hoạt khi đang làm việc. */
  setAction(action: WorkerAction | undefined) {
    this.nextAction = action;
  }

  /** Vừa hoàn thành: xoay nhanh một vòng và nhảy lên. */
  celebrate() {
    this.twirlT = 0;
    this.cheer(1.2);
  }

  /** Hóa trang dịp lễ (thây ma vào Halloween, yêu tinh vào Giáng sinh), hoặc trở lại màu da gốc (null). */
  setCostume(theme: Theme | null) {
    if (theme === this.costume) return;
    this.costume = theme;
    undress(this.outfit);
    dressUp(this.rig, theme, this.color, this.outfit);
    // Mũ yêu tinh được đội bên ngoài mũ trùm.
    if (this.garb) this.garb.cap.visible = theme !== 'christmas';
  }

  /**
   * Thay trang phục theo bản đồ hiện tại: áo rộng, thắt lưng dây thừng và mũ trùm của nông dân thay cho bộ tai nghe,
   * hoặc trở lại chỉ có da gốc (null).
   */
  setOutfit(outfit: 'peasant' | null) {
    if (!!this.garb === (outfit === 'peasant')) return;
    if (this.garb) {
      undress([this.garb.body, this.garb.cap]);
      this.garb.cloth.dispose();
      this.garb = null;
    }
    if (outfit === 'peasant') {
      let seed = 0;
      for (const ch of this.color) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
      this.garb = peasantGarb(seed);
      this.body.add(this.garb.body, this.garb.cap);
      this.garb.cap.visible = this.costume !== 'christmas';
    }
    for (const h of this.headset) h.visible = !this.garb;
    this.setAge(this.age, true);
  }

  /**
   * Vẻ mệt mỏi, từ 0 (sung sức) đến 1 (đã làm việc hết thời gian mà bản đồ quy định cho nhân viên
   * trước khi kiệt sức): râu dài ra và bạc đi, người lấm lem, quần áo chắp vá, dáng rũ xuống,
   * và di chuyển chậm lại.
   */
  setAge(k: number, force = false) {
    const age = Math.max(0, Math.min(1, k));
    if (!force && Math.abs(age - this.age) < 0.004) return;
    this.age = age;
    if (age > 0.02 && !this.whiskers) {
      this.whiskers = beard();
      this.body.add(this.whiskers.group);
      this.dirt = grime();
      for (const d of this.dirt) this.body.add(d.part);
    }
    if (this.whiskers) growBeard(this.whiskers, age);
    for (const d of this.dirt) d.part.visible = age >= d.at;
    if (this.garb) wearGarb(this.garb, age);
  }

  /** Tốc độ đi so với nhân viên sung sức: nhân viên kiệt sức sẽ lê bước. */
  get pace(): number {
    return 1 - 0.3 * this.age;
  }

  setName(name: string) {
    this.label = name;
    if (this.nameTag) {
      this.root.remove(this.nameTag);
      disposeSprite(this.nameTag);
    }
    this.nameTag = textSprite(name, { bg: '#2b2d42', color: '#fffaf3', size: 36, border: '#fffaf3' });
    this.nameTag.position.y = 1.55;
    this.root.add(this.nameTag);
  }

  setStatus(status: WorkerStatus, bounce: boolean) {
    this.status = status;
    this.bouncing = bounce;
    if (!this.dancing) this.paintBulb();
    this.drawBubble();
  }

  private paintBulb() {
    const c = STATUS_BULB[this.status] ?? '#adb5bd';
    this.bulb.color.set(c);
    this.bulb.emissive.set(c).multiplyScalar(0.7);
  }

  /** Nhảy mừng, giơ hai tay lên trong vài giây. */
  cheer(seconds = 3) {
    this.cheerT = seconds;
  }

  /**
   * Nhảy lên `stage` (bàn của mình), nhảy múa vài giây với đèn chớp như quả cầu
   * vũ trường, rồi nhảy xuống ghế. Nếu được yêu cầu lại khi đang nhảy, nhân viên ở trên đó và tiếp tục nhảy.
   */
  dance(stage: Stage) {
    if (this.leaving) return;
    const d = this.dancing;
    if (!d) {
      this.dancing = { stage, t: 0 };
      // Điệu nhảy có vòng xoay riêng, nên vòng xoay kết thúc bị ngắt sẽ không diễn ra sau đó.
      this.twirlT = -1;
    } else if (d.t > DANCE.up + DANCE.moves) {
      // Đang hạ xuống: bật lên lại từ vị trí hiện tại trên không.
      d.t = DANCE.up * (1 - (d.t - DANCE.up - DANCE.moves) / DANCE.down);
    } else d.t = Math.min(d.t, DANCE.up);
  }

  /** Trở về ghế ngay, dù đang nhảy hay không (nhân viên được cho về). */
  stopDancing() {
    if (!this.dancing) return;
    this.dancing = null;
    this.settle();
  }

  /** Công việc đang làm, hiển thị trên thẻ phía trên đầu thay cho bong bóng trạng thái. */
  setTask(task: WorkerTask | undefined) {
    this.task = task;
    this.drawBubble();
  }

  setPr(pr: WorkerPr | undefined) {
    this.pr = pr;
    this.drawBubble();
  }

  setLost(lost: boolean) {
    this.lost = lost;
    this.drawBubble();
  }

  /** Được cho về: đèn tắt, mặt xị xuống và đồ đạc bật hiện trong hộp trên tay. `farewell` xuất hiện trên đầu. */
  leave(farewell: string) {
    if (this.leaving) return;
    this.bouncing = false;
    this.cheerT = 0;
    this.bounceT = 0;
    this.twirlT = -1;
    for (const prop of [this.papers.group, this.globe.group]) prop.visible = false;
    this.armL.position.set(-0.3, 0.55, 0.05);
    this.armR.position.set(0.3, 0.55, 0.05);
    this.feet.forEach((f, i) => f.position.set(i ? 0.12 : -0.12, 0.2, 0.05));
    for (const p of this.pupils) p.position.y = 0.7;
    this.bulb.color.set(STATUS_BULB.exited);
    this.bulb.emissive.set('#000000');
    if (this.bubble) {
      this.root.remove(this.bubble);
      disposeSprite(this.bubble);
    }
    this.bubbleKey = 'leaving';
    this.bubbleIsCard = false;
    this.bubble = textSprite(farewell, { bg: '#e9ecef', size: 34 });
    this.root.add(this.bubble);
    this.leaving = { box: packUp(this.rig), boxT: 0, stride: 0 };
  }

  /** Đang đi ra: nói câu khác trên đầu thay lời tạm biệt (hoặc nội dung có trước khi đóng gói đồ đạc). */
  say(text: string) {
    if (this.bubble) {
      this.root.remove(this.bubble);
      disposeSprite(this.bubble);
    }
    this.bubbleKey = 'said';
    this.bubbleIsCard = false;
    this.bubble = textSprite(text, { bg: '#e9ecef', size: 34 });
    if (!this.leaving) this.bubble.position.y = 1.95;
    this.root.add(this.bubble);
  }

  private drawBubble() {
    if (this.leaving) return;
    const { status, bouncing: bounce, task, pr, lost } = this;
    const { key, draw } = bubbleFor(status, bounce, task, pr, lost);
    if (key === this.bubbleKey) return;
    this.bubbleKey = key;
    if (this.bubble) {
      this.root.remove(this.bubble);
      disposeSprite(this.bubble);
      this.bubble = null;
    }
    this.bubbleIsCard = !!task;
    this.bubble = draw();
    if (this.bubble) this.root.add(this.bubble);
  }

  /**
   * Bị giam vĩnh viễn trong ngục (xem shared/maps/dungeon.ts): ngồi rũ trên nền phòng
   * giam, càng lâu càng gầy (`thin`, 0–1), rồi chết, đổ gục, sau đó phân hủy
   * chỉ còn xương (`rot`, 0–1). Đèn tắt và mọi hoạt động trước đó không còn hiển thị.
   */
  setJailed(k: { thin: number; dead: boolean; rot: number }) {
    const first = !this.jailed;
    const was = this.jailed;
    this.jailed = { ...k };
    if (first) {
      this.bouncing = false;
      this.cheerT = 0;
      this.twirlT = -1;
      this.dancing = null;
      for (const prop of [this.papers.group, this.globe.group]) prop.visible = false;
      this.bulb.color.set(STATUS_BULB.exited);
      this.bulb.emissive.set('#000000');
      if (this.bubble) {
        this.root.remove(this.bubble);
        disposeSprite(this.bubble);
        this.bubble = null;
      }
      this.bubbleKey = 'jailed';
      this.fell = Math.random() < 0.5 ? -1 : 1;
    }
    // Da nhợt nhạt, vàng vọt khi đói, chuyển xanh xám khi chết và sẫm dần khi phân hủy.
    this.skin.color.set(this.color).lerp(STARVED, 0.55 * k.thin);
    if (k.dead) this.skin.color.lerp(DEAD, 0.55 + 0.35 * k.rot);
    if (k.dead && !this.crosses.length) this.crosses.push(...crossedEyes(this.body));
    for (const e of this.eyes) e.visible = !k.dead;
    for (const c of this.crosses) c.visible = k.dead;
    if (k.dead && k.rot > 0.2 && !this.skeleton) {
      this.skeleton = bones();
      this.root.add(this.skeleton);
    }
    const stage = !k.dead ? 0 : k.rot < 1 ? 1 : 2;
    const wasStage = !was ? -1 : !was.dead ? 0 : was.rot < 1 ? 1 : 2;
    if (stage !== wasStage) this.setName(this.label.replace(/^[☠💀]\uFE0F? /u, '').replace(/^/, stage === 1 ? '☠️ ' : stage === 2 ? '💀 ' : ''));
  }

  /** Lẩm bẩm trong phòng giam (chỉ khi còn sống). */
  mutter(text: string, seconds = 4) {
    if (!this.jailed || this.jailed.dead) return;
    if (this.bubble) {
      this.root.remove(this.bubble);
      disposeSprite(this.bubble);
    }
    this.bubble = textSprite(text, { bg: '#e9ecef', size: 30 });
    this.bubble.position.y = 1.5;
    this.root.add(this.bubble);
    this.mutterT = seconds;
  }

  /** Trong phòng giam: ngồi rũ dựa tường, thở chậm, hoặc đổ gục và phân hủy. */
  private languish(dt: number, t: number) {
    const { thin, dead } = this.jailed!;
    slump(this.rig, this.jailed!, this.skeleton, this.fell, this.phase, t);
    this.bulbMesh.scale.setScalar(1);
    this.blink(dt, dead ? 1 : 1 - 0.55 * thin);
    if (this.mutterT > 0) {
      this.mutterT -= dt;
      if (this.mutterT <= 0 && this.bubble) {
        this.root.remove(this.bubble);
        disposeSprite(this.bubble);
        this.bubble = null;
      }
    }
    if (this.nameTag) this.nameTag.position.y = dead ? 0.95 : 1.4;
  }

  update(dt: number, t: number) {
    if (this.jailed) return this.languish(dt, t);
    if (this.leaving) return this.carry(this.leaving, dt, t);
    if (this.dancing) return this.boogie(this.dancing, dt, t);
    this.cheerT = Math.max(0, this.cheerT - dt);
    // Chờ bạn: nhảy vài giây, rồi khoanh tay và gõ chân, sau đó lặp lại.
    this.waitT = this.status === 'needs_input' ? this.waitT + dt : 0;
    const tapping = this.status === 'needs_input' && (this.held || this.waitT % WAIT_CYCLE >= WAIT_HOPS);
    // Nhảy lên xuống khi xong / chờ người dùng (trừ khi đang đứng yên cho đọc thẻ hoặc gõ chân), hoặc đang reo mừng.
    if (this.bouncing || this.cheerT > 0) {
      const landAt = Math.ceil(this.bounceT / Math.PI) * Math.PI;
      this.bounceT += dt * 7;
      if ((this.held || tapping) && !this.cheerT && this.bounceT >= landAt) this.bounceT = 0;
    } else this.bounceT = 0;
    const hopping = this.bounceT > 0;
    // Bật hiện khi được thuê
    this.spawnT = Math.min(1, this.spawnT + dt * 2.5);
    const pop = this.spawnT < 1 ? 1 + Math.sin(this.spawnT * Math.PI) * 0.35 : 1;

    this.actionT += dt;
    if (this.nextAction !== this.action && this.actionT >= (this.action === 'failing' ? DESPAIR_MIN : ACT_MIN)) {
      this.action = this.nextAction;
      this.actionT = 0;
    }
    const act: Act =
      hopping || (this.bouncing && this.status === 'done') ? 'up'
      : this.status === 'needs_input' ? 'waiting'
      : this.status === 'working' ? (this.action ?? 'type')
      : 'rest';
    const s = this.pose(act, dt, t);
    // Thây ma lúc nghỉ đứng đưa tay ra trước, quờ quạng, nghiêng sang một bên và đung đưa.
    const shamble = this.costume === 'halloween' ? Math.min(1, this.acts.get('rest') ?? 0) : 0;
    if (shamble > 0) {
      s.armLx += (-1.4 + Math.sin(t * 1.6 + this.phase) * 0.12 - s.armLx) * shamble;
      s.armRx += (-1.4 + Math.sin(t * 1.6 + this.phase + 1.3) * 0.12 - s.armRx) * shamble;
      s.roll += (0.09 + Math.sin(t * 1.1 + this.phase) * 0.05) * shamble;
    }

    this.armL.rotation.set(s.armLx, 0, s.armLz);
    this.armR.rotation.set(s.armRx, 0, s.armRz);
    this.armL.position.set(-0.3 + s.reach * 0.07, 0.55 - s.drop, 0.05 + s.reach * 0.12);
    this.armR.position.set(0.3 - s.reach * 0.07, 0.55 - s.drop + s.reach * 0.04, 0.05 + s.reach * 0.14);
    this.feet.forEach((f, i) => f.position.set(i ? 0.12 : -0.12, 0.2 + (i ? s.tap * 0.07 : 0), 0.05 + s.kick + (i ? s.tap * 0.03 : 0)));
    for (const p of this.pupils) p.position.y = 0.7 + s.look - 0.02 * this.age;
    // Khi kiệt sức, nhân viên khom người và mắt sụp xuống.
    this.body.rotation.x = s.lean + 0.2 * this.age;
    s.lid = Math.min(s.lid, 1 - 0.38 * this.age);
    let twirl = 0;
    if (this.twirlT >= 0) {
      this.twirlT += dt;
      twirl = ease(Math.min(1, this.twirlT / TWIRL_TIME)) * Math.PI * 2;
      if (this.twirlT >= TWIRL_TIME) this.twirlT = -1;
    }
    if (hopping) {
      const h = Math.abs(Math.sin(this.bounceT));
      this.body.position.y = h * 0.55;
      const squash = h < 0.15 ? 1 - (0.15 - h) * 1.6 : 1;
      this.body.scale.set(pop * (2 - squash), pop * squash, pop * (2 - squash));
      this.turnY = Math.sin(this.bounceT * 0.5) * 0.3;
    } else {
      this.body.position.y = s.lift;
      this.body.scale.setScalar(pop);
      this.turnY += (s.turn - this.turnY) * Math.min(1, dt * 6);
    }
    this.body.rotation.y = this.turnY + twirl;
    this.body.rotation.z = isAsleep(this.status) ? Math.sin(t * 1.5) * 0.08 : s.roll;
    this.props(dt, t);
    this.blink(dt, s.lid);
    this.bulbMesh.scale.setScalar(this.status === 'needs_input' ? 1 + Math.abs(Math.sin(t * 8)) * 0.5 : 1);
    if (this.bubble) this.bubble.position.y = (this.bubbleIsCard ? 1.74 : 1.95) + (hopping ? this.body.position.y : 0) + Math.sin(t * 3) * 0.03;
    if (this.nameTag) this.nameTag.position.y = 1.55 + (hopping ? this.body.position.y : 0);
    // Đi vào cuộc họp: bước lạch bạch như khi đi ra, nhưng không ôm hộp.
    if (this.walking || this.stride) {
      this.stride = this.walking ? this.stride + dt * 9 * this.pace * this.gait : 0;
      const s = Math.sin(this.stride);
      this.feet.forEach((f, i) => {
        const step = i ? -s : s;
        f.position.z = 0.05 + step * 0.08;
        f.position.y = 0.2 + Math.max(0, step) * 0.05;
      });
      this.body.position.y += Math.abs(s) * 0.05;
      this.body.rotation.z = s * 0.1;
    }
  }

  /** Chuyển dần từ hành động trước đó sang tư thế của `act`. */
  private pose(act: Act, dt: number, t: number): Stance {
    return blendStance(this.acts, act, dt, t, this.stance, this.blend);
  }

  /** Giấy tờ và quả địa cầu xuất hiện hoặc biến mất theo hành động tương ứng. */
  private props(dt: number, t: number) {
    const show = (prop: THREE.Object3D, act: Act) => {
      const w = this.acts.get(act) ?? 0;
      prop.visible = w > 0.02;
      if (prop.visible) prop.scale.setScalar(Math.max(0.001, popIn(w)));
      return prop.visible;
    };
    if (show(this.papers.group, 'read')) {
      // Khoảng mỗi giây lật một trang lên qua phía trên.
      this.flipT = (this.flipT + dt) % 1.1;
      const f = Math.min(1, this.flipT / 0.45);
      this.papers.page.rotation.x = -ease(f) * Math.PI * 1.1;
      this.papers.page.visible = f < 1;
    }
    if (show(this.globe.group, 'web')) {
      this.globe.group.position.copy(this.spot).y += Math.sin(t * 2) * 0.03;
      this.globe.ball.rotation.y = t * 2.2;
      this.globe.ring.rotation.z = t * 0.6;
    }
  }

  /** Được cho về: cúi đầu, ôm hộp trong tay, bước lạch bạch khi `walking`. */
  private carry(l: NonNullable<Worker['leaving']>, dt: number, t: number) {
    waddle(this.rig, l, this.walking, dt);
    this.blink(dt);
    if (this.bubble) this.bubble.position.y = 1.95 + Math.sin(t * 3) * 0.03;
    if (this.nameTag) this.nameTag.position.y = 1.55;
  }

  /** Nhảy múa trên bàn: nhảy lên, lắc lư hai bên, xoay vòng, nhảy hai lần rồi nhảy xuống. */
  private boogie(d: NonNullable<Worker['dancing']>, dt: number, t: number): void {
    d.t += dt;
    const { up, moves, down } = DANCE;
    if (d.t >= up + moves + down) {
      this.dancing = null;
      this.settle();
      return this.update(0, t);
    }
    const lift = groove(this.rig, d, dt, t);
    this.blink(dt);
    if (this.bubble) this.bubble.position.y = (this.bubbleIsCard ? 1.74 : 1.95) + lift + Math.sin(t * 3) * 0.03;
    if (this.nameTag) this.nameTag.position.y = 1.55 + lift;
  }

  /** Trở về ghế, đứng thẳng, đèn lại hiển thị trạng thái. */
  private settle() {
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.body.scale.setScalar(1);
    for (const a of [this.armL, this.armR]) a.rotation.z = 0;
    for (const f of this.feet) f.position.set(f.position.x, 0.2, 0.05);
    this.bulbMesh.scale.setScalar(1);
    this.paintBulb();
  }

  /** `lid` làm mắt hẹp lại (1 = mở to) giữa các lần chớp mắt. */
  private blink(dt: number, lid = 1) {
    this.blinkAt -= dt;
    const blinking = this.blinkAt < 0.12 && this.blinkAt > 0;
    if (this.blinkAt < 0) this.blinkAt = 2 + Math.random() * 4;
    for (const e of this.eyes) e.scale.y = blinking ? 0.1 : lid;
  }

  dispose() {
    if (this.bubble) disposeSprite(this.bubble);
    if (this.nameTag) disposeSprite(this.nameTag);
    undress(this.crosses);
    if (this.skeleton) undress([this.skeleton]);
    undress(this.outfit);
    if (this.garb) {
      undress([this.garb.body, this.garb.cap]);
      this.garb.cloth.dispose();
    }
    if (this.whiskers) {
      undress([this.whiskers.group, ...this.dirt.map((d) => d.part)]);
      this.whiskers.hair.dispose();
    }
  }
}
