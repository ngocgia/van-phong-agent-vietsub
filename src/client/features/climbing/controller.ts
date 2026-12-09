import * as THREE from 'three';
import { LADDER, POLE, STOREY, WALL_HEIGHT, type PoleSpot } from '../../../shared/layout';
import type { PlayerController } from '../../player';

// Di chuyển giữa các tầng mà không dùng thang máy: leo lên xuống thang cạnh tường phía tây, và trượt xuống
// cột cứu hỏa. Cả hai đều giữ quyền điều khiển bạn (PlayerController.rig) cho tới khi bạn rời khỏi chúng.

/** Lên tầng phía trên (+1) hoặc xuống tầng phía dưới (-1). */
export type Way = 1 | -1;
/** Thứ bạn đang bám vào. */
export type Grip = 'ladder' | 'pole';

/** Tốc độ leo lên và xuống thang, tính bằng mét trên giây. */
const CLIMB = 1.9;
/** Leo lên tới mức này đầu bạn đã chui qua cửa sập: chuyển lên tầng trên. */
const LADDER_TOP = WALL_HEIGHT - 1.15;
/** Leo xuống tới mức này bạn đã xuyên qua sàn (tầm mắt ngay dưới sàn): chuyển xuống tầng dưới. */
const LADDER_BOTTOM = -1.5;
/** Vị trí bạn đứng sau khi bước khỏi thang: trên sàn ngay trước cửa sập của thang. */
const OFF_X = LADDER.hatch.maxX + 0.4;
/** Thời gian bước khỏi thang, tính bằng giây. */
const STEP_OFF = 0.45;
/** Trượt xuống lỗ cột tới mức này, tầm mắt đi xuống dưới sàn: chuyển sang tầng dưới. */
const POLE_BOTTOM = -1.5;
/** Trượt xuống: trọng lực trừ đi lực ghì của đôi tay. */
const SLIDE_G = 12;
const SLIDE_MAX = 6.5;
/** Tốc độ khi bạn chui ra từ trần xuống tầng dưới: khoảng tối ở giữa làm giảm bớt một phần tốc độ. */
const SLIDE_IN = 3.5;
/** Xoay một vòng quanh cột không dẫn đi đâu cả (ở tầng dưới cùng). */
const TWIRL = 1.15;
/** Đu người rời khỏi cột lên một tầng mà cột vẫn xuyên tiếp xuống dưới: mất bao lâu và bạn đáp cách cột bao xa (ra ngoài lan can). */
const SWING_OFF = 0.55;
const OFF_POLE = POLE.rail + 0.4;

/** Vị trí bạn tới trên tầng kia: cùng tọa độ trong văn phòng, ở phía bên kia trần nhà. */
export interface Arrival {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface ClimbHooks {
  /** Tên của tầng theo hướng đó, nếu có. */
  floorThere(way: Way): string | undefined;
  /** Đi tới tầng đó, đáp tại `at`; sau đó sẽ gọi `arrived` hoặc `abort`. */
  travel(way: Way, how: Grip, at: Arrival): void;
  /** Âm thanh phát ra: bậc thang dưới tay, tiếng gió trượt xuống, cú đáp (kèm tốc độ), chạm đỉnh thang. */
  sound(kind: 'grab' | 'rung' | 'slide' | 'land' | 'bonk' | 'twirl', speed?: number): void;
  /** Bạn đã rời khỏi thang hoặc cột, đứng trở lại trên mặt sàn. */
  done(how: Grip, landed: boolean): void;
}

type State =
  | {
      kind: 'ladder';
      /** Tự động leo tiếp nốt quãng đường sau khi đổi tầng: lên (1) hoặc xuống (-1) tới mặt sàn. */
      auto: 0 | Way;
      /** Đang chờ tầng sắp tới tải xong (màn hình tối tạm). */
      waiting: boolean;
      /** Bậc thang gần nhất tay bạn chạm vào, để phát tiếng leng keng. */
      rung: number;
      /** Bước xuống thang: số giây đã trôi, điểm xuất phát, và hướng mặt cuối cùng. */
      off: { t: number; x: number; y: number; yaw: number; toYaw: number; facing: number } | null;
      bonked: boolean;
    }
  | {
      kind: 'pole';
      spot: PoleSpot;
      stage: 'hop' | 'slide' | 'wait' | 'twirl' | 'off';
      /** Góc vị trí quanh cột (0 = phía +z của cột) và tốc độ trượt xuống. */
      angle: number;
      v: number;
      t: number;
      from: { x: number; y: number; z: number };
      /** Đã xuyên qua trần xuống tầng dưới: điểm dừng tiếp theo là tấm đệm, hoặc rời khỏi cột ngay cạnh lỗ cột. */
      through: boolean;
      /** Đu người rời cột: góc quanh cột lúc bắt đầu. */
      offFrom?: number;
    };

export class Climber {
  private state: State | null = null;
  /** Mức độ nhanh khi trượt, từ 0–1, dùng cho các vệt tốc độ và mở rộng góc nhìn. */
  rush = 0;

