/**
 * Dò mìn trên màn hình của sếp (ui.ts): luật chơi và bộ vẽ toàn bộ
 * màn hình theo hệ tọa độ cố định 960×540, để cùng một hình ảnh xuất hiện trên màn hình và bàn chơi có thể nhấp.
 */
export const W = 960;
export const H = 540;

/** 16 × 9 ô, theo hình dạng màn hình, với khoảng một phần bảy số ô chứa mìn. */
const COLS = 16;
const ROWS = 9;
const MINES = 22;
const CELL = 52;
const X0 = (W - COLS * CELL) / 2;
const Y0 = 62;
const FACE = { x: W / 2, y: 31, r: 23 };
const FONT = "Nunito, ui-rounded, 'SF Pro Rounded', system-ui, sans-serif";
/** Các màu kinh điển ứng với 1 đến 8 quả mìn xung quanh. */
const NUMBER = ['', '#1f6feb', '#2a9d4b', '#e63946', '#3a3a9f', '#9d2a2a', '#1a9c9c', '#2b2d42', '#7a6f65'];

interface Cell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  /** Số mìn trong 8 ô xung quanh. */
  near: number;
}

export class Minesweeper {
  private cells: Cell[] = [];
  state: 'ready' | 'playing' | 'won' | 'lost' = 'ready';
  /** Quả mìn đã nổ. */
  private boom = -1;
  /** Thời gian chơi, chỉ tính khi có người đang dùng màn hình (xem tick). */
  private ms = 0;
  /** Ô đang được nhấn giữ chuột, được vẽ lõm xuống. */
  pressed = -1;
  /** Ô dưới con trỏ chuột. */
  hover = -1;

  constructor() {
    this.reset();
  }

  reset() {
    this.cells = Array.from({ length: COLS * ROWS }, () => ({ mine: false, open: false, flag: false, near: 0 }));
    this.state = 'ready';
    this.boom = -1;
    this.ms = 0;
  }

  /** Ô tại một điểm trên màn hình, hoặc -1. */
  cellAt(x: number, y: number): number {
    const c = Math.floor((x - X0) / CELL);
    const r = Math.floor((y - Y0) / CELL);
    return c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1;
  }

  onFace(x: number, y: number): boolean {
    return Math.hypot(x - FACE.x, y - FACE.y) <= FACE.r + 4;
  }

  isOpen(i: number): boolean {
    return this.cells[i]?.open ?? false;
  }

  /** Mở một ô. Ô mở đầu tiên của ván và mọi ô xung quanh đều không có mìn. */
  open(i: number) {
    const first = this.cells[i];
    if (this.over || !first || first.open || first.flag) return;
    if (this.state === 'ready') this.lay(i);
    if (first.mine) {
      this.boom = i;
      this.state = 'lost';
      return;
    }
    // Các ô trống cũng mở các ô lân cận, lan ra đến rìa có số.
    const todo = [i];
    while (todo.length) {
      const j = todo.pop()!;
      const cell = this.cells[j];
      if (cell.open || cell.flag) continue;
      cell.open = true;
      if (cell.near === 0) todo.push(...neighbors(j));
    }
    if (this.cells.every((c) => c.open || c.mine)) {
      this.state = 'won';
      for (const c of this.cells) if (c.mine) c.flag = true;
    }
  }

  flag(i: number) {
    if (this.over || i < 0 || this.cells[i].open) return;
    this.cells[i].flag = !this.cells[i].flag;
  }

  /** Với ô số có đủ số cờ tương ứng xung quanh: mở tất cả ô còn lại xung quanh. */
  chord(i: number) {
    const cell = this.cells[i];
    if (this.over || !cell?.open || !cell.near) return;
    const around = neighbors(i);
    if (around.filter((j) => this.cells[j].flag).length !== cell.near) return;
    for (const j of around) this.open(j);
  }

  /** Cộng `dt` mili giây chơi. Trả về true khi số giây trên đồng hồ thay đổi và cần vẽ lại. */
  tick(dt: number): boolean {
    if (this.state !== 'playing') return false;
    const before = Math.floor(this.ms / 1000);
    this.ms += dt;
    return Math.floor(this.ms / 1000) !== before;
  }

