import * as THREE from 'three';
import { BARK_EVERY_S, BARK_FOR_S, DOG_COATS, dogAt, dogBreed, legSeconds, type DogAct, type DogBreed, type DogState } from '../../../shared/dog';
import type { Theme } from '../../../shared/protocol';
import { paintCoat } from './coat';
import { dogAntlers, dogBatWings, dogRedNose, dogScarf, dogWitchHat } from '../../world/costumes';
import { loadModel, type Model } from '../../world/models';
import type { Interactable } from '../../world/types';
import { disposeSprite, textSprite, toon, toonUnique } from '../../world/toon';

export interface DogSounds {
  bark(x: number, z: number, times: number): void;
  /** Một tiếng sủa nhỏ vui vẻ khi có người vuốt ve. */
  yip(x: number, z: number): void;
}

/** Hoạt động theo các đoạn hoạt ảnh: thực hiện một hành động, hoặc chạy lon ton đến đó, hay phi nước đại khi vội. */
type Act = DogAct | 'walk' | 'run';

/**
 * Tốc độ tính bằng mét mỗi giây mà từ đó chó phi nước đại thay vì chạy lon ton. Máy chủ cho nó chạy lon ton ở 1.3 và theo kịp
 * người khác ở 1.8 hoặc 2.7, hoặc chạy ở 3.4; nếu chạy lon ton ở 1.8 thì chân sẽ nhòe đi.
 */
const RUN_FROM = 1.6;

/**
 * Tốc độ mét mỗi giây của các đoạn hoạt ảnh đi bộ và chạy ở nhịp tự nhiên, bất kể giống chó (giống chân ngắn
 * có hoạt ảnh nhanh hơn, bước ngắn hơn): phát với tỷ lệ tốc độ hiện tại chia cho giá trị này để chân khớp với mặt sàn.
 */
const STRIDE_SPEED = { walk: 0.8, run: 1.2 };

/**
 * Độ cao của bảng tên so với đỉnh đầu khi đứng, và của bong bóng so với bảng tên. Cả hai hạ xuống theo
 * đỉnh đầu khi chó hoạt động (xem Rig.drop), bảng tên hạ ít hơn một chút.
 */
const TAG_OVER = 0.29;
const BUBBLE_OVER = 0.57;
/** Chiều cao giả định trước khi mô hình tải xong: chiều cao của chó con. */
const PUP_TOP = 0.71;

/** Số giây để chuyển từ đoạn hoạt ảnh này sang đoạn kế tiếp. */
const FADE = 0.4;

/**
 * Màu tô từng phần mô hình theo tên vật liệu trong dog-<breed>.glb: màu lông
 * (0 thân, 1 bụng và mõm, 2 tai, tô lại khi đồng bộ) hoặc màu cố định. Các phần khác dùng màu lông
 * của thân. Chỉ lông đổ bóng, các chi tiết nhỏ thì không.
 */
const PAINT: Record<string, number | string> = {
  Fur: 0,
  Light: 1,
  Ear: 2,
  Ink: '#1d1d1d',
  Shine: '#ffffff',
  Nose: '#1d1d1d',
  Tongue: '#ff7f9a',
  Collar: '#ef476f',
  Tag: '#ffd166',
};

/**
 * Hình dùng để chọn bằng chuột: một khối con nhộng trên mỗi xương này, từ xương đó đến xương tiếp theo trong
 * chuỗi (null ở cuối chuỗi), điều chỉnh theo giống chó (xem fitPicking). Nếu chọn trực tiếp lớp da
 * thì three phải tính tư thế mọi đỉnh bằng JavaScript cho mỗi tia, khoảng 6 ms mỗi tia, mà ở góc nhìn thứ nhất
 * tâm ngắm phát một tia mỗi khung hình.
 */
const PICK: [bone: string, next: string | null][] = [
  ['hips', 'spine'],
  ['spine', 'chest'],
  ['chest', 'neck'],
  ['neck', 'head'],
  ['head', null],
  ['jaw', null],
  ['tail_1', 'tail_2'],
  ['tail_2', 'tail_3'],
  ['tail_3', null],
  ...['L', 'R'].flatMap((s): [string, string | null][] => [
    [`front_upper_${s}`, `front_lower_${s}`],
    [`front_lower_${s}`, `front_paw_${s}`],
    [`front_paw_${s}`, null],
    [`back_upper_${s}`, `back_lower_${s}`],
    [`back_lower_${s}`, `back_paw_${s}`],
    [`back_paw_${s}`, null],
    [`ear_${s}`, `ear_tip_${s}`],
    [`ear_tip_${s}`, null],
  ]),
];

