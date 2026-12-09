/** Bảng trắng: hiển thị mọi thứ mọi người đã vẽ, và nhấn E để cùng vẽ với họ. */
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { store } from '../../state';
import { clip } from '../../ui/dom';
import { mirrorWhiteboard, openWhiteboard } from './ui';

// Các loại đối tượng có thể tương tác mà module này định nghĩa (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    whiteboard: true;
  }
}

export function installWhiteboard(ctx: Ctx) {
  const { office } = ctx;
  // Bảng trắng hiển thị mọi thứ mọi người đã vẽ lên đó.
  mirrorWhiteboard(office.whiteboard.show, office.whiteboard.fit.width, office.whiteboard.fit.height);
  ctx.interactions.define('whiteboard', {
    reach: 7,
    hint: () => {
      const names = store.drawing.flatMap((id) => (id === store.you ? [] : (store.peers.get(id)?.name ?? []))).join(', ');
      return { k: names, parts: [hintTitle('📝 Bảng trắng'), aside(names ? `✏️ ${clip(names, 40)} đang vẽ` : 'cùng nhau vẽ, trực tiếp'), key('E', names ? 'Tham gia' : 'Vẽ')] };
    },
    use: onE(() => openWhiteboard(ctx.net)),
  });
}
