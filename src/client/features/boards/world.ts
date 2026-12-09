import * as THREE from 'three';
import type { GhIssue, GhPull, GhState, QueueState, QueueTask, ServiceInfo, WorkerInfo } from '../../../shared/protocol';
import { store, workerForPull } from '../../state';

export const NOTE_COLORS = ['#fff7b0', '#ffd6e0', '#caffbf', '#bde0fe', '#ffe5b4'];
export const PINS = ['#ef476f', '#118ab2', '#06d6a0', '#ffd166'];

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = next;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, '…');
  return lines;
}

/** Ghi chú ở lần vẽ gần nhất: tâm, kích thước và độ nghiêng trên canvas. */
interface DrawnNote {
  number: number;
  x: number;
  y: number;
  w: number;
  h: number;
  tilt: number;
}

/** Vẽ bảng ghim kèm các tờ giấy nhớ lên canvas texture. */
export class BoardTexture {
  readonly texture: THREE.CanvasTexture;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private notes: DrawnNote[] = [];
  /** Tờ ghi chú đang được với tới, vẽ nổi lên khỏi bảng ghim (xem lift). */
  private lifted: number | null = null;
  private last: [GhState<GhIssue> | GhState<GhPull>, Map<string, WorkerInfo> | undefined] | null = null;

  constructor(private kind: 'issues' | 'pulls') {
    this.canvas.width = 1200;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  /** Bảng có đang gắn tờ ghi chú nào không. */
  get hasNotes(): boolean {
    return this.notes.length > 0;
  }

  /** Tờ ghi chú tại một điểm trên mặt bảng (tọa độ uv), hoặc undefined nếu trúng phần bảng trống. */
  noteAt(uv: THREE.Vector2): number | undefined {
    const px = uv.x * this.canvas.width;
    const py = (1 - uv.y) * this.canvas.height;
    // Duyệt từ trên cùng xuống: ghi chú vẽ sau nằm đè lên ghi chú vẽ trước.
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      // Chuyển sang hệ tọa độ (đã nghiêng) của riêng tờ ghi chú.
      const dx = px - n.x;
      const dy = py - n.y;
      const c = Math.cos(-n.tilt);
      const s = Math.sin(-n.tilt);
      if (Math.abs(dx * c - dy * s) <= n.w / 2 && Math.abs(dx * s + dy * c) <= n.h / 2) return n.number;
    }
    return undefined;
  }

  /** Vẽ một tờ ghi chú nhấc nổi khỏi bảng ghim, chính là tờ bạn sắp lấy (null nếu không chọn). */
  lift(number: number | null) {
    if (number === this.lifted) return;
    this.lifted = number;
    if (this.last) this.render(...this.last);
  }