/** Phần da chịu ảnh hưởng của xương mà độ dày khối con nhộng bao phủ (bỏ qua các đỉnh lẻ nằm xa). */
const PICK_REACH = 0.9;

/**
 * Vật liệu của các khối con nhộng dùng để chọn: không vẽ (cũng không viền) nhưng tia vẫn chạm được. Nếu ẩn chúng
 * bằng `visible = false` thì main.ts sẽ bỏ qua các điểm chạm.
 */
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/**
 * costumes.ts đặt từng món lên chó con theo socket_head của nó. Mũi Rudolph và
 * khăn quàng lại gắn vào điểm gắn mũi và vòng cổ riêng của giống chó, nên được dịch ngược theo vị trí các điểm đó
 * trên chó con (tính từ socket_head và nửa chiều rộng vòng cổ chó con, kích thước dùng để làm khăn).
 */
const PUP_NOSE = new THREE.Vector3(0, 0, 0.207);
const PUP_COLLAR = new THREE.Vector3(0, -0.1138, -0.0864);
const PUP_COLLAR_WIDTH = 0.119;

/** Các bộ phận chuyển động của mô hình đã tải. */
interface Rig {
  breed: DogBreed;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  /** Hành động của mỗi đoạn hoạt ảnh và tỷ trọng tư thế của nó: tăng giảm dần trong FADE, tổng bằng 1. */
  clips: Map<string, { action: THREE.AnimationAction; w: number }>;
  /** Các xương mà hoạt ảnh giữ yên còn mã điều khiển (xem animate), kèm tư thế nghỉ. */
  jaw: { bone: THREE.Object3D; rest: THREE.Quaternion };
  eyes: { bone: THREE.Object3D; rest: THREE.Vector3 }[];
  /** Vị trí gắn trang phục: trên đầu, trên lưng, trên mũi và quanh vòng cổ. */
  head: THREE.Object3D;
  back: THREE.Object3D;
  noseTip: THREE.Object3D;
  neck: THREE.Object3D;
  /** Kích thước vòng cổ so với chó con, dùng cho khăn quàng. */
  collar: number;
  /** Mũi thật của nó, ẩn dưới mũi Rudolph. */
  nose: THREE.Object3D[];
  /** Các khối con nhộng dùng để chọn, có hình học riêng cho bản sao này. */
  pick: THREE.Mesh[];
  /** Chiều cao khi đứng và độ hạ của đỉnh đầu trong từng đoạn hoạt ảnh (xem drops). */
  top: number;
  drop: Partial<Record<Act, number>>;
}

/**
 * Chó văn phòng mà mọi người trên tầng nhìn thấy: chó hoạt hình mập mạp thuộc giống chó của tầng, đi
 * theo chỉ dẫn máy chủ (xem shared/dog.ts), ngồi, nằm, ngủ gật gối đầu lên chân, ngửi, sủa
 * gọi giúp nhân viên cần phản hồi và vẫy đuôi khi được vuốt ve. Hướng trước là +z. Mỗi giống được dựng mô hình và
 * tạo hoạt ảnh trong Blender (dog-<breed>.glb, xem models.ts) với cùng bộ xương, được tải lần đầu một tầng
 * có chó; tiếng sủa, thở hổn hển, chớp mắt và mặc trang phục được xử lý ở đây.
 */
export class Dog {
  readonly root = new THREE.Group();
  readonly interactable: Interactable = { kind: 'dog', x: 0, z: 0, radius: 1.5 };
  /** Chứa mô hình và nhấc nó khỏi mặt sàn khi nhảy nhẹ theo tiếng sủa. */
  private body = new THREE.Group();
  /** Mô hình sau khi tải xong; trước đó chỉ có bảng tên và bong bóng. */
  private rig: Rig | null = null;
  /** Giống chó được đồng bộ gần nhất, có mô hình đang dùng hoặc đang tải. */
  private wants: DogBreed | null = null;
  private loading: Promise<boolean> = Promise.resolve(false);
  private firstIn = () => {};
  /**
   * Hoàn tất lần đầu có chó để xem: mô hình giống chó được đồng bộ đã gắn vào, hoặc không thể
   * tải được, hoặc lần đồng bộ đầu không có chó (tòa nhà không có tầng). Màn hình tải chờ
   * giá trị này; khác `ready`, đổi giống sau đó không khiến nó chờ lại. Không bao giờ bị từ chối.
   */
  readonly firstReady = new Promise<void>((resolve) => (this.firstIn = resolve));
  private coatMats: [THREE.MeshToonMaterial, THREE.MeshToonMaterial, THREE.MeshToonMaterial];
  private coat = -1;
  private tag: THREE.Sprite | null = null;
  private tagName = '';
  private bubble: { sprite: THREE.Sprite; kind: string; until: number } | null = null;

