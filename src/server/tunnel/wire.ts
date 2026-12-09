// Giao tiếp giữa `agent-office tunnel` và văn phòng: máy khách hỏi danh sách máy chủ web
// mà nhân viên đang chạy (GET /api/services), lắng nghe trên cổng của từng máy chủ trên máy mình, rồi
// gửi dữ liệu nhận được tới văn phòng để chuyển tiếp tới máy chủ đó (relay.ts).

/** Địa chỉ máy khách dùng để lấy danh sách. */
export const FORWARDS_PATH = '/api/services';

/**
 * Xác định máy chủ của nhân viên mà yêu cầu nhắm tới. Máy khách truy cập văn phòng qua địa chỉ
 * sẵn có (đường hầm SSH, tên miền, tailnet), nơi tiêu đề Host không phải lúc nào cũng xác định được đích.
 */
export const SERVICE_HEADER = 'x-agent-office-service';

/** Máy chủ web của nhân viên, được máy khách hiển thị trong terminal. */
export interface Forward {
  port: number;
  /** <title> của trang, hoặc dòng lệnh nếu trang không có tiêu đề. */
  title: string;
  /** Dòng lệnh đã rút gọn, ví dụ "vite --port 5173". */
  command: string;
  /** Nhân viên đã khởi động máy chủ. */
  worker?: string;
  /** Tầng nơi nhân viên đó làm việc. */
  floor?: string;
}

export interface ForwardList {
  /** Cổng riêng của văn phòng trên máy chủ của nó. */
  port: number;
  items: Forward[];
}

/** Host mà trình duyệt trên máy này sẽ gửi: localhost, 127.0.0.1, [::1] hoặc <name>.localhost, có hoặc không có cổng. */
export const LOOPBACK_NAME = /^(?:localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(?::\d{1,5})?$/i;
