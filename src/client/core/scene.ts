/**
 * Những gì văn phòng được vẽ lên và vẽ bằng: renderer trên canvas của nó, scene và các nguồn sáng,
 * camera, tòa nhà văn phòng, bầu trời và đồ trang trí ngày lễ.
 */
import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { store } from '../state';
import { Holiday } from '../world/holiday';
import { buildOffice } from '../world/office';
import type { Office } from '../world/types';
import { HAZE_MAX, Sky } from '../world/sky';
import type { Ctx } from './context';
import { noOutline } from './outline';

/** Camera nhìn xa bao nhiêu trong văn phòng: xa bằng khoảng cách sương mù tối đa, từ tầng cao nhất. */
export const FAR = HAZE_MAX + 20;
/** Camera nhìn rộng bao nhiêu (độ), trừ khi việc bạn đang làm quy định khác (xem ctx.view). */
export const FOV = 55;

/** Renderer, scene cùng ánh sáng và camera của nó, và những gì luôn có trong đó (xem createScene). */
export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  /** Vẽ scene với viền hoạt hình toon (xem drawFrame trong core/loop.ts). */
  readonly effect: OutlineEffect;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  /** Mặt trời ban ngày và mặt trăng ban đêm; bầu trời di chuyển nó (world/sky.ts). */
  readonly sun: THREE.DirectionalLight;
  readonly office: Office;
  readonly sky: Sky;
  /** Đồ trang trí Halloween hoặc Giáng sinh, hiện ra khi tòa nhà được trang hoàng cho dịp lễ (xem dressUp trong features/workers/views.ts). */
  readonly holiday: Holiday;
}

export function makeRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    console.error(err);
    return null;
  }
}

/** Không có WebGL ở đây (bị tắt, hoặc không có đồ họa hỗ trợ): chuyển sang giao diện 2D, không cần WebGL. */
export function noWebGL(): Promise<never> {
  location.replace('/lite?why=webgl');
  return new Promise(() => {});
}

/** Thiết lập renderer trên `canvas` và dựng scene: ánh sáng, camera, văn phòng, bầu trời. */
export function createScene(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer): Stage {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const effect = new OutlineEffect(renderer, { defaultThickness: 0.0032, defaultColor: [0.17, 0.18, 0.26] });

  const scene = new THREE.Scene();
  // Màu bầu trời và sương mù thay đổi theo thời gian trong ngày và thời tiết (world/sky.ts).
  scene.background = new THREE.Color('#bfe3ff');
  scene.fog = new THREE.Fog('#bfe3ff', 40, 90);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, FAR);

  const hemi = new THREE.HemisphereLight('#fff5e6', '#c9a27a', 1.5);
  const ambient = new THREE.AmbientLight('#ffffff', 0.5);
  scene.add(hemi, ambient);
  // Mặt trời ban ngày và mặt trăng ban đêm; bầu trời di chuyển nó (world/sky.ts).
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  sun.position.set(-8, 18, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  // Đủ rộng cho văn phòng, nhà xe bên dưới, ban công và bãi đỗ phía trước, bất kể mặt trời ở đâu.
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 1, far: 100 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const office = buildOffice();
  scene.add(office.group);
  const sky = new Sky(scene, { sun, hemi, ambient }, office.night, () => store.officeNow());
  // Đồ trang trí Halloween hoặc Giáng sinh, hiện ra khi tòa nhà được trang hoàng cho dịp lễ (xem dressUp).
  const holiday = new Holiday(office);
  scene.add(holiday.group);

  noOutline(office.group);
  noOutline(holiday.group);
  return { canvas, renderer, effect, scene, camera, hemi, ambient, sun, office, sky, holiday };
}

/** Bầu trời theo sát thời tiết và thời gian trong ngày của văn phòng, và có thể nghe tiếng sấm. */
export function installSky(ctx: Ctx) {
  const { sky } = ctx;
  store.on('sky', () => store.sky && sky.set(store.sky));
  sky.onThunder = (delay, loud) => ctx.sound.thunder(delay, loud);
}

/** Canvas và camera (cùng camera riêng cho đôi tay của bạn) vừa với cửa sổ và luôn tự điều chỉnh theo. */
export function fitWindow(ctx: Ctx) {
  function resize() {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    ctx.renderer.setSize(w, hgt, false);
    ctx.camera.aspect = w / hgt;
    ctx.camera.updateProjectionMatrix();
    ctx.hands.setAspect(w / hgt);
  }
  window.addEventListener('resize', resize);
  resize();
}
