// Chế độ 2D (/lite): văn phòng không dùng 3D, dành cho điện thoại hoặc máy tính không đủ sức
// chạy 3D. Hiển thị mọi nhân viên trên tầng cùng tình trạng, ưu tiên người đang chờ phản hồi; kèm
// terminal có các phím bàn phím điện thoại còn thiếu và ô gửi yêu cầu; cùng các bảng
// và hàng đợi nhiệm vụ. Bạn hiện diện trong văn phòng qua chế độ 2D (PeerInfo.lite), không đứng
// ở vị trí cụ thể nào trong đó.

import { Net } from './net';
import { AVATAR_COLORS, loadProfile, loadSettings, saveProfile, store } from './state';
import { randomLook } from '../shared/avatar';
import { cloneLabel } from '../shared/floors';
import { ROOF } from '../shared/rooftop';
import { DESK_BY_ID, nextFreeSeat } from '../shared/layout';
import { isAsleep } from '../shared/status';
import type { AgentEffort, AgentProvider, FloorInfo, WorkerInfo } from '../shared/protocol';
import { $, clip, closeAllModals, doingNow, h, onDoingChange, onModalChange, openModal, readingNow, STATUS_LABEL, timeAgo, toast } from './ui/dom';
import { openTerminal, openTerminalFor, routeTerminalMessage } from './ui/terminal';
import { openChanges, openChangesFor, routeChangesMessage } from './ui/changes';
import { lostWorktreeDialog, openPrompt, routeWorktreeMessage, sendHomeDialog } from './ui/prompt';
import { openBoard } from './ui/boards';
import type { BoardActions } from './ui/github/prompts';
import { openPull, routePullMessage } from './ui/pull';
import { openQueue } from './ui/queue';
import { openAsk } from './ui/ask';
import { openMeeting, type MeetingPreset } from './ui/meeting';
import { openSignIns } from './ui/signins';
import { modelBadge, providerLabel } from './ui/provider';
import { byUrgency, waitingInOrder, waitingLabel } from './nextup';
import { askNotifyPermission, DesktopNotifier, notifyPermission, waitingOnSomeone } from './notify';
import { repoChoices } from './shared/hiring';
// Tiêu đề tab đếm nhân viên đang chờ phản hồi trên mọi tầng, giống văn phòng 3D.
import { renderTitle } from './shared/title';

// Chuyển đến đây vì trình duyệt này không thể dựng văn phòng 3D (xem noWebGL trong core/scene.ts).
if (new URLSearchParams(location.search).get('why') === 'webgl') {
  history.replaceState(null, '', location.pathname);
  toast("Trình duyệt này không thể dựng văn phòng 3D (WebGL bị tắt hoặc không có), nên bạn đang xem chế độ 2D", 'warn');
}

// Tên và màu của bạn từ văn phòng 3D, nếu trình duyệt này từng vào đó. Không ai thấy nhân vật
// của bạn từ đây, nên ngoại hình chỉ được tạo để kết nối.
const saved = loadProfile();
store.profile = { name: saved?.name ?? 'Khách', color: saved?.color ?? AVATAR_COLORS[1], look: saved?.look ?? randomLook() };
const net = new Net(() => store.profile, () => null, true);
const settings = loadSettings();
const notifier = new DesktopNotifier(() => settings.notify, (id) => openWorker(id));

/** Phiên bản máy chủ khi trang này được tải. */
let bootVersion = '';

net.onStatus((up) => $('conn').classList.toggle('hidden', up));
net.onMessage((msg) => {
  store.apply(msg);
  routeTerminalMessage(msg);
  routeChangesMessage(msg);
  routePullMessage(msg);
  routeWorktreeMessage(msg);
  switch (msg.t) {
    case 'welcome': {
      // Kết nối lại sau khi khởi động bằng phiên bản khác: mã trang này đã cũ, nên tải phiên bản mới.
      if (!bootVersion) bootVersion = msg.version;
      else if (msg.version !== bootVersion) return location.reload();
      offTheRoof();
      // Sau khi kết nối lại, máy chủ không còn nhớ terminal đang mở và hoạt động hiện tại của chúng ta.
      sendDoing(true);
      const openId = openTerminalFor();
      if (openId && store.workers.has(openId)) net.send({ t: 'worker.attach', workerId: openId });
      const watching = openChangesFor();
      if (watching && store.workers.has(watching.workerId)) net.send({ t: 'changes.watch', ...watching });
      break;
    }
    case 'floor.enter':
      offTheRoof();
      break;
    case 'toast':
      toast(msg.text, msg.level);
      break;
    case 'signins.needed':
      openSignIns(net, msg.why);
      break;
    case 'upgrade':
      if (msg.state.phase === 'restarting') {
        net.expectRestart();
        toast('⬆️ Văn phòng đang khởi động lại với phiên bản mới. Sẽ trở lại sau ít phút.');
      }
      break;
  }
});

