// Thu hút sự chú ý khi bạn đang xem tab khác thay vì văn phòng: thông báo trên màn hình
// cho nhân viên cần phản hồi hoặc đã xong việc (tiêu đề tab cũng đếm số này, xem main.ts).

import type { WorkerInfo } from '../shared/protocol';
import { alertDetail } from '../shared/status';

export type NotifyPermission = NotificationPermission | 'unsupported';

/** Trạng thái quyền thông báo của văn phòng do trình duyệt cung cấp. Cần https hoặc localhost. */
export function notifyPermission(): NotifyPermission {
  if (!('Notification' in window) || !window.isSecureContext) return 'unsupported';
  return Notification.permission;
}

/** Hiển thị hộp thoại xin quyền của trình duyệt; gọi khi nhấp chuột hoặc nhấn phím. */
export async function askNotifyPermission(): Promise<NotifyPermission> {
  if (notifyPermission() !== 'default') return notifyPermission();
  try {
    await Notification.requestPermission();
  } catch {
    // Safari cũ chỉ nhận hàm gọi lại, hoặc hộp thoại xin quyền đã bị chặn
  }
  return notifyPermission();
}

/** Đang chờ người dùng: cần phản hồi, hoặc đã hoàn tất lượt làm việc nhưng chưa ai xem. */
export function waitingOnSomeone(w: WorkerInfo): w is WorkerInfo & { status: 'needs_input' | 'done' } {
  return w.status === 'needs_input' || (w.status === 'done' && !w.acked);
}

export class DesktopNotifier {
  /** Thông báo đang hiển thị cho từng nhân viên, sẽ đóng khi đã được xử lý. */
  private shown = new Map<string, Notification>();

  constructor(
    private enabled: () => boolean,
    /** Khi nhấp thông báo của nhân viên: trong văn phòng 3D, đến bàn của nhân viên đó và mở terminal. */
    private openWorker: (workerId: string) => void,
  ) {
    // Quay lại văn phòng, nơi tự hiển thị những ai đang chờ.
    window.addEventListener('focus', () => this.closeAll());
  }

  /** Một nhân viên vừa bắt đầu chờ phản hồi, hoặc đã hoàn tất lượt làm việc. */
  alert(w: WorkerInfo & { status: 'needs_input' | 'done' }) {
    if (!this.enabled() || notifyPermission() !== 'granted') return;
    if (!document.hidden && document.hasFocus()) return;
    const title = w.status === 'done' ? `✅ ${w.name} đã xong việc` : `🙋 ${w.name} cần bạn`;
    const body = [w.task?.name, alertDetail(w)].filter(Boolean).join('\n');
    this.shown.get(w.id)?.close();
    // Việc chờ phản hồi khiến nhân viên không thể tiếp tục, nên thông báo sẽ hiện cho đến khi bạn xử lý.
    const n = this.show(title, { body, tag: `worker-${w.id}`, requireInteraction: w.status === 'needs_input' });
    if (!n) return;
    n.onclick = () => {
      window.focus();
      n.close();
      this.openWorker(w.id);
    };
    n.onclose = () => {
      if (this.shown.get(w.id) === n) this.shown.delete(w.id);
    };
    this.shown.set(w.id, n);
  }

  /** Đóng thông báo của những nhân viên không còn cần ai xử lý nữa (đã có người khác xử lý). */
  sync(workers: Map<string, WorkerInfo>) {
    for (const [id, n] of this.shown) {
      const w = workers.get(id);
      if (w && waitingOnSomeone(w)) continue;
      n.close();
      this.shown.delete(id);
    }
  }

  /** Mẫu thông báo, xem từ ⚙️ Cài đặt. */
  sample() {
    const n = this.show('🔔 Đã bật thông báo', { body: 'Đây là cách nhân viên cần bạn hoặc đã xong việc thu hút sự chú ý của bạn khi bạn đang ở tab khác. Nhấp vào thông báo để đến ngay chỗ nhân viên đó.' });
    if (!n) return;
    n.onclick = () => {
      window.focus();
      n.close();
    };
  }

  private closeAll() {
    for (const n of this.shown.values()) n.close();
    this.shown.clear();
  }

  private show(title: string, opts: NotificationOptions): Notification | null {
    try {
      return new Notification(title, { icon: '/favicon.svg', ...opts });
    } catch {
      // Chrome trên Android chỉ hiển thị thông báo từ trình chạy dịch vụ
      return null;
    }
  }
}
