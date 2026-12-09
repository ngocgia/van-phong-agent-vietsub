/**
 * Bảng lệnh (Ctrl+K, ⌘K trên Mac): nhân viên, các thao tác trong văn phòng, các bảng, yêu cầu
 * hợp nhất, vấn đề, dịch vụ và những người trong văn phòng. Enter thực hiện; Shift+Enter đưa bạn đến
 * nơi thực hiện trước.
 */
import { DESK_BY_ID, DESKS, WING_DESKS, deskSeat, type DeskDef } from '../../../shared/layout';
import { isPaletteKey } from '../../../shared/palette';
import type { Ctx } from '../../core/context';
import { seatBuilt } from '../../core/floors';
import type { Parts } from '../../core/parts';
import { STATION_INFO } from '../../core/stations';
import { isTyping } from '../../player';
import { store } from '../../state';
import { openAccounts } from '../../ui/accounts';
import { openBoard } from '../../ui/boards';
import { STATUS_LABEL, toast } from '../../ui/dom';
import { paletteOpen, togglePalette, type PaletteEntry } from '../../ui/palette';
import { openIssue, openPull } from '../../ui/pull';
import { openServices, serviceUrl } from '../../ui/services';
import { openTeam } from '../../ui/team';
import { IS_MAC } from '../../ui/termkeys';
import { openWhiteboard } from '../whiteboard/ui';
import type { InteractKind, Interactable } from '../../world/types';

export type PaletteParts = Pick<Parts, 'walking' | 'waiting' | 'actions' | 'hud' | 'hanging' | 'meeting' | 'telescope'>;