/** Không có gì để xem trên sân thượng ở chế độ này: xuống tầng đầu tiên (chẳng hạn nếu bạn đang ở trên đó trong văn phòng 3D). */
function offTheRoof() {
  if (store.floor !== ROOF) return;
  const to = store.floors.find((f) => !f.cloning);
  if (to) net.send({ t: 'floor.go', floor: to.id });
}

// ---- Tầng bạn đang ở ------------------------------------------------------------------------
const floorSelect = $('floor') as HTMLSelectElement;
const floorLabel = (f: FloorInfo) => `${f.name}${f.cloning ? ` (${cloneLabel(f.clone)})` : f.waiting ? ` · 🙋 ${f.waiting}` : ''}`;

function renderFloors() {
  const options = store.floors.map((f) => h('option', { value: f.id, disabled: !!f.cloning }, floorLabel(f)));
  if (!store.floors.length) options.push(h('option', { value: '' }, 'Chưa có tầng nào'));
  floorSelect.replaceChildren(...options);
  floorSelect.value = store.floor ?? '';
  floorSelect.disabled = store.floors.length < 2;
  const p = store.project;
  const f = store.currentFloor();
  $('floor-meta').textContent = p ? [p.branch && `⎇ ${p.branch}`, f?.repo ?? p.dir, f && `👥 ${f.people} người ở đây`].filter(Boolean).join(' · ') : store.floors.length ? '' : 'Thêm dự án từ thang máy trong văn phòng 3D.';
  // Có người đang chờ ở tầng khác: lối đi thẳng đến đó.
  const elsewhere = store.floors.filter((o) => o.id !== store.floor && o.waiting > 0 && !o.cloning);
  const box = $('elsewhere');
  box.classList.toggle('hidden', !elsewhere.length);
  box.replaceChildren(
    ...elsewhere.map((o) =>
      h('button.btn.lite-go', { type: 'button', onclick: () => net.send({ t: 'floor.go', floor: o.id }) }, `🙋 ${o.waiting} người đang chờ tại ${o.name}`, h('span', { 'aria-hidden': 'true' }, '→')),
    ),
  );
  renderTitle();
}
floorSelect.addEventListener('change', () => {
  if (floorSelect.value && floorSelect.value !== store.floor) net.send({ t: 'floor.go', floor: floorSelect.value });
});
store.on('floors', renderFloors);
store.on('floor', renderFloors);
store.on('project', renderFloors);

// ---- Nhân viên ------------------------------------------------------------------------------------
/** Trạng thái trước đó của mỗi nhân viên, để biết khi nào họ bắt đầu chờ phản hồi. */
const lastStatus = new Map<string, string>();

function renderWorkers() {
  const list = byUrgency(store.workers.values());
  const ul = $('workers');
  ul.replaceChildren(...list.map(workerCard));
  if (!list.length) ul.append(h('li.lite-empty', {}, store.project ? 'Chưa có ai làm việc trên tầng này. ✨ Nhiệm vụ mới sẽ tuyển một nhân viên.' : 'Không có nhân viên ở đây.'));
  $('waiting-now').textContent = waitingLabel(waitingInOrder(list));
  renderTitle();
}

