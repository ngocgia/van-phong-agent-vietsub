/**
 * Các bảng trên tường: bảng issue (các issue mở chưa ai làm, trừ những thẻ
 * đang có người cầm theo), bảng PR, bảng dịch vụ, hàng đợi tác vụ, màn hình máy
 * và hai bảng của phòng họp. Hành động của phím E ở mỗi bảng được định nghĩa kèm theo.
 */
import type * as THREE from 'three';
import type { GhIssue } from '../../../shared/protocol';
import type { Ctx } from '../../core/context';
import { aside, boardHint, hintTitle, key, onE } from '../../core/hint';
import { store, type Topic } from '../../state';
import { openBoard } from '../../ui/boards';
import { inProgress } from '../../ui/github/progress';
import type { BoardActions } from '../../ui/github/prompts';
import { clip } from '../../ui/dom';
import { openIssue } from '../../ui/pull';
import { openServices } from '../../ui/services';
import { BoardTexture, QueueBoardTexture, ServicesBoardTexture } from './world';
import { MachineTexture } from './machine';
import { MeetingBoardTexture, MeetingSignTexture } from './meeting';
import type { World } from '../../world/world';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    issues: true;
    pulls: true;
    services: true;
    queue: true;
  }
}

export interface BoardsDeps {
  /** Tờ ghi chú trên bảng issue mà bạn đang trỏ vào, nếu có (xem aimedNote trong input/pointer.ts). */
  aimedNote(): GhIssue | null;
  /** Gỡ thẻ của một issue khỏi bảng vào tay bạn (xem features/carrying). */
  pickUp(it: GhIssue): void;
  /** Hành động của các nút trên bảng: giao issue cho nhân viên, gọi họp về nó… */
  boardActions(): BoardActions;
  /** Cửa sổ hàng đợi tác vụ. */
  showQueue(): void;
}

