// Các nhân viên đang chờ bạn trên tầng này, ưu tiên người cần bạn trước người đã xong và
// người chờ lâu nhất trước: N đưa bạn lần lượt đến từng người (xem features/waiting), mũi tên ở mép màn hình
// chỉ về phía họ (ui/compass.ts), còn thanh trên cùng và bảng Nhân viên đếm số người đó.

import type { WorkerInfo } from '../shared/protocol';
import { isAsleep, isBusy } from '../shared/status';
import { waitingOnSomeone } from './notify';

type Waiting = WorkerInfo & { status: 'needs_input' | 'done' };

/** Thời điểm bắt đầu chờ (văn phòng trước khi có waitingSince chỉ có thời điểm tuyển). */
function since(w: WorkerInfo): number {
  return w.waitingSince ?? w.createdAt;
}

/** Ưu tiên người đang dừng vì câu hỏi hoặc yêu cầu cấp quyền: họ cần câu trả lời mới tiếp tục được. */
const blocked = (w: WorkerInfo) => (w.status === 'needs_input' ? 0 : 1);

/** Nhân viên đang chờ ai đó: người cần bạn trước, rồi người đã xong, ưu tiên người chờ lâu nhất. */
export function waitingInOrder(workers: Iterable<WorkerInfo>): Waiting[] {
  return [...workers].filter(waitingOnSomeone).sort((a, b) => blocked(a) - blocked(b) || since(a) - since(b) || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Nhân viên phải dừng đến khi có người trả lời, ưu tiên người chờ lâu nhất. */
export function needingYou(workers: Iterable<WorkerInfo>): (WorkerInfo & { status: 'needs_input' })[] {
  return waitingInOrder(workers).filter((w): w is WorkerInfo & { status: 'needs_input' } => w.status === 'needs_input');
}

/**
 * Bảng Nhân viên của văn phòng 3D: người cần bạn ở trên cùng (chờ lâu nhất trước), những người khác giữ
 * vị trí cũ theo thứ tự tuyển, nên danh sách chỉ đổi khi có người bị kẹt.
 */
export function needyFirst(workers: Iterable<WorkerInfo>): WorkerInfo[] {
  const all = [...workers];
  return [...needingYou(all), ...all.filter((w) => w.status !== 'needs_input').sort((a, b) => a.createdAt - b.createdAt)];
}

/**
 * Mọi nhân viên theo danh sách của giao diện 2D: người chờ ai đó trước (xem waitingInOrder), rồi
 * người đang làm, rồi những người còn lại (sẵn sàng, hoặc đã xong và được xử lý), người ngủ cuối cùng; mỗi nhóm theo thứ tự tuyển.
 */
export function byUrgency(workers: Iterable<WorkerInfo>): WorkerInfo[] {
  const all = [...workers];
  const rank = (w: WorkerInfo) => (isBusy(w.status) ? 0 : isAsleep(w.status) ? 2 : 1);
  const rest = all.filter((w) => !waitingOnSomeone(w)).sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return [...waitingInOrder(all), ...rest];
}

/** "2 cần bạn · 1 đã xong": người cần phản hồi trước, rồi người đã hoàn thành. */
export function waitingLabel(waiting: readonly WorkerInfo[]): string {
  const needs = waiting.filter((w) => w.status === 'needs_input').length;
  const done = waiting.length - needs;
  return [needs && `🙋 ${needs} ${needs === 1 ? 'cần' : 'cần'} bạn`, done && `✅ ${done} đã xong`].filter(Boolean).join(' · ');
}

/**
 * Mỗi lần nhấn N: nhân viên đầu tiên trong hàng (xem waitingInOrder) mà bạn chưa đến gặp
 * trong lượt này, và khi đã gặp hết thì quay lại người đầu tiên. Nhân viên bắt đầu chờ lại sau khi
 * bạn đã đến gặp được tính là người mới trong lượt này.
 */
export class NextUp {
  /** Những người đã gặp trong lượt này và thời điểm bắt đầu chờ của họ khi đó. */
  private visited = new Map<string, number>();

  /** Người tiếp theo cần đến gặp. `here` là nhân viên bạn đang đứng cạnh, chỉ được chọn nếu đó là người duy nhất. */
  next(workers: Iterable<WorkerInfo>, here?: string): Waiting | undefined {
    const waiting = waitingInOrder(workers);
    for (const [id, at] of this.visited) if (!waiting.some((w) => w.id === id && since(w) === at)) this.visited.delete(id);
    const others = waiting.filter((w) => w.id !== here);
    let pick = others.find((w) => !this.visited.has(w.id));
    if (!pick) {
      this.visited.clear();
      pick = others[0] ?? waiting[0];
    }
    if (pick) this.visited.set(pick.id, since(pick));
    return pick;
  }
}
