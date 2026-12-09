import type { GhCheck, GhMergeMethod, GhPull, GhPullDetail } from '../../../shared/protocol';
import type { Net } from '../../net';
import { h, openModal } from '../dom';
import { mergeWaiters } from './api';
import { MERGE_KEY, mergePref, savePref } from './prefs';

// ---- Whether a PR can merge ---------------------------------------------------------------------

const CHECK_ICON: Record<GhCheck['state'], string> = { pass: '✅', fail: '❌', pending: '🟡', skip: '⚪' };

interface MergeStatus {
  icon: string;
  text: string;
  cls: 'ok' | 'warn' | 'bad' | 'muted';
  /** False when merging can't work at all (draft, conflicts, already merged). */
  can: boolean;
  /** GitHub could merge it on its own once the requirements pass. */
  auto: boolean;
}

/** An open PR whose branch can't merge until someone resolves conflicts with the base. */
export function conflicted(d: GhPullDetail) {
  return d.state === 'OPEN' && !d.isDraft && (d.mergeable === 'CONFLICTING' || d.mergeStateStatus === 'DIRTY');
}

export function mergeStatus(d: GhPullDetail): MergeStatus {
  const failing = d.checks.filter((c) => c.state === 'fail').length;
  const pending = d.checks.filter((c) => c.state === 'pending').length;
  if (d.state === 'MERGED') return { icon: '🎉', text: 'Đã hợp nhất.', cls: 'ok', can: false, auto: false };
  if (d.state === 'CLOSED') return { icon: '🗑️', text: 'Đã đóng mà chưa hợp nhất.', cls: 'muted', can: false, auto: false };
  if (d.isDraft) return { icon: '📝', text: 'Đây vẫn là bản nháp. Hãy đánh dấu sẵn sàng xem xét trên GitHub trước khi hợp nhất.', cls: 'muted', can: false, auto: false };
  if (conflicted(d))
    return { icon: '⚠️', text: `Nhánh này có xung đột với ${d.baseRefName} cần được giải quyết trước.`, cls: 'bad', can: false, auto: false };
  if (d.mergeStateStatus === 'BEHIND') return { icon: '⤵️', text: `Nhánh này đang chậm hơn ${d.baseRefName}, và repo này yêu cầu cập nhật mới nhất trước khi hợp nhất.`, cls: 'warn', can: true, auto: true };
  if (d.mergeStateStatus === 'BLOCKED') {
    const why = d.reviewDecision === 'CHANGES_REQUESTED' ? 'có yêu cầu chỉnh sửa' : d.reviewDecision === 'REVIEW_REQUIRED' ? 'cần có đánh giá chấp thuận' : failing ? `${failing} kiểm tra đang thất bại` : pending ? 'các kiểm tra bắt buộc vẫn đang chạy' : 'chưa đáp ứng quy tắc của nhánh';
    return { icon: '🚫', text: `Việc hợp nhất bị chặn: ${why}.`, cls: 'bad', can: true, auto: true };
  }
  if (failing) return { icon: '❌', text: `${failing} kiểm tra thất bại. Vẫn có thể hợp nhất.`, cls: 'warn', can: true, auto: false };
  if (pending || d.mergeStateStatus === 'UNSTABLE') return { icon: '🟡', text: 'Các kiểm tra vẫn đang chạy. Có thể hợp nhất ngay bây giờ hoặc sau khi chúng đạt.', cls: 'warn', can: true, auto: true };
  if (d.mergeStateStatus === 'UNKNOWN' || d.mergeable === 'UNKNOWN') return { icon: '⏳', text: 'GitHub vẫn đang kiểm tra xem có thể hợp nhất hay không. Hãy làm mới sau giây lát.', cls: 'muted', can: true, auto: false };
  return { icon: '✅', text: `Sẵn sàng hợp nhất: không có xung đột với ${d.baseRefName}${d.checks.length ? ' và tất cả kiểm tra đều đạt' : ''}.`, cls: 'ok', can: true, auto: false };
}

export function checksList(checks: GhCheck[]) {
  const order: GhCheck['state'][] = ['fail', 'pending', 'pass', 'skip'];
  const sorted = [...checks].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
  return h(
    'ul.gh-checks',
    {},
    ...sorted.map((c) => h('li', {}, h('span', { 'aria-label': c.state }, CHECK_ICON[c.state]), c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name) : h('span', {}, c.name))),
  );
}

// ---- Merge dialog -------------------------------------------------------------------------------

