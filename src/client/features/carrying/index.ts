/**
 * Cầm thẻ issue: lấy từ bảng issue (hoặc nút ✋ trong cửa sổ) vào tay, rồi nhấn E khi cầm thẻ tại
 * bàn trống, nhân viên, hàng đợi, phòng họp hoặc người truyền tin để giao thẻ; Q trả thẻ lại.
 * Văn phòng quản lý thẻ bạn đang cầm (ctx.carrying), vì nhiều thành phần khác cần đọc nó.
 */
import type { AgentEffort, AgentProvider, CarriedIssue, GhIssue, WorkerInfo } from '../../../shared/protocol';
import { isAsleep } from '../../../shared/status';
import type { Ctx, Hint } from '../../core/context';
import { aside, key } from '../../core/hint';
import { store } from '../../state';
import { issuePrompt } from '../../ui/github/prompts';
import { closeAllModals, h, toast } from '../../ui/dom';
import { issueMeeting, type MeetingPreset } from '../../ui/meeting';
import { worktreePref } from '../../ui/prompt';
import { officeChoice } from '../../ui/provider';
import { hiringPaused } from '../../ui/usage';
import type { Interactable } from '../../world/types';

export interface CarryingDeps {
  /** Đặt `card` vào tay bạn, hoặc để tay trống: ctx.carrying phản ánh trạng thái đó từ đây. */
  hold(card: CarriedIssue | null): void;
  /** Bảng issue, không hiển thị các thẻ đang có người cầm (xem features/boards). */
  boards: { cardMoved(): void };
  /** Ghi chú trên bảng issue mà bạn đang trỏ vào, nếu có (xem aimedNote trong input/pointer.ts). */
  aimedNote(): GhIssue | null;
  /** Phát động tác vươn tay cho tay và nhân vật của bạn, đồng thời hiển thị cho mọi người khác. */
  reach(): void;
  /** Thả bóng nếu bạn đang cầm bóng (xem features/basketball). */
  dropBall(): void;
  /** Thuê nhân viên tại `deskId` (xem hire trong features/workers/actions.ts). */
  hire(deskId: string, prompt?: string, worktree?: boolean, provider?: AgentProvider, model?: string, effort?: AgentEffort, issue?: number, repos?: string[], via?: 'herald'): void;
  /** Chỗ ngồi mà người truyền tin đưa nhân viên mới đến (xem heraldSeat trong features/workers/views.ts). */
  heraldSeat(): string | undefined;
  /** Các chỗ ngồi vừa được người truyền tin đưa nhân viên đến, để người tiếp theo đến chỗ khác. */
  heraldHires: Map<string, { floor: string | null; at: number }>;
  /** Văn phòng đã đạt giới hạn nhân viên: thông báo điều đó và trả về true. */
  officeIsFull(): boolean;
  /** Cửa sổ phòng họp, được điền sẵn bằng `preset`. */
  showMeeting(preset?: MeetingPreset): void;
}

