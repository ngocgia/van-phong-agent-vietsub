// Nhân viên tại bàn và các agent phụ trách bảng tại ki-ốt: tuyển dụng, terminal,
// worktree và yêu cầu kéo của họ.
import { MAX_REPOS, type RepoSource } from '../../workers.js';
import { OPEN_CODE_MODEL_MAX } from '../../../shared/providers.js';
import { isAgentEffort, isAgentProvider, type WorkerClientMsg } from '../../../shared/protocol.js';
import { issueNumber, num, str } from '../../office/input.js';
import { here, workerOf } from './common.js';
import type { FeatureHooks, HandlerMap, ViewPieces } from './types.js';

const CLEANUPS = new Set(['keep', 'worktree', 'all']);

export const workersView: ViewPieces['workers'] = (_ctx, floor) => floor?.workers.list() ?? [];
export const jailView: ViewPieces['jail'] = (_ctx, floor) => floor?.jail.state() ?? { prisoners: [], bones: 0 };

/** Thời gian tối thiểu giữa hai thông báo 'term.typing' từ một người trong một terminal. */
const TYPING_GAP_MS = 500;

export const workerHandlers = {
  'worker.spawn'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    if (!floor) return;
    const kind = msg.kind === 'shell' ? 'shell' : 'agent';
    if (kind === 'agent' && msg.provider !== undefined && (!isAgentProvider(msg.provider) || !floor.project.agentProviders.includes(msg.provider))) {
      ctx.warn(c, 'Nhà cung cấp agent không xác định');
      return;
    }
    const model = msg.model === undefined ? undefined : str(msg.model, OPEN_CODE_MODEL_MAX + 1);
    const effort = isAgentEffort(msg.effort) ? msg.effort : undefined;
    // Các dự án ở tầng khác cũng được làm việc, mỗi dự án có worktree riêng.
    const repos: RepoSource[] = [];
    for (const id of Array.isArray(msg.repos) ? [...new Set(msg.repos.slice(0, MAX_REPOS + 1).map((x) => str(x, 64)))] : []) {
      const other = ctx.floors.get(id);
      if (!other || other === floor) return ctx.warn(c, other ? "Dự án trên tầng của nhân viên đã có trong không gian làm việc của họ" : 'Dự án đó không còn trong tòa nhà');
      repos.push({ floor: other.id, name: other.def.name, repo: other.def.repo, dir: other.dir });
    }
    // Shell cũng thuộc về họ: nhập `claude auth login` hoặc `gh auth login` tại đó để đăng nhập.
    const hire = () => {
      const r = floor.workers.spawn(str(msg.deskId, 32), who, str(msg.prompt, 20000) || undefined, msg.worktree === true, kind, msg.provider, model, effort, undefined, c.accountId, repos, msg.via === 'herald' ? 'herald' : undefined);
      const issue = kind === 'agent' ? issueNumber(msg.issue) : undefined;
      const across = repos.length ? ` trên các dự án ${[floor.def.name, ...repos.map((x) => x.name)].join(' + ')}` : '';
      if (typeof r === 'string') ctx.warn(c, r);
      else ctx.toastFloor(floor, kind === 'shell' ? `${who} đã mở shell tại một bàn` : `${who} đã tuyển ${r.name}${issue ? ` cho issue #${issue}` : r.prompt ? ' với một nhiệm vụ' : ''}${across}`);
      if (typeof r !== 'string' && issue) ctx.takeIssue(c, floor, issue);
    };
    // Mỗi dự án được tạo worktree đều bắt đầu từ nội dung trên GitHub.
    const fresh = [floor, ...repos.map((x) => ctx.floors.get(x.floor)!)];
    ctx.withSignIn(c, kind === 'agent' ? ctx.claudeFor(msg.provider ?? floor.workers.officeDefault.provider) : undefined, () => (msg.worktree === true ? ctx.withFreshBase(c, fresh, hire) : hire()));
  },
  'worker.resume'(ctx, c, msg) {
    const w = workerOf(ctx, msg.workerId);
    ctx.warn(c, w ? w.floor.workers.resume(w.wid) : 'Không có nhân viên này');
  },
  'worker.kill'(ctx, c, msg) {
    const who = c.peer.name;
    const w = workerOf(ctx, msg.workerId);
    if (!w) return;
    const { floor, info } = w;
    // Nhân viên rời đi ngay; worktree được xử lý sau đó, rồi kết quả được thông báo.
    const done = floor.sendHome(info.id, CLEANUPS.has(String(msg.cleanup)) ? msg.cleanup : undefined);
    ctx.toastFloor(floor, `${who} đã cho ${info.name} về nhà`);
    void done.then(({ note, error }) => {
      if (note) ctx.toastFloor(floor, note);
      if (error) ctx.toastFloor(floor, error, 'warn');
    });
  },
  'worker.worktree'(ctx, c, msg) {
    const w = workerOf(ctx, msg.workerId);
    if (!w) return;
    void w.floor.workers.inspectWorktree(w.wid).then((state) => {
      if (state) ctx.sendTo(c, { t: 'worker.worktree', workerId: w.wid, state });
    });
  },
  'worker.rebuild'(ctx, c, msg) {
    const who = c.peer.name;
    const w = workerOf(ctx, msg.workerId);
    if (!w) return;
    const { floor } = w;
    // Với `all`, xử lý mọi nhân viên trên tầng có worktree bị xóa, bắt đầu từ nhân viên này.
    const ids = [w.wid, ...(msg.all === true ? floor.workers.list().filter((x) => x.lost && x.id !== w.wid).map((x) => x.id) : [])];
    void (async () => {
      const names: string[] = [];
      const notes: string[] = [];
      for (const id of ids) {
        const info = floor.workers.get(id);
        // Đã được cho về trong lúc chờ, hoặc đã khôi phục cùng nhân viên trước đó (những người còn lại ở bàn họp).
        if (!info || (id !== w.wid && !info.lost)) continue;
        const r = await floor.workers.rebuild(id);
        if (r.error) ctx.warn(c, r.error);
        else if (!r.rebuilt) ctx.sendTo(c, { t: 'toast', text: r.note ?? `Worktree của ${info.name} đã tồn tại`, level: 'info' });
        else {
          names.push(info.name);
          if (r.note) notes.push(r.note);
        }
      }
      if (!names.length) return;
      const whose = names.length === 1 ? `worktree của ${names[0]}` : `các worktree của ${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
      ctx.toastFloor(floor, `🌿 ${who} đã tạo lại ${whose}${notes.length ? ` — ${notes.join('; ')}` : ''}`);
    })();
  },
  'worker.attach'(ctx, c, msg) {
    const who = c.peer.name;
    const w = workerOf(ctx, msg.workerId);
    const snap = w?.floor.workers.attach(w.wid, c.id, who);
    if (w && snap) {
      c.attached.add(w.wid);
      ctx.sendTo(c, { t: 'term.snapshot', workerId: w.wid, ...snap });
    }
  },
  'worker.detach'(ctx, c, msg) {
    const wid = str(msg.workerId, 32);
    c.attached.delete(wid);
    c.typingAt.delete(wid);
    ctx.workerFloor(wid)?.workers.detach(wid, c.id);
  },
  'worker.prompt'(ctx, c, msg) {
    const who = c.peer.name;
    const w = workerOf(ctx, msg.workerId);
    const err = w ? w.floor.workers.prompt(w.wid, str(msg.prompt, 20000), who) : 'Không có nhân viên này';
    ctx.warn(c, err);
    const issue = w?.info.kind === 'agent' ? issueNumber(msg.issue) : undefined;
    if (w && !err && issue) {
      ctx.toastFloor(w.floor, `${who} đã giao issue #${issue} cho ${w.info.name}`);
      ctx.takeIssue(c, w.floor, issue);
    }
  },
  'station.prompt'(ctx, c, msg) {
    const who = c.peer.name;
    const floor = here(ctx, c);
    if (!floor) return;
    const deskId = str(msg.deskId, 32);
    // Chưa có ai ở đó: người yêu cầu trước sẽ tuyển nhân viên bằng tài khoản đăng nhập của mình.
    const hires = !floor.workers.deskOccupied(deskId);
    ctx.withSignIn(c, hires ? ctx.claudeFor(floor.workers.officeDefault.provider) : undefined, () => {
      const r = floor.workers.station(deskId, who, str(msg.prompt, 20000), c.accountId);
      if (typeof r === 'string') ctx.warn(c, r);
      else if (r.hired) ctx.toastFloor(floor, `${who} đã hỏi ${r.info.name} một điều`);
    });
  },
  'worker.pr'(ctx, c, msg) {
    const who = c.peer.name;
    const w = workerOf(ctx, msg.workerId);
    if (!w) return;
    const { floor, wid } = w;
    ctx.withGitHub(c, (as) => void floor.workers.openPr(wid, who, as).then((r) => {
      if (typeof r === 'string') return ctx.warn(c, r);
      const info = floor.workers.get(wid);
      const name = info?.name ?? 'nhân viên';
      const [one] = r.prs;
      if (r.prs.length === 1 && !one.repo) ctx.toastFloor(floor, one.existed ? `Nhánh của ${name} đã có PR #${one.number}` : `${who} đã mở PR #${one.number} cho ${name}`);
      else {
        // Với nhiều kho mã: dùng một dòng cho tất cả.
        const list = r.prs.map((p) => `${p.repo} #${p.number}`).join(', ');
        ctx.toastFloor(floor, r.prs.every((p) => p.existed) ? `Các yêu cầu kéo của ${name} đã được mở: ${list}` : `${who} đã mở các yêu cầu kéo của ${name}: ${list}`);
      }
      const dirty = r.prs.filter((p) => p.dirty);
      if (dirty.length) ctx.warn(c, `${name} vẫn có thay đổi chưa commit trong ${dirty.some((p) => p.repo) ? `worktree${dirty.length > 1 ? 's' : ''} của ${dirty.map((p) => p.repo).join(', ')}` : 'worktree của mình'} — các thay đổi này chưa có trong PR`);
      for (const f of r.failed) ctx.warn(c, f);
      // Đưa lên bảng ngay thay vì chờ lần kiểm tra tiếp theo. Lần làm mới đang chạy
      // sẽ trả về ngay và có thể bỏ sót, nên kiểm tra lại ngay sau đó.
      const own = r.prs.find((p) => !p.repo || p.repo === info?.worktree?.path.split(/[\\/]/).pop());
      void floor.github.refresh().then(() => {
        if (own && !floor.github.pulls.items.some((p) => p.number === own.number)) setTimeout(() => void floor.github.refresh(), 3000);
      });
      for (const x of info?.repos ?? []) void ctx.floors.get(x.floor)?.github.refresh();
    }));
  },
  'term.input'(ctx, c, msg) {
    const who = c.peer.name;
    if (c.attached.has(msg.workerId)) ctx.workerFloor(msg.workerId)?.workers.write(msg.workerId, str(msg.data, 64 * 1024), who);
  },
  'term.typing'(ctx, c, msg) {
    // Những người khác trong terminal đều thấy ai đang gõ. Người gõ báo trạng thái khoảng mỗi giây một lần.
    const w = workerOf(ctx, msg.workerId);
    const now = Date.now();
    if (!w || !c.attached.has(w.wid) || now - (c.typingAt.get(w.wid) ?? 0) < TYPING_GAP_MS) return;
    c.typingAt.set(w.wid, now);
    for (const id of w.info.viewerIds) {
      const o = ctx.clients.get(id);
      if (o && o.id !== c.id) ctx.sendTo(o, { t: 'term.typing', workerId: w.wid, id: c.id });
    }
  },
  'term.resize'(ctx, c, msg) {
    if (c.attached.has(msg.workerId)) ctx.workerFloor(msg.workerId)?.workers.resize(msg.workerId, num(msg.cols), num(msg.rows));
  },
} satisfies HandlerMap<WorkerClientMsg>;

export const workerHooks: FeatureHooks = {
  leaving(_ctx, c, was) {
    if (was) was.workers.detachAll(c.id);
    c.attached.clear();
    c.typingAt.clear();
    c.stale.clear();
  },
  closedOn: (_ctx, c, floor) => floor.workers.detachAll(c.id),
};
