// Muse Code: cài đặt và hook nằm trong các thư mục XDG riêng của văn phòng (xem ../muse.ts), nên
// nhân viên không bao giờ sửa ~/.config/muse; hook báo cáo qua /hooks/muse. Văn phòng không đo lường chi phí sử dụng của nó.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { normalizeMuseHook, withoutMuseLaunchArgs, writeMuseHome, type MuseHome } from '../muse.js';
import { reduceLifecycle } from '../workers/lifecycle.js';
import type { ProviderAdapter } from './types.js';

export const muse: ProviderAdapter<undefined, MuseHome> = {
  id: 'muse',
  scrubEnv: ['MUSE_BIN', 'MUSE_AGENTS_THREAD', 'MUSE_AGENTS_ROLE', 'MUSE_PROJECTS_HOME'],
  prepare({ dataDir }) {
    const userMuse = path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), 'muse');
    return writeMuseHome(dataDir, existsSync(userMuse) ? userMuse : undefined);
  },
  launch({ h, args, prompt, resumeSessionId, setup }) {
    const { info } = h;
    args = withoutMuseLaunchArgs(args);
    args.push('--trust-workspace');
    if (resumeSessionId) {
      args.push('resume', resumeSessionId);
      // Lệnh resume của Muse không nhận yêu cầu qua argv: yêu cầu được dán vào TUI sau SessionStart.
      h.pendingPrompt = prompt;
    } else {
      if (info.model) args.push('--model', info.model);
      if (info.effort) args.push('--reasoning-effort', info.effort);
      if (prompt) args.push('--', prompt);
    }
    return { args, rotateToken: true, env: { XDG_CONFIG_HOME: setup.configHome, XDG_DATA_HOME: setup.dataHome, XDG_STATE_HOME: setup.stateHome } };
  },
  bootHint: 'Mở terminal: hoàn tất đăng nhập nếu Muse yêu cầu',
  titleNoise: /^muse( code)?$/i,
  hook: {
    strictJson: true,
    handle(h, event, payload) {
      const report = normalizeMuseHook(event, payload);
      return !!report && reduceLifecycle(h, report);
    },
  },
};