function workerCard(w: WorkerInfo): HTMLElement {
  const desk = DESK_BY_ID.get(w.deskId);
  const waiting = waitingOnSomeone(w);
  const asleep = isAsleep(w.status);
  const badge = w.kind === 'agent' ? modelBadge(w.provider, w.model, w.effort, w.usage?.model) : undefined;
  const task = w.task?.name ?? w.title ?? (w.prompt ? clip(w.prompt, 90) : undefined);
  // Tóm tắt điều nhân viên đang hỏi, đang làm hoặc đã làm trong một dòng.
  const now = w.lost
    ? '🌿 Worktree của nhân viên đã bị xóa bên ngoài agent-office: mở để khắc phục'
    : w.status === 'needs_input'
      ? `🙋 ${w.activity ?? 'Đang chờ câu trả lời'}`
      : asleep
        ? '💤 Đang ngủ: mở để đánh thức'
        : w.status === 'done'
          ? w.task?.summary && `✅ ${w.task.summary}`
          : (w.task?.summary ?? w.activity);
  const sub = [
    w.kind === 'agent' ? `⚙️ ${providerLabel(w.provider, store.project)}${badge ? ` · ${badge}` : ''}` : '🐚 shell',
    desk && (desk.station ? `📌 ${desk.label}` : desk.label),
    w.worktree && `🌿 ${w.worktree.branch}`,
    w.pr && `🔀 PR #${w.pr.number}`,
    w.lastInput && `⌨️ ${w.lastInput.by} ${timeAgo(w.lastInput.at)}`,
  ].filter(Boolean);
  return h(
    'li.lite-worker',
    { class: `${w.status}${waiting ? ' waiting' : ''}` },
    h(
      'button.lite-card',
      { type: 'button', onclick: () => openWorker(w.id), 'aria-label': `${w.name}, ${STATUS_LABEL[w.status] ?? w.status}: mở terminal của nhân viên` },
      h('span.dot', { style: `background:${w.color}` }),
      h(
        'span.lite-info',
        {},
        h('span.lite-name', {}, w.name),
        task ? h('span.lite-task', {}, task) : null,
        now ? h('span.lite-now', {}, now) : null,
        h('span.lite-sub', {}, sub.join(' · ')),
      ),
      h('span.lite-state', {}, h('span.pill', { class: w.status }, STATUS_LABEL[w.status] ?? w.status), waiting && w.waitingSince ? h('small', {}, timeAgo(w.waitingSince)) : null),
    ),
    // Trả lời nhân viên đang hỏi trong terminal của họ, nơi hiển thị câu hỏi.
    asleep || w.lost || w.status === 'needs_input' ? null : h('button.btn.lite-say', { type: 'button', title: `Gửi yêu cầu cho ${w.name}`, 'aria-label': `Gửi yêu cầu cho ${w.name}`, onclick: () => promptWorker(w.id) }, '✍️'),
  );
}

/** Nhân viên cần phản hồi hoặc đã xong: gửi thông báo khi bạn ở nơi khác và rung thiết bị. */
function noticeWorkers() {
  for (const w of store.workers.values()) {
    const before = lastStatus.get(w.id);
    lastStatus.set(w.id, w.status);
    if (before === undefined || before === w.status || !waitingOnSomeone(w)) continue;
    notifier.alert(w);
    if (w.status === 'needs_input') navigator.vibrate?.(200);
  }
  notifier.sync(store.workers);
}

store.on('workers', () => {
  noticeWorkers();
  renderWorkers();
});
store.on('project', renderWorkers);
// Nhãn "3 phút trước" tự cập nhật theo thời gian.
setInterval(renderWorkers, 30_000);

/** Mở terminal của nhân viên cùng bàn phím bổ sung, đánh thức trước nếu đang ngủ. */
function openWorker(id: string) {
  const w = store.workers.get(id);
  if (!w) return;
  if (w.lost) return fixLostWorktree(w);
  if (isAsleep(w.status)) {
    if (!w.sessionId && w.kind !== 'shell') toast(`${w.name} không có phiên đã lưu — đang bắt đầu phiên mới`, 'warn');
    net.send({ t: 'worker.resume', workerId: id });
  }
  openTerminal(net, id, () => openChanges(net, id, () => openWorker(id)), undefined, { keypad: true });
}

