/**
 * Các bộ đăng ký mà mọi phần của văn phòng cắm vào, thay vì nối dây thủ công vào giữa
 * main.ts: điều gì xảy ra với mỗi tin nhắn máy chủ, ai nhận phím bấm, điều gì chạy mỗi khung hình, điều gì
 * dừng khi bạn làm việc khác, và mỗi loại vật thể bạn có thể dùng làm gì.
 *
 * Thuần túy: không có gì ở đây chạm vào DOM hay three.js, nên nó chạy được dưới node trong các bài test. Các kiểu riêng
 * của văn phòng (tin nhắn, sự kiện phím, thanh gợi ý) được truyền vào qua tham số kiểu (xem context.ts).
 *
 * Mọi danh sách ở đây được sao chép khi thay đổi thay vì lúc đang duyệt, nên một hàm xử lý thêm hoặc
 * xóa phần tử (kể cả chính nó) giữa lúc phân phối sẽ ảnh hưởng lần phân phối tiếp theo, không ảnh hưởng lần đang chạy.
 */

/** Tay cầm của một đăng ký: gọi nó để hủy đăng ký đó. */
export type Off = () => void;

/** Danh sách được sao chép khi thay đổi, nên việc duyệt `items` không bao giờ bị xáo trộn khi thêm hay xóa. */
class List<T> {
  items: readonly T[] = [];

  /** Thêm `x` vào cuối, và trả về hàm để gỡ nó ra lại. */
  add(x: T): Off {
    this.items = [...this.items, x];
    return () => {
      this.items = this.items.filter((y) => y !== x);
    };
  }
}

/** Danh sách tại `key` của `map`, được tạo trong lần đầu tiên cần dùng. */
function listAt<K, T>(map: Map<K, List<T>>, key: K): List<T> {
  let list = map.get(key);
  if (!list) map.set(key, (list = new List<T>()));
  return list;
}

// ---- Tin nhắn máy chủ ----------------------------------------------------------------------------

/** Thời điểm chạy hàm xử lý cho một loại tin nhắn: trước khi store áp dụng tin nhắn, hoặc sau đó. */
export type MessagePhase = 'before' | 'after';

interface MessageEntry<M> {
  fn: (m: M) => void;
}

/**
 * Điều gì xảy ra với mỗi tin nhắn máy chủ. `dispatch` chạy theo thứ tự: các hàm xử lý `before` của loại
 * tin nhắn (với store như trước đó), `apply` (store nhận tin nhắn vào và các chủ đề của nó phát sự kiện),
 * mọi hàm xử lý `onAny` (các bộ định tuyến), rồi đến các hàm `after` của loại đó. Trong mỗi nhóm, các hàm chạy theo
 * thứ tự chúng được đăng ký.
 */
export class Messages<M extends { t: string }> {
  private readonly before = new Map<string, List<MessageEntry<M>>>();
  private readonly after = new Map<string, List<MessageEntry<M>>>();
  private readonly any = new List<MessageEntry<M>>();

  /** `apply` là việc store nhận tin nhắn vào (store.apply), truyền vào để lớp này luôn thuần túy. */
  constructor(private readonly apply: (m: M) => void) {}

  /** Chạy `fn` trên mọi tin nhắn kiểu `t`, `before` trước khi store áp dụng hoặc (mặc định) `after` sau đó. */
  on<T extends M['t']>(t: T, fn: (m: Extract<M, { t: T }>) => void, phase: MessagePhase = 'after'): Off {
    return listAt(phase === 'before' ? this.before : this.after, t).add({ fn: fn as (m: M) => void });
  }

  /** Chạy `fn` trên mọi tin nhắn, ngay khi store đã nhận và trước các hàm xử lý `after` của loại đó. */
  onAny(fn: (m: M) => void): Off {
    return this.any.add({ fn });
  }

  dispatch(m: M): void {
    for (const e of this.before.get(m.t)?.items ?? []) e.fn(m);
    this.apply(m);
    for (const e of this.any.items) e.fn(m);
    for (const e of this.after.get(m.t)?.items ?? []) e.fn(m);
  }
}

