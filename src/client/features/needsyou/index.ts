/**
 * Nhân viên cần bạn là điều duy nhất trong văn phòng không thể chờ đợi, nên luôn nổi bật với
 * đèn hiệu trên bàn có thể thấy từ bên kia phòng, dải thông báo dưới thanh trên cùng cho biết
 * ai cần bạn và vì sao, ánh chớp quanh viền màn hình cùng chuông báo khi bắt đầu yêu cầu, và
 * (nếu bạn bật) lời nhắc cho đến khi có người mở terminal của nhân viên đó.
 */
import * as THREE from 'three';
import type { Ctx } from '../../core/context';
import type { Parts } from '../../core/parts';
import { needingYou } from '../../nextup';
import { store } from '../../state';
import { $ } from '../../ui/dom';
import { bannerText, Fresh, Reminders, waitKey } from './logic';
import { Banner } from './ui';
import { Beacon } from './world';

/** Khoảng cách gần (m) khiến ánh sáng đèn hiệu tắt hẳn và khoảng cách xa khiến nó sáng nhất. */
const NEAR = 3;
const FAR = 6.5;
/** Độ sâu đặt nhân viên đang đứng xuống dưới sàn để chân chạm sàn (như FEET trong world/court.ts). */
const FEET = 0.07;

/** Theo dõi nhân viên để cập nhật dải thông báo, ánh chớp và chuông báo, đồng thời đăng ký nhịp cập nhật đèn hiệu ('others', sau nhịp của nhân viên). */
export function installNeedsYou(ctx: Ctx, parts: Pick<Parts, 'views' | 'waiting'>) {
  const { scene, camera, sound, settings, player, reduceMotion } = ctx;
  const fresh = new Fresh();
  const reminders = new Reminders();
  /** Các lượt chờ đã ẩn dải thông báo (xem waitKey): hiện lại khi người khác cần bạn hoặc một người trong số này yêu cầu lại. */
  const hidden = new Set<string>();
  const beacons = new Map<string, Beacon>();

  const banner = new Banner($('hud'), {
    go: (id) => parts.waiting.goToWorker(id),
    hide: () => {
      for (const w of needingYou(store.workers.values())) hidden.add(waitKey(w));
      paintBanner();
    },
  });

  function paintBanner() {
    const asking = needingYou(store.workers.values());
    for (const key of hidden) if (!asking.some((w) => waitKey(w) === key)) hidden.delete(key);
    banner.show(bannerText(asking.filter((w) => !hidden.has(waitKey(w))), Date.now()));
  }

  function sync() {
    // Bỏ qua những người đã yêu cầu khi trang thấy họ lần đầu (tải lại trang, vừa đến một tầng).
    if (fresh.take(store.workers).length) {
      banner.flash();
      if (settings.needsYouSound !== 'off') {
        sound.needsYou();
        reminders.rang(performance.now());
      }
    }
    for (const [id, b] of beacons) {
      if (store.workers.get(id)?.status === 'needs_input') continue;
      b.dispose();
      beacons.delete(id);
    }
    for (const w of needingYou(store.workers.values())) {
      if (beacons.has(w.id)) continue;
      const b = new Beacon();
      b.root.visible = false;
      scene.add(b.root);
      beacons.set(w.id, b);
    }
    paintBanner();
  }
  store.on('workers', sync);

  // Nhân viên ở tầng khác: mỗi người đang yêu cầu ở đó có thời gian chờ riêng trước lời nhắc đầu tiên.
  store.on('floor', () => reminders.quiet());

  // Thời gian chờ vẫn tăng và lời nhắc vẫn lặp lại, dù có vẽ khung hình hay không.
  setInterval(() => {
    const asking = needingYou(store.workers.values());
    if (asking.length) paintBanner();
    if (reminders.due(asking, performance.now()) && settings.needsYouSound === 'remind') sound.needsYou(true);
  }, 1000);

  const at = new THREE.Vector3();
  const ground = new THREE.Vector3();
  const size = new THREE.Vector3();
  ctx.ticks.add('others', ({ t }) => {
    for (const [id, b] of beacons) {
      const v = parts.views.workerViews.get(id);
      const root = v?.model.root;
      // Không được vẽ (đang đi vào hoặc tầng bị khuất khi nhìn từ mái): đèn hiệu cũng không hiện.
      b.root.visible = !!root && inView(root, scene);
      if (!root || !b.root.visible) continue;
      root.getWorldPosition(at);
      // Khi ngồi, lấy sàn nơi đặt bàn; khi đi lại (trong lâu đài), lấy sàn dưới chân.
      const desk = ctx.world().desks.get(v.deskId);
      const floor = desk && root.parent === desk.seatAnchor ? desk.group.getWorldPosition(ground).y : at.y + FEET;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      const near = 1 - Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR)));
      // Kích thước nhân viên phụ thuộc vào ghế, thẻ của họ cũng vậy.
      const top = at.y + topOf(root) * root.getWorldScale(size).y;
      b.update(at, floor, top, camera.position.distanceTo(at), t, near, reduceMotion.matches);
    }
  });

  return { beacons };
}

/** Độ cao tính từ chân nhân viên đến đỉnh thẻ, bong bóng hoặc tên phía trên đầu. */
function topOf(root: THREE.Object3D): number {
  let top = 1.7;
  for (const c of root.children) {
    const s = c as THREE.Sprite;
    if (s.isSprite && s.visible) top = Math.max(top, s.position.y + s.scale.y * (1 - s.center.y));
  }
  return top;
}

/** Kiểm tra `o` có trong cảnh và không đối tượng chứa nó nào bị ẩn. */
function inView(o: THREE.Object3D, scene: THREE.Scene): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) return false;
    if (p === scene) return true;
  }
  return false;
}