  /** `workers` giúp ghi chú PR hiển thị tên bàn đã tạo ra nó. */
  render(state: GhState<GhIssue> | GhState<GhPull>, workers?: Map<string, WorkerInfo>) {
    this.last = [state, workers];
    this.notes = [];
    const g = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.fillStyle = '#d8a86a';
    g.fillRect(0, 0, W, H);
    // các đốm vân gỗ bần
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(120,70,30,.18)' : 'rgba(255,240,210,.18)';
      g.fillRect(rnd() * W, rnd() * H, 3, 3);
    }
    const open = (state.items as (GhIssue | GhPull)[]).filter((i) => i.state === 'OPEN');
    if (!open.length) {
      const note = state.error ? `⚠️ ${state.error}` : state.loading && !state.fetchedAt ? 'Đang tải…' : this.kind === 'issues' ? 'Không có issue mở 🎉' : 'Không có PR mở';
      g.font = '800 40px Nunito, ui-rounded, system-ui, sans-serif';
      const lines = wrap(g, note.replace(/`/g, ''), 760, 4);
      const boxH = 60 + lines.length * 50;
      g.fillStyle = '#fffaf3';
      g.fillRect(W / 2 - 420, H / 2 - boxH / 2, 840, boxH);
      g.fillStyle = '#2b2d42';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      lines.forEach((line, i) => g.fillText(line, W / 2, H / 2 - ((lines.length - 1) * 50) / 2 + i * 50));
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      this.texture.needsUpdate = true;
      return;
    }
    // Ít ghi chú hơn -> ghi chú to hơn, để bảng vắng vẫn đọc rõ từ bên kia phòng.
    const n = Math.min(open.length, 15);
    const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 5;
    const rows = Math.min(3, Math.ceil(n / cols));
    const scale = Math.min(2, Math.max(1, 3 / Math.max(cols, rows * 1.3)));
    const nw = Math.min(208 * scale, (W - 40) / cols - 30);
    const nh = Math.min(164 * scale, (H - 40) / rows - 30);
    const gx = (W - cols * nw) / (cols + 1);
    const gy = (H - rows * nh) / (rows + 1);
    open.slice(0, cols * rows).forEach((it, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = gx + c * (nw + gx);
      const y = gy + r * (nh + gy);
      const tilt = ((it.number * 37) % 7 - 3) * 0.012;
      this.notes.push({ number: it.number, x: x + nw / 2, y: y + nh / 2, w: nw, h: nh, tilt });
      const lifted = it.number === this.lifted;
      g.save();
      g.translate(x + nw / 2, y + nh / 2);
      g.rotate(tilt);
      // Đang nhấc lên: phóng to hơn một chút, đổ bóng xa hơn, như sắp tách khỏi bảng ghim.
      if (lifted) g.scale(1.06, 1.06);
      g.fillStyle = lifted ? 'rgba(0,0,0,.32)' : 'rgba(0,0,0,.25)';
      g.fillRect(-nw / 2 + (lifted ? 12 : 5), -nh / 2 + (lifted ? 16 : 7), nw, nh);
      const draft = this.kind === 'pulls' && (it as GhPull).isDraft;
      g.fillStyle = draft ? '#e9ecef' : NOTE_COLORS[it.number % NOTE_COLORS.length];
      g.fillRect(-nw / 2, -nh / 2, nw, nh);
      if (lifted) {
        g.lineWidth = 6;
        g.strokeStyle = '#2b2d42';
        g.strokeRect(-nw / 2, -nh / 2, nw, nh);
      }
      g.fillStyle = '#2b2d42';
      const fs = Math.round(22 * Math.min(scale, nh / 164));
      const w = this.kind === 'pulls' && workers ? workerForPull(workers.values(), it as GhPull) : undefined;
      const footer = w ? fs * 1.3 : 0;
      g.font = `900 ${Math.round(fs * 1.35)}px Nunito, ui-rounded, system-ui, sans-serif`;
      g.fillText(`#${it.number}`, -nw / 2 + 14, -nh / 2 + fs * 2);
      g.font = `700 ${fs}px Nunito, ui-rounded, system-ui, sans-serif`;
      wrap(g, it.title, nw - 28, Math.max(2, Math.floor((nh - fs * 3 - footer) / (fs * 1.1)))).forEach((line, li) => g.fillText(line, -nw / 2 + 14, -nh / 2 + fs * 3.4 + li * fs * 1.1));
      if (w) {
        // Chấm tròn màu nhân viên cùng tên bàn, để nhìn từ xa vẫn biết PR của ai.
        const r = fs * 0.3;
        const y = nh / 2 - fs * 0.75;
        g.beginPath();
        g.arc(-nw / 2 + 14 + r, y, r, 0, Math.PI * 2);
        g.fillStyle = w.color;
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = '#2b2d42';
        g.stroke();
        g.fillStyle = '#5c5f73';
        g.font = `800 ${Math.round(fs * 0.78)}px Nunito, ui-rounded, system-ui, sans-serif`;
        g.fillText(clip(g, `${w.name} · ${store.plan().byId.get(w.deskId)?.label ?? 'bàn'}`, nw - 28 - r * 2 - 8), -nw / 2 + 14 + r * 2 + 8, y + fs * 0.28);
      }
      g.beginPath();
      g.arc(0, -nh / 2 + 10, 11, 0, Math.PI * 2);
      g.fillStyle = PINS[i % PINS.length];
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#2b2d42';
      g.stroke();
      g.restore();
    });
    if (open.length > cols * rows) {
      g.fillStyle = '#2b2d42';
      g.font = '800 26px Nunito, ui-rounded, system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText(`+${open.length - cols * rows} nữa`, W - 20, H - 16);
      g.textAlign = 'left';
    }
    this.texture.needsUpdate = true;
  }
}

/** Bảng dịch vụ: bảng phấn liệt kê các máy chủ web mà nhân viên đang chạy. */
export class ServicesBoardTexture {
  readonly texture: THREE.CanvasTexture;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private drawn = '';