// ---- Phím bấm -----------------------------------------------------------------------------------

/** Phần thông tin của một lần bấm phím mà bộ đăng ký xem xét (một KeyboardEvent thỏa mãn điều này). */
export interface KeyPress {
  readonly code: string;
  readonly key: string;
  readonly repeat: boolean;
  preventDefault(): void;
}

/**
 * Các giai đoạn một lần bấm phím đi qua trước các gán phím, theo thứ tự: guard (không gì nhận phím khi
 * một cửa sổ đang mở chẳng hạn), rồi việc bạn đang làm dở (thang, bệ phát bóng, xe…), rồi các
 * biểu cảm. Một hàm xử lý trả về true khi nó đã nhận phím, kết thúc chuỗi xử lý tại đó.
 */
export type KeyStage = 'guard' | 'activity' | 'emote';
export const KEY_STAGES: readonly KeyStage[] = ['guard', 'activity', 'emote'];

/** Một phím riêng của văn phòng, khi chưa có giai đoạn nào nhận nó. */
export interface KeyBinding<E extends KeyPress = KeyPress> {
  /** (Các) phím của gán phím này, theo KeyboardEvent.code. Một gán phím khớp code sẽ chốt luôn phím đó: không gì phía sau nhận được, dù nó có hành động hay không. */
  code?: string | readonly string[];
  /** Hoặc ký tự được gõ (KeyboardEvent.key), chỉ thử khi không gán phím nào khớp code: `/` trên mọi bố cục bàn phím. */
  key?: string;
  /** Liệu nó có hành động ngay lúc này không. Khi không, phím vẫn dừng tại đây, ở trạng thái chưa xử lý. */
  when?: () => boolean;
  /** False: khi phím đang được giữ, các lần lặp của nó được nhận (và tính là đã xử lý) mà không chạy lại. */
  repeat?: boolean;
  /** Ngăn trình duyệt thực hiện hành vi mặc định với phím, mỗi khi gán phím này nhận nó. */
  preventDefault?: boolean;
  /** Thực hiện tác vụ của phím. Trả về false nghĩa là cuối cùng nó không làm gì (phím dừng tại đây, chưa xử lý). */
  run(e: E): boolean | void;
}

/**
 * Ai đã nhận lần bấm phím: một giai đoạn, một gán phím đã hành động ('bound'), một gán phím khớp phím nhưng
 * không hành động ('claimed'), hoặc không ai cả (null).
 */
export type KeyResult = KeyStage | 'bound' | 'claimed' | null;

interface KeyEntry<E> {
  fn: (e: E) => boolean;
}

function hasCode<E extends KeyPress>(b: KeyBinding<E>, code: string): boolean {
  return b.code !== undefined && (typeof b.code === 'string' ? b.code === code : b.code.includes(code));
}

/** Ai nhận một lần bấm phím: các giai đoạn theo thứ tự (xem KeyStage), sau đó là các gán phím riêng của văn phòng. */
export class Keys<E extends KeyPress = KeyPress> {
  private readonly stages = new Map<KeyStage, List<KeyEntry<E>>>();
  private readonly bindings = new List<KeyBinding<E>>();

  /** `fn` nhận mỗi lần bấm phím ở `stage` (sau các hàm đã đăng ký trước đó ở giai đoạn này), và trả về true khi đã xử lý. */
  add(stage: KeyStage, fn: (e: E) => boolean): Off {
    return listAt(this.stages, stage).add({ fn });
  }

  bind(b: KeyBinding<E>): Off {
    return this.bindings.add(b);
  }

  /** Truyền một lần bấm phím xuống chuỗi xử lý; xem KeyResult để biết giá trị trả về. */
  handle(e: E): KeyResult {
    for (const stage of KEY_STAGES) for (const h of this.stages.get(stage)?.items ?? []) if (h.fn(e)) return stage;
    const all = this.bindings.items;
    // Gán phím khớp code của phím sẽ giữ luôn quyền; ký tự chỉ được tính khi không ai đăng ký code đó.
    const b = all.find((x) => hasCode(x, e.code)) ?? all.find((x) => x.code === undefined && x.key !== undefined && x.key === e.key);
    if (!b) return null;
    if (b.when && !b.when()) return 'claimed';
    if (b.preventDefault) e.preventDefault();
    if (e.repeat && b.repeat === false) return 'bound';
    return b.run(e) === false ? 'claimed' : 'bound';
  }
}