  private state: DogState | null = null;
  /** Giá trị performance.now() khi chặng hiện tại bắt đầu. */
  private start = 0;
  private arriveAt = 0;
  private nextBark = 0;
  private barks = 0;
  /** Độ hạ xuống mặt sàn (xem Rig.drop) và độ mở mắt, chuyển dần theo hoạt động hiện tại. */
  private drop = 0;
  private eyes = 1;
  /** Số giây từ tiếng sủa gần nhất, dùng cho hàm và cú nhảy. */
  private woofT = 9;
  private t = 0;
  private placed = false;
  /** Trang phục ngày lễ (xem setCostume): đồ đang mặc, cánh dơi và mũi Rudolph. */
  private costume: Theme | null = null;
  private outfit: THREE.Object3D[] = [];
  private wings: THREE.Object3D[] = [];
  private rudolph: THREE.MeshToonMaterial | null = null;

  constructor(
    private sounds: DogSounds,
    /** Đã có người mở terminal của nhân viên này nên không cần sủa gọi giúp nữa. */
    private hushed: (workerId: string) => boolean,
  ) {
    this.coatMats = [toonUnique(DOG_COATS[0][0]), toonUnique(DOG_COATS[0][1]), toonUnique(DOG_COATS[0][2])];
    this.root.add(this.body);
    this.root.visible = false;
    this.root.userData.interact = this.interactable;
  }

  /**
   * Trả về true khi mô hình của giống được đồng bộ gần nhất đã gắn vào, false nếu không tải được (hoặc có yêu cầu
   * đổi giống trong lúc đó). Không bao giờ bị từ chối.
   */
  get ready(): Promise<boolean> {
    return this.loading;
  }

  /** Giống chó của mô hình đang dùng, nếu có. */
  get breed(): DogBreed | null {
    return this.rig?.breed ?? null;
  }

  /**
   * Mặc trang phục ngày lễ: cánh dơi và mũ phù thủy nhỏ cho Halloween, gạc tuần lộc,
   * mũi đỏ phát sáng và khăn quàng cho Giáng sinh. Null tháo tất cả. Nếu yêu cầu trước khi mô hình tải xong thì
   * mặc vào sau khi tải xong.
   */
  setCostume(theme: Theme | null) {
    if (theme === this.costume) return;
    this.costume = theme;
    this.dress();
  }

  /** Không có chó để vuốt ve trong tòa nhà không có tầng. */
  get interactables(): Interactable[] {
    return this.state ? [this.interactable] : [];
  }

  get name(): string {
    return this.state?.name ?? '';
  }

  /** Chặng mới trong ngày do máy chủ gửi; `start` là thời điểm bắt đầu theo đồng hồ performance.now(). */
  sync(state: DogState | null, start: number) {
    this.state = state;
    this.start = start;
    this.root.visible = !!state;
    if (!state) {
      this.placed = false;
      this.firstIn();
      return;
    }
    // Chó của tầng khác (có người đi thang máy): dùng mô hình giống đó khi tải xong.
    const breed = dogBreed(state.breed);
    if (breed !== this.wants) this.wear(breed);
    if (state.coat !== this.coat) paintCoat(this.coatMats, (this.coat = state.coat));
    if (state.name !== this.tagName) this.setTag(state.name);
    this.arriveAt = start + legSeconds(state) * 1000;
    // Tiếng sủa kế tiếp theo lịch (trang mở giữa chừng tiếp tục từ thời điểm hiện tại).
    const since = (performance.now() - this.arriveAt) / 1000;
    const k = since <= 0.3 ? 0 : Math.ceil(since / BARK_EVERY_S);
    this.nextBark = this.arriveAt + k * BARK_EVERY_S * 1000;
    this.barks = k;
    // Vừa được vuốt ve (không phải lần vuốt ve trước khi trang này tải).
    if (state.act === 'wag' && state.petBy && performance.now() - start < 1000) {
      const p = dogAt(state, 0);
      this.sounds.yip(p.x, p.z);
      this.say('wag', '❤️', 2.2);
    }
  }

