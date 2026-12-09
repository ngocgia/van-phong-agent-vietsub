import { fmtCost, fmtTokens, tokensOf, type AgentProvider, type Usage } from '../../shared/protocol';
import { store } from '../state';
import { $, h } from './dom';
import { providerUsageState, providerUsageTracked, resolvedProvider } from './provider';

export { fmtCost, fmtTokens, tokensOf };

function displayedCost(u: Usage): string {
  return u.costKnown === false ? 'không có dữ liệu chi phí' : fmtCost(u.cost);
}

/** e.g. "$0.42 · 38k tokens"; OpenCode's amount is explicitly an estimate. */
export function usageLabel(u: Usage, provider: AgentProvider = 'claude'): string {
  const money = provider === 'codex' && u.costKnown !== true
    ? 'không có dữ liệu chi phí'
    : u.costKnown === false
      ? 'không có dữ liệu chi phí'
      : `${fmtCost(u.cost)}${provider === 'opencode' ? ' được báo cáo' : ''}`;
  // DeepSeek Harness reports what is in the context window, not a token split.
  if (provider === 'dsh') {
    const window = u.contextSize !== undefined ? ` / ${fmtTokens(u.contextSize)}` : '';
    const spend = u.costKnown === true ? `${fmtCost(u.cost)} · ` : '';
    return `${u.incomplete ? 'Chưa đầy đủ: ' : ''}${spend}${fmtTokens(tokensOf(u))}${window} ngữ cảnh`;
  }
  return `${u.incomplete ? "Chưa đầy đủ: " : ""}${money} · ${fmtTokens(tokensOf(u))} token`;
}

/** The breakdown behind a figure, for a tooltip. */
export function usageTitle(u: Usage, provider: AgentProvider = 'claude'): string {
  const money = provider === 'codex' && u.costKnown !== true ? 'không có dữ liệu chi phí' : u.costKnown === false ? 'không có dữ liệu chi phí' : fmtCost(u.cost);
  const calls = provider === 'codex' || u.callsKnown === false
    ? 'không có số lượt gọi API'
    : provider === 'opencode'
      ? `${u.calls} lượt gọi được báo cáo${u.calls === 1 ? '' : ''}`
      : `${u.calls} lượt gọi API${u.calls === 1 ? '' : ''}`;
  const dshContext = u.contextSize !== undefined ? `${fmtTokens(tokensOf(u))} trên ${fmtTokens(u.contextSize)} token ngữ cảnh` : `${fmtTokens(tokensOf(u))} token ngữ cảnh`;
  return [
    ...(u.incomplete ? ['Số liệu chưa đầy đủ: một phần lịch sử phiên vẫn đang tải hoặc không có dữ liệu.'] : []),
    provider === 'codex'
      ? `Số liệu phiên gốc của Codex; không bao gồm mức sử dụng của agent phụ; ${money}; ${calls}`
      : provider === 'opencode'
        ? `Ước tính do OpenCode báo cáo: ${money}; do mô hình/nhà cung cấp ước tính, không phải số tiền thanh toán; ${calls}`
        : provider === 'dsh'
          ? `Mức sử dụng ngữ cảnh DeepSeek Harness từ ACP: ${dshContext}; chi phí phiên ${u.costKnown === true ? money : 'không có dữ liệu'}; ${calls}`
          : `${money} cho ${calls}`,
    `đầu vào ${fmtTokens(u.input)} · đầu ra ${fmtTokens(u.output)}`,
    `suy luận ${fmtTokens(u.reasoning ?? 0)}`,
    `ghi bộ nhớ đệm ${fmtTokens(u.cacheWrite)} · đọc bộ nhớ đệm ${fmtTokens(u.cacheRead)}`,
  ].join('\n');
}

export function overBudget(): boolean {
  const s = store.usage;
  return s.budget !== undefined && s.today.cost >= s.budget;
}

/** New hires are refused: the daily budget is spent and the office runs with --budget-pause. */
export const hiringPaused = () => store.usage.pauseHiring && overBudget();

