import * as THREE from 'three';
import { PICTURE_MAX, PICTURE_MIN, clampToWall, frameRect, overlaps, pictureSize, type WallId } from '../../../shared/decor';
import type { Net } from '../../net';
import type { PlayerController } from '../../player';
import { store } from '../../state';
import { openHangDialog, openPicture, type HangChoice } from './ui';
import { toast } from '../../ui/dom';
import { Ghost, aimAtWall, brokenTexture, holdPicture, loadPicture, type Gallery } from './world';
import type { Office } from '../../world/types';

interface Hanging {
  url: string;
  title: string;
  frame: number;
  texture: THREE.Texture;
  /** Tỷ lệ chiều rộng / chiều cao của ảnh, dùng để cắt ảnh cho vừa khung. */
  aspect: number;
  /** Tỷ lệ chiều rộng / chiều cao của khung. */
  shape: number;
  /** Cạnh dài nhất của tranh, tính bằng mét. */
  size: number;
  /** Được đặt khi di chuyển một bức tranh đã treo. */
  moving?: string;
  release(): void;
}

export interface Spot {
  wall: WallId;
  u: number;
  y: number;
  w: number;
  h: number;
  /** Là false khi vị trí đó trên tường đã có vật khác. */
  ok: boolean;
}

const SIZE_KEY = 'agent-office.picture-size';
function lastSize(): number {
  try {
    const n = Number(localStorage.getItem(SIZE_KEY));
    return n >= PICTURE_MIN && n <= PICTURE_MAX ? n : 1.2;
  } catch {
    return 1.2;
  }
}

/**
 * Treo tranh: chọn ảnh, rồi hướng vào tường (bằng tâm ngắm ở góc nhìn thứ nhất, bằng chuột ở
 * góc nhìn thứ ba) rồi nhấp chuột. Cũng hỗ trợ xem kỹ, di chuyển, chỉnh sửa và gỡ tranh xuống.
 */
export class Hanger {
  readonly ghost = new Ghost();
  /** Được gọi khi bắt đầu hoặc dừng treo tranh. */
  onChange: () => void = () => {};
  private cur: Hanging | null = null;
  private at: Spot | null = null;
  private mouse = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  /** Tranh được di chuyển vẫn ẩn cho đến khi văn phòng xác nhận vị trí mới. */
  private revealTimer = 0;

