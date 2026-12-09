/** Giá sách: đọc tài liệu dự án với cuốn sách trên tay (và tiếng sột soạt khi lật trang). */
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { saveSettings, store } from '../../state';
import { openBookshelf } from './ui';
import { clip, toast } from '../../ui/dom';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    bookshelf: true;
  }
}

/** Dự án trên GitHub, lấy từ remote origin của tầng nếu dự án nằm ở đó. */
function githubUrl(remote?: string): string | undefined {
  const m = /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(remote ?? '');
  return m ? `https://github.com/${m[1]}` : undefined;
}

export function installBookshelf(ctx: Ctx) {
  const { settings } = ctx;

  function showBookshelf() {
    if (!store.floor) return toast('Hãy đi thang máy đến một tầng trước');
    openBookshelf({
      floor: store.floor,
      project: store.project?.name,
      repoUrl: githubUrl(store.project?.remote),
      onTurn: turnPage,
      pageSound: settings.pageTurns,
      onPageSound: (on) => {
        settings.pageTurns = on;
        saveSettings(settings);
      },
    });
  }

  ctx.interactions.define('bookshelf', {
    reach: 4,
    hint: () => {
      const names = [...store.peers.values()].filter((p) => p.reading && p.id !== store.you && store.onMyFloor(p)).map((p) => p.name).join(', ');
      return { k: names, parts: [hintTitle('📚 Giá sách'), aside(names ? `📖 ${clip(names, 40)} đang đọc` : "tài liệu của dự án"), key('E', 'Đọc tài liệu')] };
    },
    use: onE(() => showBookshelf()),
  });

  /** Thời điểm lật trang gần nhất để lướt nhanh tài liệu chỉ phát một tiếng thay vì mỗi màn hình một tiếng. */
  let turnedAt = 0;
  /** Bạn lật trang tại giá sách: sách trên tay cũng lật, mọi người xem đều thấy. */
  function turnPage() {
    ctx.me.turnPage();
    ctx.hands.turnPage();
    const now = performance.now();
    if (settings.pageTurns && now - turnedAt > 1000) ctx.sound.pageTurn();
    turnedAt = now;
  }

  return { showBookshelf };
}
