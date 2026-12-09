import './queue.css';
import type { AgentProvider, QueueTask, Usage } from '../../shared/protocol';
import type { Net } from '../net';
import { store } from '../state';
import { h, openModal, timeAgo, STATUS_LABEL } from './dom';
import { confirmDialog } from './prompt';
import { providerPicker, providerLabel, providerUsageState, providerWaitingLabel, resolvedProvider, modelBadge } from './provider';
import { officeFull } from '../../shared/machine';
import { dictateField } from './dictate';

export interface QueueActions {
  openTerminal(workerId: string): void;
}

/** The queue task's name, linked to its GitHub issue when it has one. */
function taskTitle(t: QueueTask): HTMLElement {
  if (t.issue === undefined) return h('div.queue-title', { title: t.prompt }, t.title);
  const issue = store.issues.items.find((i) => i.number === t.issue);
  const text = t.title.startsWith(`#${t.issue}`) ? t.title : `#${t.issue} ${t.title}`;
  return h('div.queue-title', { title: t.prompt }, issue ? h('a', { href: issue.url, target: '_blank', rel: 'noopener' }, text) : text);
}

function outcome(t: QueueTask): string {
  switch (t.outcome) {
    case 'done':
      return t.pr ? 'đã hoàn thành' : 'đã hoàn thành, chưa tìm thấy PR';
    case 'exited':
      return t.error ? `đã dừng: ${t.error}` : 'đã dừng trước khi hoàn thành';
    case 'killed':
      return 'đã cho về';
    case 'failed':
      return `không thể bắt đầu: ${t.error ?? 'lỗi không xác định'}`;
    default:
      return '';
  }
}

