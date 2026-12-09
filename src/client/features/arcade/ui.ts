import * as THREE from 'three';
import { h, openModal, type Modal } from '../../ui/dom';
import { H, Minesweeper, W } from './minesweeper';

/** Tỷ lệ khung nhìn (theo chiều ngang hoặc dọc, tùy chiều nào chạm giới hạn trước) mà màn hình chiếm khi chơi. */
const FILL = 0.8;

/**
 * Đưa camera nhẹ nhàng đến gần màn hình trong văn phòng khi sử dụng, rồi trở về sau đó. Camera nhìn
 * vuông góc với màn hình, nên nội dung phủ lên trên trang chỉ là một khung ở giữa (xem `box`).
 */
export class ScreenZoom {
  /** 0 là góc nhìn của bạn, 1 là sát màn hình. Chuyển đổi mượt giữa hai vị trí. */
  private zoom = 0;
  private readonly at = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  /** Tỷ lệ chiều rộng trên chiều cao của màn hình. */
  private readonly aspect: number;

  constructor(private readonly screen: THREE.Mesh) {
    const { width, height } = (screen.geometry as THREE.PlaneGeometry).parameters;
    this.aspect = width / height;
  }

  /** Ở bất kỳ vị trí nào giữa góc nhìn của bạn và màn hình: bàn tay ở góc nhìn thứ nhất sẽ che màn hình. */
  get zoomed(): boolean {
    return this.zoom > 0;
  }

  /** Kích thước màn hình trên trang, tính bằng pixel CSS, khi camera đã đến gần. */
  box(): { width: number; height: number } {
    const width = Math.min(innerWidth * FILL, innerHeight * FILL * this.aspect);
    return { width, height: width / this.aspect };
  }

  /** Đưa camera đến gần màn hình khi `on`, rồi trở về sau đó. Gọi sau khi người chơi đã đặt camera. */
  update(camera: THREE.PerspectiveCamera, dt: number, on: boolean) {
    const want = on ? 1 : 0;
    if (this.zoom === want) {
      if (!want) return;
    } else {
      this.zoom += (want - this.zoom) * Math.min(1, dt * 8);
      if (Math.abs(want - this.zoom) < 0.002) this.zoom = want;
    }
    // Theo hướng vuông góc ra khỏi màn hình, lùi vừa đủ để màn hình chiếm tỷ lệ FILL của khung nhìn, giống khung.
    const { width, height } = (this.screen.geometry as THREE.PlaneGeometry).parameters;
    const span = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * FILL;
    const back = Math.max(height / span, width / (span * camera.aspect));
    this.screen.getWorldQuaternion(this.facing);
    this.screen.localToWorld(this.at.set(0, 0, back));
    camera.position.lerp(this.at, this.zoom);
    camera.quaternion.slerp(this.facing, this.zoom);
  }
}

/**
 * Màn hình của sếp, dùng để chơi Dò mìn (minesweeper.ts). Màn hình hiển thị bàn chơi ở trạng thái
 * được để lại. Khi ngồi xuống chơi, camera tiến nhẹ đến màn hình và một bàn chơi có thể nhấp được
 * phủ khớp lên đó. Camera nhìn vuông góc với màn hình, nên bàn chơi chỉ là một khung ở giữa.
 */
