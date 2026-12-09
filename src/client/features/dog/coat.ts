import type * as THREE from 'three';
import { DOG_COATS, DOG_COAT_GLOW } from '../../../shared/dog';

/** Tô ba vật liệu lông của chó (xem coatMats của Dog) theo bộ lông `n`, màu trắng phát sáng nhẹ để vẫn trắng lúc chạng vạng. */
export function paintCoat(mats: readonly THREE.MeshToonMaterial[], n: number) {
  const coat = n % DOG_COATS.length;
  DOG_COATS[coat].forEach((c, i) => {
    mats[i].color.set(c);
    mats[i].emissive.set(c).multiplyScalar(DOG_COAT_GLOW[coat] ?? 0);
  });
}