// ---- Khung hình ---------------------------------------------------------------------------------

/**
 * Các pha của một khung hình, theo thứ tự chạy (xem frame() trong core/loop.ts, nơi chạy tất cả). Trong một
 * pha, các callback chạy theo thứ tự được đăng ký: của riêng văn phòng trước mọi tính năng khác.
 *
 * - pre: trước khi bất cứ thứ gì di chuyển: tốc độ khung hình, cà phê và độ rung góc nhìn, rồi đồ uống
 * - steer: hướng bạn đang tự đi tới (đi bộ lại gần ai đó)
 * - vehicles: thứ bạn có thể đang cưỡi di chuyển trước (những chiếc xe)
 * - move: bạn di chuyển
 * - moved: tác động từ nơi bạn vừa tới (bấm giờ vòng chạy, xe húc bạn, lỗ cột trượt)
 * - play: các trò chơi và trạng thái chúng giữ bạn lại (máy arcade, bệ phát bóng, bảng phi tiêu)
 * - me: nhân vật của bạn, đôi tay và camera, những gì bạn nghe thấy, và báo vị trí của bạn cho văn phòng
 * - others: mọi người và mọi thứ khác di chuyển (mọi người, động cơ xe, nhân viên, con chó, quả bóng)
 * - world: tòa nhà và những thứ bên trong (cửa và các tầng, giờ hút thuốc, hạt hiệu ứng, bức tranh đang treo)
 * - env: bầu trời, thời tiết và ánh sáng, rồi những thứ được chiếu sáng bởi nó (đèn chớp trên sân thượng)
 * - aim: thứ bạn đang nhắm vào, và thanh gợi ý
 * - hud: các bảng thông tin theo dõi việc mọi người đang làm
 * - render: vẽ khung hình
 */
export const TICK_PHASES = ['pre', 'steer', 'vehicles', 'move', 'moved', 'play', 'me', 'others', 'world', 'env', 'aim', 'hud', 'render'] as const;
export type TickPhase = (typeof TICK_PHASES)[number];

/** Thông tin mỗi tick nhận được về khung hình hiện tại. */
export interface Frame {
  /** Số giây kể từ khung hình trước, đúng theo thực tế. */
  readonly delta: number;
  /** Số giây kể từ khung hình trước, tối đa 0.1 (sau khi khựng hình, thế giới sẽ không nhảy vọt). */
  readonly dt: number;
  /** Số giây kể từ khi vòng lặp bắt đầu. */
  readonly t: number;
  /** Giá trị performance.now() lúc bắt đầu khung hình. */
  readonly now: number;
}

interface TickEntry {
  fn: (f: Frame) => void;
}

/** Những gì chạy mỗi khung hình, theo từng pha (xem TICK_PHASES). */
export class Ticks {
  private readonly phases = new Map<TickPhase, List<TickEntry>>();

  add(phase: TickPhase, fn: (f: Frame) => void): Off {
    if (!TICK_PHASES.includes(phase)) throw new Error(`No such frame phase: ${phase}`);
    return listAt(this.phases, phase).add({ fn });
  }

  run(f: Frame): void {
    for (const phase of TICK_PHASES) for (const e of this.phases.get(phase)?.items ?? []) e.fn(f);
  }
}

// ---- Hoạt động ----------------------------------------------------------------------------------

/**
 * Một việc bạn có thể đang làm dở và chiếm quyền điều khiển (treo tranh, leo thang,
 * bệ phát bóng golf…). `Why` nêu lý do khiến bạn dừng lại (xem Activities.stopAll), `E` là một lần bấm phím và
 * `El` là nơi thanh gợi ý vẽ lên.
 */
