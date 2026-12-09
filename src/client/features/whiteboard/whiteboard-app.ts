// Bên trong cửa sổ bảng trắng: Excalidraw, được đồng bộ theo thời gian thực với mọi người cùng tầng. Chỉ
// được tải (React và Excalidraw, vài MB) khi có người mở bảng trắng, hoặc khi có bản vẽ cần
// hiển thị lên mặt bảng trong văn phòng (xem ui.ts).
//
// Cơ chế đồng bộ giống cộng tác trực tiếp của Excalidraw: mỗi thay đổi tăng version của phần tử,
// mỗi trình duyệt gửi đi các phần tử mình đã sửa, và mọi người gộp dữ liệu nhận được bằng
// reconcileElements để giữ lại bản mới hơn của từng phần tử.

import { createElement as e } from 'react';
import { createRoot } from 'react-dom/client';
import { CaptureUpdateAction, Excalidraw, MainMenu, WelcomeScreen, exportToCanvas, reconcileElements, restoreElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { BinaryFileData, Collaborator, ExcalidrawImperativeAPI, SocketId } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { RemoteExcalidrawElement } from '@excalidraw/excalidraw/data/reconcile';
import type { ClientMsg, ServerMsg } from '../../../shared/protocol';
import { WB_MAX_ELEMENT_BYTES, byIndex, newer, type WbElement, type WbPointer } from '../../../shared/whiteboard';
import { store } from '../../state';
import { toast } from '../../ui/dom';

/** Tần suất gửi thay đổi và vị trí chuột của bạn khi đang vẽ. */
const SEND_MS = 50;
const POINTER_MS = 40;
/** Giữ mỗi gói tin thấp hơn hẳn giới hạn 2 MB của socket văn phòng. */
const BATCH_BYTES = 900_000;

const asExcalidraw = (els: readonly WbElement[]) => restoreElements(els as unknown as ExcalidrawElement[], null);

// ---- Hình ảnh ---------------------------------------------------------------------------------------
// Lưu tách biệt với các phần tử, giống cách của Excalidraw: phần tử ảnh tham chiếu hình qua id (mã băm
// của hình ảnh), còn bản thân dữ liệu ảnh được tải lên và tải xuống qua HTTP.

const files = new Map<string, BinaryFileData>();
/** Các hình ảnh văn phòng đã có, nên không cần tải lên lại. */
const stored = new Set<string>();
const uploads = new Map<string, Promise<boolean>>();
/** Các hình ảnh văn phòng chưa có lúc hỏi kèm thời điểm; sẽ hỏi lại sau một khoảng thời gian. */
const missing = new Map<string, number>();

const fileUrl = (id?: string) => `/api/whiteboard/file?floor=${encodeURIComponent(store.floor ?? '')}${id ? `&id=${encodeURIComponent(id)}` : ''}`;

/** Tải về những hình ảnh mà các phần tử này hiển thị nhưng trình duyệt chưa có. */
async function loadFiles(els: readonly ExcalidrawElement[]): Promise<BinaryFileData[]> {
  const now = Date.now();
  const want = new Set<string>();
  for (const el of els) {
    const id = el.type === 'image' && !el.isDeleted ? el.fileId : null;
    if (id && !files.has(id) && now - (missing.get(id) ?? 0) > 10_000) want.add(id);
  }
  const got: BinaryFileData[] = [];
  await Promise.all(
    [...want].map(async (id) => {
      try {
        const res = await fetch(fileUrl(id));
        if (!res.ok) throw new Error(String(res.status));
        const f = (await res.json()) as BinaryFileData;
        files.set(id, f);
        stored.add(id);
        missing.delete(id);
        got.push(f);
      } catch {
        missing.set(id, Date.now());
      }
    }),
  );
  return got;
}

/** Tải một hình ảnh lên bảng của văn phòng; trả về việc ảnh đã có trên đó hay chưa. */
function upload(f: BinaryFileData): Promise<boolean> {
  let p = uploads.get(f.id);
  if (p) return p;
  p = fetch(fileUrl(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: f.id, mimeType: f.mimeType, dataURL: f.dataURL, created: f.created }) })
    .then(async (res) => {
      if (res.ok) {
        stored.add(f.id);
        files.set(f.id, f);
        return true;
      }
      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
      toast(error ?? "Không thể đưa hình ảnh đó lên bảng trắng", 'warn');
      return false;
    })
    .catch(() => {
      // Ngoại tuyến: sẽ thử lại ở lần thay đổi tiếp theo.
      uploads.delete(f.id);
      return false;
    });
  uploads.set(f.id, p);
  return p;
}

