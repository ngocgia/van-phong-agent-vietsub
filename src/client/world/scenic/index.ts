import * as THREE from 'three';
import { FARM, LIGHTHOUSE } from '../../../shared/scenic';
import type { Collider } from '../types';
import type { Fixture, StreetSite } from '../office/fixture';
import type { NightParts } from '../outside';
import { hazeReach } from '../sky';
import { mergeByColor } from '../toon';
import { buildCoast } from './coast';
import { buildFarm } from './farm';
import { G, makeKit } from './kit';
import { buildMountains } from './mountains';
import { buildRoad, buildSigns } from './road';
import { plantTrees } from './trees';
import { buildTunnel } from './tunnel';
import { buildWater } from './water';

// Tuyến đường vòng ngắm cảnh (xem shared/scenic.ts), ở dưới phố: con đường đồng quê và những gì bạn
// lái xe ngang qua. Một nông trại trên đường ra khỏi thị trấn về phía đông, rồi đến rừng thông và con suối dưới
// cầu; dãy núi phía nam với tuyết phủ trên đỉnh, hồ nước dưới chân núi và đường hầm xuyên qua một
// nhánh núi; dọc bờ biển là bãi cát, biển và cầu tàu, ngọn hải đăng trên mũi đá; rồi
// trở về thị trấn từ phía tây. Tất cả được tạo một lần và gộp theo vật liệu, lần lượt từng ô bản đồ
// để không vẽ những gì khuất trong sương (xem cull), và hạ xuống cùng đường phố (xem setLevel).
//
// Mỗi đoạn được dựng bởi một tệp riêng nằm cạnh tệp này (con đường và biển báo, nông trại,
// mặt nước, núi, đường hầm, bờ biển, rồi cây cối bao quanh), đưa vào bộ công cụ mà
// kit.ts tạo ra; mỗi đoạn trả về các phần chuyển động của nó để update cập nhật.

export interface Scenic {
  /** Con đường và mọi thứ dọc đường (chữ trên biển báo không được gộp). */
  group: THREE.Group;
  /** Cánh cối xay gió, tia sáng hải đăng, thuyền nhấp nhô và mặt nước chuyển động: `t` tính bằng giây. */
  update(t: number): void;
  /**
   * Chỉ vẽ những gì đủ gần để nhìn từ `eye` xuyên qua sương (rìa xa của sương ở mặt đường
   * là `far`, và mặt đường thấp hơn `street`): phần còn lại không được vẽ.
   */
  cull(eye: THREE.Vector3, street: number, far: number): void;
}

/** Dựng tuyến đường vòng ngắm cảnh vào `group` (nhóm `ground` của văn phòng), các khối va chạm vào `colliders`, đèn vào `night`. */
export function buildScenic(group: THREE.Group, colliders: Collider[], night: NightParts): Scenic {
  const { kit, seen } = makeKit(group, colliders, night);
  const { root, labels, parts, silo, mill, light, cullable, around } = kit;
  // Dựng từng phần, lần lượt lấy số từ kit.rand: phải theo thứ tự này, nếu không cây sẽ đổi vị trí.
  const road = buildRoad(kit);
  buildSigns(kit);
  const { sails } = buildFarm(kit);
  const { waters, surf } = buildWater(kit, road);
  buildMountains(kit);
  buildTunnel(kit, road);
  const { boats, beam } = buildCoast(kit);
  plantTrees(kit);

  // Gộp theo vật liệu từng ô bản đồ để không cần vẽ những gì khuất trong sương.
  const TILE = 120;
  const byTile = new Map<string, THREE.Group>();
  for (const g of Object.values(parts)) {
    for (const child of [...g.children]) {
      const key = `${Math.floor(child.position.x / TILE)},${Math.floor(child.position.z / TILE)}`;
      let t = byTile.get(key);
      if (!t) byTile.set(key, (t = new THREE.Group()));
      t.add(child);
    }
  }
  for (const [key, g] of byTile) {
    const [tx, tz] = key.split(',').map(Number);
    const merged = mergeByColor(g);
    root.add(merged);
    // Cây ở rìa ô có thể vươn ra ngoài ô một chút.
    cullable(merged, tx * TILE - 10, (tx + 1) * TILE + 10, tz * TILE - 10, (tz + 1) * TILE + 10);
  }
  for (const [g, x, z, r, above] of [
    [silo, FARM.silo.x, FARM.silo.z, 4, 16],
    [mill, FARM.windmill.x, FARM.windmill.z, 6, 17],
    [light, LIGHTHOUSE.x, LIGHTHOUSE.z, 12, 26],
  ] as const) {
    const merged = mergeByColor(g);
    root.add(merged);
    around(merged, x, z, r, above);
  }
  for (const label of [...labels.children]) around(label, label.position.x, label.position.z, 4);

  return {
    group: root,
    cull(eye: THREE.Vector3, street: number, far: number) {
      const up = eye.y - street;
      for (const t of seen) {
        const reach = hazeReach(Math.max(up, t.above), far) + 10;
        const dx = Math.max(t.minX - eye.x, 0, eye.x - t.maxX);
        const dz = Math.max(t.minZ - eye.z, 0, eye.z - t.maxZ);
        t.obj.visible = dx * dx + dz * dz < reach * reach;
      }
    },
    update(t: number) {
      sails.rotation.z = -t * 0.7;
      beam.rotation.y = t * 0.8;
      for (const b of boats) {
        b.g.position.y = G - 0.3 + Math.sin(t * 1.3 + b.phase) * 0.12;
        b.g.rotation.z = Math.sin(t * 0.9 + b.phase) * 0.06;
      }
      for (const w of waters) w.offset.set((t * 0.015) % 1, (t * 0.006) % 1);
      for (const m of surf) m.opacity = 0.45 + 0.3 * Math.sin(t * 0.9);
    },
  };
}

declare module '../types' {
  interface OfficeHandles {
    /** Tuyến đường vòng ngắm cảnh nối hai đầu phố và mọi thứ dọc đường. */
    scenic: Scenic;
  }
}

/** Từ hai đầu phố là tuyến đường vòng ngắm cảnh: nông trại, rừng thông, dãy núi và bãi biển. */
export const scenic: Fixture<'scenic', StreetSite> = (site) => {
  const built = buildScenic(site.ground, site.groundColliders, site.get('night'));
  return { handle: { scenic: built }, update: (t) => built.update(t) };
};
