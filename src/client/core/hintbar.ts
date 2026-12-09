/**
 * Thanh gợi ý (thứ bạn đang đối diện và công dụng các phím của nó, hoặc việc bạn đang làm dở) và
 * tâm ngắm, được vẽ mỗi khung hình bởi tick aim (xem input/pointer.ts), chỉ khi chúng thay đổi.
 */
import { $, modalOpen } from '../ui/dom';
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import { key } from './hint';
import type { Parts } from './parts';

export function installHintBar(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'pointer' | 'focus' | 'place' | 'hoops' | 'cards'>) {
  const { player } = ctx;

  function renderHint() {
    const el = $('hint');
    // Bất cứ việc gì bạn đang làm dở đều chiếm riêng thanh gợi ý: bức tranh bạn đang treo, cái thang, bệ phát bóng…
    const doing = modalOpen() ? undefined : ctx.activities.current((a) => !!a.hint);
    if (doing) return doing.hint!(el);
    const target = parts.pointer.target();
    const carrying = core.carrying;
    const { hoops } = parts;
    const withBall = hoops.holding();
    if ((!target && !carrying && !withBall) || modalOpen()) {
      // Cũng ẩn đi nếu vẫn còn hiện sau khi yêu cầu vẽ lại (hintKey bị xóa) đúng lúc bạn vừa đi khỏi đó.
      if (core.hintKey || !el.classList.contains('hidden')) {
        el.classList.add('hidden');
        core.hintKey = '';
      }
      return;
    }
    const hint = withBall ? hoops.ballHint() : carrying ? parts.cards.carryHint(carrying, target) : ctx.interactions.hint(target!);
    // Khi ngồi trên ngai vàng, bất kể ai đang xếp hàng: người truyền tin chỉ cách một phím, cùng cách đứng dậy.
    const throne = parts.place.onThrone() && !carrying && !withBall;
    if (throne) {
      if (ctx.world().herald && target?.kind !== 'herald') hint.parts.push(key('K', ctx.plan().herald!.name));
      if (target?.kind !== 'seat') hint.parts.push(key('W A S D', 'Đứng dậy'));
    }
    const k = `${withBall ? 'ball!' : `${target?.kind}${target?.deskId ?? ''}`}|${carrying?.issue ?? ''}|${throne}|${hint.k}`;
    if (k === core.hintKey) return;
    core.hintKey = k;
    el.replaceChildren(...hint.parts);
    el.classList.remove('hidden');
  }

  let crossKey = '';
  function renderCrosshair() {
    const target = parts.pointer.target();
    const { finePointer } = parts.focus;
    const relookOnKey = parts.focus.relookOnKey();
    const show = player.view === 'first' && !modalOpen() && !ctx.activities.any('takesCamera');
    const free = show && finePointer && player.canLock && !player.locked;
    const k = `${show}|${!!target}|${free}|${relookOnKey}`;
    if (k === crossKey) return;
    crossKey = k;
    const el = $('crosshair');
    el.classList.toggle('hidden', !show);
    el.classList.toggle('on', !!target);
    el.classList.toggle('free', free);
    el.querySelector('.look-hint')!.textContent = relookOnKey ? 'Nhấn phím bất kỳ hoặc nhấp chuột để nhìn xung quanh' : 'Nhấp chuột để nhìn xung quanh';
  }

  return { renderHint, renderCrosshair };
}