export interface Activity<Why extends string = string, E = unknown, El = unknown> {
  readonly id: string;
  active(): boolean;
  /** Dừng hoạt động vì lý do `why`. Chỉ được gọi khi đang hoạt động; nó có thể quyết định `why` không phải lý do để dừng. */
  stop(why: Why): void;
  /** Phím bấm khi đang hoạt động: trả về true khi đã nhận phím. */
  key?(e: E): boolean;
  /** Vẽ thanh gợi ý khi đang hoạt động. */
  hint?(el: El): void;
  /** Camera tự điều khiển khi đang hoạt động (như góc nhìn qua vai ở bệ phát bóng): không có tâm ngắm, và bạn hiện trong khung hình. */
  readonly takesCamera?: boolean;
  /** Tay bạn đang bận khuất tầm nhìn khi hoạt động (cầm gậy, phi tiêu, vô lăng): không vẽ tay ở góc nhìn thứ nhất. */
  readonly hidesHands?: boolean;
  /** Cả hai tay bạn đều đang dùng cho nó khi hoạt động (cầm gậy golf): nhân vật không cầm thêm thứ gì khác (như cốc cà phê). */
  readonly bothHands?: boolean;
}

/** Các cờ mà một hoạt động có thể có, dùng cho Activities.any. */
export type ActivityFlag = 'takesCamera' | 'hidesHands' | 'bothHands';

/**
 * Những hoạt động bạn có thể đang làm dở. Chúng được giữ theo thứ tự khai báo (`order` của constructor, rồi
 * các hoạt động khác theo thứ tự được thêm), đó cũng là thứ tự nhận phím, hoạt động đầu tiên chiếm
 * thanh gợi ý, và là thứ tự dừng lại.
 */
export class Activities<Why extends string = string, E = unknown, El = unknown> {
  private list: readonly Activity<Why, E, El>[] = [];
  private added: readonly Activity<Why, E, El>[] = [];

  constructor(private readonly order: readonly string[] = []) {}

  add(a: Activity<Why, E, El>): Off {
    if (this.added.some((x) => x.id === a.id)) throw new Error(`Activity ${a.id} is already registered`);
    this.added = [...this.added, a];
    this.sort();
    return () => {
      this.added = this.added.filter((x) => x !== a);
      this.sort();
    };
  }

  private sort() {
    const rank = (a: Activity<Why, E, El>) => {
      const i = this.order.indexOf(a.id);
      return i < 0 ? this.order.length + this.added.indexOf(a) : i;
    };
    this.list = [...this.added].sort((a, b) => rank(a) - rank(b));
  }

  /** Mọi hoạt động, theo thứ tự, bất kể đang chạy hay không. */
  all(): readonly Activity<Why, E, El>[] {
    return this.list;
  }

  /** Liệu hoạt động `id` có đang diễn ra hay không. */
  running(id: string): boolean {
    return !!this.list.find((a) => a.id === id)?.active();
  }

  /** Hoạt động đầu tiên đang diễn ra (mà `match` trả về đúng), theo thứ tự. */
  current(match?: (a: Activity<Why, E, El>) => boolean): Activity<Why, E, El> | undefined {
    return this.list.find((a) => a.active() && (!match || match(a)));
  }

  /** Liệu bạn có đang làm dở hoạt động nào không. */
  busy(): boolean {
    return this.list.some((a) => a.active());
  }

  /** Liệu có hoạt động nào đang diễn ra mang cờ `flag` không. */
  any(flag: ActivityFlag): boolean {
    return this.list.some((a) => !!a[flag] && a.active());
  }

  /** Dừng mọi thứ đang diễn ra (trừ `except`) vì lý do `why`, theo thứ tự. Mỗi hoạt động tự quyết định `why` có dừng nó không. */
  stopAll(why: Why, except: readonly string[] = []): void {
    for (const a of this.list) if (!except.includes(a.id) && a.active()) a.stop(why);
  }

  /** Chỉ dừng riêng hoạt động `id`, nếu nó đang diễn ra, vì lý do `why` (nó tự quyết định có dừng hay không). */
  stop(id: string, why: Why): void {
    const a = this.list.find((x) => x.id === id);
    if (a?.active()) a.stop(why);
  }

