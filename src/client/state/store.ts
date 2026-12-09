// Store của trang: những gì trang biết về văn phòng, được cập nhật liên tục từ thông điệp của máy chủ, và các
// topic mà nó phát ra khi dữ liệu thay đổi (store.on / store.emit).
//
// Các trường khai báo ở đây là phần lõi: bạn là ai, mọi người, các tầng của tòa nhà và tầng
// bạn đang ở cùng các nhân viên, màn hình của họ, các issue, pull request và hàng đợi (./core.ts giữ chúng
// luôn được cập nhật). Mọi thứ khác là một slice (./slices): một module tự bổ sung các trường và topic riêng vào
// Store và Topics bằng module augmentation, thiết lập giá trị khởi đầu, và quy định dữ liệu nhận vào từ mỗi
// thông điệp máy chủ cũng như mỗi tầng bạn đi tới. Store chạy các slice theo đúng một thứ tự chúng được
// đăng ký (./slices/index.ts), và đó cũng là thứ tự các topic của chúng được phát ra.

import type { ChatLine, FloorInfo, FloorView, GhIssue, GhPull, GhState, Me, PeerInfo, ProjectInfo, ProjectsDirState, QueueState, QueueTask, RepoChoice, Run, ServerMsg, WorkerInfo } from '../../shared/protocol';
import { randomLook } from '../../shared/avatar';
import { AVATAR_COLORS, type Profile } from './persist';

/** Terminal của một nhân viên như hiển thị trên laptop của họ, được ghép từ các khung hình 'screen' của văn phòng. */
export interface ScreenState {
  cols: number;
  rows: number;
  lines: Run[][];
  cursor: [number, number];
  version: number;
}

/**
 * Những gì store phát ra khi có thay đổi, dùng cho store.on. Đây là các topic của phần lõi; mỗi slice tự thêm
 * phần riêng (`declare module '../store' { interface Topics { … } }`).
 */
export interface Topics {
  peers: true;
  chat: true;
  me: true;
  floors: true;
  projectsDir: true;
  repos: true;
  floor: true;
  project: true;
  workers: true;
  screens: true;
  issues: true;
  pulls: true;
  queue: true;
}

export type Topic = keyof Topics;

/** Thông điệp từ máy chủ có kiểu `T`. */
export type MsgOf<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

/**
 * Cách một slice tiếp nhận một thông điệp (hoặc tầng bạn vừa tới): nó thay đổi các trường của store và cho biết
 * các topic nào đã thay đổi. Các topic đó sẽ được phát sau khi mọi slice đã tiếp nhận thông điệp.
 */
export type Take<M> = (s: Store, m: M) => readonly Topic[] | void;

/** Hàm xử lý của một slice cho từng thông điệp máy chủ mà nó tiếp nhận, theo kiểu thông điệp. */
export type Handlers = { readonly [T in ServerMsg['t']]?: Take<MsgOf<T>> };

/** Các phương thức của store, bao gồm cả những phương thức do các slice thêm vào. */
type Methods = { [K in keyof Store as Store[K] extends (...args: never[]) => unknown ? K : never]?: Store[K] };

/**
 * Một phần của store: một số trường và topic (được khai báo trên Store và Topics qua module augmentation
 * của slice), giá trị khởi đầu của chúng, và những gì làm thay đổi chúng.
 */
export interface Slice {
  /** Thiết lập giá trị khởi đầu cho các trường của slice khi store được tạo. */
  init?(s: Store): void;
  /** Các phương thức mà slice thêm vào store (khai báo trên Store cùng các trường của nó), với store là `this`. */
  readonly methods?: Methods & ThisType<Store>;
  /** Dữ liệu mà slice tiếp nhận từ mỗi thông điệp máy chủ mà nó quan tâm. */
  readonly on?: Handlers;
  /** Dữ liệu mà slice tiếp nhận từ mỗi tầng bạn tới (xem Store.apply), thay cho dữ liệu của tầng trước đó. */
  readonly enter?: Take<FloorView>;
  /**
   * Với thông điệp mang theo dữ liệu tầng, các topic của slice này được phát trước khi tầng được nạp vào thay vì sau đó:
   * trạng thái riêng của tầng phụ thuộc vào nó (bản đồ: các nhân viên của tầng ngồi đúng chỗ của tầng này, không phải tầng trước).
   */
  readonly beforeFloor?: boolean;
}

/** Dữ liệu tầng đi kèm trong thông điệp: khi bạn được vào (welcome), hoặc khi bạn chuyển sang tầng khác (floor.enter). */
function floorOf(m: ServerMsg): FloorView | undefined {
  return m.t === 'welcome' || m.t === 'floor.enter' ? m : undefined;
}

/** Nhân viên có nhánh worktree tạo nên pull request đó, nếu nhân viên vẫn còn ở tại bàn. */
export function workerForPull(workers: Iterable<WorkerInfo>, pr: { number: number; headRefName: string }): WorkerInfo | undefined {
  for (const w of workers) if (w.pr?.number === pr.number || (w.worktree && w.worktree.branch === pr.headRefName)) return w;
  return undefined;
}