const METHOD_LABEL: Record<GhMergeMethod, string> = { squash: 'Squash và hợp nhất', merge: 'Tạo commit hợp nhất', rebase: 'Rebase và hợp nhất' };

export function openMerge(it: GhPull, d: GhPullDetail, net: Net, handToWorker: () => void, onMerged: () => void) {
  const st = mergeStatus(d);
  const methods = d.repo.methods;
  let { method, deleteBranch } = mergePref(methods);
  let busy = false;

  const methodBtns = h('div.seg');
  const go = h('button.btn.primary', { type: 'button' });
  const auto = h('input', { type: 'checkbox', id: 'merge-auto' }) as HTMLInputElement;
  auto.checked = st.auto && st.cls !== 'ok';
  const renderMethods = () => {
    methodBtns.replaceChildren(
      ...methods.map((m) =>
        h('button.btn', { type: 'button', class: m === method ? 'on' : '', onclick: () => ((method = m), savePref(MERGE_KEY, { method, deleteBranch }), renderMethods()) }, METHOD_LABEL[m]),
      ),
    );
    go.textContent = auto.checked ? '⏱ Hợp nhất khi sẵn sàng' : `🔀 ${METHOD_LABEL[method]}`;
  };
  auto.addEventListener('change', renderMethods);
  const del = h('input', { type: 'checkbox', id: 'merge-del' }) as HTMLInputElement;
  del.checked = deleteBranch;
  del.addEventListener('change', () => {
    deleteBranch = del.checked;
    savePref(MERGE_KEY, { method, deleteBranch });
  });
  const result = h('div.gh-merge-result.hidden');
  const cancel = h('button.btn', { type: 'button' }, 'Hủy');
  // Conflicts can't be merged from here, so fixing them is the main button.
  const worker = conflicted(d)
    ? h('button.btn.primary', { type: 'button', title: 'Một nhân viên mới sẽ hợp nhất nhánh gốc vào, giải quyết xung đột, rồi hợp nhất theo cách đã chọn ở trên' }, '✨ Nhân viên mới: sửa xung đột & hợp nhất')
    : h('button.btn', { type: 'button', title: 'Một nhân viên sẽ xử lý mọi vướng mắc rồi hợp nhất' }, '🤖 Giao cho nhân viên');

  const el = h(
    'div.modal.gh-merge',
    { role: 'dialog', 'aria-label': `Hợp nhất PR #${it.number}` },
    h('header', {}, h('h2', {}, `🔀 Hợp nhất #${it.number}`)),
    h(
      'div.body',
      {},
      h('p.gh-merge-title', {}, it.title, h('small', {}, `${it.headRefName} → ${it.baseRefName}`)),
      h('div.gh-status', { class: st.cls }, h('span', {}, st.icon), st.text),
      d.checks.length ? checksList(d.checks) : null,
      h('label', { style: 'margin-top:14px' }, 'Cách hợp nhất'),
      methodBtns,
      h('label.gh-check', { for: 'merge-del' }, del, `Xóa nhánh ${it.headRefName} sau khi hợp nhất`),
      st.auto ? h('label.gh-check', { for: 'merge-auto', title: 'gh pr merge --auto (repo phải cho phép tự động hợp nhất)' }, auto, 'Tự động hợp nhất khi đạt đủ yêu cầu') : null,
      result,
    ),
    h('footer', {}, st.can || conflicted(d) ? null : worker, h('span.grow'), cancel, conflicted(d) ? worker : go),
  );
  renderMethods();
  if (!st.can) go.disabled = true;

  const modal = openModal(el, { onClose: () => mergeWaiters.delete(it.number) });
  cancel.addEventListener('click', () => modal.close());
  worker.addEventListener('click', () => {
    modal.close();
    handToWorker();
  });
  go.addEventListener('click', () => {
    if (busy) return;
    busy = true;
    go.disabled = true;
    result.className = 'gh-merge-result';
    result.replaceChildren(h('span.spinner'), auto.checked && st.auto ? 'Đang yêu cầu GitHub hợp nhất khi sẵn sàng…' : 'Đang hợp nhất…');
    mergeWaiters.set(it.number, (msg) => {
      mergeWaiters.delete(it.number);
      busy = false;
      if (msg.error) {
        go.disabled = false;
        result.className = 'gh-merge-result error';
        result.replaceChildren(msg.error);
        return;
      }
      modal.close();
      onMerged();
    });
    net.send({ t: 'gh.merge', number: it.number, method, deleteBranch, auto: auto.checked && st.auto });
  });
  setTimeout(() => (st.can ? go : cancel).focus(), 30);
}
