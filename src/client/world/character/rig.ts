import * as THREE from 'three';

// Các số đo chung của cơ thể và những bộ phận của Person hoặc Worker mà các tệp khác ở đây
// tạo tư thế, được lớp truyền vào (xem person.ts, worker.ts).

/** Độ cao hông của Person so với bàn chân khi đứng. Khi ngồi, hông đặt trên ghế và tầm mắt di chuyển theo. */
export const HIPS = 0.42;

/** Hướng thẳng xuống: hướng cánh tay buông thõng, từ đây xoay để hướng về bàn tay. */
export const DOWN = new THREE.Vector3(0, -1, 0);

/** Các bộ phận chuyển động của Person. Phía trước là +z, nên tay phải của nhân vật là armL, ở phía -x. */
export interface PersonRig {
  root: THREE.Group;
  body: THREE.Group;
  /** Lưới riêng của thân trên, nằm trên body. */
  torso: THREE.Object3D;
  head: THREE.Group;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
}

/** Các bộ phận chuyển động của nhân viên, cùng vật liệu da và đèn trạng thái. Phía trước là +z. */
export interface WorkerRig {
  root: THREE.Group;
  body: THREE.Group;
  skin: THREE.MeshToonMaterial;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  feet: THREE.Mesh[];
  pupils: THREE.Mesh[];
  bulb: THREE.MeshToonMaterial;
  bulbMesh: THREE.Mesh;
  /** Đạo cụ để diễn hoạt: giấy tờ trong tay và quả địa cầu cạnh máy tính xách tay (xem worker-props.ts). */
  props: THREE.Object3D[];
}
