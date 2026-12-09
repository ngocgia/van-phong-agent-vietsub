import './ui.css';
// Cửa sổ 📝 bảng trắng và bản vẽ hiển thị trên bảng trắng trong văn phòng. Bản thân Excalidraw nằm ở
// whiteboard-app.ts, chỉ được tải lần đầu khi một trong hai cần đến.

import type { ServerMsg } from '../../../shared/protocol';
import { byIndex } from '../../../shared/whiteboard';
import type { Net } from '../../net';
import { store } from '../../state';
import { h, openModal, toast, type Modal } from '../../ui/dom';
import type { WhiteboardApp } from './whiteboard-app';

declare const __EXCALIDRAW_ASSETS__: string;

let loading: Promise<typeof import('./whiteboard-app')> | undefined;

/** Excalidraw, chỉ tải một lần. Font chữ được lấy từ văn phòng (xem vite.config.ts). */
function excalidraw() {
  (window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH ??= __EXCALIDRAW_ASSETS__;
  loading ??= import('./whiteboard-app').catch((err) => {
    loading = undefined;
    throw err;
  });
  return loading;
}

interface OpenBoard {
  modal: Modal;
  /** Tầng sở hữu bảng trắng này. */
  floor: string;
  app?: WhiteboardApp;
  people: HTMLElement;
}

let open: OpenBoard | null = null;
/** Vẽ lại mặt bảng trong văn phòng; tạm chờ khi cửa sổ bảng trắng đang mở che phía trước. */
let redrawBoard = () => {};

/** Mở bảng trắng của tầng để vẽ cùng mọi người khác cũng đang mở. */
export function openWhiteboard(net: Net) {
  if (open) return;
  const floor = store.floor;
  if (!floor) return toast('Hãy đi thang máy lên một tầng trước', 'warn');
  const people = h('div.wb-people');
  const close = h('button.btn.close', { 'aria-label': 'Đóng', title: 'Đóng (Esc)' }, '✕');
  const host = h('div.wb-host', {}, h('div.wb-loading', {}, '✏️ Đang lấy bút lông ra…'));
  const el = h('div.wb-window', { role: 'dialog', 'aria-label': 'Bảng trắng' }, h('header', {}, h('h2', {}, '📝 Bảng trắng'), people, close), host);
  // Phím Esc trước tiên thoát khỏi thao tác đang làm trong Excalidraw (gõ chữ, vẽ, menu, công cụ),
  // tiếp theo bỏ chọn đối tượng đang chọn, và khi không còn gì nữa thì đóng cửa sổ.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || open !== board || (board.app && !board.app.idle())) return;
    e.preventDefault();
    e.stopPropagation();
    if (!board.app?.deselect()) board.modal.close();
  };
  const unsubscribe = [store.on('drawing', renderPeople), store.on('peers', renderPeople)];
  const board: OpenBoard = {
    floor,
    people,
    modal: openModal(el, {
      escCloses: false,
      doing: '🖍️ ở bảng trắng',
      onClose: () => {
        window.removeEventListener('keydown', onKey, true);
        unsubscribe.forEach((off) => off());
        board.app?.unmount();
        open = null;
        net.send({ t: 'wb.close' });
        redrawBoard();
      },
    }),
  };
  open = board;
  window.addEventListener('keydown', onKey, true);
  close.addEventListener('click', () => board.modal.close());
  net.send({ t: 'wb.open' });
  renderPeople();
  excalidraw().then(
    (m) => {
      if (open !== board) return;
      host.replaceChildren();
      board.app = m.mountWhiteboard(host, (msg) => net.send(msg), `${store.project?.name ?? 'office'} whiteboard`);
    },
    () => host.replaceChildren(h('div.wb-loading', {}, "Không thể tải bảng trắng. Hãy kiểm tra kết nối rồi mở lại.")),
  );
}

/** Những người khác đang vẽ, hiển thị trên thanh tiêu đề của cửa sổ. */
function renderPeople() {
  if (!open) return;
  const others = store.drawing.filter((id) => id !== store.you).flatMap((id) => store.peers.get(id) ?? []);
  open.people.replaceChildren(
    ...(others.length
      ? [h('span.wb-live', {}, 'TRỰC TIẾP'), ...others.map((p) => h('span.wb-person', { title: `${p.name} đang vẽ` }, h('span.dot', { style: `background:${p.color}` }), p.name))]
      : [h('span.wb-alone', {}, 'Hiện chỉ có mình bạn. Mọi người ở tầng này đều có thể tham gia.')]),
  );
}

/** Thông điệp bảng trắng dành cho cửa sổ khi đang mở (store đã tiếp nhận trước đó). */
export function routeWhiteboardMessage(msg: ServerMsg, net: Net) {
  if (!open) return;
  switch (msg.t) {
    case 'welcome':
      // Kết nối lại sau khi mất mạng, và văn phòng đã quên rằng cửa sổ đang mở.
      if (store.floor !== open.floor) return open.modal.close();
      net.send({ t: 'wb.open' });
      open.app?.resync();
      return;
    case 'floor.enter':
      return open.modal.close();
    case 'wb.update':
    case 'wb.pointer':
    case 'wb.people':
    case 'peer.update':
    case 'peer.leave':
      open.app?.receive(msg);
  }
}

/**
 * Giữ cho bảng trắng trong văn phòng luôn hiển thị bản vẽ: vẽ lại ngay sau khi có thay đổi, và không
 * quá vài lần mỗi giây khi có người đang vẽ, hoặc một lần khi bạn đóng cửa sổ nếu đang mở
 * (dù sao cửa sổ cũng che mất bảng). `width` × `height` là vùng hiển thị dành cho nó, tính theo pixel.
 */
export function mirrorWhiteboard(show: (drawing: HTMLCanvasElement | null) => void, width: number, height: number) {
  let timer = 0;
  let busy = false;
  let again = false;
  const draw = async () => {
    timer = 0;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    const floor = store.floor;
    try {
      const elements = [...store.whiteboard.values()].sort(byIndex);
      const drawing = elements.some((el) => !el.isDeleted) ? await (await excalidraw()).renderPreview(elements, width, height) : null;
      // Đã đi thang máy trong lúc đó: bản vẽ của tầng này đang trên đường tải về.
      if (store.floor === floor) show(drawing);
    } catch {
      // giữ nguyên nội dung hiện có trên bảng
    }
    busy = false;
    if (again) {
      again = false;
      soon(300);
    }
  };
  const soon = (ms: number) => {
    if (!open) timer ||= window.setTimeout(() => void draw(), ms);
  };
  redrawBoard = () => soon(300);
  store.on('whiteboard', () => soon(300));
  // Khi mới vào: chờ sau khi văn phòng tải xong, vì vẽ mặt bảng cần tải Excalidraw.
  soon(1500);
}