export class Store {
  you = '';
  profile: Profile = { name: 'Guest', color: AVATAR_COLORS[1], look: randomLook() };
  peers = new Map<string, PeerInfo>();
  workers = new Map<string, WorkerInfo>();
  screens = new Map<string, ScreenState>();
  project: ProjectInfo | null = null;
  /** Mọi tầng của tòa nhà, và tầng bạn đang ở (null khi chưa có tầng nào). */
  floors: FloorInfo[] = [];
  floor: string | null = null;
  /** Thư mục nơi văn phòng clone các tầng mới về. */
  projectsDir: ProjectsDirState = { dir: '', custom: false };
  /** Các kho mã nguồn mà tài khoản đăng nhập gh của văn phòng có thể clone, sau khi được yêu cầu (xem floor.repos). */
  repos: { list: RepoChoice[]; error?: string; loading: boolean; at: number } = { list: [], loading: false, at: 0 };
  issues: GhState<GhIssue> = { items: [], fetchedAt: 0, loading: true };
  pulls: GhState<GhPull> = { items: [], fetchedAt: 0, loading: true };
  ice: RTCIceServer[] = [];
  chat: ChatLine[] = [];
  /** Cho biết văn phòng này có thể mời đồng đội hay không (được triển khai bằng deploy/aws.sh). */
  invites = false;
  queue: QueueState = { tasks: [], maxWorkers: 0 };
  /** Tài khoản bạn đang đăng nhập (xem /api/whoami). */
  me: Me = { admin: false };
  private subs = new Map<Topic, Set<() => void>>();
  // Các slice và hàm xử lý của từng kiểu thông điệp theo thứ tự của chúng. Lưu trong các trường # để không nằm trong
  // các key của store: những key đó chỉ là trạng thái của store (window.__office.store).
  readonly #slices: readonly Slice[];
  readonly #handlers = new Map<ServerMsg['t'], { slice: Slice; take: Take<ServerMsg> }[]>();

  /** Một store được tạo từ phần lõi và `slices`, chạy theo đúng thứ tự này. */
  constructor(slices: readonly Slice[]) {
    this.#slices = slices;
    for (const slice of slices) {
      slice.init?.(this);
      // Không thể liệt kê (non-enumerable), giống như các phương thức riêng của một class.
      for (const [name, fn] of Object.entries(slice.methods ?? {})) Object.defineProperty(this, name, { value: fn, writable: true, configurable: true });
      const on = slice.on ?? {};
      for (const t of Object.keys(on) as ServerMsg['t'][]) {
        let list = this.#handlers.get(t);
        if (!list) this.#handlers.set(t, (list = []));
        list.push({ slice, take: on[t] as Take<ServerMsg> });
      }
    }
  }

  on(topic: Topic, fn: () => void) {
    let set = this.subs.get(topic);
    if (!set) this.subs.set(topic, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  emit(topic: Topic) {
    this.subs.get(topic)?.forEach((fn) => fn());
  }

  /** Tầng bạn đang ở. */
  currentFloor(): FloorInfo | undefined {
    return this.floors.find((f) => f.id === this.floor);
  }

  /** Cho biết một người có ở cùng tầng với bạn hay không (người ở tầng khác không ở cùng phòng với bạn). */
  onMyFloor(peer: PeerInfo): boolean {
    return (peer.floor ?? null) === this.floor;
  }

  workerAtDesk(deskId: string): WorkerInfo | undefined {
    for (const w of this.workers.values()) if (w.deskId === deskId) return w;
    return undefined;
  }

  /** Tác vụ trong hàng đợi của một issue: tác vụ đang trong hàng đợi nếu có, nếu không thì lấy tác vụ hoàn thành gần nhất. */
  taskForIssue(issue: number): QueueTask | undefined {
    const tasks = this.queue.tasks.filter((t) => t.issue === issue);
    return tasks.find((t) => t.status !== 'done') ?? tasks[tasks.length - 1];
  }

  /**
   * Tiếp nhận một thông điệp máy chủ: mọi slice xử lý kiểu thông điệp đó lần lượt nhận vào theo thứ tự, sau đó
   * các topic chúng thay đổi được phát ra. Với thông điệp mang theo tầng (welcome, floor.enter), tầng được nạp
   * vào ở giữa hai bước (xem enter), ngay sau các topic của những slice mà tầng phụ thuộc vào (beforeFloor).
   */
  apply(msg: ServerMsg) {
    const floor = floorOf(msg);
    const first: Topic[] = [];
    const then: Topic[] = [];
    for (const { slice, take } of this.#handlers.get(msg.t) ?? []) {
      const topics = take(this, msg);
      if (topics) (floor && slice.beforeFloor ? first : then).push(...topics);
    }
    if (floor) {
      for (const t of first) this.emit(t);
      this.enter(floor);
    }
    for (const t of then) this.emit(t);
  }

  /** Mọi thứ trên tầng bạn vừa tới, thay thế cho tầng trước đó: mọi slice tiếp nhận dữ liệu, rồi các topic của chúng được phát ra. */
  private enter(v: FloorView) {
    const topics: Topic[] = [];
    for (const slice of this.#slices) {
      const changed = slice.enter?.(this, v);
      if (changed) topics.push(...changed);
    }
    for (const t of topics) this.emit(t);
  }
}
