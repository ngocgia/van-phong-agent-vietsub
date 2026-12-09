import * as THREE from 'three';
import { GAME, type CabinetFrame } from '../../../shared/cabinet';
import type { WorkerInfo } from '../../../shared/protocol';
import type { Net } from '../../net';
import { store } from '../../state';
import { h, openModal, toast, type Modal } from '../../ui/dom';
import { ScreenZoom } from '../arcade/ui';
import { Blocks, H, W, paintScreen, type ScreenView } from './blocks';

/** Các sự kiện khiến máy phát âm thanh: khối chạm đáy, xóa hàng (số hàng), kết thúc ván. */
export type CabinetSound = 'land' | 'clear' | 'over';

/** Khoảng thời gian tối thiểu giữa các lần gửi ván chơi của bạn đến người xem (ms). */
const FRAME_MS = 90;

/** Các phím điều khiển trò chơi, theo `code`. */
const KEYS: Record<string, 'left' | 'right' | 'down' | 'turn' | 'back' | 'drop' | 'hold' | 'pause' | 'go'> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowUp: 'turn',
  KeyW: 'turn',
  KeyX: 'turn',
  KeyZ: 'back',
  Space: 'drop',
  KeyC: 'hold',
  ShiftLeft: 'hold',
  ShiftRight: 'hold',
  KeyP: 'pause',
  Enter: 'go',
};

/**
 * Máy trò chơi trong phòng nghỉ. Nhấn E tại đó để camera tiến sát màn hình, nơi bạn
 * chơi BLOCKFALL (blocks.ts) bằng bàn phím. Những người khác cùng tầng thấy ván chơi trên
 * máy khi bạn chơi, và có thể đến gần rồi nhấn E để xem sát hơn. Khi một nhân viên của bạn cần
 * phản hồi, trò chơi tạm dừng và cho biết ai đang chờ; khi bạn rời đi, ván vẫn tạm dừng để chờ bạn trở lại. Điểm được ghi
 * vào bảng điểm cao của tòa nhà khi bạn rời đi và khi ván kết thúc.
 */