/** Worktree của nhân viên đã bị xóa bên ngoài agent-office: khôi phục (cho tất cả người bị mất), hoặc cho nhân viên về. */
function fixLostWorktree(w: WorkerInfo) {
  if (!w.lost || !w.worktree) return;
  const worktree = w.worktree;
  const others = [...store.workers.values()].filter((o) => o.lost && o.id !== w.id);
  lostWorktreeDialog({
    name: w.name,
    worktree,
    lost: w.lost,
    workspace: w.repos?.length ? worktree.path.replace(/[\\/][^\\/]*$/, '') : undefined,
    others: others.map((o) => o.name),
    openTerminal: isAsleep(w.status) ? undefined : () => openTerminal(net, w.id, () => openChanges(net, w.id, () => openWorker(w.id)), undefined, { keypad: true }),
    rebuild: (all) => {
      toast(all ? `Đang tạo lại ${others.length + 1} worktree…` : `Đang tạo lại worktree của ${w.name}…`);
      net.send({ t: 'worker.rebuild', workerId: w.id, all });
    },
    sendHome: () =>
      sendHomeDialog({
        workerId: w.id,
        name: w.name,
        where: DESK_BY_ID.get(w.deskId)?.label ?? 'bàn của nhân viên',
        worktree,
        repos: w.repos?.length ? [worktree.path.split(/[\\/]/).pop() ?? 'riêng của nhân viên', ...w.repos.map((r) => r.name)] : undefined,
        ask: () => net.send({ t: 'worker.worktree', workerId: w.id }),
        onConfirm: (cleanup) => net.send({ t: 'worker.kill', workerId: w.id, cleanup }),
      }),
  });
}

function promptWorker(id: string) {
  const w = store.workers.get(id);
  if (!w) return;
  openPrompt({
    title: `✍️ Gửi yêu cầu cho ${w.name}`,
    subtitle: w.status === 'working' ? `${w.name} đang bận, nên yêu cầu này sẽ chờ trong ô nhập cho đến khi xong.` : undefined,
    placeholder: 'Nhân viên nên làm gì tiếp theo?',
    submitLabel: 'Gửi',
    onSubmit: (text) => net.send({ t: 'worker.prompt', workerId: id, prompt: text }),
  });
}

// ---- Việc mới: yêu cầu cho nhân viên hiện có, hoặc tuyển người mới tại bàn trống -------------------
function hire(deskId: string, prompt: string, worktree: boolean, provider?: AgentProvider, model?: string, effort?: AgentEffort, repos?: string[], issue?: number) {
  net.send({ t: 'worker.spawn', deskId, prompt, worktree, provider, model, effort, issue, repos: repos?.length ? repos : undefined });
}

/** Khi có `issue`, nhân viên nhận yêu cầu sẽ nhận vấn đề GitHub đó. */
function sendToWorker(title: string, text: { context?: string; initial?: string } = {}, issue?: number) {
  if (!store.project) return toast('Hãy chọn một tầng trước', 'warn');
  // Bao gồm cả bàn ở khu văn phòng phía sau, trong phạm vi tầng đã được mở rộng (xem WING).
  const desk = nextFreeSeat((id) => !!store.workerAtDesk(id), store.floorPlan.wing)?.id;
  const awake = [...store.workers.values()].filter((w) => w.kind === 'agent' && !isAsleep(w.status));
  if (!desk && !awake.length) return toast('Mọi bàn và ghế lười đều đã có người — hãy cho một nhân viên về trước', 'warn');
  openAsk({
    title,
    ...text,
    newDesk: desk ? DESK_BY_ID.get(desk)!.label : undefined,
    workers: awake.map((w) => ({ id: w.id, name: w.name, color: w.color, status: w.status })),
    worktreeOption: !!store.project.branch,
    providerOption: true,
    repoOptions: repoChoices(),
    onSubmit: (prompt, to, worktree, provider, model, effort, repos) => {
      if (to) net.send({ t: 'worker.prompt', workerId: to, prompt, issue });
      else if (desk) hire(desk, prompt, worktree, provider, model, effort, repos, issue);
    },
  });
}

// ---- Các bảng, hàng đợi và phòng họp -------------------------------------------------
function boardActions(): BoardActions {
  return {
    queue: (prompt, title, issue, provider, model, effort) => net.send({ t: 'queue.add', prompt, title, issue, provider, model, effort }),
    assign: (prompt, title, issue) => sendToWorker(`🤖 ${title}`, { initial: prompt }, issue),
    ask: (context, title) => sendToWorker(`✍️ ${title}`, { context }),
    // Không thể đi đến bàn từ chế độ này: mở terminal của nhân viên.
    goToDesk: (deskId) => {
      const w = store.workerAtDesk(deskId);
      if (!w) return;
      closeAllModals();
      openWorker(w.id);
    },
    meeting: (preset) => showMeeting(preset),
  };
}