  constructor(
    private player: PlayerController,
    private hooks: ClimbHooks,
  ) {}

  get active(): boolean {
    return !!this.state;
  }

  get grip(): Grip | null {
    return this.state?.kind ?? null;
  }

  /** Trạng thái trên thang và vị trí: độ cao hiện tại, hướng có thể đi, và liệu bạn có đang chuyển giữa các tầng không. */
  get ladder(): { y: number; waiting: boolean; auto: boolean } | null {
    const s = this.state;
    return s?.kind === 'ladder' ? { y: this.player.pos.y, waiting: s.waiting, auto: s.auto !== 0 || !!s.off } : null;
  }

  /** Đang trượt (hoặc xoay vòng) trên cột. */
  get sliding(): 'slide' | 'twirl' | null {
    const s = this.state;
    return s?.kind === 'pole' ? (s.stage === 'twirl' ? 'twirl' : 'slide') : null;
  }

  /** Bám lấy thang, từ mặt sàn phía trước hoặc từ bất kỳ độ cao nào bạn đang ở. */
  grabLadder() {
    if (this.state) return;
    const p = this.player;
    p.pos.y = THREE.MathUtils.clamp(p.pos.y, 0, LADDER_TOP);
    this.state = { kind: 'ladder', auto: 0, waiting: false, rung: Math.round(p.pos.y / 0.3), off: null, bonked: false };
    p.facing = -Math.PI / 2;
    if (p.view === 'first') {
      // Quay mặt vào các bậc thang, ngước nhìn lên trên.
      p.camYaw = Math.PI / 2;
      p.lookPitch = 0.45;
    }
    p.moving = false;
    p.rig = (dt) => this.ladderStep(dt);
    this.hooks.sound('grab');
  }

  /** Bám vào cột và trượt xuống, xuyên qua lỗ cột tới tầng dưới. */
  slide(spot: PoleSpot) {
    if (this.state) return;
    const p = this.player;
    const angle = Math.atan2(p.pos.x - spot.x, p.pos.z - spot.z);
    this.state = { kind: 'pole', spot, stage: 'hop', angle, v: 0, t: 0, from: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, through: false };
    p.moving = false;
    p.rig = (dt) => this.poleStep(dt);
    this.hooks.sound('grab');
  }

  /** Xoay một vòng quanh cột không dẫn đi đâu từ đây (cột ở tầng dưới cùng). */
  twirl(spot: PoleSpot) {
    if (this.state) return;
    const p = this.player;
    const angle = Math.atan2(p.pos.x - spot.x, p.pos.z - spot.z);
    this.state = { kind: 'pole', spot, stage: 'twirl', angle, v: 0, t: 0, from: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, through: false };
    p.rig = (dt) => this.poleStep(dt);
    this.hooks.sound('twirl');
  }

  /** Nhấn E khi đang trên thang: bước xuống nếu ở sát sàn, hoặc buông tay thả rơi từ độ cao hiện tại. */
  letGo() {
    const s = this.state;
    if (s?.kind !== 'ladder' || s.waiting || s.auto || s.off) return;
    const p = this.player;
    if (p.pos.y < -0.05) return; // đã tụt xuống cửa sập: không có gì để đáp ngoài tầng tiếp theo
    if (p.pos.y < 0.4) {
      this.stepOff(s);
      return;
    }
    // Thả rơi khỏi thang: tách ra khỏi tường một chút rồi rơi xuống.
    p.pos.x = LADDER.x + 0.3;
    this.release('ladder', false);
  }