export function installCarrying(ctx: Ctx, deps: CarryingDeps) {
  function setCarrying(card: CarriedIssue | null) {
    if ((card?.issue ?? 0) === (ctx.carrying()?.issue ?? 0)) return;
    deps.hold(card);
    ctx.me.carry(card);
    ctx.hands.carry(card);
    ctx.net.send({ t: 'carry', issue: card?.issue, title: card?.title });
    deps.boards.cardMoved();
    ctx.hint.invalidate();
  }

  /** ✋ trong cửa sổ issue, hoặc E tại ghi chú trên bảng: lấy thẻ khỏi bảng và cầm vào tay. */
  function pickUp(it: GhIssue) {
    closeAllModals();
    deps.dropBall();
    const carrying = ctx.carrying();
    if (carrying?.issue === it.number) return;
    if (carrying) toast(`📌 #${carrying.issue} đã được trả lại bảng`);
    setCarrying({ issue: it.number, title: it.title });
    ctx.sound.paper();
    toast(`✋ Bạn đã lấy #${it.number} khỏi bảng: mang đến bàn trống, nhân viên hoặc hàng đợi 📋 rồi nhấn E`);
  }

  /** Q, hoặc E tại bảng issue: trả thẻ về vị trí ban đầu. */
  function putBack() {
    const carrying = ctx.carrying();
    if (!carrying) return;
    toast(`📌 #${carrying.issue} đã trở lại bảng`);
    setCarrying(null);
    ctx.sound.paper();
  }
  ctx.keys.bind({
    code: 'KeyQ',
    when: () => !!ctx.carrying(),
    run: () => {
      deps.reach();
      putBack();
    },
  });

  /**
   * Nhấn E khi đang cầm thẻ: bàn trống sẽ thuê nhân viên xử lý issue (dùng lời nhắc của nút 🤖 Giao
   * cho nhân viên), agent tại bàn nhận nó làm lời nhắc tiếp theo, bảng hàng đợi thêm nó vào hàng đợi, và
   * bảng issue nhận lại thẻ (hoặc đổi lấy `note` bạn đang trỏ vào). Trả về false nếu không thuộc
   * trường hợp nào ở trên, để E thực hiện hành động thông thường tại đó.
   */
  function dropCard(it: Interactable, card: CarriedIssue, note: GhIssue | null): boolean {
    if (it.kind === 'issues') {
      if (note) pickUp(note);
      else putBack();
      return true;
    }
    const prompt = issuePrompt({ number: card.issue, title: card.title });
    if (it.kind === 'queue') {
      if (onQueue(card.issue)) toast(`#${card.issue} đã có trong hàng đợi`, 'warn');
      else {
        const { provider, model, effort } = officeChoice(store.project);
        ctx.net.send({ t: 'queue.add', prompt, title: `#${card.issue} ${card.title}`, issue: card.issue, provider, model, effort });
        putDown();
      }
      return true;
    }
    // Tại phòng họp: mở cuộc họp về issue này và trả thẻ lại bảng.
    if (it.kind === 'meeting' || (it.kind === 'desk' && it.deskId && ctx.plan().byId.get(it.deskId)?.room && !store.workerAtDesk(it.deskId))) {
      putBack();
      deps.showMeeting(issueMeeting(card.issue, card.title));
      return true;
    }
    // Giao cho người truyền tin: cử một người xử lý tại chỗ ngồi trống đầu tiên.
    if (it.kind === 'herald') {
      const deskId = deps.heraldSeat();
      if (!deskId) toast('Tất cả chỗ ngồi tại các bàn đều đã có người', 'warn');
      else if (hiringPaused()) toast('💸 Đã hết ngân sách — ngày mai sẽ tiếp tục tuyển dụng', 'warn');
      else if (!deps.officeIsFull()) {
        const { provider, model, effort } = officeChoice(store.project);
        deps.heraldHires.set(deskId, { floor: store.floor, at: performance.now() });
        deps.hire(deskId, prompt, !!store.project?.branch && worktreePref(), provider, model, effort, card.issue, undefined, 'herald');
        putDown();
      }
      return true;
    }
    if (it.kind !== 'desk' || !it.deskId) return false;
    const w = store.workerAtDesk(it.deskId);
    const why = w ? cantTakeCard(w) : hiringPaused() ? '💸 Đã hết ngân sách — ngày mai sẽ tiếp tục tuyển dụng' : '';
    if (why) toast(why, 'warn');
    else if (w) {
      ctx.net.send({ t: 'worker.prompt', workerId: w.id, prompt, issue: card.issue });
      putDown();
    } else if (!deps.officeIsFull()) {
      const { provider, model, effort } = officeChoice(store.project);
      deps.hire(it.deskId, prompt, !!store.project?.branch && worktreePref(), provider, model, effort, card.issue);
      putDown();
    }
    return true;
  }

  /** Thẻ đã rời tay bạn để đến bàn hoặc hàng đợi (văn phòng cho biết ai đã nhận thẻ). */
  function putDown() {
    setCarrying(null);
    ctx.sound.paper();
  }

  function onQueue(issue: number): boolean {
    const t = store.taskForIssue(issue);
    return !!t && t.status !== 'done';
  }

  /** Lý do hiện không thể giao thẻ issue cho nhân viên tại bàn, hoặc '' nếu có thể giao. */
  function cantTakeCard(w: WorkerInfo): string {
    if (w.kind === 'shell') return `${w.name} là shell, không phải agent`;
    if (w.lost) return `Worktree của ${w.name} đã bị xóa — nhấn E tại bàn để khắc phục`;
    if (isAsleep(w.status)) return `${w.name} đang ngủ — nhấn R để tiếp tục trước`;
    if (w.status === 'needs_input') return `${w.name} đang chờ câu trả lời — hãy mở terminal trước`;
    return '';
  }

  /** Khi đang cầm thẻ issue: E làm gì với thẻ tại đây và cách trả thẻ lại. */
  function carryHint(card: CarriedIssue, it: Interactable | null): Hint {
    const parts = (...mid: (HTMLElement | string)[]) => [h('span.title', {}, `🗂️ #${card.issue} đang cầm`), ...mid, key('Q', 'Trả lại thẻ')];
    const aimedNote = deps.aimedNote();
    if (it?.kind === 'issues') return aimedNote ? { k: String(aimedNote.number), parts: parts(key('E', `Đổi lấy #${aimedNote.number}`)) } : { k: '', parts: parts(key('E', 'Ghim lại lên bảng')) };
    if (it?.kind === 'ball') return { k: 'ball', parts: parts(aside('🏀 tay đang bận')) };
    if (it?.kind === 'queue') {
      const on = onQueue(card.issue);
      return { k: String(on), parts: parts(on ? aside('đã có trong hàng đợi') : key('E', 'Thêm vào hàng đợi')) };
    }
    if (it?.kind === 'herald') {
      const paused = hiringPaused();
      return { k: `herald|${paused}`, parts: parts(paused ? h('span.cost', {}, '💸 Đã hết ngân sách — ngày mai sẽ tiếp tục tuyển dụng') : key('E', 'Cử người xử lý')) };
    }
    if (it?.kind === 'meeting' || (it?.kind === 'desk' && it.deskId && ctx.plan().byId.get(it.deskId)?.room && !store.workerAtDesk(it.deskId))) {
      return { k: 'meeting', parts: parts(key('E', 'Mở cuộc họp về issue này')) };
    }
    if (it?.kind === 'desk' && it.deskId) {
      const w = store.workerAtDesk(it.deskId);
      if (!w) {
        const paused = hiringPaused();
        return { k: String(paused), parts: parts(paused ? h('span.cost', {}, '💸 Đã hết ngân sách — ngày mai sẽ tiếp tục tuyển dụng') : key('E', 'Thuê nhân viên xử lý')) };
      }
      const why = cantTakeCard(w);
      return { k: w.id + w.status + why, parts: parts(why ? aside(why) : key('E', `Giao cho ${w.name}`)) };
    }
    // Các tương tác khác vẫn hoạt động bình thường khi đang cầm thẻ.
    if (it) {
      const rest = ctx.interactions.hint(it);
      return { k: rest.k, parts: parts(...rest.parts) };
    }
    return { k: '', parts: parts(aside('mang đến bàn trống, nhân viên hoặc hàng đợi 📋')) };
  }

  return { setCarrying, pickUp, dropCard, carryHint };
}