  constructor() {
    this.canvas.width = 1200;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  render(items: ServiceInfo[], workers: Map<string, WorkerInfo>) {
    const rows = items.map((s) => {
      const w = workers.get(s.workerId);
      return { port: s.port, title: s.title || s.command, who: [w?.name ?? 'Một nhân viên', w?.worktree?.branch].filter(Boolean).join(' · '), color: w?.color ?? '#8d99ae' };
    });
    // Cập nhật nhân viên đổ về liên tục; chỉ vẽ lại khi nội dung hiển thị thay đổi.
    const key = JSON.stringify(rows);
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.fillStyle = '#23303b';
    g.fillRect(0, 0, W, H);
    // vết mờ phấn bảng
    g.fillStyle = 'rgba(255,255,255,.025)';
    for (let i = 0; i < 18; i++) g.fillRect(((i * 997) % W) - 60, ((i * 613) % H) - 20, 260, 34);
    if (!rows.length) {
      g.textAlign = 'center';
      g.fillStyle = '#e9ecef';
      g.font = '900 52px Nunito, ui-rounded, system-ui, sans-serif';
      g.fillText('Chưa có máy chủ web nào chạy', W / 2, H / 2 - 20);
      g.fillStyle = 'rgba(233,236,239,.6)';
      g.font = '700 32px Nunito, ui-rounded, system-ui, sans-serif';
      g.fillText('Khi một nhân viên khởi chạy, nó sẽ hiện ở đây', W / 2, H / 2 + 36);
      g.textAlign = 'left';
      this.texture.needsUpdate = true;
      return;
    }
    const shown = rows.slice(0, 5);
    const rowH = Math.min(140, (H - 40) / shown.length);
    const fs = Math.round(rowH * 0.36);
    shown.forEach((r, i) => {
      const y = 20 + i * rowH;
      g.fillStyle = 'rgba(255,255,255,.06)';
      g.fillRect(24, y + 6, W - 48, rowH - 12);
      g.beginPath();
      g.arc(70, y + rowH / 2, fs * 0.42, 0, Math.PI * 2);
      g.fillStyle = r.color;
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = '#e9ecef';
      g.stroke();
      g.fillStyle = '#ffd166';
      g.font = `900 ${fs}px ui-monospace, Menlo, monospace`;
      g.textAlign = 'right';
      g.fillText(`:${r.port}`, W - 50, y + rowH / 2 + fs * 0.35);
      g.textAlign = 'left';
      const textW = W - 120 - 50 - g.measureText(`:${r.port}`).width - 30;
      g.fillStyle = '#f8f9fa';
      g.font = `800 ${fs}px Nunito, ui-rounded, system-ui, sans-serif`;
      g.fillText(clip(g, r.title, textW), 110, y + rowH / 2 - fs * 0.08);
      g.fillStyle = 'rgba(233,236,239,.65)';
      g.font = `700 ${Math.round(fs * 0.62)}px Nunito, ui-rounded, system-ui, sans-serif`;
      g.fillText(clip(g, r.who, textW), 110, y + rowH / 2 + fs * 0.72);
    });
    if (rows.length > shown.length) {
      g.fillStyle = '#e9ecef';
      g.font = '800 26px Nunito, ui-rounded, system-ui, sans-serif';
      g.textAlign = 'right';
      g.fillText(`+${rows.length - shown.length} nữa`, W - 24, H - 10);
      g.textAlign = 'left';
    }
    this.texture.needsUpdate = true;
  }
}

/** Hàng đợi tác vụ: bảng trắng hiển thị việc đang chờ, ai đang làm gì và các PR tạo ra từ đó. */
export class QueueBoardTexture {
  readonly texture: THREE.CanvasTexture;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private drawn = '';

