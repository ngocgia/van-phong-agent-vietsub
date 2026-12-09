// Pi: văn phòng tạo và nạp tiện ích mở rộng bằng --extension (xem ../pi.ts), nên thông tin đăng nhập,
// cài đặt, gói và tiện ích mở rộng Pi của người dùng được giữ nguyên. Nó báo cáo qua /hooks/pi với cùng
// các trạng thái như plugin OpenCode. Mỗi bàn lưu phiên trong thư mục riêng, nên nhân viên
// không bao giờ tiếp tục cuộc trò chuyện của người khác. Văn phòng không đo lường chi phí sử dụng của nó.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { normalizePiHook, piArgs, writePiExtension } from '../pi.js';
import { reduceStatus, type StatusState } from './opencode.js';
import type { ProviderAdapter } from './types.js';

interface PiSetup {
  /** Tiện ích mở rộng của văn phòng. */
  extension: string;
  /** Nơi lưu thư mục phiên của mỗi bàn (pi-sessions/<worker id>). */
  dataDir: string;
}

export const pi: ProviderAdapter<StatusState, PiSetup> = {
  id: 'pi',
  createState: () => ({}),
  prepare: ({ dataDir }) => ({ extension: writePiExtension(dataDir), dataDir }),
  launch({ h, args, prompt, resumeSessionId, setup }) {
    const { info } = h;
    const sessionDir = path.join(setup.dataDir, 'pi-sessions', info.id);
    mkdirSync(sessionDir, { recursive: true, mode: 0o700 });
    h.state.error = false;
    // --session-id tiếp tục cuộc trò chuyện riêng của bàn, kể cả khi Pi chưa ghi nó ra đĩa.
    return { args: piArgs(args, { extension: setup.extension, sessionDir, sessionId: resumeSessionId, model: info.model, effort: info.effort, prompt }), rotateToken: true };
  },
  bootHint: 'Mở terminal: hoàn tất đăng nhập Pi hoặc thiết lập dự án',
  hook: {
    strictJson: true,
    handle(h, _event, payload) {
      const report = normalizePiHook(payload);
      // Pi đã hoạt động khi tiện ích mở rộng báo cáo, nên bàn không còn bị kẹt ở bước khởi động. Phiên
      // bắt đầu (phiên mới hoặc được tiếp tục) sẽ đưa bàn về trạng thái sẵn sàng nhận yêu cầu.
      return !!report && reduceStatus(h, report, { onReport: () => (h.bootBlocked = false), idleOnStart: true });
    },
  },
};
