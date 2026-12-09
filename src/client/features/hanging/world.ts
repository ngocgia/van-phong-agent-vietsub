import * as THREE from 'three';
import { FRAMES, FRAME_BORDER, WALLS, frameRect, wallPose, wallTop, type Decoration, type WallId, type WallRect } from '../../../shared/decor';
import { FLOOR, LOFT } from '../../../shared/layout';
import type { Interactable } from '../../world/types';
import { toon } from '../../world/toon';

// ---- Tranh -------------------------------------------------------------------------------------

export interface Picture {
  url: string;
  texture: THREE.CanvasTexture;
  /** Tỷ lệ chiều rộng / chiều cao của ảnh. */
  aspect: number;
  /** URL đối tượng của ảnh kích thước đầy đủ, dùng để hiển thị trên trang. */
  src: string;
}

/** Tranh trên tường không cần nhiều điểm ảnh hơn mức này, còn ảnh lớn sẽ ngốn bộ nhớ GPU. */
const MAX_TEXTURE = 1024;
const pictures = new Map<string, Promise<Picture>>();
const holds = new Map<string, number>();

/** Văn phòng tải ảnh giúp chúng ta để tranh hiển thị bất kể chính sách của máy chủ chứa ảnh. */
export function imageUrl(url: string): string {
  return `/api/image?url=${encodeURIComponent(url)}`;
}

async function fetchPicture(url: string): Promise<Picture> {
  let res: Response;
  try {
    res = await fetch(imageUrl(url));
  } catch {
    throw new Error("Không thể kết nối với văn phòng để tải ảnh đó");
  }
  if (!res.ok) {
    let error = `Văn phòng không thể tải ảnh đó (${res.status})`;
    try {
      error = (await res.json()).error ?? error;
    } catch {
      // không phải JSON
    }
    throw new Error(error);
  }
  const src = URL.createObjectURL(await res.blob());
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    // SVG không có kích thước sẽ báo 0×0.
    const iw = img.naturalWidth || MAX_TEXTURE;
    const ih = img.naturalHeight || MAX_TEXTURE;
    const k = Math.min(1, MAX_TEXTURE / Math.max(iw, ih));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(iw * k));
    canvas.height = Math.max(1, Math.round(ih * k));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { url, texture, aspect: iw / ih, src };
  } catch {
    URL.revokeObjectURL(src);
    throw new Error("Trình duyệt của bạn không thể hiển thị ảnh đó");
  }
}

/** Tải ảnh một lần cho mọi nơi hiển thị ảnh. Không lưu kết quả lỗi, nên yêu cầu lại sẽ thử tải lại. */
export function loadPicture(url: string): Promise<Picture> {
  let p = pictures.get(url);
  if (!p) {
    const fresh = fetchPicture(url);
    fresh.catch(() => {
      if (pictures.get(url) === fresh) pictures.delete(url);
    });
    pictures.set(url, fresh);
    p = fresh;
  }
  return p;
}

/** Giữ ảnh đã tải khi còn nơi khác ngoài tường hiển thị ảnh. Gọi hàm trả về để ngừng giữ ảnh. */
export function holdPicture(url: string): () => void {
  holds.set(url, (holds.get(url) ?? 0) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const n = (holds.get(url) ?? 1) - 1;
    if (n > 0) holds.set(url, n);
    else holds.delete(url);
  };
}

/** Giải phóng các ảnh không còn được hiển thị ở đâu. */
function prunePictures(onWalls: Set<string>) {
  for (const [url, p] of pictures) {
    if (onWalls.has(url) || holds.has(url)) continue;
    pictures.delete(url);
    p.then(
      (pic) => {
        pic.texture.dispose();
        URL.revokeObjectURL(pic.src);
      },
      () => {},
    );
  }
}