export class Cabinet {
  private mode: 'play' | 'watch' | null = null;
  private modal: Modal | null = null;
  private readonly view: ScreenZoom;
  /** Ván của bạn: ván đang chơi hoặc ván bạn đã để tạm dừng. */
  private game: Blocks | null = null;
  /** Ván gần nhất bạn yêu cầu văn phòng tiếp tục, cho đến khi văn phòng xác nhận ván đang chơi ('' là ván mới). */
  private asked = '';
  /** Âm thanh kết thúc ván đã phát. */
  private ended = false;
  private sent = { version: -1, at: 0 };
  /** Nhân viên có câu hỏi khiến ván của bạn tạm dừng. */
  private waiting: WorkerInfo | null = null;
  /** Người bạn đang xem. */
  private watching = '';
  /** Nội dung hiển thị trên máy trò chơi trong văn phòng. */
  private readonly picture = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.picture);
  /** Màn hình chơi hoặc xem ở cự ly gần, được vẽ theo kích thước hiển thị trên trang để luôn sắc nét. */
  private board: HTMLCanvasElement | null = null;
  /** Hiện trên màn hình khi nhân viên chờ bạn: tên nhân viên và cách mở terminal của họ. */
  private call: HTMLElement | null = null;
  private dirty = true;
  private painted = -1;
  private blink = -1;
  /** Khung hình mới nhất của người đang chơi, dùng để phát âm thanh theo thay đổi. */
  private heard: CabinetFrame | null = null;

  constructor(
    screen: THREE.Mesh,
    private readonly net: Net,
    private readonly opts: { openTerminal(workerId: string): void; sound(kind: CabinetSound, lines?: number): void },
  ) {
    this.view = new ScreenZoom(screen);
    this.picture.width = 512;
    this.picture.height = 384;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const mat = screen.material as THREE.MeshBasicMaterial;
    mat.map = this.texture;
    mat.color.set('#ffffff');
    // Chữ trên canvas chỉ dùng phông chữ của văn phòng sau khi phông được tải xong.
    void document.fonts.ready.then(() => (this.dirty = true));
    store.on('cabinet', () => this.onState());
    store.on('cabinetFrame', () => this.onFrame());
    store.on('workers', () => this.onWorkers());
    // Chuyển sang cửa sổ khác: trò chơi chờ bạn.
    window.addEventListener('blur', () => {
      if (this.mode === 'play') this.game?.pause(true);
    });
    // Đóng thẻ giữa ván: văn phòng nhận trạng thái hiện tại của ván để điểm đã ghi vẫn được tính.
    window.addEventListener('pagehide', () => {
      if (this.mode === 'play') this.sendFrame();
    });
  }

  /** Bất cứ vị trí nào giữa góc nhìn và màn hình: bàn tay ở góc nhìn thứ nhất sẽ che màn hình. */
  get zoomed(): boolean {
    return this.view.zoomed;
  }

  /** Dừng chơi nếu bạn đang chơi (tòa nhà đổi bản đồ khi bạn còn ở đó). */
  stop() {
    this.modal?.close();
  }

  /** Điểm ván chơi của bạn khi bạn để ván tạm dừng ở đây. */
  get leftAt(): number | null {
    return this.game && !this.game.over && this.mode !== 'play' ? this.game.score : null;
  }

  /** Nhấn E tại máy: chơi mới hoặc tiếp tục ván đã để lại; xem người đang chơi nếu máy đã có người dùng. */
  play() {
    if (this.modal || !store.floor) return;
    const p = store.cabinet.player;
    if (p && p.id !== store.you) return this.open('watch');
    if (!this.game || this.game.over) this.newGame();
    this.ask(this.game!.id);
    this.open('play');
  }

  /** Một nhân viên của bạn bắt đầu chờ trả lời: ván tạm dừng và cho biết ai đang chờ. */
  needsYou(w: WorkerInfo) {
    if (this.mode !== 'play' || !this.game) return;
    this.game.pause(true);
    this.waiting = w;
    this.renderCall();
    this.dirty = true;
  }

  /** Cập nhật ván, gửi đến người xem, vẽ các màn hình và di chuyển camera. Gọi sau khi người chơi đã đặt camera. */
  update(camera: THREE.PerspectiveCamera, dt: number) {
    const g = this.game;
    const now = performance.now();
    if (this.mode === 'play' && g) {
      g.update(dt);
      if (g.over && !this.ended) {
        this.ended = true;
        this.opts.sound('over');
      }
      if (g.version !== this.sent.version && now - this.sent.at >= FRAME_MS) this.sendFrame();
      if (g.version !== this.painted) this.dirty = true;
    }
    // Lời nhắc "nhấn E" nhấp nháy khi không có ai chơi.
    const blink = Math.floor((now / 1000) * 1.6) % 2;
    if (blink !== this.blink) {
      this.blink = blink;
      if (this.idle()) this.dirty = true;
    }
    if (this.dirty) this.paint(now);
    this.view.update(camera, dt, !!this.modal);
  }

  private newGame() {
    const g = new Blocks();
    g.onLand = (lines) => this.opts.sound(lines ? 'clear' : 'land', lines);
    this.game = g;
    this.ended = false;
    this.sent.version = -1;
  }

  /** Yêu cầu văn phòng tiếp tục ván `id` hoặc bắt đầu ván mới (''): văn phòng báo ván đang chơi qua `cabinet`. */
  private ask(id: string) {
    this.asked = id;
    this.net.send({ t: 'cabinet.play', game: id || undefined });
  }

  /**
   * Gửi hình ảnh ván hiện tại của bạn cho mọi người xem, trừ khi họ đã nhận rồi. Văn phòng cũng dùng
   * các khung hình này để tính điểm, nên khung cuối được gửi trước khi bạn rời đi.
   */
  private sendFrame() {
    const g = this.game;
    if (!g || g.version === this.sent.version) return;
    this.sent = { version: g.version, at: performance.now() };
    this.net.send({ t: 'cabinet.frame', frame: g.frame() });
  }

  private resume() {
    this.waiting = null;
    this.renderCall();
    this.game?.pause(false);
  }

  private open(mode: 'play' | 'watch') {
    this.mode = mode;
    this.watching = mode === 'watch' ? (store.cabinet.player?.name ?? '') : '';
    const board = h('canvas', { 'aria-label': mode === 'play' ? GAME : `${this.watching} đang chơi ${GAME}` });
    const stop = h('button.btn', { type: 'button' }, mode === 'play' ? '✕ Dừng chơi' : '✕ Dừng xem');
    const tip = mode === 'play' ? '← → di chuyển · ↑ xoay · ↓ nhanh hơn · Space thả · C giữ · P tạm dừng' : `👀 Đang xem ${this.watching}`;
    const call = h('div.cabinet-call.hidden', { role: 'status' });
    const box = h(
      'div.arcade.cabinet',
      { role: 'dialog', 'aria-label': GAME },
      h('div.arcade-screen', {}, board),
      call,
      h('div.arcade-bar', {}, h('span', {}, `🕹️ ${GAME}`), h('span.tip', {}, tip), stop),
    );

    const fit = () => {
      const { width, height } = this.view.box();
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      board.width = Math.round(width * devicePixelRatio);
      board.height = Math.round(height * devicePixelRatio);
      this.dirty = true;
    };
    const onKey = (e: KeyboardEvent) => this.key(e, true);
    const onKeyUp = (e: KeyboardEvent) => this.key(e, false);
    this.board = board;
    this.call = call;
    fit();
    window.addEventListener('resize', fit);
    if (mode === 'play') {
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('keyup', onKeyUp, true);
    }
    this.modal = openModal(box, {
      backdropCloses: false,
      onClose: () => {
        window.removeEventListener('resize', fit);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('keyup', onKeyUp, true);
        this.closed();
      },
    });
    this.modal.backdrop.classList.add('clear');
    stop.addEventListener('click', () => this.modal?.close());
  }

  /** Đã rời máy: ván tạm dừng chờ bạn, với điểm hiện tại trên bảng. */
  private closed() {
    const was = this.mode;
    this.mode = null;
    this.modal = this.board = this.call = null;
    this.waiting = null;
    this.watching = '';
    this.dirty = true;
    if (was !== 'play') return;
    const g = this.game;
    // Ván chưa thực sự bắt đầu thì không cần giữ lại để chơi tiếp.
    if (g && !g.pieces && !g.score) this.game = null;
    else this.sendFrame();
    this.net.send({ t: 'cabinet.leave' });
    g?.pause(true);
  }

  private key(e: KeyboardEvent, down: boolean) {
    const k = KEYS[e.code];
    const g = this.game;
    if (!k || !g || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!down) {
      if (k === 'left') g.release(-1);
      else if (k === 'right') g.release(1);
      else if (k === 'down') g.softDrop(false);
      return;
    }
    // Giữ phím sẽ trượt và thả khối theo nhịp riêng, không theo nhịp lặp của bàn phím.
    if (e.repeat) return;
    if (g.over) {
      if (k === 'go' || k === 'drop') {
        this.newGame();
        // Ván mới để văn phòng theo dõi và đặt mã.
        this.ask('');
        this.dirty = true;
      }
      return;
    }
    if (g.state === 'paused') {
      if (k === 'pause' || k === 'go') this.resume();
      return;
    }
    if (k === 'left') g.press(-1);
    else if (k === 'right') g.press(1);
    else if (k === 'down') g.softDrop(true);
    else if (k === 'turn') g.rotate(1);
    else if (k === 'back') g.rotate(-1);
    else if (k === 'drop') g.hardDrop();
    else if (k === 'hold') g.hold();
    else if (k === 'pause') g.pause(true);
  }

  /** Người dùng máy trò chơi đã thay đổi. */
  private onState() {
    const p = store.cabinet.player;
    this.heard = store.cabinetFrame;
    if (this.mode === 'play') {
      // Người khác đến trước: chuyển sang xem họ chơi.
      if (p && p.id !== store.you) {
        this.modal?.close();
        this.open('watch');
      } else if (!p) {
        // Văn phòng quên trạng thái (mất kết nối): người chơi vẫn ở đây.
        this.ask(this.game?.id ?? '');
      } else if (this.game) {
        // Không thể tiếp tục theo dõi ván cũ, nên tạo ván mới tương ứng với ván văn phòng vừa bắt đầu.
        if (lostGame(this.asked, p.game)) {
          this.newGame();
          toast("🕹️ Văn phòng mất trạng thái ván của bạn, nên đã tạo ván mới");
        }
        this.asked = '';
        this.game.id = p.game;
      }
    } else if (this.mode === 'watch' && (!p || p.id === store.you || p.name !== this.watching)) {
      if (!p) toast(`${this.watching} đã rời máy trò chơi`);
      this.modal?.close();
    }
    this.dirty = true;
  }

  /** Ván của người khác thay đổi: phát âm thanh chạm đáy, xóa hàng và kết thúc. */
  private onFrame() {
    const f = store.cabinetFrame;
    const was = this.heard;
    this.heard = f;
    this.dirty = true;
    if (!f || !was) return;
    if (f.lines > was.lines) this.opts.sound('clear', f.lines - was.lines);
    else if (f.pieces > was.pieces) this.opts.sound('land');
    if (f.state === 'over' && was.state !== 'over') this.opts.sound('over');
  }

  /** Nhân viên khiến ván của bạn tạm dừng đã được người khác trả lời. */
  private onWorkers() {
    if (!this.waiting || store.workers.get(this.waiting.id)?.status === 'needs_input') return;
    this.waiting = null;
    this.renderCall();
    this.dirty = true;
  }

  private renderCall() {
    const el = this.call;
    if (!el) return;
    const w = this.waiting;
    el.classList.toggle('hidden', !w);
    if (!w) return el.replaceChildren();
    const go = h('button.btn.primary', { type: 'button' }, '💬 Mở terminal của nhân viên');
    const back = h('button.btn', { type: 'button' }, '▶ Tiếp tục');
    go.addEventListener('click', () => {
      this.modal?.close();
      this.opts.openTerminal(w.id);
    });
    back.addEventListener('click', () => this.resume());
    el.replaceChildren(h('span', {}, `🙋 ${w.name} cần phản hồi${deskOf(w)}`), go, back);
  }

  /** Không có ván nào trên màn hình, chỉ hiện bảng điểm cao. */
  private idle(): boolean {
    const p = store.cabinet.player;
    return !(this.mode === 'play' && this.game) && !(p && p.id !== store.you && store.cabinetFrame);
  }

  /** Nội dung màn hình: ván của bạn, ván người khác hoặc bảng điểm cao khi không ai chơi. */
  private screen(t: number): ScreenView {
    const c = store.cabinet;
    const g = this.game;
    if (this.mode === 'play' && g) {
      const rank = c.scores.findIndex((s) => s.game === g.id) + 1;
      return {
        frame: g.frame(),
        player: store.profile.name,
        scores: c.scores,
        mine: g.id,
        note: this.waiting ? `${this.waiting.name} cần bạn hỗ trợ${deskOf(this.waiting)}` : 'Nhấn P để tiếp tục',
        prompt: rank ? `🏆 Hạng #${rank} trên bảng! Enter: chơi lại` : 'Nhấn Enter để chơi lại',
        t,
      };
    }
    if (c.player && c.player.id !== store.you) {
      return { frame: store.cabinetFrame, player: c.player.name, scores: c.scores, mine: c.player.game, note: 'Sẽ quay lại ngay', prompt: store.cabinetFrame ? undefined : `▶ ${c.player.name.toUpperCase()}`, t };
    }
    const left = this.leftAt !== null;
    return { frame: null, scores: c.scores, mine: g?.id, prompt: left ? 'NHẤN E ĐỂ TIẾP TỤC' : 'NHẤN E ĐỂ CHƠI', t };
  }

  /** Vẽ màn hình cận cảnh khi bạn chơi hoặc xem, còn lại vẽ trên máy (màn hình cận cảnh che màn hình máy). */
  private paint(now: number) {
    this.dirty = false;
    if (this.game) this.painted = this.game.version;
    const v = this.screen(now / 1000);
    const canvas = this.board ?? this.picture;
    const g = canvas.getContext('2d')!;
    g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    paintScreen(g, v);
    if (!this.board) this.texture.needsUpdate = true;
  }
}

/**
 * Văn phòng có bỏ ván bạn yêu cầu tiếp tục hay không (`asked`, '' là ván mới):
 * văn phòng đã khởi động lại hoặc hết thời gian chờ bạn và bắt đầu ván `id` thay thế.
 */
export function lostGame(asked: string, id: string): boolean {
  return asked !== '' && id !== asked;
}

/** " tại Bàn 3", hoặc chuỗi rỗng nếu nhân viên không ở bàn nào tại đây. */
function deskOf(w: WorkerInfo): string {
  const d = store.plan().byId.get(w.deskId);
  return d ? ` tại ${d.station ? `khu ${d.label}` : d.label}` : '';
}