// ---- Mặt bảng trong văn phòng -----------------------------------------------------------------------

/**
 * Xuất bản vẽ thành hình ảnh cho mặt bảng trong văn phòng, phóng to tối đa trong khung `maxW` × `maxH` pixel
 * (bản vẽ nhỏ được phóng lên nhưng không vượt quá 3×). Trả về null khi chưa vẽ gì.
 */
export async function renderPreview(elements: readonly WbElement[], maxW: number, maxH: number): Promise<HTMLCanvasElement | null> {
  const live = asExcalidraw(elements.filter((el) => !el.isDeleted));
  if (!live.length) return null;
  await loadFiles(live);
  return exportToCanvas({
    elements: live,
    files: Object.fromEntries(files),
    appState: { exportBackground: false, exportWithDarkMode: false },
    exportPadding: 12,
    getDimensions: (w: number, h: number) => {
      const scale = Math.min(maxW / w, maxH / h, 3);
      return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scale };
    },
  });
}

// ---- Cửa sổ -----------------------------------------------------------------------------------------

/** Hàm băm riêng của Excalidraw cho id người cộng tác. */
function hashToInteger(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash << 5) - hash + id.charCodeAt(i);
  return hash;
}

function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const tints = new Map<string, string>();
/**
 * Excalidraw tô màu con trỏ của mỗi người cộng tác bằng màu pastel lấy từ mã băm id của họ, chứ
 * không dùng màu ta truyền vào. Nên hàm này chọn cho họ một id có màu pastel gần với màu gốc nhất.
 */
function tintedId(peerId: string, color: string): string {
  const key = `${peerId}|${color}`;
  let id = tints.get(key);
  if (id) return id;
  const want = hueOf(color);
  let best = Infinity;
  for (let n = 0; n < 80 && best > 5; n++) {
    const candidate = `${peerId}~${n}`;
    const off = Math.abs(((Math.abs(hashToInteger(candidate)) % 37) * 10) - want);
    const d = Math.min(off, 360 - off);
    if (d < best) {
      best = d;
      id = candidate;
    }
  }
  tints.set(key, id!);
  return id!;
}

export interface WhiteboardApp {
  /** Không có thao tác nào cần Esc kết thúc trước: không đang gõ chữ, không đang vẽ hình, không mở menu, không chọn công cụ. */
  idle(): boolean;
  /** Bỏ chọn mọi thứ đang chọn; trả về false nếu vốn không chọn gì. */
  deselect(): boolean;
  /** Các thông điệp bảng trắng từ văn phòng (store đã tiếp nhận trước đó). */
  receive(msg: ServerMsg): void;
  /** Kết nối lại sau khi rớt mạng: gộp trạng thái bảng từ văn phòng và gửi những gì vừa vẽ trong lúc đó. */
  resync(): void;
  /** Gửi nốt các thay đổi còn lại rồi gỡ bỏ Excalidraw. */
  unmount(): void;
}