export function openQueue(net: Net, actions: QueueActions) {
  const body = h('div.body.queue');
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const limitValue = h('b');
  const minus = h('button.btn', { type: 'button', title: 'Giảm số nhân viên làm việc đồng thời', 'aria-label': 'Giảm số nhân viên làm việc đồng thời' }, '−');
  const plus = h('button.btn', { type: 'button', title: 'Tăng số nhân viên làm việc đồng thời', 'aria-label': 'Tăng số nhân viên làm việc đồng thời' }, '+');
  const limit = h('div.queue-limit', { title: 'Số nhân viên làm việc đồng thời trong hàng đợi. Đặt 0 để tạm dừng.' }, 'Số nhân viên làm việc đồng thời', minus, limitValue, plus);
  minus.addEventListener('click', () => net.send({ t: 'queue.limit', maxWorkers: store.queue.maxWorkers - 1 }));
  plus.addEventListener('click', () => net.send({ t: 'queue.limit', maxWorkers: store.queue.maxWorkers + 1 }));
  const el = h(
    'div.modal',
    { role: 'dialog', 'aria-label': 'Hàng đợi công việc', style: 'width:min(800px,100%)' },
    h('header', {}, h('h2', {}, '📋 Hàng đợi công việc'), limit, close),
    body,
    h('footer', {}, h('span.grow', {}, 'Hàng đợi vẫn tiếp tục khi bạn vắng mặt. Đặt “Số nhân viên làm việc đồng thời” thành 0 để tạm dừng.')),
  );

  const ta = h('textarea', { rows: 2, placeholder: 'Mô tả công việc cho nhân viên rảnh tiếp theo…', 'aria-label': 'Công việc mới' }) as HTMLTextAreaElement;
  const provider = providerPicker(store.project, 'queue-provider');
  const addBtn = h('button.btn.primary', { type: 'submit' }, 'Thêm vào hàng đợi');
  const form = h('form.queue-add', {}, dictateField(ta), provider.element, addBtn) as HTMLFormElement;
  form.noValidate = true;
  const submit = () => {
    const text = ta.value.trim();
    if (!text) {
      ta.focus();
      return;
    }
    if (!provider.valid()) return;
    net.send({ t: 'queue.add', prompt: text, provider: provider.value(), model: provider.model(), effort: provider.effort() });
    ta.value = '';
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });

  const section = (title: string, tasks: QueueTask[], extra?: HTMLElement) => {
    if (!tasks.length) return null;
    return h('div', {}, h('h4', {}, title, h('span.count', {}, String(tasks.length)), extra ?? null), h('ul.queue-list', {}, ...tasks.map(row)));
  };

  const row = (t: QueueTask): HTMLElement => {
    const w = t.workerId ? store.workers.get(t.workerId) : undefined;
    const meta: string[] = [];
    const buttons: HTMLElement[] = [];
    const badge = modelBadge(t.provider, t.model, t.effort);
    const model = badge ? ` · ban đầu: ${badge}` : '';
    const usageSuffix = (provider: AgentProvider | undefined, usage?: Usage) => {
      const state = providerUsageState(provider, store.project, usage);
      if (state === 'untracked') return ' · chưa theo dõi mức sử dụng';
      if (state !== 'waiting') return '';
      const waiting = providerWaitingLabel(provider, store.project);
      return waiting ? ` · ${waiting}` : '';
    };
    let pos: string | null = null;
    if (t.status === 'running') {
      const selectedProvider = providerLabel(t.provider ?? w?.provider, store.project);
      meta.push(`⚙️ ${selectedProvider}${model}${usageSuffix(t.provider ?? w?.provider, w?.usage)}`);
      meta.push(`${t.workerName ?? 'một nhân viên'} · ${w ? STATUS_LABEL[w.status] ?? w.status : 'đã rời đi'}`);
      if (t.branch) meta.push(`🌿 ${t.branch}`);
      if (t.startedAt) meta.push(`bắt đầu ${timeAgo(t.startedAt)}`);
      meta.push(`bởi ${t.addedBy}`);
      if (w) {
        buttons.push(h('button.btn', { type: 'button', onclick: () => actions.openTerminal(w.id) }, '🖥️ Cửa sổ dòng lệnh'));
        buttons.push(
          h('button.btn', {
            type: 'button',
            title: 'Cho nhân viên về; công việc được tính là đã dừng',
            onclick: () => confirmDialog(`Dừng ${w.name}?`, `Thao tác này cho ${w.name} về và dừng công việc. Bạn có thể đưa công việc vào hàng đợi lại sau.`, 'Dừng', () => net.send({ t: 'worker.kill', workerId: w.id })),
          }, '⏹ Dừng'),
        );
      }
    } else if (t.status === 'queued') {
      const queued = store.queue.tasks.filter((x) => x.status === 'queued');
      const i = queued.indexOf(t);
      pos = String(i + 1);
      meta.push(`⚙️ ${providerLabel(t.provider, store.project)}${model}${usageSuffix(t.provider, w?.usage)}`);
      meta.push(`được thêm bởi ${t.addedBy} ${timeAgo(t.addedAt)}`);
      buttons.push(h('button.btn', { type: 'button', title: 'Chuyển lên', 'aria-label': 'Chuyển lên', disabled: i === 0, onclick: () => net.send({ t: 'queue.move', taskId: t.id, delta: -1 }) }, '↑'));
      buttons.push(h('button.btn', { type: 'button', title: 'Chuyển xuống', 'aria-label': 'Chuyển xuống', disabled: i === queued.length - 1, onclick: () => net.send({ t: 'queue.move', taskId: t.id, delta: 1 }) }, '↓'));
      buttons.push(h('button.btn', { type: 'button', title: 'Xóa khỏi hàng đợi', 'aria-label': 'Xóa', onclick: () => net.send({ t: 'queue.remove', taskId: t.id }) }, '✕'));
    } else {
      meta.push(`⚙️ ${providerLabel(t.provider, store.project)}${model}${usageSuffix(t.provider, w?.usage)}`);
      meta.push(outcome(t));
      if (t.workerName) meta.push(t.workerName);
      if (t.branch) meta.push(`🌿 ${t.branch}`);
      if (t.finishedAt) meta.push(timeAgo(t.finishedAt));
      if (t.pr) buttons.push(h('a.btn', { href: t.pr.url, target: '_blank', rel: 'noopener', title: t.pr.title }, `🔀 PR #${t.pr.number}${t.pr.state === 'MERGED' ? ' ✓' : t.pr.state === 'DRAFT' ? ' (bản nháp)' : ''}`));
      if (w) buttons.push(h('button.btn', { type: 'button', onclick: () => actions.openTerminal(w.id) }, '🖥️ Cửa sổ dòng lệnh'));
      buttons.push(h('button.btn', { type: 'button', title: 'Đưa lại vào hàng đợi', onclick: () => net.send({ t: 'queue.retry', taskId: t.id }) }, '↻ Đưa lại vào hàng đợi'));
      buttons.push(h('button.btn', { type: 'button', title: 'Xóa công việc này', 'aria-label': 'Xóa', onclick: () => net.send({ t: 'queue.remove', taskId: t.id }) }, '✕'));
    }
    return h(
      'li',
      { class: t.status },
      pos ? h('span.pos', {}, pos) : null,
      h('div.queue-main', {}, taskTitle(t), h('div.queue-meta', {}, meta.join(' · '))),
      h('div.queue-actions', {}, ...buttons),
    );
  };

  // The form stays put and only the list below it re-renders, so worker updates don't pull focus out of the textarea.
  const list = h('div');
  body.append(form, list);

  const render = () => {
    const q = store.queue;
    limitValue.textContent = q.maxWorkers === 0 ? 'Đã tạm dừng' : String(q.maxWorkers);
    minus.toggleAttribute('disabled', q.maxWorkers <= 0);
    const running = q.tasks.filter((t) => t.status === 'running');
    const queued = q.tasks.filter((t) => t.status === 'queued');
    const done = q.tasks.filter((t) => t.status === 'done').slice().reverse();
    const m = store.machine;
    const parts: (HTMLElement | null)[] = [
      h(
        'p.note',
        {},
        'Hoặc mở bảng 📌 Issue và nhấn ',
        h('b', {}, 'Thêm vào hàng đợi'),
        ' trên một issue. Mỗi khi có bàn trống và số công việc đang chạy ít hơn ',
        h('b', {}, q.maxWorkers === 0 ? '0' : String(q.maxWorkers)),
        " thì công việc tiếp theo sẽ được giao cho một nhân viên mới trong git worktree riêng (không tính nhân viên do bạn tự thuê). Issue được giao trên GitHub khi bắt đầu, và pull request sẽ được liên kết khi xuất hiện.",
      ),
      queued.length && officeFull(m)
        ? h('p.note', {}, `⏸ Văn phòng đã đạt giới hạn ${m.limit} nhân viên${m.limit === 1 ? '' : ''}, nên công việc tiếp theo phải chờ đến khi có người về. Nhân viên trong hàng đợi sẽ tự về khi hoàn thành để nhường chỗ.`)
        : null,
      section('🤖 Đang thực hiện', running),
      section('⏳ Tiếp theo', queued),
      section('✅ Đã hoàn thành', done, h('button.btn', { type: 'button', onclick: () => net.send({ t: 'queue.clear' }) }, 'Xóa')),
      running.length + queued.length + done.length ? null : h('div.queue-empty', {}, 'Chưa có công việc nào trong hàng đợi.'),
    ];
    list.replaceChildren(...parts.filter((n): n is HTMLElement => n !== null));
  };

  // The machine reports every few seconds; only a change to whether the office is full shows here.
  let full = '';
  const machineChanged = () => {
    const k = `${officeFull(store.machine)}|${store.machine.limit}`;
    if (k === full) return;
    full = k;
    render();
  };
  const unsubs = [store.on('queue', render), store.on('workers', render), store.on('issues', render), store.on('machine', machineChanged)];
  const tick = setInterval(render, 30_000);
  const modal = openModal(el, {
    doing: '📥 đang xem hàng đợi',
    onClose: () => {
      unsubs.forEach((u) => u());
      clearInterval(tick);
    },
  });
  close.addEventListener('click', () => modal.close());
  render();
  setTimeout(() => ta.focus(), 30);
}
