/**
 * Các thao tác với nhân viên: tuyển tại bàn (kèm nhiệm vụ hoặc shell), gửi yêu cầu, đánh thức, cho
 * về, sửa worktree bị xóa bên ngoài văn phòng, mở yêu cầu hợp nhất; hỏi agent ở bảng; đứng
 * tại bàn; và nội dung thanh gợi ý tại bàn hoặc kiốt của agent ở bảng. Cả cách các nút
 * trên bảng thao tác với nhân viên.
 */
import { STATION_AGENT, deskSeat, type DeskDef } from '../../../shared/layout';
import { canLabel } from '../../../shared/floorplan';
import { officeFull, pressureNote } from '../../../shared/machine';
import type { AgentEffort, AgentProvider, WorkerInfo } from '../../../shared/protocol';
import { isAsleep, isBusy } from '../../../shared/status';
import type { Ctx, Hint } from '../../core/context';
import type { CoreState } from '../../core/ctx';
import { seatBuilt } from '../../core/floors';
import { aside, key } from '../../core/hint';
import type { Parts } from '../../core/parts';
import { STATION_INFO } from '../../core/stations';
import { askNotifyPermission, notifyPermission } from '../../notify';
import { repoChoices } from '../../shared/hiring';
import { store } from '../../state';
import { openAsk } from '../../ui/ask';
import { STATUS_LABEL, clip, closeAllModals, h, toast } from '../../ui/dom';
import { openDeskLabel } from '../../ui/floorplan';
import type { MeetingPreset } from '../../ui/meeting';
import { confirmDialog, lostWorktreeDialog, openPrompt, routeWorktreeMessage, sendHomeDialog } from '../../ui/prompt';
import { providerLabel, resolvedProvider } from '../../ui/provider';
import { openPull } from '../../ui/pull';
import { openRepoPulls, workerRepos } from '../../ui/repos';
import { openTerminal } from '../../ui/terminal';
import { hiringPaused, usageLabel, usageTitle } from '../../ui/usage';

// Các loại tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    desk: true;
    station: true;
  }
}

export type WorkerActionsParts = Pick<Parts, 'worlds' | 'seating' | 'walking' | 'waiting' | 'meeting' | 'cards'>;

