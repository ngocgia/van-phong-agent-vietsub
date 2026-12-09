import * as THREE from 'three';
import type { Theme } from '../../../shared/protocol';
import { GRIME, beardColor, elfBoot, elfHat, elfWorker, zombieWorker, type Beard, type PeasantGarb } from '../costumes';
import type { WorkerRig } from './rig';

// Thay trang phục cho nhân viên: theo dịp lễ và mức độ mệt mỏi.

/** Màu đích để pha vào màu da của nhân viên thây ma. */
const ZOMBIE = new THREE.Color('#7fa36b');

/**
 * Thay trang phục lễ hội cho nhân viên (thây ma vào Halloween, yêu tinh vào Giáng sinh), hoặc chỉ giữ
 * màu da gốc, `color` (null). Các món mặc vào được lưu trong `outfit` để cởi ra sau.
 */
export function dressUp(rig: WorkerRig, theme: Theme | null, color: string, outfit: THREE.Object3D[]) {
  const wear = (parent: THREE.Object3D, o: THREE.Object3D) => {
    o.traverse((m) => ((m as THREE.Mesh).castShadow = true));
    parent.add(o);
    outfit.push(o);
  };
  rig.skin.color.set(color);
  if (theme === 'halloween') {
    rig.skin.color.lerp(ZOMBIE, 0.6).multiplyScalar(0.85);
    wear(rig.body, zombieWorker(rig.skin));
  } else if (theme === 'christmas') {
    wear(rig.body, elfHat());
    wear(rig.body, elfWorker(rig.skin));
    for (const f of rig.feet) wear(f, elfBoot());
  }
}

/** Bộ râu với mức mọc `age` (0 đến 1): dài hơn và bạc hơn, kèm ria mép, lông mày và bọng mắt. */
export function growBeard(w: Beard, age: number) {
  w.group.visible = age > 0.02;
  beardColor(age, w.hair.color);
  w.chin.scale.set(1.2 * (0.45 + 0.55 * Math.min(1, age * 3)), 0.75 * (0.45 + 0.55 * Math.min(1, age * 3)), 0.45);
  w.hang.visible = age > 0.08;
  // Râu mọc từ một chòm ngắn dưới cằm xuống tận tầng; áo rộng phồng ra nên râu hơi nghiêng ra ngoài khi dài thêm.
  w.hang.scale.set(0.7 + 0.3 * Math.min(1, age * 2), 0.08 + 0.5 * age, 1);
  w.hang.rotation.x = 0.06 - 0.12 * age;
  w.mustache.visible = age > 0.05;
  w.brows.visible = age > 0.45;
  w.bags.visible = age > 0.6;
}

/** Quần áo nông dân với mức sờn cũ `age`: bẩn hơn và có các miếng vá. */
export function wearGarb(garb: PeasantGarb, age: number) {
  garb.cloth.color.copy(garb.clean).lerp(GRIME, 0.5 * age);
  for (const p of garb.patches) p.part.visible = age >= p.at;
}
