// Phòng thử đồ vật, dùng để kiểm tra bằng mắt các đồ vật dựng từ Blender (chỉ chạy trong Vite dev, không build:
// http://localhost:5173/lab/props.html). Mỗi đồ vật được dựng bởi chính mã của văn phòng, nên thứ hiển thị ở đây
// chính là thứ hiển thị trong văn phòng. Tham số truy vấn:
//   show=<name>        chỉ hiện đồ vật đó ở góc cận cảnh (một trong các tên của SHOW); không có thì xếp tất cả thành một hàng
//   view=<radians>     góc nhìn của camera quanh đồ vật (0 nhìn từ +z, hướng mặt trước của mô hình;
//                      mặc định là góc ba phần tư cho một đồ vật, gần như chính diện cho cả hàng)
//   height=<m>         độ cao của camera so với tâm đồ vật (mặc định cao hơn một chút)
//   dist=<m>           khoảng cách lùi của camera (mặc định: đủ xa để vừa khung hình)
//   t=<seconds>        chạy hàm update của đồ vật (nếu có) ở 60 fps tới thời điểm t, rồi vẽ một khung hình
//   floor=0            ẩn mặt sàn, chỉ giữ lưới để xem phần nằm dưới sàn
// Sau khi vẽ xong, window.__ready chứa kích thước, số tam giác, số lần vẽ và tên vật liệu của từng đồ vật.

import * as THREE from 'three';
import { DESKS } from '../../shared/layout';
import { buildCabinet } from '../features/cabinet/world';
import { supercar } from '../features/cars/world';
import { buildGong } from '../features/gong/world';
import { buildJukebox } from '../features/jukebox/world';
import { buildKitchen } from '../world/kitchen';
import { preloadModels } from '../world/models';
import { DESK_BOOKS, FLOOR_PLANTS, buildDesk, coffeeTable, deskBooks, deskMug, loungeCouch, plant, pouf } from '../world/office';
import { toon } from '../world/toon';
import { ready, stage } from './stage';

/** Đồ vật hiển thị trong phòng thử: đối tượng đưa vào cảnh và hàm cập nhật mỗi khung hình nếu có. */
interface Shown {
  object: THREE.Object3D;
  update?: (dt: number, t: number) => void;
}

/** Mọi đồ vật được dựng theo đúng cách văn phòng dựng. Thêm đồ vật mới tại đây. */
const SHOW: Record<string, () => Shown> = {
  jukebox: () => {
    const j = buildJukebox();
    j.show(true, 'Nhạc phòng thử');
    return { object: j.group, update: (dt, t) => j.update(t, dt, Math.max(0, 1 - ((t * 2) % 1) * 4)) };
  },
  gong: () => {
    const g = buildGong();
    g.strike(1);
    return { object: g.group, update: (dt) => g.update(dt) };
  },
  cabinet: () => ({ object: buildCabinet().group }),
  kitchen: () => ({ object: buildKitchen().group }),
  plants: () => {
    // Các chậu cây đặt sàn ở tỉ lệ 1 xếp cạnh nhau, tiếp theo là chậu sen đá đặt bàn để so sánh. Có tham số
    // riêng: plant=<species> chỉ giữ lại đúng loài đó.
    const object = new THREE.Group();
    const at = [0, 1.15, 2.25, 3];
    [...FLOOR_PLANTS, 'succulent' as const].forEach((species, i) => {
      if (!q.has('plant') || q.get('plant') === species) object.add(plant(species).translateX(at[i]));
    });
    return { object };
  },
  desk_props: () => {
    // Chiếc cốc (theo màu ghế đầu tiên) và mọi kiểu xếp sách đặt cạnh nhau. desks=1 sẽ đặt chúng
    // lên bàn thật do buildDesk dựng: chiếc bàn đầu tiên có cốc, và ba bàn đầu tiên
    // có sách, mỗi bàn một kiểu xếp.
    const object = new THREE.Group();
    if (q.get('desks') === '1') {
      [0, 2, 5, 8].forEach((index, i) => {
        const desk = buildDesk({ ...DESKS[index], x: i * 2.5, z: 0, rotY: 0 }, index, toon('#e8a87c'));
        desk.vacancy.visible = false;
        object.add(desk.group);
      });
    } else {
      [deskMug('#ff8a5b'), ...DESK_BOOKS.map((_, i) => deskBooks(i))].forEach((p, i) => object.add(p.translateX(i * 0.36)));
    }
    return { object };
  },
  lounge: () => {
    // Các món đồ khu vực nghỉ xếp cạnh nhau đúng như màu trong văn phòng: ghế sofa kèm hai gối, bàn
    // trà, và ghế đôn ở từng phiên bản màu.
    const object = new THREE.Group();
    const at = [0, 3.5, 5.3, 6.6];
    [loungeCouch(), coffeeTable(), pouf('#06d6a0'), pouf('#ffd166')].forEach((o, i) => object.add(o.translateX(at[i])));
    return { object };
  },
  lambo: () => ({ object: supercar('lambo', '#ffd166').root }),
  ferrari: () => ({ object: supercar('ferrari', '#ef476f').root }),
};