export function installBoards(ctx: Ctx, deps: BoardsDeps) {
  const { office } = ctx;
  // Các bảng: mỗi bảng vẽ lên một canvas texture và vẽ lại mỗi khi nội dung thay đổi. Cùng một
  // texture được gắn lên bảng tương ứng ở bất kỳ thế giới nào bạn đang đứng (xem dressBoards).
  function mountBoard(mesh: THREE.Mesh | undefined, texture: THREE.Texture, render: () => void, topics: Topic[]) {
    if (mesh) showOn(mesh, texture);
    for (const topic of topics) store.on(topic, render);
    render();
  }
  function showOn(mesh: THREE.Mesh, texture: THREE.Texture) {
    const mat = mesh.material as THREE.MeshBasicMaterial;
    if (mat.map === texture) return;
    mat.map = texture;
    mat.needsUpdate = true;
  }
  /** Các issue có thẻ đang được ai đó ở tầng này cầm theo, nên tạm ẩn khỏi bảng. */
  function offBoard(): Set<number> {
    const off = new Set<number>();
    const carrying = ctx.carrying();
    if (carrying) off.add(carrying.issue);
    for (const p of store.peers.values()) if (p.carrying && p.id !== store.you && store.onMyFloor(p)) off.add(p.carrying.issue);
    return off;
  }
  const issuesTex = new BoardTexture('issues');
  // Bảng ghim giữ các issue chưa ai bắt đầu: issue đang làm sẽ rời khỏi bảng, tương tự issue đã đóng.
  const renderIssuesBoard = () => {
    const off = offBoard();
    issuesTex.render({ ...store.issues, items: store.issues.items.filter((i) => !off.has(i.number) && !inProgress(i, store.taskForIssue(i.number))) });
  };
  // Hàng đợi cũng vậy: tác vụ bắt đầu chạy sẽ gỡ issue khỏi bảng trước khi GitHub cập nhật người phụ trách.
  mountBoard(office.boardMeshes.issues, issuesTex.texture, renderIssuesBoard, ['issues', 'queue']);
  let carriedOff = '';
  store.on('peers', () => {
    const k = [...offBoard()].join(',');
    if (k === carriedOff) return;
    carriedOff = k;
    renderIssuesBoard();
  });
  /** Thẻ của bạn vừa rời khỏi bảng hoặc được gắn lại lên bảng (xem features/carrying). */
  function cardMoved() {
    carriedOff = [...offBoard()].join(',');
    renderIssuesBoard();
  }
  const pullsTex = new BoardTexture('pulls');
  const renderPullsBoard = () => pullsTex.render(store.pulls, store.workers);
  mountBoard(office.boardMeshes.pulls, pullsTex.texture, renderPullsBoard, ['pulls']);
  // Ghi chú PR hiển thị tên bàn tạo ra nó. Chỉ vẽ lại khi thông tin đó đổi, không vẽ lại theo mọi cập nhật nhân viên.
  let deskLinks = '';
  store.on('workers', () => {
    const k = JSON.stringify([...store.workers.values()].filter((w) => w.worktree).map((w) => [w.worktree!.branch, w.pr?.number, w.name, w.color, w.deskId]));
    if (k === deskLinks) return;
    deskLinks = k;
    renderPullsBoard();
  });
  const servicesTex = new ServicesBoardTexture();
  const renderServicesBoard = () => servicesTex.render(store.services.items, store.workers);
  mountBoard(office.boardMeshes.services, servicesTex.texture, renderServicesBoard, ['services', 'workers']);
  const queueTex = new QueueBoardTexture();
  const renderQueueBoard = () => queueTex.render(store.queue, store.workers);
  mountBoard(office.boardMeshes.queue, queueTex.texture, renderQueueBoard, ['queue', 'workers']);
  ctx.interactions.define('issues', {
    reach: 9,
    hint: () => {
      const aimedNote = deps.aimedNote();
      if (aimedNote) return { k: String(aimedNote.number), parts: [hintTitle(clip(`📌 #${aimedNote.number} ${aimedNote.title}`, 60)), key('E', 'Lấy thẻ'), key('O', 'Đọc')] };
      return issuesTex.hasNotes ? { k: 'notes', parts: [hintTitle('📌 Bảng issue'), key('E', 'Mở'), aside('hoặc trỏ vào ghi chú để lấy')] } : boardHint('📌 Bảng issue');
    },
    use: (_it, key, note) => {
      // Một ghi chú trên bảng issue: E gỡ thẳng khỏi bảng ghim, O mở ra đọc trước.
      if (note && key === 'E') return deps.pickUp(note);
      if (note && key === 'O') return openIssue(note, ctx.net, deps.boardActions());
      if (key === 'E') openBoard('issues', ctx.net, deps.boardActions());
    },
  });
  ctx.interactions.define('pulls', {
    reach: 9,
    hint: () => boardHint('🔀 Bảng Pull Request'),
    use: onE(() => openBoard('pulls', ctx.net, deps.boardActions())),
  });
  ctx.interactions.define('services', {
    reach: 9,
    hint: () => boardHint('🌐 Bảng dịch vụ'),
    use: onE(() => openServices()),
  });
  ctx.interactions.define('queue', {
    reach: 9,
    hint: () => {
      const n = store.queue.tasks.filter((t) => t.status !== 'done').length;
      return { k: String(n), parts: [hintTitle(`📋 Hàng đợi tác vụ${n ? ` · ${n}` : ''}`), key('E', 'Mở')] };
    },
    use: onE(() => deps.showQueue()),
  });
  // Màn hình giám sát máy trên tường tây.
  const machineTex = new MachineTexture();
  mountBoard(office.machineScreen, machineTex.texture, () => machineTex.render(store.machine), ['machine']);
  // Phòng họp: nội dung đầu ra đang viết trên tường sau, và trạng thái cuộc họp ngoài cửa.
  const meetingBoardTex = new MeetingBoardTexture();
  mountBoard(office.meetingBoard, meetingBoardTex.texture, () => meetingBoardTex.render(store.meeting), ['meeting']);
  const meetingSignTex = new MeetingSignTexture();
  mountBoard(office.meetingSign, meetingSignTex.texture, () => meetingSignTex.render(store.meeting), ['meeting']);
  /** Gắn texture của mọi bảng lên các bảng trong thế giới `w`. */
  function dressBoards(w: World) {
    showOn(w.boardMeshes.issues, issuesTex.texture);
    showOn(w.boardMeshes.pulls, pullsTex.texture);
    showOn(w.boardMeshes.services, servicesTex.texture);
    showOn(w.boardMeshes.queue, queueTex.texture);
    if (w.meetingBoard) showOn(w.meetingBoard, meetingBoardTex.texture);
    if (w.meetingSign) showOn(w.meetingSign, meetingSignTex.texture);
  }

  return { issuesTex, renderPullsBoard, renderServicesBoard, renderQueueBoard, dressBoards, cardMoved };
}