  /** Hoạt động hiện tại, dùng cho thanh gợi ý: "đang ngủ gật dưới bàn của Ada". */
  doing(workerName: (id: string) => string | undefined, personName: (id: string) => string | undefined): string {
    const s = this.state;
    if (!s) return '';
    const moving = performance.now() < this.arriveAt;
    const w = s.workerId ? (workerName(s.workerId) ?? 'một nhân viên') : 'một nhân viên';
    if (s.following) return `đang đi theo ${personName(s.following) ?? 'ai đó'}`;
    switch (s.act) {
      case 'bark':
        return moving ? `đang chạy đến chỗ ${w}, người đang cần phản hồi` : `đang sủa gọi giúp ${w}: cần phản hồi`;
      case 'nap':
        return moving ? 'đang đi ngủ một lát' : `đang ngủ gật dưới bàn của ${w}`;
      case 'wag':
        return s.petBy ? `đang vẫy đuôi với ${s.petBy}` : 'đang vẫy đuôi';
      case 'lie':
        return moving ? 'đang chạy lon ton đến khu nghỉ ngơi' : 'đang nằm nghỉ';
      case 'sniff':
        return moving ? 'đang chạy lon ton quanh đây' : 'đang ngửi quanh đây';
      case 'sit':
        return 'đang ngồi';
      default:
        return '';
    }
  }

  update(dt: number) {
    const s = this.state;
    if (!s) return;
    this.t += dt;
    const now = performance.now();
    const at = dogAt(s, (now - this.start) / 1000);
    const pos = this.root.position;
    // Vị trí mới (vừa đồng bộ hoặc sang tầng khác): đặt thẳng vào đó, thực hiện ngay hoạt động hiện tại.
    const jump = !this.placed || Math.hypot(pos.x - at.x, pos.z - at.z) > 3;
    if (jump) {
      pos.set(at.x, 0, at.z);
      this.root.rotation.y = at.heading;
      this.placed = true;
    } else {
      const k = 1 - Math.exp(-dt * 12);
      pos.x += (at.x - pos.x) * k;
      pos.z += (at.z - pos.z) * k;
      let turn = at.heading - this.root.rotation.y;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      this.root.rotation.y += turn * (1 - Math.exp(-dt * 9));
    }
    this.interactable.x = pos.x;
    this.interactable.z = pos.z;

    // Sủa theo lịch khi chưa có ai hỗ trợ nhân viên.
    if (!at.moving && s.act === 'bark' && s.workerId && now >= this.nextBark && now - this.arriveAt < BARK_FOR_S * 1000) {
      if (!this.hushed(s.workerId)) {
        this.sounds.bark(at.x, at.z, this.barks === 0 ? 3 : 2);
        this.woofT = 0;
        this.say('woof', this.barks === 0 ? 'Gâu! Gâu! Gâu!' : 'Gâu! Gâu!', 1.4);
      }
      this.barks++;
      this.nextBark = this.arriveAt + this.barks * BARK_EVERY_S * 1000;
    }
    this.woofT += dt;
    this.animate(dt, at.moving ? (s.speed >= RUN_FROM ? 'run' : 'walk') : s.act, at.moving ? s.speed : 0, jump);
  }

  // ---- Mô hình ----------------------------------------------------------------------------------

  /**
   * Tải mô hình của một giống và gắn vào. Giữ mô hình hiện tại cho đến lúc đó để chó của tầng không
   * biến mất khi tải giống khác; mô hình tải xong sau khi đã có yêu cầu đổi sang giống khác nữa sẽ
   * bị loại bỏ.
   */
  private wear(breed: DogBreed) {
    this.wants = breed;
    this.loading = loadModel(`dog-${breed}`)
      .then((m) => {
        if (this.wants !== breed) return false;
        this.attach(m, breed);
        return true;
      })
      // Tệp không tải được hoặc không đúng mô hình mà mã yêu cầu (thiếu bộ phận): chỉ còn bảng tên, không có chó.
      .catch((err: unknown) => {
        console.error(`The office dog's model (${breed}) didn't load`, err);
        return false;
      });
    // Đã gắn vào hoặc không tải được, trừ khi có yêu cầu đổi giống trong lúc đó: khi ấy chờ giống mới.
    void this.loading.then(() => this.wants === breed && this.firstIn());
  }