const q = new URLSearchParams(location.search);
const only = q.get('show');
const names = only ? [only] : Object.keys(SHOW);
const stepTo = q.has('t') ? Number(q.get('t')) : null;
const { scene, camera, renderer, render } = stage(document.getElementById('c') as HTMLCanvasElement, q.get('floor') !== '0');

await preloadModels();
const shown = names.map((name) => {
  const make = SHOW[name];
  if (!make) throw new Error(`No prop called ${name} (there's ${Object.keys(SHOW).join(', ')})`);
  return { name, ...make() };
});

// Xếp cạnh nhau dọc trục x, mỗi món rộng bằng kích thước của nó cộng khoảng hở, căn giữa trước sau.
const boxes = shown.map((s) => new THREE.Box3().setFromObject(s.object));
let x = 0;
shown.forEach((s, i) => {
  const size = boxes[i].getSize(new THREE.Vector3());
  s.object.position.x += x - boxes[i].min.x;
  s.object.position.z -= (boxes[i].min.z + boxes[i].max.z) / 2;
  x += size.x + 0.8;
  scene.add(s.object);
});
const all = new THREE.Box3();
for (const s of shown) all.expandByObject(s.object);
const middle = all.getCenter(new THREE.Vector3());
const extent = all.getSize(new THREE.Vector3());

/** Xoay quanh các đồ vật theo góc `view`, lùi đủ xa để tất cả vừa khung ngang và dọc. */
function aim() {
  const view = Number(q.get('view') ?? (only ? 0.6 : 0.15));
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const fit = Math.max(extent.y / 2 / tan, extent.x / 2 / (tan * camera.aspect)) * 1.25 + extent.z / 2;
  const d = q.has('dist') ? Number(q.get('dist')) : fit;
  const up = q.has('height') ? Number(q.get('height')) : d * 0.25;
  camera.position.set(middle.x + Math.sin(view) * d, middle.y + up, middle.z + Math.cos(view) * d);
  camera.lookAt(middle);
  camera.updateProjectionMatrix();
}
aim();
addEventListener('resize', () => aim());

function facts() {
  const out: Record<string, unknown> = {};
  shown.forEach((s, i) => {
    const materials = new Set<string>();
    let tris = 0;
    let draws = 0;
    s.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      draws += Array.isArray(m.material) ? m.material.length : 1;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat.name || (mat as THREE.MeshToonMaterial).color?.getHexString?.() || mat.type);
      const g = m.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    const size = boxes[i].getSize(new THREE.Vector3());
    out[s.name] = { size: size.toArray().map((v) => +v.toFixed(3)), tris, draws, materials: [...materials] };
  });
  return out;
}

let t = 0;
const step = (dt: number) => {
  t += dt;
  for (const s of shown) s.update?.(dt, t);
};
if (stepTo !== null) {
  for (let i = 0; i < Math.round(stepTo * 60); i++) step(1 / 60);
  render();
  ready({ props: facts(), calls: renderer.info.render.calls });
} else {
  let last = performance.now();
  const frame = (now: number) => {
    step(Math.min((now - last) / 1000, 0.1));
    last = now;
    render();
    requestAnimationFrame(frame);
  };
  frame(last);
  ready({ props: facts(), calls: renderer.info.render.calls });
}