export function mountWhiteboard(host: HTMLElement, send: (msg: ClientMsg) => void, name: string): WhiteboardApp {
  let api: ExcalidrawImperativeAPI | null = null;
  /** Các thay đổi của bạn chờ gửi đi: các phần tử hiện tại sẽ được gửi đúng trạng thái khi hết giờ hẹn. */
  const pending = new Map<string, ExcalidrawElement>();
  let sendTimer = 0;
  const pointers = new Map<string, WbPointer & { selected?: string[] }>();
  /** Các phần tử quá lớn để gửi đi mà bạn đã được thông báo. */
  const tooBig = new Set<string>();
  let lastPointer = 0;
  let collabFrame = 0;

  const schedule = () => {
    if (pending.size && !sendTimer) sendTimer = window.setTimeout(flush, SEND_MS);
  };

  /** Ghi nhận mọi phần tử ở đây mới hơn phiên bản gần nhất mà văn phòng đang có. */
  const noteChanges = (els: readonly ExcalidrawElement[]) => {
    for (const el of els) if (newer(el, store.whiteboard.get(el.id))) pending.set(el.id, el);
    schedule();
  };

  function flush() {
    window.clearTimeout(sendTimer);
    sendTimer = 0;
    const out: WbElement[] = [];
    for (const [id, el] of pending) {
      // Hình ảnh phải được tải lên trước phần tử hiển thị nó, để không ai nhận phải ảnh lỗi không tải được.
      if (el.type === 'image' && el.fileId && !el.isDeleted && !stored.has(el.fileId)) {
        const f = api?.getFiles()[el.fileId];
        if (f) void upload(f).then((ok) => ok && schedule());
        continue;
      }
      pending.delete(id);
      out.push({ ...(el as unknown as WbElement) });
    }
    if (!out.length) return;
    store.drew(out);
    let batch: WbElement[] = [];
    let size = 0;
    for (const el of out) {
      const n = JSON.stringify(el).length;
      // Văn phòng sẽ từ chối (hoặc ngắt kết nối vì nó), nên phần tử này chỉ hiển thị trên màn hình của bạn.
      if (n > WB_MAX_ELEMENT_BYTES) {
        if (!tooBig.has(el.id)) toast("Phần tử này quá lớn cho bảng trắng nên chỉ mình bạn thấy. Hãy thử chia nhỏ ra.", 'warn');
        tooBig.add(el.id);
        continue;
      }
      if (batch.length && size + n > BATCH_BYTES) {
        send({ t: 'wb.update', elements: batch });
        batch = [];
        size = 0;
      }
      batch.push(el);
      size += n;
    }
    if (batch.length) send({ t: 'wb.update', elements: batch });
  }

  /** Gộp các phần tử từ văn phòng vào bản vẽ; những gì bạn đang vẽ dở vẫn được giữ nguyên. */
  const merge = (remote: readonly WbElement[]) => {
    if (!api || !remote.length) return;
    const restored = asExcalidraw(remote) as RemoteExcalidrawElement[];
    const elements = reconcileElements(api.getSceneElementsIncludingDeleted(), restored, api.getAppState());
    api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
    void loadFiles(restored).then((got) => got.length && api?.addFiles(got));
  };

  /** Những người khác đang mở bảng trắng, kèm con trỏ và vùng chọn của họ. */
  const showCollaborators = () => {
    collabFrame = 0;
    if (!api) return;
    const collaborators = new Map<SocketId, Collaborator>();
    for (const id of store.drawing) {
      const peer = store.peers.get(id);
      if (id === store.you || !peer) continue;
      const p = pointers.get(id);
      collaborators.set(id as SocketId, {
        id: tintedId(id, peer.color),
        socketId: id as SocketId,
        username: peer.name,
        color: { background: peer.color, stroke: peer.color },
        pointer: p && { x: p.x, y: p.y, tool: p.tool },
        button: p?.button,
        selectedElementIds: p?.selected ? Object.fromEntries(p.selected.map((s) => [s, true as const])) : undefined,
      });
    }
    api.updateScene({ collaborators });
  };
  const collaboratorsSoon = () => {
    collabFrame ||= requestAnimationFrame(showCollaborators);
  };

  const initial = asExcalidraw([...store.whiteboard.values()].sort(byIndex));
  const root = createRoot(host);
  root.render(
    e(
      Excalidraw,
      {
        excalidrawAPI: (a: ExcalidrawImperativeAPI) => {
          api = a;
          void loadFiles(initial).then((got) => got.length && api?.addFiles(got));
          collaboratorsSoon();
        },
        initialData: { elements: initial, appState: { viewBackgroundColor: '#ffffff' }, scrollToContent: true },
        onChange: (els) => noteChanges(els),
        onPointerUpdate: ({ pointer, button }) => {
          const now = performance.now();
          if (now - lastPointer < POINTER_MS) return;
          lastPointer = now;
          const selected = api ? Object.keys(api.getAppState().selectedElementIds).slice(0, 200) : undefined;
          send({ t: 'wb.pointer', x: pointer.x, y: pointer.y, tool: pointer.tool, button, selected });
        },
        isCollaborating: true,
        name,
        theme: 'light',
        langCode: 'en',
        autoFocus: true,
        aiEnabled: false,
        // Mở tệp sẽ thay thế bản vẽ cho riêng bạn; mọi mục khác trong menu đều hoạt động cho tất cả mọi người.
        UIOptions: { canvasActions: { loadScene: false, saveToActiveFile: false, changeViewBackgroundColor: false } },
      },
      e(
        MainMenu,
        null,
        e(MainMenu.DefaultItems.SaveAsImage),
        e(MainMenu.DefaultItems.Export),
        e(MainMenu.DefaultItems.SearchMenu),
        e(MainMenu.DefaultItems.Help),
        e(MainMenu.DefaultItems.ClearCanvas),
        e(MainMenu.Separator),
        e(MainMenu.DefaultItems.ToggleTheme),
      ),
      e(
        WelcomeScreen,
        null,
        e(WelcomeScreen.Hints.MenuHint),
        e(WelcomeScreen.Hints.ToolbarHint),
        e(WelcomeScreen.Hints.HelpHint),
        e(WelcomeScreen.Center, null, e(WelcomeScreen.Center.Heading, null, 'Cùng nhau vẽ: mọi người ở tầng này đều thấy trực tiếp, và bản vẽ sẽ hiện trên bảng')),
      ),
    ),
  );

  return {
    idle() {
      const s = api?.getAppState();
      if (!s) return true;
      return (
        !s.editingTextElement &&
        !s.newElement &&
        !s.multiElement &&
        !s.selectionElement &&
        !s.editingLinearElement &&
        !s.isCropping &&
        !s.openMenu &&
        !s.openPopup &&
        !s.openDialog &&
        !s.contextMenu &&
        s.showHyperlinkPopup !== 'editor' &&
        s.activeTool.type === 'selection'
      );
    },
    deselect() {
      if (!api || !Object.keys(api.getAppState().selectedElementIds).length) return false;
      api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null, selectedLinearElement: null }, captureUpdate: CaptureUpdateAction.NEVER });
      return true;
    },
    receive(msg) {
      switch (msg.t) {
        case 'wb.update':
          merge(msg.elements);
          break;
        case 'wb.pointer':
          pointers.set(msg.id, msg);
          collaboratorsSoon();
          break;
        case 'wb.people':
          for (const id of pointers.keys()) if (!msg.people.includes(id)) pointers.delete(id);
          collaboratorsSoon();
          break;
        case 'peer.update':
        case 'peer.leave':
          collaboratorsSoon();
          break;
      }
    },
    resync() {
      if (!api) return;
      merge([...store.whiteboard.values()]);
      noteChanges(api.getSceneElementsIncludingDeleted());
    },
    unmount() {
      flush();
      cancelAnimationFrame(collabFrame);
      api = null;
      root.unmount();
    },
  };
}