  /**
   * Vẽ toàn bộ màn hình. `idle` là màn hình khi không có người dùng, hiển thị tiêu đề trên
   * ván chơi chưa bắt đầu.
   */
  paint(g: CanvasRenderingContext2D, idle: boolean) {
    g.fillStyle = '#1b2433';
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    // Thanh trên cùng: số mìn còn lại, khuôn mặt (ván mới) và đồng hồ.
    const left = MINES - this.cells.filter((c) => c.flag).length;
    readout(g, X0, `💣 ${left}`);
    readout(g, W - X0 - 150, `⏱ ${Math.min(999, Math.floor(this.ms / 1000))}`);
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(FACE.x, FACE.y, FACE.r, 0, Math.PI * 2);
    g.fill();
    g.font = `30px ${FONT}`;
    const face = this.state === 'won' ? '😎' : this.state === 'lost' ? '😵' : this.pressed >= 0 ? '😮' : '🙂';
    g.fillText(face, FACE.x, FACE.y + 2);

    for (let i = 0; i < this.cells.length; i++) this.paintCell(g, i);

    if (idle && this.state === 'ready') {
      g.fillStyle = 'rgba(11, 19, 32, 0.78)';
      g.fillRect(0, 150, W, 230);
      g.fillStyle = '#f1ede4';
      g.font = `900 92px ${FONT}`;
      g.fillText('DÒ MÌN', W / 2, 240);
      g.font = `800 28px ${FONT}`;
      g.fillText('Ngồi vào ghế của sếp và nhấn E để chơi', W / 2, 318);
    } else if (this.over) {
      const won = this.state === 'won';
      g.fillStyle = won ? 'rgba(42, 157, 75, 0.92)' : 'rgba(230, 57, 70, 0.92)';
      roundRect(g, W / 2 - 230, H / 2 - 44, 460, 88, 18);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = `900 40px ${FONT}`;
      g.fillText(won ? `Hoàn thành trong ${Math.floor(this.ms / 1000)} giây!` : 'Bùm!', W / 2, H / 2 - 8);
      g.font = `800 20px ${FONT}`;
      g.fillText(idle ? 'Ngồi xuống và nhấn E để chơi lại' : 'Nhấp vào khuôn mặt để chơi ván mới', W / 2, H / 2 + 26);
    }
  }

  private get over(): boolean {
    return this.state === 'won' || this.state === 'lost';
  }

  /** Đặt mìn ở mọi nơi trừ `safe` và các ô xung quanh. */
  private lay(safe: number) {
    const keep = new Set([safe, ...neighbors(safe)]);
    const spots = this.cells.map((_, i) => i).filter((i) => !keep.has(i));
    for (let n = 0; n < MINES; n++) {
      const k = n + Math.floor(Math.random() * (spots.length - n));
      [spots[n], spots[k]] = [spots[k], spots[n]];
      this.cells[spots[n]].mine = true;
    }
    this.cells.forEach((c, i) => (c.near = neighbors(i).filter((j) => this.cells[j].mine).length));
    this.state = 'playing';
  }

  private paintCell(g: CanvasRenderingContext2D, i: number) {
    const cell = this.cells[i];
    const x = X0 + (i % COLS) * CELL;
    const y = Y0 + Math.floor(i / COLS) * CELL;
    const cx = x + CELL / 2;
    const cy = y + CELL / 2 + 2;
    const lost = this.state === 'lost';
    const shown = cell.open || (lost && cell.mine && !cell.flag);
    if (shown || (i === this.pressed && !cell.flag)) {
      g.fillStyle = i === this.boom ? '#ff5a5f' : '#f1ede4';
      g.fillRect(x, y, CELL, CELL);
      g.strokeStyle = '#cfc6b4';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
    } else {
      // Ô nổi: sáng ở cạnh trên và trái, tối ở cạnh dưới và phải.
      g.fillStyle = '#5a93b0';
      g.fillRect(x, y, CELL, CELL);
      g.fillStyle = '#c4e4f2';
      g.fillRect(x, y, CELL - 4, CELL - 4);
      g.fillStyle = i === this.hover && !this.over ? '#a9dcf0' : '#8ecae6';
      g.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
    }
    if (cell.flag) {
      g.font = `26px ${FONT}`;
      g.fillText('🚩', cx, cy);
      if (lost && !cell.mine) cross(g, cx, cy - 2);
    } else if (shown && cell.mine) {
      g.font = `28px ${FONT}`;
      g.fillText('💣', cx, cy);
    } else if (cell.open && cell.near) {
      g.fillStyle = NUMBER[cell.near];
      g.font = `900 32px ${FONT}`;
      g.fillText(String(cell.near), cx, cy);
    }
  }
}

function neighbors(i: number): number[] {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr;
      const nc = c + dc;
      if ((dr || dc) && nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) out.push(nr * COLS + nc);
    }
  }
  return out;
}

/** Khung tối có chữ đỏ LED trên thanh trên cùng, rộng 150. */
function readout(g: CanvasRenderingContext2D, x: number, text: string) {
  g.fillStyle = '#0b1320';
  roundRect(g, x, 10, 150, 42, 10);
  g.fill();
  g.fillStyle = '#ff5a5f';
  g.font = `900 28px ${FONT}`;
  g.fillText(text, x + 75, 33);
}

/** Dấu ✕ đỏ đè lên cờ cắm sai. */
function cross(g: CanvasRenderingContext2D, x: number, y: number) {
  g.strokeStyle = '#e63946';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 14, y - 14);
  g.lineTo(x + 14, y + 14);
  g.moveTo(x + 14, y - 14);
  g.lineTo(x - 14, y + 14);
  g.stroke();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