  /** Đã sang tầng cần tới: tiếp tục nốt quãng đường còn lại. */
  arrived() {
    const s = this.state;
    if (!s) return;
    const p = this.player;
    if (s.kind === 'ladder' && s.waiting) {
      // Đầu bạn vừa ở trong cửa sập phía trên (hoặc chân ở cửa sập bên dưới): giờ chuyển sang hệ tọa độ của tầng này.
      const way: Way = p.pos.y > 1 ? 1 : -1;
      p.pos.y += way > 0 ? -STOREY : STOREY;
      s.waiting = false;
      s.auto = way;
      s.rung = Math.round(p.pos.y / 0.3);
    } else if (s.kind === 'pole' && s.stage === 'wait') {
      p.pos.y += STOREY;
      s.stage = 'slide';
      s.through = true;
      s.v = Math.min(s.v, SLIDE_IN);
    }
  }

  /** Tầng kia không tới được: quay lại mặt sàn tầng này, rời khỏi thang hoặc cột đang bám. */
  abort() {
    const s = this.state;
    if (!s) return;
    const p = this.player;
    if (s.kind === 'ladder') p.pos.set(OFF_X, 0, LADDER.z);
    else p.pos.set(s.from.x, 0, s.from.z);
    this.release(s.kind, false);
  }

  private release(how: Grip, landed: boolean) {
    this.state = null;
    this.rush = 0;
    const p = this.player;
    p.rig = null;
    p.moving = false;
    p.vy = 0;
    this.hooks.done(how, landed);
  }

  private stepOff(s: Extract<State, { kind: 'ladder' }>) {
    const p = this.player;
    // Lùi khỏi thang và xoay người hướng ra phòng.
    const toYaw = -Math.PI / 2;
    let yaw = p.camYaw;
    yaw = toYaw + Math.atan2(Math.sin(yaw - toYaw), Math.cos(yaw - toYaw));
    s.off = { t: 0, x: p.pos.x, y: p.pos.y, yaw, toYaw, facing: Math.PI / 2 };
    s.auto = 0;
  }

  private ladderStep(dt: number) {
    const s = this.state;
    if (s?.kind !== 'ladder') return;
    const p = this.player;
    if (s.off) {
      s.off.t += dt;
      const k = Math.min(1, s.off.t / STEP_OFF);
      const e = k * k * (3 - 2 * k);
      p.pos.x = THREE.MathUtils.lerp(s.off.x, OFF_X, e);
      p.pos.y = THREE.MathUtils.lerp(s.off.y, 0, e) + Math.sin(Math.PI * k) * 0.12;
      p.pos.z += (LADDER.z - p.pos.z) * Math.min(1, dt * 12);
      p.facing = THREE.MathUtils.lerp(-Math.PI / 2, s.off.facing, e);
      if (p.view === 'first') {
        p.camYaw = THREE.MathUtils.lerp(s.off.yaw, s.off.toYaw, e);
        p.lookPitch += (-0.08 - p.lookPitch) * Math.min(1, dt * 8);
      }
      p.moving = k < 1;
      if (k >= 1) {
        p.pos.y = 0;
        this.release('ladder', true);
      }
      return;
    }
    // Áp sát vào các bậc thang, mặt hướng vào tường.
    p.pos.x += (LADDER.x - p.pos.x) * Math.min(1, dt * 12);
    p.pos.z += (LADDER.z - p.pos.z) * Math.min(1, dt * 12);
    p.facing = -Math.PI / 2;
    if (!s.auto && !s.waiting && p.pos.y >= 0 && p.holding('Space')) {
      // Nhảy bật ra khỏi thang, lùi cách tường.
      p.pos.x = LADDER.x + 0.3;
      this.release('ladder', false);
      p.vy = 3.5;
      return;
    }
    let dir = 0;
    if (s.waiting) dir = 0;
    else if (s.auto) dir = s.auto;
    else dir = (p.holding('KeyW', 'ArrowUp') ? 1 : 0) - (p.holding('KeyS', 'ArrowDown') ? 1 : 0);
    const up = this.hooks.floorThere(1);
    const down = this.hooks.floorThere(-1);
    let y = p.pos.y + dir * CLIMB * dt;
    // Chạm mặt sàn: bước khỏi thang, trừ khi bạn đang trên đường leo xuống xuyên qua sàn.
    if (dir < 0 && y <= 0 && p.pos.y >= 0 && (s.auto === -1 || !down)) {
      p.pos.y = 0;
      this.stepOff(s);
      return;
    }
    // Leo lên khỏi cửa sập sang tầng mới: bước ra mặt sàn.
    if (dir > 0 && s.auto === 1 && y >= 0) {
      p.pos.y = 0;
      this.stepOff(s);
      return;
    }
    if (dir > 0 && y > LADDER_TOP) {
      y = LADDER_TOP;
      if (!up) {
        if (!s.bonked) this.hooks.sound('bonk');
        s.bonked = true;
      } else this.go(s, 1, y);
    } else if (dir < 0) s.bonked = false;
    if (dir < 0 && y < LADDER_BOTTOM) {
      y = LADDER_BOTTOM;
      this.go(s, -1, y);
    }
    p.pos.y = y;
    p.moving = dir !== 0 && !s.waiting;
    p.walkPhase += Math.abs(dir) * dt * 7;
    const rung = Math.round(y / 0.3);
    if (rung !== s.rung) {
      s.rung = rung;
      this.hooks.sound('rung');
    }
  }

