/**
 * Phần xử lý "nhân viên cần bạn" không cần vẽ: ai vừa bắt đầu yêu cầu, dải thông báo
 * nói gì về họ và khi nào báo lại. Không dùng three.js hay trang web nên kiểm thử chạy trực tiếp.
 */
import type { WorkerInfo, WorkerStatus } from '../../../shared/protocol';
import { alertDetail } from '../../../shared/status';

/** Khoảng thời gian giữa các lời nhắc khi nhân viên vẫn chờ câu trả lời mà chưa ai xem (ms). */
export const REMIND_EVERY = 30_000;

/** Một lượt chờ của nhân viên: hỏi việc khác sau đó là lượt mới. */
export const waitKey = (w: WorkerInfo) => `${w.id}@${w.waitingSince ?? w.createdAt}`;

/** Không ai mở terminal của nhân viên nên chưa ai trả lời họ. */
export const unattended = (w: WorkerInfo) => w.viewers.length === 0;

/** Thời gian chờ cho dải thông báo: phút đầu để trống, sau đó là "4 phút", "1 giờ 05 phút". */
export function waited(since: number | undefined, now: number): string {
  const min = since === undefined ? 0 : Math.floor((now - since) / 60_000);
  if (min < 1) return '';
  return min < 60 ? `${min} phút` : `${Math.floor(min / 60)} giờ ${String(min % 60).padStart(2, '0')} phút`;
}

export interface BannerText {
  /** Nhân viên sẽ được đưa đến: người chờ lâu nhất. */
  id: string;
  title: string;
  /** Nội dung yêu cầu và thời gian chờ. */
  detail: string;
  /** Số người khác đang yêu cầu, hoặc ''. */
  more: string;
  /** Thay đổi mỗi khi nội dung dải thông báo thay đổi. */
  key: string;
}

/** Nội dung dải thông báo về `asking` (người chờ lâu nhất trước, xem needingYou), hoặc null nếu không có ai. */
export function bannerText(asking: readonly WorkerInfo[], now: number): BannerText | null {
  const w = asking[0];
  if (!w) return null;
  const ask = alertDetail(w)?.replace(/\s+/g, ' ').trim();
  const detail = [ask && (ask.length > 90 ? `${ask.slice(0, 89)}…` : ask), waited(w.waitingSince, now)].filter(Boolean).join(' · ');
  const more = asking.length > 1 ? `+${asking.length - 1} người nữa` : '';
  const title = `${w.name} cần bạn`;
  return { id: w.id, title, detail, more, key: `${w.id}|${title}|${detail}|${more}` };
}

/** Phân biệt nhân viên vừa dừng để hỏi với người đã yêu cầu khi trang thấy họ lần đầu. */
export class Fresh {
  private last = new Map<string, WorkerStatus>();

  /** Các nhân viên bắt đầu cần bạn kể từ lần kiểm tra trước. */
  take(workers: ReadonlyMap<string, WorkerInfo>): WorkerInfo[] {
    const out: WorkerInfo[] = [];
    for (const w of workers.values()) {
      const before = this.last.get(w.id);
      this.last.set(w.id, w.status);
      if (before !== undefined && before !== w.status && w.status === 'needs_input') out.push(w);
    }
    // Đã rời đi hoặc ở tầng bạn vừa rời: coi là mới với trang nếu quay lại.
    for (const id of this.last.keys()) if (!workers.has(id)) this.last.delete(id);
    return out;
  }
}

/** Thời điểm báo lại: mỗi REMIND_EVERY khi còn người yêu cầu và chưa ai mở terminal của họ. */
export class Reminders {
  private last = 0;
  private waiting = false;

  /** Chuông vừa reo: chờ đủ một khoảng mới nhắc tiếp. */
  rang(now: number) {
    this.last = now;
    this.waiting = true;
  }

  /** Những người của lượt chờ trước không còn ở đây (bạn đã đổi tầng): lượt tiếp theo bắt đầu lại. */
  quiet() {
    this.waiting = false;
  }

  /** Có báo ngay cho `asking` (các nhân viên cần bạn) không. Chỉ báo một lần mỗi khoảng chờ. */
  due(asking: readonly WorkerInfo[], now: number): boolean {
    if (!asking.some(unattended)) {
      this.waiting = false;
      return false;
    }
    // Có người yêu cầu lại (hoặc đã yêu cầu khi mở trang): bắt đầu đếm thời gian chờ tại đây, không phát chuông.
    if (!this.waiting) {
      this.rang(now);
      return false;
    }
    if (now - this.last < REMIND_EVERY) return false;
    this.last = now;
    return true;
  }
}