function showMeeting(preset?: MeetingPreset) {
  openMeeting(
    net,
    {
      openTerminal: openWorker,
      openPr: (id) => {
        const w = store.workers.get(id);
        if (!w) return;
        const it = w.pr && store.pulls.items.find((p) => p.number === w.pr!.number);
        if (it) openPull(it, net, boardActions());
        else if (w.pr) window.open(w.pr.url, '_blank', 'noopener');
        else net.send({ t: 'worker.pr', workerId: id });
      },
    },
    preset,
  );
}

$('btn-issues').addEventListener('click', () => openBoard('issues', net, boardActions()));
$('btn-pulls').addEventListener('click', () => openBoard('pulls', net, boardActions()));
$('btn-queue').addEventListener('click', () => openQueue(net, { openTerminal: openWorker }));
$('btn-new').addEventListener('click', () => sendToWorker('✨ Nhiệm vụ mới'));

function renderNav() {
  const count = (id: string, n: number) => ($(id).querySelector('.n')!.textContent = n ? String(n) : '');
  count('btn-issues', store.issues.items.filter((i) => i.state === 'OPEN').length);
  count('btn-pulls', store.pulls.items.filter((p) => p.state === 'OPEN').length);
  count('btn-queue', store.queue.tasks.filter((t) => t.status !== 'done').length);
}
store.on('issues', renderNav);
store.on('pulls', renderNav);
store.on('queue', renderNav);

// ---- Nội dung bạn đang mở, để người khác biết (xem PeerInfo.doing) -----------------------------------
let doingSent: string | undefined;
let readingSent = false;
function sendDoing(reconnected = false) {
  if (reconnected) {
    doingSent = undefined;
    readingSent = false;
  }
  const what = doingNow();
  const reading = readingNow();
  if (what === doingSent && reading === readingSent) return;
  doingSent = what;
  readingSent = reading;
  net.send({ t: 'doing', what, reading });
}
onModalChange(() => sendDoing());
onDoingChange(() => sendDoing());

// ---- Thông báo ------------------------------------------------------------------------------
// Trình duyệt chỉ hỏi quyền khi người dùng nhấn, nên hiển thị nút khi chưa hỏi quyền.
const bell = h('button.btn', { type: 'button', title: 'Nhận thông báo khi nhân viên cần phản hồi hoặc đã xong', 'aria-label': 'Bật thông báo' }, '🔔');
bell.addEventListener('click', async () => {
  await askNotifyPermission();
  bell.remove();
});
if (notifyPermission() === 'default' && settings.notify) $('to-3d').before(bell);

// ---- Vào văn phòng ----------------------------------------------------------------------------------------
/** Tên của bạn, khi trình duyệt này lần đầu đăng nhập bằng mật khẩu chung. */
function askName(done: (name: string) => void) {
  const input = h('input', { type: 'text', maxlength: 24, placeholder: 'Tên của bạn', 'aria-label': 'Tên của bạn', autocomplete: 'nickname' }) as HTMLInputElement;
  const form = h(
    'form.modal.lite-name',
    {},
    h('header', {}, h('h2', {}, '👋 Bạn là ai?')),
    h('div.body', {}, h('p', {}, 'Đồng đội sẽ thấy tên này trên nội dung bạn nhập và gửi.'), input),
    h('footer', {}, h('button.btn.primary', { type: 'submit' }, 'Vào thôi')),
  );
  const modal = openModal(form, { escCloses: false, backdropCloses: false });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    modal.close();
    done(name);
  });
  setTimeout(() => input.focus(), 30);
}

void (async () => {
  try {
    const res = await fetch('/api/whoami', { cache: 'no-store' });
    if (res.status === 401) return void (location.href = '/login?next=/lite');
    const { me } = (await res.json()) as { me?: typeof store.me };
    if (me) store.me = me;
  } catch {
    // thông điệp welcome cũng cung cấp thông tin này
  }
  // Nếu có tài khoản riêng, dùng tên của tài khoản đó.
  if (store.me.account) store.profile.name = store.me.account.name;
  if (saved || store.me.account) return net.connect();
  askName((name) => {
    store.profile.name = name;
    // Không lưu ngoại hình: văn phòng 3D vẫn yêu cầu chọn nhân vật trong lần đầu bạn vào.
    saveProfile({ name, color: store.profile.color });
    net.connect();
  });
})();

renderFloors();
renderWorkers();
renderNav();

// Đối tượng gỡ lỗi để kiểm tra nhanh từ console / chụp ảnh bằng trình duyệt không giao diện.
(window as any).__lite = { store, net };
