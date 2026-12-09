import { GAME, scoreText } from '../../../shared/cabinet';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { store } from '../../state';
import { Cabinet } from './ui';
import { clip } from '../../ui/dom';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    cabinet: true;
  }
}

export interface CabinetDeps {
  /** Terminal của nhân viên: khi nhân viên của bạn cần hỗ trợ, trò chơi tạm dừng và hiện nút mở terminal. */
  openTerminal(id: string): void;
}

/** Máy trò chơi cạnh máy hát: chơi BLOCKFALL ở cự ly gần, người khác cùng tầng xem trên màn hình máy. */
export function installCabinet(ctx: Ctx, deps: CabinetDeps): Cabinet {
  // Máy trò chơi bên cạnh: chơi BLOCKFALL ở cự ly gần, người khác cùng tầng xem trên màn hình máy.
  const cabinet = new Cabinet(ctx.office.cabinet.screen, ctx.net, { openTerminal: (id) => deps.openTerminal(id), sound: (kind, lines) => ctx.sound.arcade(kind, lines) });
  ctx.ticks.add('play', ({ dt }) => cabinet.update(ctx.camera, dt));
  ctx.interactions.define('cabinet', {
    reach: 4,
    hint: () => {
      const c = store.cabinet;
      const f = store.cabinetFrame;
      if (c.player && c.player.id !== store.you) {
        const who = c.player.name;
        return { k: `${who}|${f?.score}`, parts: [hintTitle('🕹️ Máy trò chơi'), aside(`▶ ${clip(who, 24)} đang chơi${f ? ` · ${scoreText(f.score)}` : ''}`), key('E', 'Xem')] };
      }
      const left = cabinet.leftAt;
      const best = c.scores[0];
      const about = left !== null ? `ván của bạn đang tạm dừng ở ${scoreText(left)}` : best ? `🏆 ${clip(best.name, 24)} · ${scoreText(best.score)}` : 'chưa có điểm cao';
      return { k: `${left}|${best?.name}|${best?.score}`, parts: [hintTitle(`🕹️ ${GAME}`), aside(about), key('E', left !== null ? 'Tiếp tục' : 'Chơi')] };
    },
    use: onE(() => cabinet.play()),
  });
  // Khi camera ở sát màn hình máy, trò chơi chiếm trọn màn hình: không vẽ bàn tay che lên.
  ctx.view.add({ covers: () => cabinet.zoomed });
  return cabinet;
}
