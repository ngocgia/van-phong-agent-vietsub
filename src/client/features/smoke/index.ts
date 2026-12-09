import { BALCONY } from '../../../shared/layout';
import type { Ctx } from '../../core/context';
import { hintTitle, key, onE } from '../../core/hint';
import { toast } from '../../ui/dom';

// Các loại đối tượng có thể tương tác được định nghĩa tại đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    smoke: true;
  }
}

/** Nghỉ hút thuốc ngoài ban công, tại gạt tàn: điếu thuốc tự cháy hết và sẽ tắt nếu bạn mang vào trong nhà. */
export function installSmoke(ctx: Ctx) {
  /** Thời điểm giờ nghỉ hút thuốc tự kết thúc (performance.now()), hoặc 0 khi không đang hút. */
  let smokeBreakUntil = 0;
  const SMOKE_BREAK_MS = 90_000;

  function setSmoking(on: boolean) {
    if (on === smokeBreakUntil > 0) return;
    smokeBreakUntil = on ? performance.now() + SMOKE_BREAK_MS : 0;
    ctx.me.setSmoking(on);
    ctx.hands.setSmoking(on);
    ctx.net.send({ t: 'act', smoke: on });
  }

  /** Ở ngoài ban công (chừa thêm một chút ở cửa), nơi được phép hút thuốc. */
  function onBalcony(): boolean {
    const p = ctx.player.pos;
    return ctx.inOffice() && p.y > -0.5 && p.y < 2 && p.x > BALCONY.minX - 0.5 && p.x < BALCONY.maxX + 0.5 && p.z > BALCONY.minZ - 0.8 && p.z < BALCONY.maxZ + 0.5;
  }

  /** Kết thúc giờ nghỉ khi điếu thuốc cháy hết hoặc khi bạn mang vào lại trong nhà. */
  function checkSmokeBreak(now: number) {
    if (!smokeBreakUntil) return;
    if (!onBalcony()) {
      setSmoking(false);
      toast('🚭 Cấm hút thuốc trong nhà, nên bạn đã dập tắt điếu thuốc');
    } else if (now > smokeBreakUntil) {
      setSmoking(false);
      toast("Hút xong điếu này rồi. Quay lại làm việc thôi!");
    }
  }
  ctx.ticks.add('world', ({ now }) => checkSmokeBreak(now));
  ctx.interactions.define('smoke', {
    reach: 3,
    hint: () => ({ k: String(smokeBreakUntil > 0), parts: [hintTitle('🚬 Gạt tàn'), key('E', smokeBreakUntil ? 'Dập tắt thuốc' : 'Nghỉ hút thuốc')] }),
    use: onE(() => {
      if (smokeBreakUntil) {
        setSmoking(false);
        toast('Bạn dập tắt điếu thuốc vào gạt tàn');
      } else {
        setSmoking(true);
        toast('🚬 Nghỉ hút thuốc');
      }
    }),
  });

  /** Dập tắt thuốc nếu bạn đang nghỉ hút thuốc: có việc khác đưa bạn đi nơi khác (khu đánh golf, bản đồ khác). */
  function stop() {
    if (smokeBreakUntil) setSmoking(false);
  }

  return { stop };
}
