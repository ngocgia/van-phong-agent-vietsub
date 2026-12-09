/**
 * Quầy bar sân thượng: đồ uống từ người pha chế, tác dụng khi ngấm (ly trong tay, tiếng nấc,
 * thế giới chao đảo và khung hình qua hiệu ứng say), cùng còi hơi của DJ.
 */
import { DRINK_BY_ID, type Drink, type DrinkId } from '../../../shared/rooftop';
import { Booze, type Stage as Feeling } from './booze';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { djFrame } from '../../dnb';
import { store } from '../../state';
import { openBar } from './ui';
import { toast } from '../../ui/dom';
import { DrunkVision } from './drunk';
import type { Rooftop } from '../rooftop/world';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    bar: true;
    dj: true;
  }
}

export interface BarDeps {
  /** Sân thượng sau khi được dựng (xem features/rooftop). */
  roof(): Rooftop | null;
  /** Thời gian đã phát trong buổi nhạc DJ (xem features/rooftop). */
  djAt(): number;
  /** Phát hoạt ảnh vươn tay cho tay và nhân vật của bạn, đồng thời hiển thị cho mọi người. */
  reach(): void;
}

export function installBar(ctx: Ctx, deps: BarDeps) {
  /** Đồ uống từ quầy bar và tác động lên cảnh vật (xem booze.ts, drunk.ts). */
  const booze = new Booze();
  /** Tác động lên bạn (xem player/effects.ts): độ say do drinking cập nhật mỗi khung hình. */
  const tipsy = ctx.player.effects.add();
  const drunkVision = new DrunkVision(ctx.renderer);
  let warmDrunkVisionQueued = false;
  const queueDrunkVisionWarmup = () => {
    if (warmDrunkVisionQueued) return;
    warmDrunkVisionQueued = true;
    const warm = () => {
      warmDrunkVisionQueued = false;
      drunkVision.prepare();
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 700 });
    else setTimeout(warm, 0);
  };
  // Khung hình say đầu tiên không nên phải tốn thêm chi phí cấp phát đích kết xuất và biên dịch bộ đổ bóng.
  requestAnimationFrame(() => queueDrunkVisionWarmup());

  /** Lời người pha chế nói khi đẩy ly sang. */
  const CHEERS: Record<string, string> = {
    beer: 'Cạn ly! 🍻',
    wine: 'Salud!',
    martini: 'Lắc, không khuấy',
    maitai: 'Aloha!',
    shot: 'Muối, rượu, chanh… ôi chao',
    mojito: 'Tươi mát vị bạc hà',
    water: 'Chọn hay đấy. Nhớ uống đủ nước',
  };

  /** Nhấn E tại quầy bar: mở thực đơn. */
  function showBar() {
    queueDrunkVisionWarmup();
    openBar({ cutOff: booze.cutOff(performance.now() / 1000), order: orderDrink });
  }

  /** Người pha chế đến rót đồ uống (nước nếu bạn đã uống đủ), rồi đẩy ly về phía bạn. */
  function orderDrink(d: Drink) {
    const r = deps.roof();
    if (!r || !ctx.upTop()) return;
    const cut = d.strength > 0 && booze.cutOff(performance.now() / 1000);
    const drink = cut ? DRINK_BY_ID.get('water')! : d;
    r.serve(ctx.player.pos.z);
    ctx.sound.pour(r.pourAt);
    queueDrunkVisionWarmup();
    if (cut) toast("🙅 Người pha chế đưa bạn nước thay thế: bạn đã uống đủ rồi", 'warn');
    setTimeout(() => {
      if (!ctx.upTop()) return;
      drunkVision.prepare();
      booze.drink(drink, performance.now() / 1000);
      deps.reach();
      if (ctx.player.view === 'first') ctx.hands.sip();
      if (!cut) toast(`${drink.emoji} ${drink.name}. ${CHEERS[drink.id] ?? 'Mời bạn thưởng thức!'}`);
    }, 1500);
  }

  ctx.messages.on('horn', (msg) => {
    if (!ctx.upTop()) return;
    ctx.sound.horn();
    if (msg.by !== store.profile.name) toast(`📯 ${msg.by} đã bấm còi hơi!`);
  });
  let lastHorn = 0;
  /** Nhấn E tại bàn DJ: bấm còi hơi cho mọi người trên sân thượng nghe. */
  function blowHorn() {
    const now = performance.now();
    if (now - lastHorn < 1500) return;
    lastHorn = now;
    ctx.net.send({ t: 'horn' });
  }

  ctx.interactions.define('bar', {
    reach: 3.5,
    hint: () => {
      const cut = booze.cutOff(performance.now() / 1000);
      return { k: String(cut), parts: [hintTitle('🍸 Bar sân thượng'), aside(cut ? "bạn đã uống đủ rồi" : 'đồ uống miễn phí'), key('E', cut ? 'Xin nước' : 'Gọi đồ uống')] };
    },
    use: onE(() => showBar()),
  });
  ctx.interactions.define('dj', {
    reach: 6,
    hint: () => {
      const f = djFrame(deps.djAt());
      const what = f.part === 'drop' ? '🔥 the drop' : f.part === 'build' ? 'building up…' : f.part === 'breakdown' ? 'the breakdown' : 'mixing in the next track';
      return { k: what, parts: [hintTitle('🎧 DJ Merge Conflict'), aside(`drum & bass · ${what}`), key('E', '📯 Còi hơi!')] };
    },
    use: onE(() => blowHorn()),
  });

  /** Mức độ ngấm rượu, lần thay đổi gần nhất và thời điểm nấc tiếp theo. */
  let feeling: Feeling = 0;
  let nextHiccup = 0;
  let nextSip = 0;
  /** Đồ uống trong tay bạn được thông báo cho mọi người gần nhất. */
  let shownDrink: DrinkId | null = null;
  const FEELINGS = ['😌 Bạn thấy tỉnh táo trở lại', '🥴 Bạn thấy hơi ngà ngà', '🌀 Ôi chao… thành phố đang quay à?', '🤪 Bạn say bí tỉ rồi. Uống chút nước nhé'];

  /** Mỗi khung hình: độ say, ly trong tay, tiếng nấc và thỉnh thoảng nhấp một ngụm. */
  function drinking(now: number) {
    const secs = now / 1000;
    const amount = booze.amount(secs);
    const player = ctx.player;
    const hands = ctx.hands;
    tipsy.sway = ctx.reduceMotion.matches ? 0 : Math.min(1.3, amount);
    const glass = booze.holding(secs);
    ctx.me.holdDrink(glass);
    hands.holdDrink(glass);
    const id = glass?.id ?? null;
    if (id !== shownDrink) {
      shownDrink = id;
      ctx.net.send({ t: 'act', drink: id });
    }
    if (glass && player.view === 'first' && now > nextSip) {
      if (nextSip) hands.sip();
      nextSip = now + 9000 + Math.random() * 9000;
    }
    const stage = booze.stage(secs);
    if (stage !== feeling) {
      if (stage > feeling || stage === 0) toast(FEELINGS[stage], stage >= 3 ? 'warn' : 'info');
      feeling = stage;
    }
    if (amount > 0.5 && now > nextHiccup) {
      if (nextHiccup) {
        ctx.sound.hiccup();
        ctx.shake(0.25);
      }
      nextHiccup = now + 5000 + Math.random() * 12000;
    }
    return amount;
  }
  /** Độ say ở khung hình này (xem drinking), dùng cho hiệu ứng say khi vẽ khung hình. */
  let drunkNow = 0;
  ctx.ticks.add('pre', ({ now }) => {
    // Đồ uống từ quầy bar sân thượng: ly trong tay và thế giới chao đảo.
    drunkNow = drinking(now);
  });

  /** Khung hình trước đã qua hiệu ứng say. */
  let drunkVisionOn = false;
  ctx.view.add({
    filter: {
      // Sau vài ly, khung hình lên màn hình qua hiệu ứng say (xem drunk.ts).
      begin: () => {
        const blurry = drunkNow > 0.01;
        if (blurry) drunkVision.begin();
        else if (drunkVisionOn) drunkVision.release();
        drunkVisionOn = blurry;
        return blurry;
      },
      end: ({ t }) => drunkVision.end(drunkNow, t, !ctx.reduceMotion.matches),
    },
  });

  return {
    booze,
    showBar,
    /** Đồ uống trong tay bạn theo thông báo gần nhất cho mọi người (xem drinking). */
    shownDrink: () => shownDrink,
  };
}