/** Đăng ký phản hồi worktree (worker.worktree) và định nghĩa thao tác tại bàn và với agent ở bảng. */
export function installWorkerActions(ctx: Ctx, core: CoreState, parts: WorkerActionsParts) {
  const { player, net, me, settings } = ctx;
  const { plan, inOffice } = parts.worlds;
  const openWorkerTerminal = (id: string) => parts.waiting.openWorkerTerminal(id);
  const openWorkerChanges = (id: string, repo?: string) => parts.waiting.openWorkerChanges(id, repo);

  function freeDesk(): string | null {
    // Ưu tiên bàn trống gần bạn nhất; khi hết bàn thì chọn ghế lười đã xuất hiện.
    let best: string | null = null;
    let bestD = Infinity;
    for (const d of plan().desks) {
      if (!seatBuilt(d.id)) continue;
      if (store.workerAtDesk(d.id)) continue;
      const dist = Math.hypot(d.x - player.pos.x, d.z - player.pos.z);
      if (dist < bestD) {
        bestD = dist;
        best = d.id;
      }
    }
    return best ?? firstFreeSeat() ?? null;
  }

  /** Chỗ trống đầu tiên theo thứ tự bản đồ: các bàn (tới phần tầng đã xây), rồi các chỗ ngồi bổ sung. */
  function firstFreeSeat(): string | undefined {
    return [...plan().desks, ...plan().overflow].find((d) => seatBuilt(d.id) && !store.workerAtDesk(d.id))?.id;
  }

  let askedToNotify = false;

  /** Văn phòng đã chạm giới hạn nhân viên: thông báo và trả về đúng (văn phòng cũng sẽ từ chối tuyển). */
  function officeIsFull(): boolean {
    const m = store.machine;
    if (!officeFull(m)) return false;
    toast(`🚫 Văn phòng đã đạt giới hạn ${m.limit} nhân viên${m.limit === 1 ? '' : ''} — cho một người về trước khi tuyển thêm`, 'warn');
    return true;
  }

  function hire(deskId: string, prompt?: string, worktree = false, provider?: AgentProvider, model?: string, effort?: AgentEffort, issue?: number, repos?: string[], via?: 'herald') {
    net.send({ t: 'worker.spawn', deskId, prompt, worktree, provider, model, effort, issue, repos: repos?.length ? repos : undefined, via });
    // Khi thông báo bắt đầu cần thiết: hỏi một lần (phải bắt nguồn từ thao tác nhấn phím hoặc nhấp chuột).
    if (settings.notify && notifyPermission() === 'default' && !askedToNotify) {
      askedToNotify = true;
      void askNotifyPermission();
    }
  }

  function openShell(deskId: string) {
    if (officeIsFull()) return;
    net.send({ t: 'worker.spawn', deskId, kind: 'shell' });
  }

  function promptAtDesk(deskId: string) {
    const w = store.workerAtDesk(deskId);
    const desk = plan().byId.get(deskId)!;
    if (!w) {
      if (officeIsFull()) return;
      openPrompt({
        title: `✨ Nhiệm vụ mới tại ${desk.label}`,
        subtitle: 'Nhân viên mới sẽ ngồi xuống và bắt đầu việc này ngay.',
        warning: pressureNote(store.machine),
        submitLabel: 'Tuyển và bắt đầu',
        providerOption: true,
        worktreeOption: !!store.project?.branch,
        repoOptions: repoChoices(),
        onSubmit: (text, o) => hire(deskId, text, o.worktree, o.provider, o.model, o.effort, undefined, o.repos),
      });
    } else if (w.lost) {
      fixLostWorktree(w);
    } else if (isAsleep(w.status)) {
      toast(`${w.name} đang ngủ — nhấn R để tiếp tục trước`, 'warn');
    } else if (w.kind === 'shell') {
      openPrompt({
        title: `🐚 Chạy trong ${w.name}`,
        placeholder: 'npm run dev',
        submitLabel: 'Chạy ▶',
        onSubmit: (text) => net.send({ t: 'worker.prompt', workerId: w.id, prompt: text }),
      });
    } else {
      openPrompt({
        title: `💬 Gửi yêu cầu cho ${w.name}`,
        subtitle: w.status === 'working' ? `${w.name} đang bận — tin nhắn của bạn sẽ được xếp hàng trong ô nhập của họ.` : undefined,
        onSubmit: (text) => net.send({ t: 'worker.prompt', workerId: w.id, prompt: text }),
      });
    }
  }

  /** Tuyển trực tiếp tại bàn trống, có thể kèm yêu cầu đầu tiên và lựa chọn nhà cung cấp. */
  function hireAtDesk(deskId: string) {
    const desk = plan().byId.get(deskId)!;
    if (officeIsFull()) return;
    openPrompt({
      title: `✨ Tuyển nhân viên tại ${desk.label}`,
      subtitle: 'Bạn có thể để trống yêu cầu ban đầu và giao việc sau.',
      warning: pressureNote(store.machine),
      placeholder: 'Nhiệm vụ đầu tiên (không bắt buộc)…',
      submitLabel: 'Tuyển và bắt đầu',
      allowEmpty: true,
      providerOption: true,
      worktreeOption: !!store.project?.branch,
      repoOptions: repoChoices(),
      onSubmit: (text, o) => hire(deskId, text || undefined, o.worktree, o.provider, o.model, o.effort, undefined, o.repos),
    });
  }

  ctx.messages.on('worker.worktree', routeWorktreeMessage);
  function killWorker(id: string) {
    const w = store.workers.get(id);
    if (!w) return;
    const where = plan().byId.get(w.deskId)?.label ?? 'bàn';
    const session = w.kind === 'shell' ? 'shell dùng chung' : `phiên ${providerLabel(w.provider, store.project)}`;
    if (w.meeting) {
      // Worktree của cuộc họp thuộc cả bàn: chỉ dọn khi mọi người đã rời đi.
      const m = store.meeting.current;
      const on = m?.id === w.meeting && m.status === 'running';
      confirmDialog(`Cho ${w.name} về?`, on ? `${w.name} đang họp về “${m.title}”; cuộc họp sẽ dừng nếu thiếu người này.` : `${w.name} rời phòng họp.`, 'Cho về', () => net.send({ t: 'worker.kill', workerId: id }));
      return;
    }
    if (w.worktree) {
      // Nhân viên có worktree riêng: chọn cách xử lý worktree và nhánh của nó.
      sendHomeDialog({
        workerId: id,
        name: w.name,
        where,
        worktree: w.worktree,
        repos: w.repos?.length ? [w.worktree.path.split('/').pop() ?? 'riêng', ...w.repos.map((r) => r.name)] : undefined,
        ask: () => net.send({ t: 'worker.worktree', workerId: id }),
        onConfirm: (cleanup) => net.send({ t: 'worker.kill', workerId: id, cleanup }),
      });
      return;
    }
    const body = plan().byId.get(w.deskId)?.station
      ? `Thao tác này dừng ${session} cho mọi người và xóa nội dung yêu cầu trước đó. Yêu cầu tiếp theo tại ${where} sẽ bắt đầu một phiên mới.`
      : `Thao tác này dừng ${session} tại ${where} cho mọi người và giải phóng bàn.`;
    confirmDialog(`Cho ${w.name} về?`, body, 'Cho về', () => net.send({ t: 'worker.kill', workerId: id }));
  }

  /** Nhấn E tại agent ở bảng: nhập yêu cầu. Nếu chưa có ai thì tuyển agent với yêu cầu đó. */
  function askStation(deskId: string) {
    const kind = plan().byId.get(deskId)?.station;
    if (!kind) return;
    const w = store.workerAtDesk(deskId);
    const name = STATION_AGENT[kind].name;
    const info = STATION_INFO[kind];
    // Nhập yêu cầu khi agent đang đặt câu hỏi sẽ trả lời câu hỏi đó.
    if (w?.status === 'needs_input') {
      toast(`${name} đang chờ câu trả lời — đây là cửa sổ dòng lệnh của agent`, 'warn');
      return openWorkerTerminal(w.id);
    }
    // Chưa có ai: gửi yêu cầu sẽ tuyển agent.
    if (!w && officeIsFull()) return;
    const subtitle = !w
      ? `${info.does}, trong cửa sổ dòng lệnh riêng: nhấn O tại kiốt để xem.`
      : isAsleep(w.status)
        ? `${name} đang ngủ: thao tác này đánh thức agent và tiếp tục công việc đang dở.`
        : isBusy(w.status)
          ? `${name} đang bận. Yêu cầu của bạn sẽ chờ trong ô nhập của agent cho tới khi xong.`
          : undefined;
    openPrompt({
      title: `${info.icon} Hỏi ${name}`,
      subtitle,
      placeholder: `Ví dụ: ${info.example}`,
      submitLabel: 'Gửi ✨',
      warning: w ? undefined : pressureNote(store.machine),
      onSubmit: (text) => net.send({ t: 'station.prompt', deskId, prompt: text }),
    });
  }

  function resumeWorker(w: WorkerInfo) {
    if (w.lost) return fixLostWorktree(w);
    if (!w.sessionId && w.kind !== 'shell') toast(`${w.name} không có phiên Claude đã lưu — đang bắt đầu phiên mới`, 'warn');
    net.send({ t: 'worker.resume', workerId: w.id });
  }

  /**
   * Mọi thao tác với nhân viên có worktree bị xóa bên ngoài agent-office (xem WorkerInfo.lost):
   * không thể làm việc ở đó, nên thông báo và đề nghị khôi phục thư mục, khôi phục tất cả nếu
   * có nhiều worktree bị mất, hoặc cho nhân viên về.
   */
  function fixLostWorktree(w: WorkerInfo) {
    if (!w.lost || !w.worktree) return;
    const others = [...store.workers.values()].filter((o) => o.lost && o.id !== w.id);
    lostWorktreeDialog({
      name: w.name,
      worktree: w.worktree,
      lost: w.lost,
      workspace: w.repos?.length ? w.worktree.path.replace(/[\\/][^\\/]*$/, '') : undefined,
      others: others.map((o) => o.name),
      openTerminal: isAsleep(w.status) ? undefined : () => openTerminal(net, w.id, () => openWorkerChanges(w.id)),
      rebuild: (all) => {
        toast(all ? `Đang tạo lại ${others.length + 1} worktree…` : `Đang tạo lại worktree của ${w.name}…`);
        net.send({ t: 'worker.rebuild', workerId: w.id, all });
      },
      sendHome: () => killWorker(w.id),
    });
  }

  /** Nhánh của nhân viên có thể tạo PR khi có worktree riêng vẫn tồn tại và không đang xử lý lượt. */
  function prReady(w: WorkerInfo) {
    return !!w.worktree && !w.lost && !isBusy(w.status);
  }

  /** Nhấn O tại bàn: xem yêu cầu hợp nhất của nhân viên hoặc đẩy nhánh và mở yêu cầu mới. */
  function pullRequestFor(w: WorkerInfo) {
    if (w.repos?.length) return pullRequestsFor(w);
    if (w.pr) {
      const it = store.pulls.items.find((p) => p.number === w.pr!.number);
      if (it) openPull(it, net, boardActions());
      else window.open(w.pr.url, '_blank', 'noopener');
      return;
    }
    if (!w.worktree) return toast(`${w.name} làm việc trong bản sao làm việc chính — chỉ nhân viên có worktree riêng mới có thể mở PR`, 'warn');
    if (w.lost) return fixLostWorktree(w);
    if (w.prOpening) return;
    if (!prReady(w)) return toast(`${w.name} vẫn ${STATUS_LABEL[w.status]} — hãy chờ hoàn tất`, 'warn');
    toast(`Đang đẩy ${w.worktree.branch} và mở yêu cầu hợp nhất…`);
    net.send({ t: 'worker.pr', workerId: w.id });
  }

  /**
   * Nhấn O tại bàn của nhân viên làm trên nhiều kho mã: nếu chưa có yêu cầu hợp nhất, văn phòng mở một yêu cầu trong
   * mỗi kho mã nhân viên đã tạo commit (và liệt kê tất cả trong từng yêu cầu). Khi đã có, O hiện yêu cầu của từng
   * kho mã, kèm nút cho những kho còn thiếu.
   */
  function pullRequestsFor(w: WorkerInfo) {
    const open = () => {
      const now = store.workers.get(w.id);
      if (!now || now.prOpening) return;
      if (now.lost) return fixLostWorktree(now);
      if (!prReady(now)) return toast(`${now.name} vẫn ${STATUS_LABEL[now.status]} — hãy chờ hoàn tất`, 'warn');
      toast(`Đang đẩy ${now.worktree?.branch ?? 'nhánh của nhân viên'} trong từng kho mã của ${now.name} và mở yêu cầu hợp nhất…`);
      net.send({ t: 'worker.pr', workerId: now.id });
    };
    if (!workerRepos(w).some((r) => r.pr)) return open();
    openRepoPulls(w.id, {
      openPull: (number, url) => {
        const it = store.pulls.items.find((p) => p.number === number);
        if (it) openPull(it, net, boardActions());
        else window.open(url, '_blank', 'noopener');
      },
      openMissing: open,
      changes: (repo) => openWorkerChanges(w.id, repo),
    });
  }

  /** Đưa bạn tới trước bàn, nhìn vào bàn: nút "Tới bàn" trên bảng PR. */
  function goToDesk(deskId: string) {
    const desk = plan().byId.get(deskId);
    if (!desk) return;
    closeAllModals();
    standAt(desk);
    const w = store.workerAtDesk(deskId);
    toast(w ? `Bạn đang ở ${desk.label}, bàn của ${w.name}` : `Bạn đang ở ${desk.label}`);
  }

  /** Đứng sau nhân viên, nhìn qua vai vào máy tính xách tay (hoặc trước kiốt của agent ở bảng). */
  function standAt(desk: DeskDef) {
    const { seating } = parts;
    if (player.seat) seating.standUp();
    // Dừng xe trước (thứ tự riêng của các hoạt động đặt xe cuối cùng).
    ctx.activities.stop('driver', 'desk');
    ctx.activities.stopAll('desk');
    parts.walking.stopWalkingTo();
    // Đang xếp hàng trước ngai vàng: tới phía trước, nơi nhân viên đứng.
    const w = store.workerAtDesk(desk.id);
    const court = parts.worlds.court();
    const inLine = w && court ? court.spotOf(w.id) : -1;
    if (inLine >= 0) {
      // Ở đầu hàng: lên ngai vàng nếu trống, nơi phím E tương tác với họ.
      const throne = inLine === 0 && plan().throne ? seating.freePlace(plan().throne!) : null;
      if (throne) {
        player.pos.set(throne.x, throne.y, throne.z);
        player.sit(throne);
        me.sit(throne.hips);
        net.send({ t: 'sit', seat: throne.key });
        player.camYaw = throne.rotY - Math.PI;
        player.lookPitch = -0.2;
        return;
      }
      // Nếu không thì đứng cạnh trong hàng, quay về phía họ.
      const at = plan().lineup[inLine];
      const x = at.x + Math.cos(at.rotY) * 1.3;
      const z = at.z - Math.sin(at.rotY) * 1.3;
      player.pos.set(x, parts.worlds.groundHere(x, z, 1.5), z);
      player.vy = 0;
      player.facing = Math.atan2(at.x - x, at.z - z);
      player.camYaw = player.facing - Math.PI;
      player.lookPitch = -0.2;
      return;
    }
    let spot = deskSeat(desk, desk.station ? -1.6 : desk.beanbag ? 1.6 : 2.4);
    // Trên bản đồ riêng, khoảng cách của văn phòng có thể đưa vào cột: chọn sàn trống gần nhất.
    const world = ctx.world();
    if (!inOffice() && (!player.fits(spot.x, spot.z, 0) || !world.nav.walkable(spot.x, spot.z))) {
      const [x, z] = world.nav.nearestWalkable([spot.x, spot.z]);
      spot = { x, z };
    }
    player.pos.set(spot.x, 0, spot.z);
    player.vy = 0;
    player.facing = Math.atan2(desk.x - spot.x, desk.z - spot.z);
    player.camYaw = player.facing - Math.PI;
    player.lookPitch = -0.2;
  }

  function deskHint(deskId: string): Hint {
    const w = store.workerAtDesk(deskId);
    if (!w && plan().byId.get(deskId)?.room) return { k: 'room', parts: [h('span.title', {}, `🤝 ${plan().byId.get(deskId)!.label} · trống`), key('E', 'Gọi họp')] };
    // Biển phía trên nếu có, và phím L để treo biển (hoặc sửa).
    const sign = store.floorPlan.labels[deskId]?.text;
    const labelKey = canLabel(deskId) ? key('L', sign ? 'Biển' : 'Nhãn') : '';
    const deskName = `${sign ? `🪧 ${sign} · ` : ''}${plan().byId.get(deskId)!.label}`;
    if (!w) {
      const paused = hiringPaused();
      const m = store.machine;
      const full = officeFull(m);
      return {
        k: `${paused}|${full}|${m.workers}|${m.limit}|${!!m.pressure}|${sign}`,
        parts: [
          h('span.title', {}, `${deskName} · trống`),
          ...(full
            ? [h('span.cost', {}, `🚫 Văn phòng đã đầy · ${m.workers} trên ${m.limit} nhân viên`)]
            : [
                m.pressure ? h('span.cost', { title: `Máy này đang quá tải: ${m.pressure}` }, '⚠️ Máy đang quá tải') : '',
                ...(paused ? [h('span.cost', {}, '💸 Đã hết ngân sách — ngày mai mới tuyển tiếp')] : [key('E', 'Tuyển nhân viên'), key('P', 'Tuyển kèm nhiệm vụ')]),
                key('B', 'Dòng lệnh'),
              ]),
          labelKey,
        ],
      };
    }
    if (w.lost && w.worktree) {
      return {
        k: `lost|${w.id}|${w.lost.branch}|${sign}`,
        parts: [
          h('span.title', {}, `${sign ? `🪧 ${sign} · ` : ''}${w.name} · 🌿 worktree đã bị xóa`),
          aside('bị xóa bên ngoài agent-office'),
          key('E', 'Sửa lỗi'),
          key('X', 'Cho về'),
          labelKey,
        ],
      };
    }
    const doing = w.activity ? clip(w.activity, 48) : '';
    const workerProvider = w.kind === 'agent' ? resolvedProvider(w.provider, store.project) : undefined;
    const spent = w.kind === 'agent' && w.usage ? usageLabel(w.usage, workerProvider) : '';
    const shell = w.kind === 'shell';
    return {
      k: w.status + w.id + (w.pr?.number ?? '') + (w.repos?.map((r) => r.pr?.number ?? '-').join() ?? '') + (w.prOpening ? '!' : '') + doing + spent + (sign ?? ''),
      parts: [
        h('span.title', {}, `${sign ? `🪧 ${sign} · ` : ''}${w.name} · ${STATUS_LABEL[w.status]}`),
        doing ? aside(doing) : '',
        spent ? h('span.cost', { title: usageTitle(w.usage!, workerProvider) }, spent) : '',
        key('E', 'Mở cửa sổ dòng lệnh'),
        key('C', 'Thay đổi'),
        isAsleep(w.status) ? key('R', shell ? 'Khởi động lại' : 'Tiếp tục') : key('P', shell ? 'Chạy lệnh' : 'Gửi yêu cầu'),
        w.repos?.length ? reposKey(w) : w.pr ? key('O', `PR #${w.pr.number}`) : w.prOpening ? aside('⏳ Đang mở PR…') : prReady(w) ? key('O', 'Mở PR') : '',
        key('X', 'Cho về'),
        labelKey,
      ],
    };
  }

  /** Phím O trong gợi ý tại bàn của nhân viên làm trên nhiều kho mã: các yêu cầu hợp nhất đã có hoặc đang mở. */
  function reposKey(w: WorkerInfo) {
    const repos = workerRepos(w);
    const prs = repos.filter((r) => r.pr).length;
    if (w.prOpening) return aside('⏳ Đang mở các PR…');
    if (prs) return key('O', `${prs} trên ${repos.length} PR`);
    return prReady(w) ? key('O', `Mở PR (${repos.length} kho mã)`) : '';
  }

  function stationHint(deskId: string): Hint {
    const kind = plan().byId.get(deskId)?.station;
    if (!kind) return { k: '', parts: [] };
    const w = store.workerAtDesk(deskId);
    const info = STATION_INFO[kind];
    if (!w) {
      const m = store.machine;
      const full = officeFull(m);
      return {
        k: `${full}|${m.workers}|${m.limit}`,
        parts: [
          h('span.title', {}, `${info.icon} ${STATION_AGENT[kind].name}`),
          aside(info.offer.replace(/^Ask me /, '')),
          full ? h('span.cost', {}, `🚫 Văn phòng đã đầy · ${m.workers} trên ${m.limit} nhân viên`) : key('E', 'Gửi yêu cầu'),
        ],
      };
    }
    const doing = w.activity ? clip(w.activity, 48) : '';
    const provider = resolvedProvider(w.provider, store.project);
    const spent = w.usage ? usageLabel(w.usage, provider) : '';
    return {
      k: w.status + w.id + doing + spent,
      parts: [
        h('span.title', {}, `${info.icon} ${w.name} · ${STATUS_LABEL[w.status]}`),
        doing ? aside(doing) : '',
        spent ? h('span.cost', { title: usageTitle(w.usage!, provider) }, spent) : '',
        key('E', isAsleep(w.status) ? 'Đánh thức bằng yêu cầu' : 'Gửi yêu cầu'),
        key('O', 'Cửa sổ dòng lệnh'),
        key('X', 'Cho về'),
      ],
    };
  }

  ctx.interactions.define('desk', {
    reach: 4.5,
    hint: (it) => (it.deskId ? deskHint(it.deskId) : { k: '', parts: [] }),
    use: (it, key) => {
      if (!it.deskId) return;
      if (key === 'L') return openDeskLabel(net, it.deskId);
      const w = store.workerAtDesk(it.deskId);
      // Không tuyển ai tại bàn họp: cuộc họp tự bố trí nhân viên tại đó.
      if (!w && plan().byId.get(it.deskId)?.room) return key === 'E' ? parts.meeting.showMeeting() : undefined;
      if (key === 'B' && !w) return openShell(it.deskId);
      if (key === 'P') return promptAtDesk(it.deskId);
      if (key === 'E') return w ? openWorkerTerminal(w.id) : hireAtDesk(it.deskId);
      if (key === 'C' && w) return openWorkerChanges(w.id);
      if (key === 'R' && w && isAsleep(w.status)) return resumeWorker(w);
      if (key === 'X' && w) return killWorker(w.id);
      if (key === 'O' && w) return pullRequestFor(w);
    },
  });
  ctx.interactions.define('station', {
    reach: 4.5,
    hint: (it) => (it.deskId ? stationHint(it.deskId) : { k: '', parts: [] }),
    use: (it, key) => {
      if (!it.deskId) return;
      const w = store.workerAtDesk(it.deskId);
      if (key === 'E' || key === 'P') return askStation(it.deskId);
      if (key === 'O' && w) return openWorkerTerminal(w.id);
      if (key === 'X' && w) return killWorker(w.id);
    },
  });

  /** Yêu cầu từ bảng được gửi tới nhân viên mới tại bàn trống hoặc người đã ngồi tại bàn. Nếu có `issue`, nhân viên đó nhận issue. */
  function sendToWorker(title: string, text: { context?: string; initial?: string }, issue?: number) {
    const desk = freeDesk();
    const awake = [...store.workers.values()].filter((w) => w.kind === 'agent' && !isAsleep(w.status));
    if (!desk && !awake.length) {
      toast('Tất cả bàn và ghế lười đều có người — hãy cho một nhân viên về trước', 'warn');
      return;
    }
    openAsk({
      title,
      ...text,
      newDesk: desk ? plan().byId.get(desk)!.label : undefined,
      workers: awake.map((w) => ({ id: w.id, name: w.name, color: w.color, status: w.status })),
      worktreeOption: !!store.project?.branch,
      providerOption: true,
      repoOptions: repoChoices(),
      onSubmit: (prompt, to, worktree, provider, model, effort, repos) => {
        if (to) net.send({ t: 'worker.prompt', workerId: to, prompt, issue });
        else if (desk) hire(desk, prompt, worktree, provider, model, effort, issue, repos);
      },
    });
  }

  /** Thao tác của các nút trên bảng: giao issue cho nhân viên, xếp hàng, gọi họp về issue, tới bàn, lấy thẻ. */
  function boardActions() {
    return {
      queue: (prompt: string, title: string, issue: number, provider?: AgentProvider, model?: string, effort?: AgentEffort) => net.send({ t: 'queue.add', prompt, title, issue, provider, model, effort }),
      assign: (prompt: string, title: string, issue?: number) => sendToWorker(`🤖 ${title}`, { initial: prompt }, issue),
      ask: (context: string, title: string) => sendToWorker(`✍️ ${title}`, { context }),
      meeting: (preset: MeetingPreset) => parts.meeting.showMeeting(preset),
      goToDesk,
      pickUp: parts.cards.pickUp,
    };
  }

  return { officeIsFull, firstFreeSeat, hire, hireAtDesk, resumeWorker, fixLostWorktree, pullRequestFor, standAt, boardActions };
}
