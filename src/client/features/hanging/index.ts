/**
 * Treo tranh lên tường của tầng này (F), di chuyển tranh và xem kỹ tranh đã treo.
 * Các bức tranh do gallery quản lý (xem gallery.ts).
 */
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { Hanger } from './controller';
import { store } from '../../state';
import { h, toast } from '../../ui/dom';
import type { Gallery } from './world';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    decor: true;
  }
}

export { installGallery } from './gallery';

export interface HangingDeps {
  /** Các bức tranh trên tường (xem installGallery). */
  gallery: Gallery;
  /** Phát động tác vươn tay cho tay và nhân vật của bạn, đồng thời hiển thị cho mọi người khác. */
  reach(): void;
}

export function installHanging(ctx: Ctx, deps: HangingDeps) {
  const hanger = new Hanger(ctx.net, ctx.camera, ctx.canvas, ctx.player, ctx.office, deps.gallery);
  ctx.scene.add(hanger.ghost.group);
  hanger.onChange = () => {
    ctx.hud.refresh();
    ctx.hint.invalidate();
  };
  ctx.activities.add({
    id: 'hanger',
    active: () => hanger.active,
    // Cất tranh khi làm việc khác, trừ khi đi đến chỗ ai đó vì vẫn có thể vừa đi vừa cầm tranh.
    stop: (why) => {
      if (why !== 'walk') hanger.cancel();
    },
    key: (e) => {
      if (!hangingKey(e.code)) return false;
      e.preventDefault();
      return true;
    },
    hint: (el) => renderHangHint(el),
  });
  ctx.ticks.add('world', () => hanger.update());
  ctx.interactions.define('decor', {
    reach: 9,
    hint: (it) => {
      const d = store.decor.find((x) => x.id === it.decorId);
      return { k: `${d?.title}|${d?.by}`, parts: [hintTitle(`🖼️ ${d?.title || 'Một bức tranh'}`), d ? aside(`người treo: ${d.by}`) : '', key('E', 'Xem kỹ')] };
    },
    use: onE((it) => {
      if (it.decorId) hanger.view(it.decorId);
    }),
  });

  /** Các phím dùng khi treo tranh. Di chuyển, trò chuyện và thoại vẫn hoạt động bình thường. */
  function hangingKey(code: string): boolean {
    switch (code) {
      case 'Escape':
      case 'KeyF':
        hanger.cancel();
        return true;
      case 'KeyE':
      case 'Enter':
        deps.reach();
        hanger.place();
        return true;
      case 'BracketLeft':
      case 'Minus':
        hanger.resize(-1);
        return true;
      case 'BracketRight':
      case 'Equal':
        hanger.resize(1);
        return true;
    }
    return false;
  }

  function renderHangHint(el: HTMLElement) {
    const spot = hanger.spot;
    ctx.hint.draw(el, `hang|${hanger.moving}|${spot ? spot.ok : '-'}`, () => {
      const title = !spot ? '🖼️ Hướng vào tường' : !spot.ok ? "🚫 Có vật cản" : hanger.moving ? '🖼️ Đang di chuyển tranh' : '🖼️ Đang treo tranh';
      return [h('span.title', {}, title), key('Nhấp', 'Treo'), key('Cuộn', 'Kích thước'), key('Esc', 'Hủy')];
    });
  }

  /** F: treo tranh lên tường của tầng này. Trên mái không có tường để treo tranh. */
  function startHanging() {
    if (ctx.upTop()) return toast('Ở đây không có tường để treo tranh — hãy đi thang máy xuống một tầng bên dưới', 'warn');
    if (!ctx.inOffice()) return toast(`${ctx.plan().icon} Tường của ${ctx.plan().name} đã có tranh — hãy treo tranh trong văn phòng`, 'warn');
    hanger.start();
  }

  return { hanger, startHanging };
}