  /**
   * Gắn mô hình đã tải thay cho mô hình cũ: tô màu, điều chỉnh các khối con nhộng dùng để chọn, tìm
   * các xương do mã điều khiển và điểm gắn trang phục, rồi mặc trang phục.
   */
  private attach({ scene: model, clips }: Model, breed: DogBreed) {
    const nose: THREE.Object3D[] = [];
    let collar = PUP_COLLAR_WIDTH;
    // Mô hình được chia thành từng phần theo vật liệu; vật liệu chỉ mang tên để xác định màu tô.
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const name = (m.material as THREE.Material).name;
      if (name === 'Collar') {
        const box = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
        if (box) collar = (box.max.x - box.min.x) / 2;
      }
      const paint = PAINT[name] ?? 0;
      m.material = typeof paint === 'number' ? this.coatMats[paint] : toon(paint);
      m.castShadow = typeof paint === 'number';
      m.receiveShadow = true;
      // Nếu loại bỏ theo biên tính lúc đứng, chó sẽ biến mất khi nằm ở mép màn hình.
      m.frustumCulled = false;
      // Chọn qua các khối con nhộng thay thế (xem PICK).
      m.raycast = () => {};
      if (name === 'Nose') nose.push(m);
    });
    const part = (name: string) => {
      const o = model.getObjectByName(name);
      if (!o) throw new Error(`dog-${breed}.glb has no ${name}`);
      return o;
    };
    // Mọi thao tác ở đây đọc mô hình ở tư thế nghỉ, trước khi hoạt ảnh tạo tư thế.
    const { pick, top } = fitPicking(model);
    const jaw = part('jaw');
    const jawRest = jaw.quaternion.clone();
    const eyes = ['eye_L', 'eye_R'].map((n) => {
      const bone = part(n);
      return { bone, rest: bone.scale.clone() };
    });
    const drop = drops(model, clips, top);
    const mixer = new THREE.AnimationMixer(model);
    const rig: Rig = {
      breed,
      model,
      mixer,
      clips: new Map(clips.map((c) => [c.name, { action: mixer.clipAction(c), w: 0 }])),
      jaw: { bone: jaw, rest: jawRest },
      eyes,
      head: part('socket_head'),
      back: part('socket_back'),
      noseTip: part('socket_nose'),
      neck: part('socket_neck'),
      collar: collar / PUP_COLLAR_WIDTH,
      nose,
      pick,
      top,
      drop,
    };
    if (this.rig) this.detach(this.rig);
    this.body.add(model);
    this.rig = rig;
    this.dress();
  }

  /**
   * Gỡ hẳn mô hình: giải phóng tài nguyên riêng của bản sao này (khối con nhộng, kết cấu xương,
   * các liên kết của bộ trộn). Giữ hình học của giống: dùng chung cho mọi bản sao cùng giống,
   * và được models.ts giữ lại cho lần tiếp theo.
   */
  private detach(rig: Rig) {
    rig.mixer.stopAllAction();
    rig.mixer.uncacheRoot(rig.model);
    rig.model.removeFromParent();
    for (const c of rig.pick) c.geometry.dispose();
    rig.model.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
  }

  /** Mặc theo yêu cầu setCostume gần nhất, tháo trang phục cũ. */
  private dress() {
    for (const o of this.outfit) {
      o.removeFromParent();
      o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    // Vật liệu cánh và mũi đỏ thuộc riêng trang phục; phần còn lại dùng chung vật liệu toon.
    for (const w of this.wings) w.traverse((m) => ((m as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    this.rudolph?.dispose();
    this.outfit = [];
    this.wings = [];
    this.rudolph = null;
    const rig = this.rig;
    if (!rig) return;
    const theme = this.costume;
    const wear = (parent: THREE.Object3D, o: THREE.Object3D) => {
      o.traverse((m) => ((m as THREE.Mesh).castShadow = true));
      parent.add(o);
      this.outfit.push(o);
    };
    if (theme === 'halloween') {
      const bat = dogBatWings();
      wear(rig.back, bat.group);
      this.wings = bat.wings;
      wear(rig.head, dogWitchHat());
    } else if (theme === 'christmas') {
      wear(rig.head, dogAntlers());
      // Quàng quanh vòng cổ riêng, theo đúng kích thước của nó.
      const scarf = dogScarf();
      scarf.scale.setScalar(rig.collar);
      scarf.position.copy(PUP_COLLAR).multiplyScalar(-rig.collar);
      wear(rig.neck, scarf);
      const red = dogRedNose();
      red.nose.position.sub(PUP_NOSE);
      wear(rig.noseTip, red.nose);
      this.rudolph = red.glow;
    }
    for (const n of rig.nose) n.visible = theme !== 'christmas';
  }

  private setTag(name: string) {
    this.tagName = name;
    if (this.tag) {
      this.root.remove(this.tag);
      disposeSprite(this.tag);
    }
    this.tag = textSprite(`🐶 ${name}`, { bg: '#fffaf3', size: 30 });
    this.tag.position.y = (this.rig?.top ?? PUP_TOP) + TAG_OVER;
    this.root.add(this.tag);
  }

  /** Bong bóng xuất hiện thoáng chốc trên đầu: "Gâu!", ❤️, 💤. */
  private say(kind: string, text: string, seconds: number) {
    if (this.bubble?.kind === kind && this.bubble.sprite.userData.text === text) {
      this.bubble.until = this.t + seconds;
      return;
    }
    this.hush();
    const sprite = textSprite(text, { bg: kind === 'woof' ? '#ffd6e0' : '#ffffff', size: 34 });
    sprite.userData.text = text;
    this.root.add(sprite);
    this.bubble = { sprite, kind, until: this.t + seconds };
  }

  private hush() {
    if (!this.bubble) return;
    this.root.remove(this.bubble.sprite);
    disposeSprite(this.bubble.sprite);
    this.bubble = null;
  }

  /** `snap`: vừa được đặt ở vị trí mới nên không có trạng thái cũ để chuyển tiếp dần. */
  private animate(dt: number, act: Act, speed: number, snap: boolean) {
    const rig = this.rig;
    const k = snap ? 1 : 1 - Math.exp(-dt * 7);
    this.drop += ((rig?.drop[act] ?? 0) - this.drop) * k;
    this.eyes += ((act === 'nap' ? 0 : 1) - this.eyes) * k;
    const t = this.t;
    const moving = act === 'walk' || act === 'run';

    // Nhảy nhẹ theo mỗi tiếng sủa.
    this.body.position.y = this.woofT < 0.25 ? Math.sin((this.woofT / 0.25) * Math.PI) * 0.05 : 0;
    if (rig) {
      this.play(rig, dt, act, speed, snap);
      // Hoạt ảnh giữ hàm và mắt đứng yên, còn bộ trộn chỉ ghi phần thay đổi từ khung hình
      // trước, nên mỗi khung hình đặt lại từ tư thế nghỉ thay vì xoay tiếp từ tư thế hiện tại.
      // Hàm: bật mở khi sủa, há thở hổn hển khi vui hoặc sau khi chạy, khép khi ngủ.
      const woof = this.woofT < 0.35 ? Math.sin((this.woofT / 0.35) * Math.PI) : 0;
      const pant = act === 'wag' || act === 'sit' || moving ? 0.25 + Math.sin(t * 14) * 0.08 : 0;
      rig.jaw.bone.quaternion.copy(rig.jaw.rest);
      rig.jaw.bone.rotateX(Math.max(woof * 0.6, pant));
      // Nhắm mắt khi ngủ gật; lúc khác thỉnh thoảng chớp mắt.
      const blink = this.eyes > 0.5 && t % 4.3 < 0.12 ? 0.1 : this.eyes;
      for (const e of rig.eyes) e.bone.scale.copy(e.rest).setY(e.rest.y * Math.max(0.12, blink));
    }

    // Cánh dơi vỗ (nhanh khi chạy hoặc vui, gập khi ngủ gật); mũi Rudolph phát sáng.
    const flap = act === 'nap' ? 0 : moving || act === 'wag' || act === 'bark' ? 1 : 0.35;
    this.wings.forEach((w, i) => {
      const sx = i ? 1 : -1;
      w.rotation.z = sx * (0.75 + (act === 'nap' ? -0.6 : Math.sin(t * (6 + 10 * flap)) * 0.45 * flap));
      w.rotation.y = sx * 0.25;
    });
    if (this.rudolph) this.rudolph.emissiveIntensity = 0.7 + Math.sin(t * 3) * 0.3;

    // Bong bóng: 💤 khi ngủ gật, biến mất khi thức dậy.
    const top = rig?.top ?? PUP_TOP;
    if (act === 'nap' && !this.bubble) this.say('nap', '💤', 1e9);
    if (this.bubble) {
      const b = this.bubble;
      if ((b.kind === 'nap' && act !== 'nap') || this.t > b.until) this.hush();
      else {
        const rise = b.kind === 'wag' ? (1 - (b.until - this.t) / 2.2) * 0.35 : Math.sin(t * 2) * 0.03;
        b.sprite.position.y = top + BUBBLE_OVER - this.drop + rise;
      }
    }
    if (this.tag) this.tag.position.y = top + TAG_OVER - this.drop * 0.8;
  }

  /** Chuyển dần sang hoạt ảnh của hành động hiện tại (hoặc ngay lập tức với `snap`), rồi tạo tư thế mô hình. */
  private play(rig: Rig, dt: number, act: Act, speed: number, snap: boolean) {
    const want = rig.clips.has(act) ? act : 'stand';
    const step = snap ? 1 : dt / FADE;
    let total = 0;
    for (const [name, c] of rig.clips) {
      const w = THREE.MathUtils.clamp(name === want ? c.w + step : c.w - step, 0, 1);
      if (w > 0 && c.w === 0) c.action.reset().play();
      else if (w === 0 && c.w > 0) c.action.stop();
      c.w = w;
      total += w;
    }
    // Tổng trọng số dưới 1 sẽ pha thêm tư thế nghỉ, nên khi chuyển tiếp bị ngắt thì phân bổ lại để tổng bằng 1.
    if (total > 0) for (const c of rig.clips.values()) if (c.w > 0) c.action.setEffectiveWeight(c.w / total);
    // Chân chuyển động theo kịp tốc độ di chuyển.
    if (act === 'walk' || act === 'run') {
      const gait = rig.clips.get(act);
      if (gait) gait.action.timeScale = speed / STRIDE_SPEED[act];
    }
    rig.mixer.update(dt);
  }
}

/**
 * Đỉnh thuộc khối con nhộng của xương khi chịu ảnh hưởng của xương từ mức này trở lên (không phải phần pha giữa
 * hai xương). Xương có ít hơn PICK_FEW đỉnh như vậy (chân ngắn chia cho nhiều xương) sẽ lấy các đỉnh
 * mà nó tác động mạnh hơn mọi xương khác.
 */
const PICK_OWN = 0.6;
const PICK_FEW = 12;

/**
 * Các khối con nhộng dùng để chọn mô hình ở tư thế nghỉ (xem PICK), gắn trên xương, cùng chiều cao khi đứng. Khối của mỗi xương
 * kéo dài đến xương tiếp theo trong chuỗi, hoặc ở cuối chuỗi thì đi qua giữa
 * phần da chịu ảnh hưởng của xương, theo chiều dài nhất, hai đầu tròn ở biên da. Độ dày bao phủ
 * phần da xung quanh (xem PICK_REACH), nên vừa với cả chân corgi lẫn đầu dachshund.
 */
function fitPicking(model: THREE.Object3D): { pick: THREE.Mesh[]; top: number } {
  model.updateMatrixWorld(true);
  // Mỗi đỉnh ở tư thế nghỉ, nhóm theo xương tác động lên nó (xem PICK_OWN) và xương tác động mạnh nhất.
  const owned = new Map<string, THREE.Vector3[]>();
  const most = new Map<string, THREE.Vector3[]>();
  const add = (map: Map<string, THREE.Vector3[]>, bone: string, v: THREE.Vector3) => {
    const list = map.get(bone);
    if (list) list.push(v);
    else map.set(bone, [v]);
  };
  let top = 0;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const { position, skinIndex, skinWeight } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld);
      top = Math.max(top, v.y);
      let k = 0;
      for (let c = 1; c < 4; c++) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, k)) k = c;
      add(most, m.skeleton.bones[skinIndex.getComponent(i, k)].name, v);
      if (skinWeight.getComponent(i, k) >= PICK_OWN) add(owned, m.skeleton.bones[skinIndex.getComponent(i, k)].name, v);
    }
  });
  const pick: THREE.Mesh[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const on = new THREE.Vector3();
  /** Khoảng cách phần da vươn ra khỏi đoạn từ a đến b (xem PICK_REACH). */
  const thickness = (verts: THREE.Vector3[], a: THREE.Vector3, b: THREE.Vector3) => {
    const line = new THREE.Line3(a, b);
    return quantile(verts.map((v) => line.closestPointToPoint(v, true, on).distanceTo(v)));
  };
  for (const [name, next] of PICK) {
    const bone = model.getObjectByName(name);
    const own = owned.get(name);
    const verts = own && own.length >= PICK_FEW ? own : most.get(name);
    if (!bone || !verts) continue;
    const a = bone.getWorldPosition(new THREE.Vector3());
    const child = next ? model.getObjectByName(next) : undefined;
    let b: THREE.Vector3;
    let radius: number;
    if (child) {
      b = child.getWorldPosition(new THREE.Vector3());
      radius = thickness(verts, a, b);
    } else {
      // Cuối chuỗi (bàn chân, đầu, chóp đuôi hoặc tai): đi qua giữa phần
      // da theo chiều dài nhất, hai đầu tròn nằm ở biên da.
      const middle = verts.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(verts.length);
      const along = longest(verts, middle);
      let near = 0;
      let far = 0;
      for (const v of verts) {
        const t = on.subVectors(v, middle).dot(along);
        near = Math.min(near, t);
        far = Math.max(far, t);
      }
      radius = thickness(verts, middle.clone().addScaledVector(along, near), middle.clone().addScaledVector(along, far));
      const ends = [Math.min(near + radius, 0), Math.max(far - radius, 0)];
      a.copy(middle).addScaledVector(along, ends[0]);
      b = middle.clone().addScaledVector(along, ends[1]);
    }
    const length = a.distanceTo(b);
    const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 2, 8), UNSEEN);
    capsule.position.lerpVectors(a, b, 0.5);
    if (length > 1e-6) capsule.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    bone.attach(capsule);
    pick.push(capsule);
  }
  return { pick, top };
}