export class Arcade {
  private modal: Modal | null = null;
  private readonly view: ScreenZoom;
  private readonly game = new Minesweeper();
  /** Nội dung hiển thị trên màn hình. */
  private readonly picture = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.picture);
  /** Bàn chơi để nhấp khi chơi, được vẽ theo kích thước hiển thị trên màn hình để luôn sắc nét. */
  private board: HTMLCanvasElement | null = null;

  constructor(screen: THREE.Mesh) {
    this.view = new ScreenZoom(screen);
    this.picture.width = W;
    this.picture.height = H;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const mat = screen.material as THREE.MeshBasicMaterial;
    mat.map = this.texture;
    mat.color.set('#ffffff');
    mat.toneMapped = false;
    this.draw();
    // Chữ trên canvas chỉ dùng phông chữ của văn phòng sau khi phông được tải xong.
    void document.fonts.ready.then(() => this.draw());
  }

  /** Ở bất kỳ vị trí nào giữa góc nhìn của bạn và màn hình: bàn tay ở góc nhìn thứ nhất sẽ che màn hình. */
  get zoomed(): boolean {
    return this.view.zoomed;
  }

  /** Dừng chơi nếu bạn đang chơi (tòa nhà đã đổi bản đồ khi bạn vẫn ở đó). */
  stop() {
    this.modal?.close();
  }

  play() {
    if (this.modal) return;
    const game = this.game;
    // Ván đã kết thúc vẫn hiển thị trên màn hình cho đến khi người chơi tiếp theo ngồi xuống chơi ván mới.
    if (game.state === 'won' || game.state === 'lost') game.reset();
    const board = h('canvas', { 'aria-label': 'Bàn chơi Dò mìn' });
    const stop = h('button.btn', { type: 'button' }, '✕ Dừng chơi');
    const box = h(
      'div.arcade',
      { role: 'dialog', 'aria-label': 'Dò mìn' },
      h('div.arcade-screen', {}, board),
      h('div.arcade-bar', {}, h('span', {}, '💣 Dò mìn'), h('span.tip', {}, 'Nhấp để mở ô · nhấp chuột phải để cắm cờ'), stop),
    );

    // Vị trí chuột trong hệ tọa độ 960×540 của trò chơi.
    const spot = (e: MouseEvent) => ({ x: (e.offsetX * W) / board.clientWidth, y: (e.offsetY * H) / board.clientHeight });
    let holding = false;
    board.addEventListener('pointerdown', (e) => {
      const { x, y } = spot(e);
      const i = game.cellAt(x, y);
      // Nhấp chuột phải để cắm cờ; trên bàn di chuột có thể giữ Ctrl hoặc Shift rồi nhấp. Nút giữa mở các ô xung quanh.
      if (e.button === 2 || (e.button === 0 && (e.ctrlKey || e.shiftKey))) game.flag(i);
      else if (e.button === 1) game.chord(i);
      else if (e.button === 0 && game.onFace(x, y)) game.reset();
      else if (e.button === 0) {
        // Mở ô khi thả chuột, tại vị trí thả, giống bản gốc.
        holding = true;
        game.pressed = i;
        board.setPointerCapture(e.pointerId);
      }
      this.draw();
    });
    board.addEventListener('pointermove', (e) => {
      const { x, y } = spot(e);
      const i = game.cellAt(x, y);
      if (i === game.hover) return;
      game.hover = i;
      if (holding) game.pressed = i;
      this.draw();
    });
    board.addEventListener('pointerup', (e) => {
      if (e.button !== 0 || !holding) return;
      holding = false;
      const i = game.pressed;
      game.pressed = -1;
      // Nhấp vào ô số để mở các ô xung quanh khi tất cả mìn quanh nó đã được cắm cờ.
      if (game.isOpen(i)) game.chord(i);
      else game.open(i);
      this.draw();
    });
    board.addEventListener('pointerleave', () => {
      if (holding) return;
      game.hover = -1;
      this.draw();
    });
    // Không hiện menu khi nhấp chuột phải, không cuộn hay chọn nội dung khi nhấp.
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    board.addEventListener('mousedown', (e) => e.preventDefault());

    // Đồng hồ chỉ chạy khi có người đang dùng màn hình.
    let last = performance.now();
    const clock = setInterval(() => {
      const now = performance.now();
      if (game.tick(now - last)) this.draw();
      last = now;
    }, 250);

    const fit = () => {
      const { width, height } = this.view.box();
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      board.width = Math.round(width * devicePixelRatio);
      board.height = Math.round(height * devicePixelRatio);
      this.draw();
    };
    this.board = board;
    fit();
    window.addEventListener('resize', fit);
    this.modal = openModal(box, {
      backdropCloses: false,
      doing: '💣 đang chơi Dò mìn',
      onClose: () => {
        window.removeEventListener('resize', fit);
        clearInterval(clock);
        this.modal = null;
        this.board = null;
        game.hover = game.pressed = -1;
        this.draw();
      },
    });
    this.modal.backdrop.classList.add('clear');
    stop.addEventListener('click', () => this.modal?.close());
  }

  /** Đưa camera đến gần màn hình khi chơi, rồi trở về sau đó. Gọi sau khi người chơi đã đặt camera. */
  update(camera: THREE.PerspectiveCamera, dt: number) {
    this.view.update(camera, dt, !!this.modal);
  }

  /** Vẽ trò chơi trên bàn chơi khi đang chơi, còn lại vẽ trên màn hình (bàn chơi che màn hình khi chơi). */
  private draw() {
    if (this.board) {
      const g = this.board.getContext('2d')!;
      g.setTransform(this.board.width / W, 0, 0, this.board.height / H, 0, 0);
      this.game.paint(g, false);
    } else {
      this.game.paint(this.picture.getContext('2d')!, true);
      this.texture.needsUpdate = true;
    }
  }
}