  /** Chuyển lần bấm phím cho các hoạt động đang diễn ra, theo thứ tự: trả về true khi có một cái nhận. */
  key(e: E): boolean {
    return this.list.some((a) => !!a.key && a.active() && a.key(e));
  }
}

// ---- Góc nhìn của bạn ---------------------------------------------------------------------------

/**
 * Bộ lọc mà khung hình được vẽ qua (như góc nhìn say xỉn): `begin` trước khi vẽ khung hình, trả về true khi
 * đang bật ở khung hình này, và sau đó `end` khi đã vẽ xong.
 */
export interface FrameFilter {
  begin(): boolean;
  end(f: Frame): void;
}

/**
 * Tác động lên bạn và góc nhìn của bạn khi một hoạt động đang diễn ra: bám vào thang,
 * góc nhìn thu hẹp ở bảng phi tiêu hoặc mở rộng khi trượt cột, kính thiên văn hay trò chơi chiếm trọn
 * màn hình, góc nhìn say xỉn. Các tick của chính văn phòng (di chuyển bạn, tòa nhà, vẽ
 * khung hình) sẽ hỏi từng hiệu ứng, theo thứ tự chúng được thêm. `G` là thứ bạn có thể bám vào.
 */
export interface ViewEffect<G = unknown> {
  /** Thứ bạn đang bám vào (thang, cột trượt), hoặc null. */
  grip?(): G | null;
  /** Góc nhìn (tính bằng độ) theo hiệu ứng này, dựa trên giá trị hiện có. */
  fov?(fov: number): number;
  /** Chạy mỗi khung hình sau khi góc nhìn (field of view) đã được thiết lập. */
  update?(): void;
  /** Nó đang chiếm trọn màn hình lúc này (kính thiên văn, trò chơi cận cảnh): tay bạn sẽ không được vẽ đè lên. */
  covers?(): boolean;
  /** Vẽ khung hình thông qua bộ lọc này. */
  filter?: FrameFilter;
}

/** Cách việc bạn đang làm thay đổi bản thân bạn và góc nhìn mỗi khung hình (xem ViewEffect). */
export class View<G = unknown> {
  private readonly effects = new List<ViewEffect<G>>();

  add(e: ViewEffect<G>): Off {
    return this.effects.add(e);
  }

  /** Thứ bạn đang bám vào: của hiệu ứng đầu tiên đang giữ bạn bám vào thứ gì đó, nếu không thì null. */
  grip(): G | null {
    for (const e of this.effects.items) {
      const g = e.grip?.() ?? null;
      if (g !== null) return g;
    }
    return null;
  }

  /** Góc nhìn (field of view), đi từ `fov` qua từng hiệu ứng, theo thứ tự. */
  fov(fov: number): number {
    for (const e of this.effects.items) if (e.fov) fov = e.fov(fov);
    return fov;
  }

  update(): void {
    for (const e of this.effects.items) e.update?.();
  }

  /** Liệu có thứ gì đang chiếm trọn màn hình không. */
  covered(): boolean {
    for (const e of this.effects.items) if (e.covers?.()) return true;
    return false;
  }

  /** Các bộ lọc đang bật trong khung hình này (được giữ lại để việc vẽ không cấp phát thêm bộ nhớ). */
  private readonly on: FrameFilter[] = [];

  /** Vẽ khung hình (`draw`) qua mọi bộ lọc đang bật, bộ lọc đầu tiên ở lớp ngoài cùng. */
  draw(f: Frame, draw: () => void): void {
    const on = this.on;
    on.length = 0;
    for (const e of this.effects.items) if (e.filter?.begin()) on.push(e.filter);
    draw();
    for (let i = on.length - 1; i >= 0; i--) on[i].end(f);
  }
}

// ---- Những thứ bạn có thể dùng ------------------------------------------------------------------

/** Các kiểu dữ liệu cho tương tác của văn phòng: thứ bạn dùng, gợi ý của nó, phím bấm và ghi chú bạn đang trỏ vào. */
export interface InteractionTypes {
  it: { kind: string };
  hint: unknown;
  key: string;
  note: unknown;
}