function notice(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 44px Nunito, ui-rounded, system-ui, sans-serif';
  g.fillText(text, c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let loadingTex: THREE.CanvasTexture | null = null;
let brokenTex: THREE.CanvasTexture | null = null;
const loadingTexture = () => (loadingTex ??= notice('🖼️ Đang tải…', '#e9ecef', '#7a6f65'));
export const brokenTexture = () => (brokenTex ??= notice('⚠️ Ảnh không khả dụng', '#ffd6e0', '#2b2d42'));

// ---- Khung ---------------------------------------------------------------------------------------

/** Độ nhô của khung khỏi tường; tranh nằm lùi vào bên trong khung. */
const FRAME_DEPTH = 0.06;

type PictureMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

/** Vật liệu phẳng không bị tác động bởi lượt vẽ đường viền hoạt hình. */
function flat(params: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial(params);
  m.userData.outlineParameters = { visible: false };
  return m;
}

function frameGeometry(w: number, h: number): THREE.ExtrudeGeometry {
  const ow = w / 2 + FRAME_BORDER;
  const oh = h / 2 + FRAME_BORDER;
  const shape = new THREE.Shape().moveTo(-ow, -oh).lineTo(ow, -oh).lineTo(ow, oh).lineTo(-ow, oh).lineTo(-ow, -oh);
  const iw = w / 2;
  const ih = h / 2;
  shape.holes.push(new THREE.Path().moveTo(-iw, -ih).lineTo(-iw, ih).lineTo(iw, ih).lineTo(iw, -ih).lineTo(-iw, -ih));
  return new THREE.ExtrudeGeometry(shape, { depth: FRAME_DEPTH, bevelEnabled: false });
}

/** Tranh có khung kích thước w×h hướng về +z, mặt sau tại z = 0. Hiển thị "Đang tải…" cho đến khi có texture. */
function buildFrame(w: number, h: number, frame: number): { group: THREE.Group; picture: PictureMesh } {
  const group = new THREE.Group();
  const border = new THREE.Mesh(frameGeometry(w, h), toon((FRAMES[frame] ?? FRAMES[0]).color));
  border.receiveShadow = true;
  group.add(border);
  const picture: PictureMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ map: loadingTexture() }));
  picture.position.z = FRAME_DEPTH * 0.35;
  group.add(picture);
  return { group, picture };
}

/** Hiển thị ảnh có tỷ lệ `aspect` trên tranh, cắt để lấp đầy tranh (như CSS object-fit: cover). */
function showTexture(picture: PictureMesh, texture: THREE.Texture, aspect: number) {
  const { width, height } = picture.geometry.parameters;
  const shape = width / height;
  const fx = aspect > shape ? shape / aspect : 1;
  const fy = aspect > shape ? 1 : aspect / shape;
  const uv = picture.geometry.attributes.uv;
  // Các góc của mặt phẳng một phân đoạn theo thứ tự: trên trái, trên phải, dưới trái, dưới phải.
  [
    [0, 1],
    [1, 1],
    [0, 0],
    [1, 0],
  ].forEach(([u, v], i) => uv.setXY(i, 0.5 + (u - 0.5) * fx, 0.5 + (v - 0.5) * fy));
  uv.needsUpdate = true;
  picture.material.map = texture;
  picture.material.needsUpdate = true;
}

function disposeFrame(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    // Viền khung dùng chung vật liệu toon; chỉ vật liệu của tranh là riêng.
    if (m.material instanceof THREE.MeshBasicMaterial) m.material.dispose();
  });
}

function placeOnWall(group: THREE.Object3D, wall: WallId, u: number, y: number, out = 0.005) {
  const p = wallPose(wall, u, y, out);
  group.position.set(p.x, p.y, p.z);
  group.rotation.y = p.rotY;
}

interface FrameView {
  d: Decoration;
  /** Thông số dùng để tạo khung; khi thay đổi cần tạo lại khung. */
  key: string;
  group: THREE.Group;
  picture: PictureMesh;
  it: Interactable;
}

/** Các bức tranh trên tường. Đặt `group` vào văn phòng để khi nhìn vào tranh sẽ nhắm đúng tranh đó. */
export class Gallery {
  readonly group = new THREE.Group();
  /** Dùng để đi đến gần tranh ở góc nhìn thứ ba. */
  readonly interactables: Interactable[] = [];
  private frames = new Map<string, FrameView>();
  private hidden: string | null = null;

  sync(items: Decoration[]) {
    const seen = new Set<string>();
    for (const d of items) {
      seen.add(d.id);
      const key = `${d.url}|${d.w}|${d.h}|${d.frame}`;
      let v = this.frames.get(d.id);
      if (v && v.key !== key) {
        this.drop(v);
        v = undefined;
      }
      if (!v) {
        v = this.build(d, key);
        this.frames.set(d.id, v);
      }
      v.d = d;
      placeOnWall(v.group, d.wall, d.u, d.y);
      const front = wallPose(d.wall, d.u, 0, 1.4);
      v.it.x = front.x;
      v.it.z = front.z;
    }
    for (const [id, v] of this.frames) {
      if (seen.has(id)) continue;
      this.drop(v);
      this.frames.delete(id);
    }
    this.refresh();
    prunePictures(new Set(items.map((d) => d.url)));
  }

  /** Ẩn tranh trong khi di chuyển; null hiện lại tranh. */
  hide(id: string | null) {
    this.hidden = id;
    this.refresh();
  }

  /** Đường bao các khung, trừ khung có id `except`. */
  rects(except?: string): WallRect[] {
    const out: WallRect[] = [];
    for (const v of this.frames.values()) if (v.d.id !== except) out.push(frameRect(v.d));
    return out;
  }

  private refresh() {
    this.interactables.length = 0;
    for (const v of this.frames.values()) {
      v.group.visible = v.d.id !== this.hidden;
      if (v.group.visible) this.interactables.push(v.it);
    }
  }

