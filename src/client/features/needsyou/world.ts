import * as THREE from 'three';

// Đèn hiệu trên nhân viên cần bạn: ghim đỏ có dấu "!" phía trên thẻ, một cột sáng
// vươn lên từ bàn và các vòng lan ra trên sàn xung quanh. Đèn hiệu cần được nhìn thấy
// từ đầu kia văn phòng, nên mờ dần khi bạn đến gần để đọc yêu cầu của nhân viên.

const RED = '#ef476f';
const INK = '#2b2d42';
/** Ánh sáng đỏ đậm hơn ghim: nó trong suốt và các bức tường phía sau có tông ấm. */
const LIGHT = '#ff2d5f';
/** Chiều cao cột sáng (m): vượt đỉnh mọi thẻ nhưng chưa chạm trần văn phòng. */
const BEAM_HEIGHT = 5.6;
/**
 * Ghim: chiều rộng và cao (m), khoảng cách từ mũi ghim đến phía trên thẻ nhân viên và cách nó
 * lớn dần theo khoảng cách để không quá nhỏ: giữ nguyên kích thước đến `full` m, sau đó giữ kích thước
 * biểu kiến như tại đó, phóng lớn tối đa `most` lần.
 */
const PIN = { w: 0.5, h: 0.645, gap: 0.12, full: 6, most: 3 };
/** Các vòng trên sàn: số lượng, phạm vi lan của mỗi vòng (m) và thời gian lan tính bằng giây. */
const RINGS = { n: 2, from: 0.6, to: 2.3, every: 2 };

let pinTexture: THREE.CanvasTexture | undefined;
let beamTexture: THREE.CanvasTexture | undefined;
let beamShape: THREE.CylinderGeometry | undefined;
let ringShape: THREE.RingGeometry | undefined;

/** Hình ghim: giọt đỏ hướng mũi xuống, viền mực và dấu "!" trắng bên trong. */
function pinPicture(): THREE.CanvasTexture {
  if (pinTexture) return pinTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 248;
  canvas.height = 320;
  const c = canvas.getContext('2d')!;
  const cx = 124;
  const cy = 112;
  const r = 100;
  c.beginPath();
  c.arc(cx, cy, r, Math.PI * 0.82, Math.PI * 0.18);
  c.lineTo(cx, 308);
  c.closePath();
  c.fillStyle = RED;
  c.fill();
  c.lineWidth = 14;
  c.lineJoin = 'round';
  c.strokeStyle = INK;
  c.stroke();
  c.fillStyle = '#ffffff';
  c.font = '900 150px Nunito, ui-rounded, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('!', cx, cy + 8);
  pinTexture = new THREE.CanvasTexture(canvas);
  pinTexture.colorSpace = THREE.SRGBColorSpace;
  pinTexture.anisotropy = 4;
  return pinTexture;
}

/**
 * Ánh sáng cột từ sàn lên: mờ tại chỗ nhân viên và máy tính xách tay để vẫn nhìn thấy chúng
 * xuyên qua, sáng nhất phía trên đầu nơi chỉ có không khí và tắt dần ở đỉnh.
 */
function beamPicture(): THREE.CanvasTexture {
  if (beamTexture) return beamTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const fade = c.createLinearGradient(0, 128, 0, 0);
  fade.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
  fade.addColorStop(0.3, 'rgba(255, 255, 255, 0.42)');
  fade.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
  fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.fillStyle = fade;
  c.fillRect(0, 0, 4, 128);
  beamTexture = new THREE.CanvasTexture(canvas);
  beamTexture.colorSpace = THREE.SRGBColorSpace;
  return beamTexture;
}

/** Màu đỏ trong suốt được vẽ phủ lên phòng mà không che khuất phía sau và không có viền mực. */
function glow(map?: THREE.Texture): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color: LIGHT, map, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  mat.userData.outlineParameters = { visible: false };
  return mat;
}

export class Beacon {
  /** Đặt trong cảnh, không gắn vào nhân viên: luôn thẳng đứng và giữ nguyên kích thước dù nhân viên làm gì. */
  readonly root = new THREE.Group();
  private readonly pin: THREE.Sprite;
  private readonly beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];

  constructor() {
    this.pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinPicture(), transparent: true, depthWrite: false }));
    // Mũi ghim nằm đúng tại vị trí đặt ghim.
    this.pin.center.set(0.5, 0);
    // Vẽ cùng thẻ và bong bóng (xem textSprite và cardSprite trong world/toon.ts), nên thẻ của nhân viên gần hơn sẽ che nó.
    this.pin.renderOrder = 10;
    beamShape ??= new THREE.CylinderGeometry(0.4, 0.55, 1, 24, 1, true).translate(0, 0.5, 0);
    this.beam = new THREE.Mesh(beamShape, glow(beamPicture()));
    ringShape ??= new THREE.RingGeometry(0.88, 1, 56).rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS.n; i++) this.rings.push(new THREE.Mesh(ringShape, glow()));
    this.root.add(this.beam, ...this.rings, this.pin);
  }

  /**
   * Vị trí nhân viên ở khung hình này và hình dáng khi nhìn từ chỗ bạn. `at` là vị trí nhân viên (gần
   * chân), `floor` là sàn bên dưới và `top` là đỉnh thẻ, cả hai đều là độ cao trong
   * thế giới; `away` là khoảng cách đến camera (m). `near` từ 0 ở bên kia phòng đến 1 khi bạn
   * ở ngay cạnh; `calm` dành cho người bật giảm chuyển động: không nhấp nháy hay lan rộng.
   */
  update(at: THREE.Vector3, floor: number, top: number, away: number, t: number, near: number, calm: boolean) {
    this.root.position.set(at.x, floor, at.z);
    const beat = calm ? 0 : Math.sin(t * 6.4);
    const size = (1 + beat * 0.09) * Math.min(PIN.most, Math.max(1, away / PIN.full));
    this.pin.scale.set(PIN.w * size, PIN.h * size, 1);
    this.pin.position.y = top - floor + PIN.gap + (calm ? 0 : Math.sin(t * 3.2) * 0.06);
    // Khi ở gần, ánh sáng chỉ che tầm nhìn giữa bạn và máy tính xách tay.
    const far = 1 - near;
    this.beam.scale.y = BEAM_HEIGHT;
    this.beam.material.opacity = (0.64 + beat * 0.14) * far;
    this.beam.visible = far > 0.02;
    this.rings.forEach((ring, i) => {
      const p = calm ? 0.4 : (t / RINGS.every + i / RINGS.n) % 1;
      ring.scale.setScalar(RINGS.from + (RINGS.to - RINGS.from) * p);
      ring.position.y = 0.03 + i * 0.004;
      ring.material.opacity = (calm ? 0.7 : (1 - p) ** 1.4 * 0.9) * (1 - near * 0.6);
      ring.visible = !calm || i === 0;
    });
  }

  /** Giải phóng vật liệu riêng; hình khối và hình ảnh được mọi đèn hiệu dùng chung. */
  dispose() {
    this.root.removeFromParent();
    this.pin.material.dispose();
    this.beam.material.dispose();
    for (const ring of this.rings) ring.material.dispose();
  }
}