  constructor(
    private net: Net,
    private camera: THREE.PerspectiveCamera,
    canvas: HTMLElement,
    private player: PlayerController,
    private office: Office,
    private gallery: Gallery,
  ) {
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    });
    // Con lăn thay đổi kích thước tranh thay vì thu phóng camera. Xử lý trên window ở giai đoạn bắt sự kiện,
    // để chạy trước trình xử lý con lăn của người chơi trên canvas.
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.cur || e.target !== canvas) return;
        e.preventDefault();
        e.stopPropagation();
        this.resize(e.deltaY < 0 ? 1 : -1);
      },
      { capture: true, passive: false },
    );
    // Esc thả chuột trước khi trang nhận được phím; cũng coi thao tác đó là hủy.
    document.addEventListener('pointerlockchange', () => {
      if (this.cur && this.player.view === 'first' && !this.player.locked) this.cancel();
    });
    store.on('decor', () => {
      const moving = this.cur?.moving;
      if (moving && !store.decor.some((d) => d.id === moving)) {
        toast('Có người đã gỡ bức tranh đó xuống', 'warn');
        this.cancel();
      }
      if (this.revealTimer) this.reveal();
    });
  }

  get active(): boolean {
    return !!this.cur;
  }

  get moving(): boolean {
    return !!this.cur?.moving;
  }

  /** Vị trí tranh sẽ được treo lúc này nếu bạn đang hướng vào tường. */
  get spot(): Spot | null {
    return this.at;
  }

  /** Chọn ảnh, rồi chọn vị trí trên tường. */
  start() {
    openHangDialog({ onDone: (c) => this.begin(c, lastSize()) });
  }

  /** Xem kỹ một bức tranh trên tường. */
  view(id: string) {
    const d = store.decor.find((x) => x.id === id);
    if (!d) return;
    openPicture(d, {
      move: () => this.move(id),
      edit: () => this.edit(id),
      remove: () => this.net.send({ t: 'decor.remove', id }),
    });
  }

  move(id: string) {
    const d = store.decor.find((x) => x.id === id);
    if (!d) return;
    const release = holdPicture(d.url);
    const go = (texture: THREE.Texture, aspect: number) => {
      if (!store.decor.some((x) => x.id === id)) return release();
      this.stop();
      this.cur = { url: d.url, title: d.title ?? '', frame: d.frame, texture, aspect, shape: d.w / d.h, size: Math.max(d.w, d.h), moving: id, release };
      this.gallery.hide(id);
      this.onChange();
    };
    loadPicture(d.url).then(
      (pic) => go(pic.texture, pic.aspect),
      // Vẫn di chuyển được khi không tải được ảnh.
      () => go(brokenTexture(), 4 / 3),
    );
  }

  edit(id: string) {
    const d = store.decor.find((x) => x.id === id);
    if (!d) return;
    openHangDialog({
      initial: d,
      onDone: (c) => {
        // Ảnh mới giữ nguyên độ dài cạnh dài nhất của tranh, với tỷ lệ của ảnh mới.
        const { w, h } = c.picture.url === d.url ? d : pictureSize(Math.max(d.w, d.h), c.picture.aspect);
        this.net.send({ t: 'decor.update', id, decor: { url: c.picture.url, title: c.title, frame: c.frame, w, h } });
      },
    });
  }

  /** Phóng to (+1) hoặc thu nhỏ (-1). */
  resize(dir: number) {
    if (!this.cur) return;
    // Tranh dọc đạt kích thước tối đa dưới PICTURE_MAX; bắt đầu thu nhỏ từ kích thước đã dừng tăng.
    const { w, h } = pictureSize(this.cur.size * (dir > 0 ? 1.1 : 1 / 1.1), this.cur.shape);
    this.cur.size = Math.max(w, h);
  }

  /** Treo tranh tại vị trí bạn ngắm. `ndc` là vị trí nhấp chuột ở góc nhìn thứ ba. */
  place(ndc?: THREE.Vector2) {
    const cur = this.cur;
    if (!cur) return;
    if (ndc && this.player.view === 'third') this.mouse.copy(ndc);
    this.update();
    const at = this.at;
    if (!at) return toast('Hướng vào tường để treo tranh ở đó');
    if (!at.ok) return toast("Vị trí đó trên tường đã có vật khác", 'warn');
    const spot = { wall: at.wall, u: at.u, y: at.y, w: at.w, h: at.h };
    if (cur.moving) {
      this.net.send({ t: 'decor.update', id: cur.moving, decor: spot });
      // Hiện lại khi văn phòng xác nhận vị trí mới (hoặc sau một lúc nếu bị từ chối).
      this.revealTimer = window.setTimeout(() => this.reveal(), 1500);
    } else {
      this.net.send({ t: 'decor.add', decor: { url: cur.url, title: cur.title || undefined, frame: cur.frame, ...spot } });
    }
    try {
      localStorage.setItem(SIZE_KEY, String(cur.size));
    } catch {
      // bộ nhớ lưu trữ bị chặn
    }
    this.stop(!!cur.moving);
  }

  cancel() {
    if (!this.cur) return;
    this.stop();
  }

  /** Mỗi khung hình: đưa bản xem trước đến vị trí bạn ngắm. */
  update() {
    const cur = this.cur;
    if (!cur) return;
    this.raycaster.setFromCamera(this.player.view === 'first' ? new THREE.Vector2(0, 0) : this.mouse, this.camera);
    const hit = aimAtWall(this.raycaster.ray);
    const { w, h } = pictureSize(cur.size, cur.shape);
    const on = hit && clampToWall(hit.wall, hit.u, hit.y, w, h);
    if (!hit || !on) {
      this.at = null;
      this.ghost.hide();
      return;
    }
    const rect = frameRect({ wall: hit.wall, u: on.u, y: on.y, w, h });
    const ok = ![...this.office.fixtures(), ...this.gallery.rects(cur.moving)].some((r) => overlaps(rect, r));
    this.at = { wall: hit.wall, u: on.u, y: on.y, w, h, ok };
    this.ghost.show(this.at, cur.frame, cur.texture, cur.aspect);
  }

  private begin(c: HangChoice, size: number) {
    this.stop();
    const aspect = c.picture.aspect;
    this.cur = { url: c.picture.url, title: c.title, frame: c.frame, texture: c.picture.texture, aspect, shape: aspect, size, release: holdPicture(c.picture.url) };
    this.onChange();
  }

  /** Dừng treo tranh. Tranh được di chuyển vẫn ẩn (`keepHidden`) cho đến khi văn phòng xác nhận vị trí mới. */
  private stop(keepHidden = false) {
    const cur = this.cur;
    if (!cur) return;
    this.cur = null;
    this.at = null;
    this.ghost.clear();
    cur.release();
    if (cur.moving && !keepHidden) this.gallery.hide(null);
    this.onChange();
  }

  private reveal() {
    clearTimeout(this.revealTimer);
    this.revealTimer = 0;
    if (!this.cur?.moving) this.gallery.hide(null);
  }
}
