// Bộ điều hợp của từng nhà cung cấp agent (xem types.ts). Thêm nhà cung cấp: tệp bộ điều hợp, một dòng ở đây
// và mục tương ứng trong shared/providers.ts.
import type { AgentProvider } from '../../shared/providers.js';
import { claude } from './claude.js';
import { codex } from './codex.js';
import { cursor } from './cursor.js';
import { custom } from './custom.js';
import { dsh } from './dsh.js';
import { grok } from './grok.js';
import { muse } from './muse.js';
import { opencode } from './opencode.js';
import { pi } from './pi.js';
import type { SomeAdapter } from './types.js';

export type { LaunchPlan, ProviderAdapter, ProviderFloor, SomeAdapter } from './types.js';

export const PROVIDERS: Record<AgentProvider, SomeAdapter> = {
  claude,
  opencode,
  codex,
  grok,
  muse,
  dsh,
  pi,
  cursor,
  custom,
};

/** Hook do tuyến /hooks/`route` phục vụ, nếu có (xem ProviderAdapter.hook). */
export function providerHook(route: string): SomeAdapter['hook'] {
  return providerAdapter(route)?.hook;
}

/** Tiêu đề terminal chỉ có tên agent ("Claude Code"): không cần hiển thị, bất kể nhân viên chạy agent nào. */
export function titleNoise(title: string): boolean {
  return Object.values(PROVIDERS).some((p) => p.titleNoise?.test(title));
}

/** Bộ điều hợp của `provider`, nếu có (workers.json và dữ liệu truyền qua mạng có thể chứa bất cứ giá trị nào). */
export function providerAdapter(provider: unknown): SomeAdapter | undefined {
  return typeof provider === 'string' && Object.hasOwn(PROVIDERS, provider) ? PROVIDERS[provider as AgentProvider] : undefined;
}