  private go(s: Extract<State, { kind: 'ladder' }>, way: Way, y: number) {
    if (s.waiting) return;
    s.waiting = true;
    const p = this.player;
    this.hooks.travel(way, 'ladder', { x: p.pos.x, y: y + (way > 0 ? -STOREY : STOREY), z: p.pos.z, rotY: p.facing });
  }

  private poleStep(dt: number) {
    const s = this.state;
    if (s?.kind !== 'pole') return;
    const p = this.player;
    const { spot } = s;
    s.t += dt;
    const place = (r: number) => {
      p.pos.x = spot.x + Math.sin(s.angle) * r;
      p.pos.z = spot.z + Math.cos(s.angle) * r;
    };
    if (s.stage === 'twirl') {
      const k = Math.min(1, s.t / TWIRL);
      s.angle += dt * ((Math.PI * 2) / TWIRL) * Math.sin(Math.PI * k) * 1.57;
      const r = THREE.MathUtils.lerp(Math.hypot(s.from.x - spot.x, s.from.z - spot.z), POLE.grip + 0.1, Math.sin(Math.PI * k));
      place(Math.max(r, POLE.grip));
      p.pos.y = s.from.y + Math.sin(Math.PI * k) * 0.5;
      this.face(s.angle, dt, 0.1);
      p.moving = false;
      if (k >= 1) {
        p.pos.y = s.from.y;
        this.release('pole', false);
      }
      return;
    }
    if (s.stage === 'hop') {
      // Nhảy bám vào cột: áp sát vào cột và nhấc người lên một chút.
      const k = Math.min(1, s.t / 0.28);
      const r0 = Math.hypot(s.from.x - spot.x, s.from.z - spot.z);
      place(THREE.MathUtils.lerp(r0, POLE.grip, k));
      p.pos.y = s.from.y + Math.sin(Math.PI * k * 0.5) * 0.35;
      this.face(s.angle, dt, 0);
      if (k >= 1) {
        s.stage = 'slide';
        this.hooks.sound('slide');
      }
      return;
    }
    if (s.stage === 'wait') {
      // Đang ở khoảng tối dưới sàn, vẫn bám cột trong lúc tầng dưới đang tải.
      this.face(s.angle, dt, -0.4);
      return;
    }
    if (s.stage === 'off') {
      // Xoay tới khe hở của lan can, rồi nhảy nhẹ qua đó đáp xuống sàn.
      const k = Math.min(1, s.t / SWING_OFF);
      const ease = (x: number) => x * x * (3 - 2 * x);
      const turn = ease(Math.min(1, k / 0.6));
      const out = ease(Math.max(0, (k - 0.4) / 0.6));
      const a0 = s.offFrom ?? s.angle;
      s.angle = a0 + Math.atan2(Math.sin(spot.open - a0), Math.cos(spot.open - a0)) * turn;
      place(THREE.MathUtils.lerp(POLE.grip, OFF_POLE, out));
      p.pos.y = Math.sin(Math.PI * k) * 0.25;
      // Chuyển từ hướng nhìn vòng quanh cột sang nhìn thẳng ra ngoài, rời xa cột.
      const along = s.angle + Math.PI / 2;
      p.facing = along + Math.atan2(Math.sin(spot.open - along), Math.cos(spot.open - along)) * out;
      if (p.view === 'first') {
        const yaw = p.facing - Math.PI;
        p.camYaw += Math.atan2(Math.sin(yaw - p.camYaw), Math.cos(yaw - p.camYaw)) * Math.min(1, dt * 10);
        p.lookPitch += (-0.08 - p.lookPitch) * Math.min(1, dt * 8);
      }
      p.moving = out > 0 && k < 1;
      this.rush = Math.max(0, this.rush - dt * 4);
      if (k >= 1) {
        p.pos.y = 0;
        this.hooks.sound('land', s.v);
        this.release('pole', true);
      }
      return;
    }
    // Trượt thẳng xuống, ngày càng nhanh và xoay quanh cột; siết tay giảm tốc khi gần chạm đáy.
    const braking = s.through && p.pos.y < 1;
    if (braking) s.v = Math.max(2, s.v - 26 * dt);
    else s.v = Math.min(SLIDE_MAX, s.v + SLIDE_G * dt);
    s.angle += dt * (1.6 + s.v * 0.55);
    place(POLE.grip);
    p.pos.y -= s.v * dt;
    this.rush = Math.min(1, s.v / SLIDE_MAX);
    this.face(s.angle, dt, braking ? -0.12 : -0.4);
    p.moving = false;
    p.walkPhase += dt * 4;
    if (p.pos.y <= POLE_BOTTOM && !s.through) {
      p.pos.y = POLE_BOTTOM;
      s.stage = 'wait';
      this.hooks.travel(-1, 'pole', { x: p.pos.x, y: POLE_BOTTOM + STOREY, z: p.pos.z, rotY: p.facing });
      return;
    }
    if (p.pos.y <= 0 && s.through) {
      p.pos.y = 0;
      if (this.hooks.floorThere(-1)) {
        // Ở đây không có đệm: cột tiếp tục xuyên qua lỗ trên tầng này. Rời khỏi cột ngay cạnh miệng lỗ.
        s.stage = 'off';
        s.t = 0;
        s.offFrom = s.angle;
        return;
      }
      const speed = s.v;
      // Chùng gối khi tiếp đất.
      p.stepOffset = -0.35;
      this.hooks.sound('land', speed);
      this.release('pole', true);
    }
  }