/** Chiều dài nhất của đám điểm quanh `middle`: trục phân tán chính, tìm bằng phương pháp lặp lũy thừa. */
function longest(points: THREE.Vector3[], middle: THREE.Vector3): THREE.Vector3 {
  let [xx, xy, xz, yy, yz, zz] = [0, 0, 0, 0, 0, 0];
  for (const p of points) {
    const x = p.x - middle.x;
    const y = p.y - middle.y;
    const z = p.z - middle.z;
    xx += x * x;
    xy += x * y;
    xz += x * z;
    yy += y * y;
    yz += y * z;
    zz += z * z;
  }
  const spread = new THREE.Matrix3().set(xx, xy, xz, xy, yy, yz, xz, yz, zz);
  // Mọi hướng khởi đầu không vuông góc với kết quả đều dùng được.
  const axis = new THREE.Vector3(0.3, 0.5, 0.8).normalize();
  for (let i = 0; i < 32 && axis.lengthSq() > 0; i++) axis.applyMatrix3(spread).normalize();
  return axis.lengthSq() > 0 ? axis : new THREE.Vector3(0, 1, 0);
}

/** Giá trị ở vị trí theo tỷ lệ PICK_REACH trong danh sách đã sắp xếp. */
function quantile(values: number[]): number {
  values.sort((x, y) => x - y);
  return values[Math.floor((values.length - 1) * PICK_REACH)];
}

