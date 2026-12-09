import { Caffeine } from './caffeine';
import type { Ctx } from '../../core/context';
import { hintTitle, key, onE } from '../../core/hint';
import { toast } from '../../ui/dom';

// Các loại vật thể có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    coffee: true;
  }
}

/**
 * Máy pha cà phê trong bếp: mỗi cốc giúp di chuyển nhanh hơn và nhảy cao hơn trong một phút (uống quá nhiều,
 * sẽ bị run). Tác dụng của caffeine lên bạn ở mỗi khung hình do feelTheCoffee xử lý, trong core/loop.ts.
 */
export function installCoffee(ctx: Ctx) {
  const caffeine = new Caffeine();
  /** Tác dụng lên bạn (xem player/effects.ts): feelTheCoffee cập nhật mỗi khung hình, kể cả độ rung của góc nhìn (ctx.shake) khi bị run. */
  const buzz = ctx.player.effects.add();

  /** Một cốc từ máy pha trong bếp: di chuyển nhanh hơn và nhảy cao hơn trong một phút, cùng một chiếc cốc trên tay. */
  function drinkCoffee() {
    const jittery = caffeine.drink(performance.now() / 1000);
    ctx.sound.coffee();
    if (ctx.player.view === 'first') ctx.hands.sip();
    if (jittery) toast('☕ Uống quá nhiều rồi… bạn bị run tay chân!', 'warn');
    else if (caffeine.cups > 1) toast('☕ Thêm một cốc: lại được tăng sức trọn một phút');
    else toast('☕ Cà phê mới pha! Di chuyển nhanh hơn và nhảy cao hơn trong một phút');
  }

  ctx.interactions.define('coffee', {
    reach: 3,
    hint: (it) => {
      const buzzed = caffeine.buzzed(performance.now() / 1000);
      return { k: String(buzzed), parts: [hintTitle(it.label ?? '☕ Máy pha cà phê'), key('E', buzzed ? 'Thêm một cốc' : 'Lấy một cốc')] };
    },
    use: onE(() => drinkCoffee()),
  });

  return { caffeine, buzz };
}