  private build(d: Decoration, key: string): FrameView {
    const { group, picture } = buildFrame(d.w, d.h, d.frame);
    const it: Interactable = { kind: 'decor', decorId: d.id, x: 0, z: 0, radius: Math.max(1.6, d.w / 2 + 0.8) };
    group.userData.interact = it;
    this.group.add(group);
    const current = () => this.frames.get(d.id)?.picture === picture;
    loadPicture(d.url).then(
      (pic) => current() && showTexture(picture, pic.texture, pic.aspect),
      () => current() && showTexture(picture, brokenTexture(), 4 / 3),
    );
    return { d, key, group, picture, it };
  }

  private drop(v: FrameView) {
    this.group.remove(v.group);
    disposeFrame(v.group);
  }
}

// ---- Treo tranh ------------------------------------------------------------------------------------

/** Bức tranh bạn sắp treo, đi theo hướng ngắm, với quầng sáng xanh lá (vừa chỗ) hoặc đỏ (bị cản). */
export class Ghost {
  readonly group = new THREE.Group();
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private body: THREE.Group | null = null;
  private key = '';

  constructor() {
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flat({ color: '#06d6a0', transparent: true, opacity: 0.5, depthWrite: false }));
    this.halo.position.z = -0.002;
    this.group.add(this.halo);
    this.group.visible = false;
  }

  show(at: { wall: WallId; u: number; y: number; w: number; h: number; ok: boolean }, frame: number, texture: THREE.Texture, aspect: number) {
    const key = `${at.w}|${at.h}|${frame}|${texture.uuid}|${aspect}`;
    if (key !== this.key) {
      this.clearBody();
      const { group, picture } = buildFrame(at.w, at.h, frame);
      showTexture(picture, texture, aspect);
      this.body = group;
      this.group.add(group);
      this.key = key;
    }
    this.halo.scale.set(at.w + 2 * FRAME_BORDER + 0.16, at.h + 2 * FRAME_BORDER + 0.16, 1);
    this.halo.material.color.set(at.ok ? '#06d6a0' : '#ef476f');
    // Tại vị trí không treo được, tranh nổi ra phía trước để không bị bảng hoặc TV che khuất.
    placeOnWall(this.group, at.wall, at.u, at.y, at.ok ? 0.005 : 0.32);
    this.group.visible = true;
  }

  hide() {
    this.group.visible = false;
  }

  /** Giải phóng bức tranh đã hiển thị. */
  clear() {
    this.hide();
    this.clearBody();
  }

  private clearBody() {
    if (!this.body) return;
    this.group.remove(this.body);
    disposeFrame(this.body);
    this.body = null;
    this.key = '';
  }
}

/** Vị trí tia từ trong phòng chạm tường đầu tiên, trong phạm vi `maxDist` mét (mặc định là cả phòng). */
export function aimAtWall(ray: THREE.Ray, maxDist = 60): { wall: WallId; u: number; y: number } | null {
  const o = ray.origin;
  const d = ray.direction;
  // Chỉ xét từ bên trong: ở ban công hoặc dưới đường, các bức tường quay mặt về phía ngược lại.
  if (o.x < FLOOR.minX || o.x > FLOOR.maxX || o.z < FLOOR.minZ || o.z > FLOOR.maxZ || o.y < 0) return null;
  // Sàn tầng lửng che mọi thứ phía bên kia, dù nhìn từ trên hay dưới.
  if (d.y !== 0) {
    const t = (LOFT.y - 0.12 - o.y) / d.y;
    const x = o.x + d.x * t;
    const z = o.z + d.z * t;
    if (t > 0 && x > LOFT.minX && x < LOFT.maxX && z > LOFT.minZ && z < LOFT.maxZ) maxDist = Math.min(maxDist, t);
  }
  const hits: [WallId, number][] = [];
  if (d.z < 0) hits.push(['north', (FLOOR.minZ - o.z) / d.z]);
  if (d.z > 0) hits.push(['south', (FLOOR.maxZ - o.z) / d.z]);
  if (d.x < 0) hits.push(['west', (FLOOR.minX - o.x) / d.x]);
  if (d.x > 0) hits.push(['east', (FLOOR.maxX - o.x) / d.x]);
  let best: { wall: WallId; u: number; y: number } | null = null;
  let bestT = maxDist;
  for (const [wall, t] of hits) {
    if (!(t > 0 && t < bestT)) continue;
    const y = o.y + d.y * t;
    const u = wall === 'north' || wall === 'south' ? o.x + d.x * t : o.z + d.z * t;
    if (y < 0 || u < WALLS[wall].min || u > WALLS[wall].max || y > wallTop(wall, u)) continue;
    best = { wall, u, y };
    bestT = t;
  }
  return best;
}