/**
 * Độ hạ của đỉnh đầu so với tư thế đứng nghỉ trong mỗi đoạn hoạt ảnh, lấy mức cao nhất trong bốn thời điểm
 * để bảng tên và bong bóng hạ theo: ngồi vẫn cao như đứng, ngửi chỉ có đuôi nhô lên,
 * nằm thì đầu nhô lên. Cứ năm đỉnh lấy một để tính tư thế (bằng JavaScript, một lần) với bộ trộn riêng,
 * đưa mọi xương về tư thế nghỉ khi dừng.
 */
function drops(model: THREE.Object3D, clips: THREE.AnimationClip[], standing: number): Partial<Record<Act, number>> {
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && meshes.push(o as THREE.SkinnedMesh));
  const v = new THREE.Vector3();
  const mixer = new THREE.AnimationMixer(model);
  const drop: Partial<Record<Act, number>> = {};
  for (const clip of clips) {
    const action = mixer.clipAction(clip).play();
    let top = 0;
    for (let k = 0; k < 4; k++) {
      mixer.setTime((clip.duration * k) / 4);
      model.updateMatrixWorld(true);
      for (const m of meshes) {
        for (let i = 0; i < m.geometry.attributes.position.count; i += 5) top = Math.max(top, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
      }
    }
    drop[clip.name as Act] = Math.max(0, standing - top);
    action.stop();
  }
  mixer.uncacheRoot(model);
  model.updateMatrixWorld(true);
  return drop;
}