/** Lắng nghe Ctrl+K (⌘K) trên cửa sổ. */
export function installPalette(ctx: Ctx, parts: PaletteParts) {
  const { office, player, net } = ctx;
  const walkThen = (...a: Parameters<Parts['walking']['walkThen']>) => parts.walking.walkThen(...a);
  const showQueue = () => parts.waiting.showQueue();
  const showSearch = () => parts.waiting.showSearch();

  /** Vị trí đứng để sử dụng đối tượng thuộc loại này trên tầng này, như bảng vấn đề. */
  function spotOf(kind: InteractKind): Interactable | undefined {
    return office.interactables.find((it) => it.kind === kind && !it.off);
  }

  /** Vị trí đứng tại bàn: sau lưng nhân viên, nhìn qua vai họ (như standAt), hoặc cạnh ghế ở bàn họp. */
  function deskSpot(desk: DeskDef): { x: number; z: number } | undefined {
    if (desk.room) return office.interactables.find((it) => it.deskId === desk.id);
    return deskSeat(desk, desk.station ? -1.6 : desk.beanbag ? 1.6 : 2.4);
  }

  /** Bàn trống gần bạn nhất, dùng để tuyển nhân viên từ bảng lệnh. */
  function nearestFreeDesk(): DeskDef | undefined {
    let best: DeskDef | undefined;
    let bestD = Infinity;
    for (const d of [...DESKS, ...WING_DESKS]) {
      if (store.workerAtDesk(d.id) || !office.desks.has(d.id) || !seatBuilt(d.id)) continue;
      const dist = Math.hypot(d.x - player.pos.x, d.z - player.pos.z);
      if (dist < bestD) {
        best = d;
        bestD = dist;
      }
    }
    return best;
  }

  /** Mục đưa bạn đến vị trí của `kind` (Shift+Enter) trước khi thực hiện thao tác của Enter. */
  function at(kind: InteractKind, what: string, entry: Omit<PaletteEntry, 'walk'>): PaletteEntry {
    const it = spotOf(kind);
    return { ...entry, walk: it ? () => walkThen(it, what, entry.open) : undefined };
  }

  /** Mọi mục bảng lệnh tìm thấy, theo thứ tự hiển thị trước khi bạn nhập. */
  function paletteEntries(): PaletteEntry[] {
    const { waiting, actions, meeting, hanging } = parts;
    const out: PaletteEntry[] = [];
    for (const w of store.workers.values()) {
      const desk = DESK_BY_ID.get(w.deskId);
      const spot = desk && deskSpot(desk);
      const open = () => waiting.openWorkerTerminal(w.id);
      out.push({
        icon: desk?.station ? STATION_INFO[desk.station].icon : w.kind === 'shell' ? '🐚' : '🧑‍💻',
        kind: 'Worker',
        title: w.name,
        detail: [w.task?.name, desk?.label, STATUS_LABEL[w.status]].filter(Boolean).join(' · '),
        keywords: [w.title, w.worktree?.branch],
        open,
        walk: desk && spot ? () => walkThen(spot, `${w.name} tại ${desk.label}`, open, desk) : undefined,
      });
    }

    const free = nearestFreeDesk();
    const hireAt = (d: DeskDef) => () => actions.hireAtDesk(d.id);
    out.push({
      icon: '✨',
      kind: 'Action',
      title: 'Tuyển nhân viên',
      detail: free ? `Tại ${free.label}, bàn trống gần bạn nhất` : 'Tất cả bàn đều đã có người',
      keywords: ['new worker', 'spawn an agent'],
      open: free ? hireAt(free) : () => toast('Tất cả bàn trên tầng này đều đã có người', 'warn'),
      walk: free ? () => walkThen(deskSpot(free)!, free.label, hireAt(free), free) : undefined,
    });
    out.push(at('queue', 'hàng đợi công việc', { icon: '📋', kind: 'Action', title: 'Mở hàng đợi công việc', detail: 'Vấn đề và công việc đang chờ nhân viên', keywords: ['backlog', 'tasks'], open: showQueue }));
    out.push({ icon: '⚙️', kind: 'Action', title: 'Cài đặt', keywords: ['preferences', 'options'], open: () => parts.hud.showSettings() });
    if (store.invites) out.push({ icon: '👥', kind: 'Action', title: 'Mời đồng đội', keywords: ['team', 'add people'], open: () => openTeam(net) });
    else if (store.me.admin) out.push({ icon: '👥', kind: 'Action', title: 'Mời mọi người', detail: 'Tài khoản', keywords: ['invite teammates', 'accounts', 'team'], open: () => openAccounts(net) });
    out.push({ icon: '🖼️', kind: 'Action', title: 'Treo tranh', detail: 'Trên tường của tầng này', keywords: ['decorate', 'frame', 'art'], open: hanging.startHanging });
    out.push({ icon: '🔎', kind: 'Action', title: 'Tìm trong trò chuyện và mọi terminal', keywords: ['find'], open: showSearch });

    out.push(at('issues', 'bảng vấn đề', { icon: '📌', kind: 'Board', title: 'Bảng vấn đề', open: () => openBoard('issues', net, actions.boardActions()) }));
    out.push(at('pulls', 'bảng PR', { icon: '🔀', kind: 'Board', title: 'Bảng PR', keywords: ['pull requests'], open: () => openBoard('pulls', net, actions.boardActions()) }));
    out.push(at('services', 'bảng dịch vụ', { icon: '🌐', kind: 'Board', title: 'Bảng dịch vụ', detail: 'Máy chủ web mà nhân viên đang chạy', open: () => openServices() }));
    out.push(at('whiteboard', 'bảng trắng', { icon: '📝', kind: 'Board', title: 'Bảng trắng', open: () => openWhiteboard(net) }));
    out.push(at('meeting', 'phòng họp', { icon: '🤝', kind: 'Board', title: 'Phòng họp', keywords: ['call a meeting'], open: () => meeting.showMeeting() }));

    for (const pr of store.pulls.items) {
      out.push(
        at('pulls', 'bảng PR', {
          icon: '🔀',
          kind: 'PR',
          title: `#${pr.number} ${pr.title}`,
          detail: [pr.isDraft ? 'Bản nháp' : pr.state.toLowerCase(), pr.headRefName, pr.author].join(' · '),
          open: () => openPull(pr, net, actions.boardActions()),
        }),
      );
    }
    for (const issue of store.issues.items) {
      out.push(
        at('issues', 'bảng vấn đề', {
          icon: '📌',
          kind: 'Issue',
          title: `#${issue.number} ${issue.title}`,
          detail: [issue.state.toLowerCase(), ...issue.labels.map((l) => l.name), issue.author].join(' · '),
          open: () => openIssue(issue, net, actions.boardActions()),
        }),
      );
    }
    for (const svc of store.services.items) {
      const board = spotOf('services');
      out.push({
        icon: '🌐',
        kind: 'Service',
        title: svc.title || svc.command,
        detail: [`:${svc.port}`, svc.title && svc.command, store.workers.get(svc.workerId)?.name].filter(Boolean).join(' · '),
        keywords: [String(svc.port)],
        // Giống nút Mở ↗. Mở tab mới cần thao tác nhấn phím trực tiếp, nên đi đến đó sẽ hiển thị bảng.
        open: () => window.open(serviceUrl(svc.port), '_blank', 'noopener'),
        walk: board ? () => walkThen(board, 'bảng dịch vụ', () => openServices()) : undefined,
      });
    }
    for (const p of store.peers.values()) {
      if (p.id === store.you) continue;
      const floor = store.onMyFloor(p) ? 'Trên tầng này' : `Trên tầng ${store.floors.find((f) => f.id === p.floor)?.name ?? 'khác'}`;
      // Giống khi nhấp vào họ trong mục "Trong văn phòng": đi đến chỗ họ, dùng thang máy nếu cần.
      out.push({ icon: '🙂', kind: 'Teammate', title: p.name, detail: floor, open: () => parts.walking.walkTo(p.id) });
    }
    return out;
  }

  // Ctrl+K (⌘K trên Mac), từ mọi nơi trừ ô nhập văn bản hoặc terminal, nơi phím này có chức năng riêng: trong
  // shell, Ctrl+K cắt đến cuối dòng. Trong ô nhập của bảng lệnh, phím này đóng bảng lệnh.
  window.addEventListener('keydown', (e) => {
    if (!isPaletteKey(e, IS_MAC)) return;
    const inPalette = paletteOpen() && !!(e.target as HTMLElement | null)?.closest?.('.modal.palette');
    if (!inPalette && (isTyping(e) || parts.telescope.active)) return;
    e.preventDefault();
    if (!e.repeat) togglePalette(paletteEntries);
  });

  return { paletteEntries };
}
