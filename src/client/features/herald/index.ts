/**
 * Sứ giả (Cánh tay của Nhà vua trong lâu đài): nhấn E khi ở cạnh ông ấy, hoặc K từ ngai vàng, để cử một nhân viên mới đi,
 * được tuyển vào chỗ ngồi trống đầu tiên ở các bàn rồi chạy từ bên cạnh ông ấy đến đó.
 */
import { officeFull, pressureNote } from '../../../shared/machine';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import type { Parts } from '../../core/parts';
import { repoChoices } from '../../shared/hiring';
import { store } from '../../state';
import { h, toast } from '../../ui/dom';
import { openPrompt } from '../../ui/prompt';
import { hiringPaused } from '../../ui/usage';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    herald: true;
  }
}

/** Đăng ký phím K (gọi sứ giả từ ngai vàng). */
export function installHerald(ctx: Ctx, parts: Pick<Parts, 'place' | 'you' | 'actions' | 'views'>) {
  const { plan } = ctx;

  // Trên ngai vàng: sứ giả ở bên cạnh bạn, bất kể ai đang xếp hàng.
  ctx.keys.bind({
    code: 'KeyK',
    when: () => parts.place.onThrone() && !!ctx.world().herald,
    run: () => {
      parts.you.reach();
      hireFromHerald();
    },
  });
  /**
   * Nhấn E khi ở cạnh sứ giả (Cánh tay của Nhà vua trong lâu đài): nhân viên mới nên làm gì? Họ được tuyển vào
   * chỗ ngồi trống đầu tiên ở các bàn rồi chạy từ bên cạnh ông ấy đến đó (xem cameFrom).
   */
  function hireFromHerald() {
    const { actions, views } = parts;
    const h = plan().herald;
    if (!h || actions.officeIsFull()) return;
    if (!actions.firstFreeSeat()) return toast(`${h.name}: mọi chỗ ngồi ở các bàn đều đã có người — hãy cho ai đó về trước`, 'warn');
    openPrompt({
      title: `${plan().icon} ${h.name}: cử một nhân viên đi`,
      subtitle: `Hãy mô tả việc cần làm. Một nhân viên mới sẽ chạy đến chỗ ngồi trống và bắt đầu làm việc${plan().lineup.length ? `, rồi quay lại xếp hàng${plan().throne ? ' trước ngai vàng của bạn' : ''} khi hoàn thành hoặc cần bạn hỗ trợ` : ''}.`,
      warning: pressureNote(store.machine),
      placeholder: h.ask,
      submitLabel: h.button,
      allowEmpty: true,
      providerOption: true,
      worktreeOption: !!store.project?.branch,
      repoOptions: repoChoices(),
      onSubmit: (text, o) => {
        // Chọn chỗ ngồi hiện đang trống (có thể ai đó đã ngồi xuống trong lúc bạn suy nghĩ).
        const deskId = views.heraldSeat();
        if (!deskId) return toast('Hiện mọi chỗ ngồi ở các bàn đều đã có người', 'warn');
        views.heraldHires.set(deskId, { floor: store.floor, at: performance.now() });
        actions.hire(deskId, text || undefined, o.worktree, o.provider, o.model, o.effort, undefined, o.repos, 'herald');
      },
    });
  }

  ctx.interactions.define('herald', {
    reach: 5,
    hint: () => {
      const hd = plan().herald;
      const full = !parts.actions.firstFreeSeat();
      const m = store.machine;
      const why = full ? 'mọi chỗ ngồi đều đã có người' : officeFull(m) ? `🚫 Văn phòng đã đầy · ${m.workers} trên ${m.limit} nhân viên` : hiringPaused() ? '💸 Đã hết ngân sách — ngày mai sẽ tiếp tục tuyển nhân viên' : '';
      return { k: `${hd?.name}|${why}`, parts: [hintTitle(`${plan().icon} ${hd?.name ?? 'Sứ giả'}`), why ? h('span.cost', {}, why) : aside(hd?.says ?? ''), why ? '' : key('E', 'Cử một nhân viên mới đi')] };
    },
    use: onE(() => hireFromHerald()),
  });
}
