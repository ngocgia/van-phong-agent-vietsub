/** Kính thiên văn của văn phòng trên gác lửng, nhìn xuống tầng nhân viên: nhấn E để nhìn qua kính. */
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { TelescopeView } from './controller';
import { $, modalOpen } from '../../ui/dom';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    telescope: true;
  }
}

export interface TelescopeDeps {
  /** Bỏ chọn đối tượng đang được trỏ tới (xem bước cập nhật ngắm trong input/pointer.ts). */
  clearTarget(): void;
  /** Trả quyền điều khiển bàn phím và chuột ở góc nhìn thứ nhất cho trò chơi (xem backToGame trong input/focus.ts). */
  backToGame(): void;
}

/** Đăng ký bộ chặn phím đầu tiên: cài đặt trước mọi bộ chặn khác. */
export function installTelescope(ctx: Ctx, deps: TelescopeDeps): TelescopeView {
  const telescope = new TelescopeView(
    ctx.camera,
    $('telescope-view'),
    $('telescope-exit'),
    window,
    () => {
      const player = ctx.player;
      player.enabled = false;
      player.clearKeys();
      player.stopWalking();
      player.yieldMouse();
      document.body.classList.add('telescope-active');
      $('telescope-view').setAttribute('aria-hidden', 'false');
      deps.clearTarget();
      ctx.hint.invalidate();
    },
    () => {
      document.body.classList.remove('telescope-active');
      $('telescope-view').setAttribute('aria-hidden', 'true');
      ctx.player.enabled = !modalOpen() && !ctx.trip();
      ctx.player.clearKeys();
      ctx.hint.invalidate();
      if (!modalOpen()) setTimeout(deps.backToGame, 0);
    },
  );
  // Khi nhìn qua kính thiên văn, Esc, E hoặc F giúp thoát ra, còn mọi phím đều không thực hiện hành động nào khác.
  ctx.keys.add('guard', (e) => {
    if (!telescope.active) return false;
    if (e.code === 'Escape' || e.code === 'KeyE' || e.code === 'KeyF') telescope.exit();
    e.preventDefault();
    return true;
  });
  ctx.interactions.define('telescope', {
    reach: 3.5,
    hint: () => ({ k: '', parts: [hintTitle('🔭 Kính thiên văn văn phòng'), aside('nhìn xuống tầng nhân viên'), key('E', 'Nhìn qua kính')] }),
    use: onE(() => telescope.enter()),
  });
  // Khi nhìn qua kính, góc nhìn thuộc về kính thiên văn (sau khi bạn di chuyển và camera di chuyển theo), và
  // góc nhìn chiếm toàn bộ màn hình: không vẽ bàn tay đè lên.
  ctx.view.add({ update: () => telescope.update(), covers: () => telescope.active });
  return telescope;
}