/** The sidebar's spend lines: what the workers at their desks cost, today's total and the budget. */
export function renderUsage() {
  const s = store.usage;
  let now = 0;
  let currentOpenCodeCost = 0;
  let currentOpenCodeTokens = 0;
  let currentOpenCodeInput = 0;
  let currentOpenCodeOutput = 0;
  let currentOpenCodeReasoning = 0;
  let currentOpenCodeCacheWrite = 0;
  let currentOpenCodeCacheRead = 0;
  let currentOpenCodeReports = 0;
  let currentOpenCodeCostUnknown = false;
  let currentOpenCodeIncomplete = false;
  let openCodeWaiting = false;
  let currentCodexCost = 0;
  let currentCodexTokens = 0;
  let currentCodexInput = 0;
  let currentCodexOutput = 0;
  let currentCodexReasoning = 0;
  let currentCodexCacheWrite = 0;
  let currentCodexCacheRead = 0;
  let currentCodexReports = 0;
  let currentCodexCostUnknown = false;
  let currentCodexIncomplete = false;
  let codexWaiting = false;
  let currentDshTokens = 0;
  let currentDshContext = 0;
  let currentDshReports = 0;
  let currentDshCost = 0;
  let currentDshCostKnown = false;
  let dshWaiting = false;
  let untracked = false;
  for (const w of store.workers.values()) {
    if (w.kind !== 'agent') continue;
    const provider = resolvedProvider(w.provider, store.project);
    const state = providerUsageState(provider, store.project, w.usage);
    if (state === 'untracked') untracked = true;
    if (provider === 'opencode') {
      if (!w.usage) {
        openCodeWaiting = true;
        continue;
      }
      currentOpenCodeReports++;
      if (w.usage.incomplete) currentOpenCodeIncomplete = true;
      currentOpenCodeTokens += tokensOf(w.usage);
      currentOpenCodeInput += w.usage.input;
      currentOpenCodeOutput += w.usage.output;
      currentOpenCodeReasoning += w.usage.reasoning ?? 0;
      currentOpenCodeCacheWrite += w.usage.cacheWrite;
      currentOpenCodeCacheRead += w.usage.cacheRead;
      if (w.usage.costKnown === false) currentOpenCodeCostUnknown = true;
      else currentOpenCodeCost += w.usage.cost;
    }
    if (provider === 'codex') {
      if (!w.usage) {
        codexWaiting = true;
        continue;
      }
      currentCodexReports++;
      if (w.usage.incomplete) currentCodexIncomplete = true;
      currentCodexTokens += tokensOf(w.usage);
      currentCodexInput += w.usage.input;
      currentCodexOutput += w.usage.output;
      currentCodexReasoning += w.usage.reasoning ?? 0;
      currentCodexCacheWrite += w.usage.cacheWrite;
      currentCodexCacheRead += w.usage.cacheRead;
      if (w.usage.costKnown !== true) currentCodexCostUnknown = true;
      else currentCodexCost += w.usage.cost;
    }
    if (provider === 'dsh') {
      if (!w.usage) {
        dshWaiting = true;
        continue;
      }
      currentDshReports++;
      currentDshTokens += tokensOf(w.usage);
      if (w.usage.contextSize !== undefined) currentDshContext = Math.max(currentDshContext, w.usage.contextSize);
      if (w.usage.costKnown === true) {
        currentDshCost += w.usage.cost;
        currentDshCostKnown = true;
      }
    }
    if (providerUsageTracked(provider, store.project, w.usage) && w.usage?.costKnown !== false && !w.usage?.incomplete) now += w.usage?.cost ?? 0;
  }
  const head = $('workers-cost');
  head.textContent = now > 0 ? fmtCost(now) : '';
  head.title = 'Các bàn hiện tại: chi phí Claude Code được theo dõi cộng với ước tính do OpenCode và DeepSeek Harness báo cáo; token phiên gốc của Codex được hiển thị bên dưới; không tính các phiên thiếu dữ liệu chi phí hoặc có lịch sử chưa đầy đủ.';

  const el = $('usage');
  const any = s.total.calls > 0 || s.budget !== undefined || untracked || currentOpenCodeReports > 0 || openCodeWaiting || currentCodexReports > 0 || codexWaiting || currentDshReports > 0 || dshWaiting;
  el.classList.toggle('hidden', !any);
  if (!any) return;
  const over = overBudget();
  el.classList.toggle('over', over);
  const rows: HTMLElement[] = [];
  if (s.total.calls > 0 || s.budget !== undefined) {
    rows.push(
      h(
        'div.row',
        {},
        h('span', {}, '💸 Claude Code hôm nay'),
        h('b', { title: usageTitle(s.today, 'claude') }, displayedCost(s.today)),
        s.budget !== undefined ? h('span.muted', {}, `trên ${fmtCost(s.budget)}`) : h('span.muted', {}, `· ${fmtTokens(tokensOf(s.today))} token`),
      ),
    );
  }
  if (s.budget !== undefined) {
    const pct = Math.min(100, (s.today.cost / s.budget) * 100);
    const state = over ? (s.pauseHiring ? 'Đã hết ngân sách — không tuyển thêm nhân viên cho đến ngày mai' : 'Đã hết ngân sách') : `${Math.round(pct)}% ngân sách hôm nay`;
    rows.push(h('div.budget', { class: over ? 'over' : pct >= 80 ? 'near' : '', title: state, role: 'progressbar', 'aria-valuenow': Math.round(pct) }, h('div.fill', { style: `width:${pct}%` })));
  }
  if (s.total.calls > 0 || s.budget !== undefined) rows.push(h('div.row.muted', { title: usageTitle(s.total, 'claude') }, `Claude Code từ trước đến nay ${displayedCost(s.total)} · ${fmtTokens(tokensOf(s.total))} token`));
  if (currentOpenCodeReports > 0) {
    const amount = currentOpenCodeCostUnknown ? 'không có dữ liệu chi phí' : `${fmtCost(currentOpenCodeCost)} được báo cáo`;
    rows.push(
      h(
        'div.row.muted',
        {
          title: [
            'Số liệu OpenCode tại các bàn hiện tại là ước tính của mô hình/nhà cung cấp, không phải số tiền thanh toán.',
            `đầu vào ${fmtTokens(currentOpenCodeInput)} · đầu ra ${fmtTokens(currentOpenCodeOutput)}`,
            `suy luận ${fmtTokens(currentOpenCodeReasoning)}`,
            `ghi bộ nhớ đệm ${fmtTokens(currentOpenCodeCacheWrite)} · đọc bộ nhớ đệm ${fmtTokens(currentOpenCodeCacheRead)}`,
          ].join('\n'),
        },
        `OpenCode ${currentOpenCodeIncomplete ? "chưa đầy đủ" : "các bàn hiện tại"} ${amount} · ${fmtTokens(currentOpenCodeTokens)} token`,
      ),
    );
  }
  if (openCodeWaiting) rows.push(h('div.row.muted', { title: 'Mức sử dụng OpenCode sẽ xuất hiện sau báo cáo số liệu đầu tiên.' }, 'Số liệu OpenCode đang chờ báo cáo đầu tiên'));
  if (currentCodexReports > 0) {
    const amount = currentCodexCostUnknown ? 'không có dữ liệu chi phí' : fmtCost(currentCodexCost);
    rows.push(
      h(
        'div.row.muted',
        {
          title: [
            'Số liệu Codex tại các bàn hiện tại chỉ bao gồm phiên gốc; không bao gồm mức sử dụng của agent phụ; không có dữ liệu chi phí.',
            `đầu vào ${fmtTokens(currentCodexInput)} · đầu ra ${fmtTokens(currentCodexOutput)}`,
            `suy luận ${fmtTokens(currentCodexReasoning)}`,
            `ghi bộ nhớ đệm ${fmtTokens(currentCodexCacheWrite)} · đọc bộ nhớ đệm ${fmtTokens(currentCodexCacheRead)}`,
          ].join('\n'),
        },
        `Codex ${currentCodexIncomplete ? 'chưa đầy đủ' : 'các bàn hiện tại'} ${amount} · ${fmtTokens(currentCodexTokens)} token`,
      ),
    );
  }
  if (codexWaiting) rows.push(h('div.row.muted', { title: 'Mức sử dụng Codex sẽ xuất hiện sau báo cáo số liệu phiên gốc đầu tiên; không bao gồm mức sử dụng của agent phụ.' }, 'Số liệu Codex đang chờ báo cáo đầu tiên'));
  if (currentDshReports > 0) {
    const context = currentDshContext > 0 ? ` / ${fmtTokens(currentDshContext)}` : '';
    const spend = currentDshCostKnown ? `${fmtCost(currentDshCost)} · ` : '';
    rows.push(
      h(
        'div.row.muted',
        {
          title: [
            'DeepSeek Harness báo cáo nội dung trong cửa sổ ngữ cảnh của từng phiên qua ACP sau mỗi lượt; chi phí chỉ xuất hiện khi công cụ cung cấp và không phải số tiền thanh toán.',
            `${currentDshReports} nhân viên${currentDshReports === 1 ? '' : ''} · ${fmtTokens(currentDshTokens)}${context} token ngữ cảnh`,
          ].join('\n'),
        },
        `DeepSeek Harness các bàn hiện tại ${spend}${fmtTokens(currentDshTokens)}${context} ngữ cảnh`,
      ),
    );
  }
  if (dshWaiting) rows.push(h('div.row.muted', { title: 'Mức sử dụng DeepSeek Harness sẽ xuất hiện sau lần cập nhật mức sử dụng ACP đầu tiên.' }, 'Số liệu DeepSeek Harness đang chờ báo cáo đầu tiên'));
  if (untracked) {
    rows.push(h('div.row.muted', { title: 'Văn phòng không báo cáo mức sử dụng của nhà cung cấp tùy chỉnh.' }, 'Mức sử dụng tùy chỉnh chưa được theo dõi · ngân sách và tổng số chỉ tính Claude Code'));
  }
  el.replaceChildren(...rows);
}