/** Một loại vật thể bạn có thể dùng: cần đứng gần bao nhiêu, thanh gợi ý hiển thị gì và các phím của nó làm gì. */
export interface InteractionDef<T extends InteractionTypes> {
  /** Khoảng cách tối đa (mét tính từ mắt bạn) để có thể dùng bằng cách nhắm vào nó. */
  readonly reach: number;
  hint(it: T['it']): T['hint'];
  /** Phím được bấm (hoặc nhấp chuột, tương đương E) vào vật thể. `note` là ghi chú issue bạn đang trỏ vào, trên bảng issue. */
  use(it: T['it'], key: T['key'], note: T['note']): void;
}

/** Hành vi của từng loại vật thể bạn có thể dùng, mỗi loại một định nghĩa. */
export class Interactions<T extends InteractionTypes> {
  private readonly defs = new Map<T['it']['kind'], InteractionDef<T>>();

  define(kind: T['it']['kind'], def: InteractionDef<T>): Off {
    if (this.defs.has(kind)) throw new Error(`Interaction ${kind} is already defined`);
    this.defs.set(kind, def);
    return () => {
      if (this.defs.get(kind) === def) this.defs.delete(kind);
    };
  }

  private def(kind: T['it']['kind']): InteractionDef<T> {
    const d = this.defs.get(kind);
    if (!d) throw new Error(`No interaction is defined for ${kind}`);
    return d;
  }

  has(kind: T['it']['kind']): boolean {
    return this.defs.has(kind);
  }

  /** Các loại đã được định nghĩa tính đến lúc này. */
  kinds(): T['it']['kind'][] {
    return [...this.defs.keys()];
  }

  /** Những loại trong `all` chưa có định nghĩa. */
  missing(all: readonly T['it']['kind'][]): T['it']['kind'][] {
    return all.filter((k) => !this.defs.has(k));
  }

  reach(kind: T['it']['kind']): number {
    return this.def(kind).reach;
  }

  hint(it: T['it']): T['hint'] {
    return this.def(it.kind).hint(it);
  }

  use(it: T['it'], key: T['key'], note: T['note']): void {
    this.def(it.kind).use(it, key, note);
  }
}

// ---- Việc cần làm khi có sự kiện xảy ra ---------------------------------------------------------

/** Những việc cần làm khi có sự kiện xảy ra (ví dụ mở cửa sổ), theo thứ tự được thêm. */
export class Hooks {
  private readonly list = new List<() => void>();

  add(fn: () => void): Off {
    return this.list.add(fn);
  }

  run(): void {
    for (const fn of this.list.items) fn();
  }
}

// ---- Những thứ khác có thể dùng -----------------------------------------------------------------

/** Một phần của văn phòng có những vật thể riêng để dùng (tranh ảnh, con chó, quả bóng): `I` là một vật thể, `O` là thứ tâm ngắm có thể chạm tới. */
export interface UsableSource<I, O> {
  /** Những thứ hiện có thể dùng từ phần này. */
  usable(): readonly I[];
  /** Thứ mà tâm ngắm có thể chạm tới dù không thuộc bản thân tòa nhà (con chó tự đi loanh quanh), nếu có. */
  pickable?(): O;
}

/**
 * Những thứ có thể dùng trên bản đồ của văn phòng ngoài các đồ vật của chính tòa nhà, từ những phần
 * xuất hiện rồi biến mất hoặc di chuyển trong đó, theo thứ tự được thêm: mỗi phần có gì để dùng, và thứ
 * tâm ngắm có thể chạm tới ngoài tòa nhà.
 */
export class Usables<I, O> {
  private readonly sources = new List<UsableSource<I, O>>();

  add(s: UsableSource<I, O>): Off {
    return this.sources.add(s);
  }

  /** Những thứ mỗi nguồn hiện có để dùng, mỗi nguồn một danh sách, theo thứ tự. */
  lists(): (readonly I[])[] {
    return this.sources.items.map((s) => s.usable());
  }

  /** Những thứ tâm ngắm có thể chạm tới ngoài tòa nhà, theo thứ tự. */
  pickables(): O[] {
    const out: O[] = [];
    for (const s of this.sources.items) if (s.pickable) out.push(s.pickable());
    return out;
  }
}