  constructor() {
    this.canvas.width = 1200;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  render(state: QueueState, workers: Map<string, WorkerInfo>) {
    const name = (t: QueueTask) => (t.issue !== undefined ? `#${t.issue}  ${t.title.replace(new RegExp(`^#${t.issue}\\s*`), '')}` : t.title);
    const running = state.tasks.filter((t) => t.status === 'running');
    const queued = state.tasks.filter((t) => t.status === 'queued');
    const done = state.tasks.filter((t) => t.status === 'done').slice(-3).reverse();
    const rows = [
      ...running.map((t) => {
        const w = t.workerId ? workers.get(t.workerId) : undefined;
        const st = { starting: 'đang khởi động', idle: 'sẵn sàng', working: 'đang làm', needs_input: 'cần phản hồi ✋', done: 'xong', exited: 'đã dừng', offline: 'đang ngủ' }[w?.status ?? 'working'];
        return { icon: '🤖', text: name(t), side: `${t.workerName ?? 'một nhân viên'} · ${st}`, color: '#1e8f4e' };
      }),
      ...queued.map((t, i) => ({ icon: '⏳', text: name(t), side: i === 0 ? 'tiếp theo' : `thứ ${i + 1} trong hàng`, color: '#2b2d42' })),
      ...done.map((t) => ({
        icon: t.outcome === 'done' ? '✅' : '⚠️',
        text: name(t),
        side: t.pr ? `PR #${t.pr.number}${t.pr.state === 'MERGED' ? ' · đã gộp' : ''}` : t.outcome === 'done' ? 'xong' : t.outcome === 'failed' ? 'chưa chạy được' : t.outcome === 'killed' ? 'đã cho về' : 'đã dừng',
        color: '#8a8f98',
      })),
    ];
    const summary = state.maxWorkers === 0 ? 'tạm dừng' : `${running.length} đang làm · ${queued.length} đang chờ · tối đa ${state.maxWorkers} cùng lúc`;
    const key = JSON.stringify([rows, summary]);
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.fillStyle = '#f7f9fb';
    g.fillRect(0, 0, W, H);
    // Lớp bóng nhẹ và khay đựng bút dọc mép dưới.
    const sheen = g.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, 'rgba(255,255,255,.6)');
    sheen.addColorStop(1, 'rgba(200,210,220,.25)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c9d1d9';
    g.fillRect(0, H - 22, W, 22);
    ['#e63946', '#1f5fbf', '#1e8f4e', '#2b2d42'].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(W - 300 + i * 62, H - 30, 48, 14);
    });
    const font = 'Nunito, ui-rounded, system-ui, sans-serif';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#1f5fbf';
    g.font = `900 52px ${font}`;
    g.fillText('Hàng đợi tác vụ', 40, 76);
    // Đường gạch chân vẽ tay.
    g.strokeStyle = '#1f5fbf';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(42, 92);
    g.quadraticCurveTo(160, 84, 318, 94);
    g.stroke();
    g.textAlign = 'right';
    g.fillStyle = '#6b7280';
    g.font = `700 26px ${font}`;
    g.fillText(summary, W - 40, 72);
    g.textAlign = 'left';
    if (!rows.length) {
      g.textAlign = 'center';
      g.fillStyle = '#2b2d42';
      g.font = `900 50px ${font}`;
      g.fillText('Không có tác vụ nào', W / 2, H / 2 - 10);
      g.fillStyle = '#6b7280';
      g.font = `700 30px ${font}`;
      g.fillText('Thêm issue từ 📌 Bảng issue, hoặc nhấn E tại đây', W / 2, H / 2 + 44);
      g.textAlign = 'left';
      this.texture.needsUpdate = true;
      return;
    }
    const shown = rows.slice(0, 7);
    const rowH = Math.min(62, (H - 150) / shown.length);
    const fs = Math.round(rowH * 0.5);
    shown.forEach((r, i) => {
      const y = 128 + i * rowH + fs;
      g.fillStyle = r.color;
      g.font = `800 ${fs}px ${font}`;
      g.fillText(r.icon, 44, y);
      g.textAlign = 'right';
      g.font = `700 ${Math.round(fs * 0.78)}px ${font}`;
      const sideW = g.measureText(r.side).width;
      g.fillText(r.side, W - 44, y);
      g.textAlign = 'left';
      g.font = `800 ${fs}px ${font}`;
      g.fillText(clip(g, r.text, W - 44 - sideW - 30 - 110), 110, y);
      if (r.color === '#8a8f98') {
        g.strokeStyle = 'rgba(138,143,152,.7)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(110, y - fs * 0.32);
        g.lineTo(110 + Math.min(g.measureText(clip(g, r.text, W - 44 - sideW - 30 - 110)).width, W - 44 - sideW - 30 - 110), y - fs * 0.36);
        g.stroke();
      }
    });
    if (rows.length > shown.length) {
      g.fillStyle = '#6b7280';
      g.font = `800 24px ${font}`;
      g.textAlign = 'right';
      g.fillText(`+${rows.length - shown.length} nữa`, W - 44, H - 34);
      g.textAlign = 'left';
    }
    this.texture.needsUpdate = true;
  }
}

function clip(g: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}
