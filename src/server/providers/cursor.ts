// Cursor CLI: hook nằm trong hooks.json của thư mục mà mỗi nhân viên chạy (xem ../cursor.ts),
// vì đó và ~/.cursor, nơi văn phòng không bao giờ sửa đổi, là hai nơi duy nhất nó đọc hook,
// và báo cáo qua /hooks/cursor. Nó dùng thông tin đăng nhập Cursor sẵn có trên máy. Chi phí sử dụng không được
// văn phòng đo lường, và văn phòng không nhận được thông báo khi có yêu cầu cấp quyền: nhân viên đang chờ sẽ hiển thị
// là đang làm việc cho đến khi yêu cầu được trả lời.
import { addCursorHooks, cursorBlocked, normalizeCursorHook, removeCursorHooks, withoutCursorLaunchArgs, writeCursorHook } from '../cursor.js';
import { reduceLifecycle } from '../workers/lifecycle.js';
import type { ProviderAdapter } from './types.js';

interface CursorSetup {
  /** Chương trình hỗ trợ mà hook chạy. */
  hook: string;
}

export const cursor: ProviderAdapter<undefined, CursorSetup> = {
  id: 'cursor',
  // Các biến Cursor đặt trong shell của nó. Giữ CURSOR_API_KEY: nhân viên dùng biến này để đăng nhập nếu đã được đặt.
  scrubEnv: ['CURSOR_AGENT', 'CURSOR_CLI', 'CURSOR_INVOKED_AS', 'CURSOR_CONVERSATION_ID', 'CURSOR_REQUEST_ID'],
  prepare: ({ dataDir }) => ({ hook: writeCursorHook(dataDir) }),
  launch({ h: { info }, args, prompt, resumeSessionId, cwd, setup }) {
    args = withoutCursorLaunchArgs(args);
    addCursorHooks(cwd, setup.hook, info.id);
    // Văn phòng đã tạo thư mục này cho nó. Các yêu cầu cấp quyền của Cursor được giữ nguyên.
    args.push('--trust');
    // ID cuộc trò chuyện là ID đầu tiên mà hook báo cáo. Cuộc trò chuyện được tiếp tục giữ nguyên mô hình trước đó.
    if (resumeSessionId) args.push(`--resume=${resumeSessionId}`);
    else if (info.model) args.push('--model', info.model);
    if (prompt) args.push('--', prompt);
    return { args, rotateToken: true };
  },
  exited: ({ info }, cwd) => removeCursorHooks(cwd, info.id),
  titleNoise: /^cursor( agent| cli)?$/i,
  hook: {
    strictJson: true,
    handle(h, event, payload) {
      const report = normalizeCursorHook(event, payload);
      if (!report) return false;
      // Cuộc trò chuyện bắt đầu lại trong terminal không phát sessionStart: văn phòng chỉ biết đến nó khi có yêu cầu đầu tiên.
      if (report.event === 'UserPromptSubmit' && h.info.sessionId && h.info.sessionId !== report.sessionId) {
        reduceLifecycle(h, { sessionId: report.sessionId, event: 'SessionStart', source: 'clear' });
      }
      return reduceLifecycle(h, report);
    },
  },
  // Cuộc trò chuyện được tiếp tục không phát sessionStart, nên ở trạng thái rảnh ngay khi chạy; màn hình đăng nhập được đọc từ terminal.
  screen: { blocked: cursorBlocked },
};