  /**
   * Xoay quanh cột: bạn quay mặt theo hướng di chuyển, cột nằm bên trái. Ở góc nhìn thứ nhất,
   * bạn liếc nhẹ về phía cột (để thấy cột và tay đang bám) đồng thời hơi cúi xuống.
   */
  private face(angle: number, dt: number, pitch: number) {
    const p = this.player;
    const facing = angle + Math.PI / 2;
    p.facing = facing;
    if (p.view !== 'first') return;
    const yaw = facing + 1.25 - Math.PI;
    const d = Math.atan2(Math.sin(yaw - p.camYaw), Math.cos(yaw - p.camYaw));
    p.camYaw += d * Math.min(1, dt * 10);
    p.lookPitch += (pitch - p.lookPitch) * Math.min(1, dt * 6);
  }
}

/**
 * Kiểm tra xem người ở vị trí `p` có đang bám thang hay cột không (dùng cho người khác dựa theo tọa độ
 * của họ): nhấc khỏi mặt sàn, đúng ngay vị trí tay sẽ bám.
 */
export function gripOf(p: { x: number; y: number; z: number }, poles: readonly PoleSpot[], ground: number): Grip | null {
  if (Math.abs(p.y - ground) < 0.05) return null;
  if (Math.abs(p.x - LADDER.x) < 0.12 && Math.abs(p.z - LADDER.z) < 0.15) return 'ladder';
  for (const s of poles) if (Math.abs(Math.hypot(p.x - s.x, p.z - s.z) - POLE.grip) < 0.12) return 'pole';
  return null;
}
