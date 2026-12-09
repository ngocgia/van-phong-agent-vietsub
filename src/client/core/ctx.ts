/**
 * Dựng context mà mọi phần của văn phòng gắn vào (xem context.ts), và trạng thái riêng của văn phòng
 * mà nó cung cấp: vị trí của bạn, thứ bạn đang cầm, thanh gợi ý, độ rung của góc nhìn.
 */
import type * as THREE from 'three';
import type { CarriedIssue } from '../../shared/protocol';
import type { Grip } from '../features/climbing/controller';
import { store } from '../state';
import type { Interactable } from '../world/types';
import type { Ctx, OfficeInteraction, StopWhy, Trip } from './context';
import type { Parts } from './parts';
import { Activities, Hooks, Interactions, Keys, Messages, Ticks, Usables, View } from './registry';

/** Những hoạt động bạn có thể đang làm dở, theo thứ tự nhận phím, chiếm thanh gợi ý và dừng lại (xem Activities). */
const ACTIVITY_ORDER = ['hanger', 'climber', 'golf', 'thrower', 'driver'];

/** Trạng thái riêng của văn phòng: thông tin ctx cung cấp về vị trí và thứ bạn cầm, cùng dữ liệu các phần tự giữ giữa các khung hình. */
export interface CoreState {
  /** Thứ thanh gợi ý vẽ lần cuối (xem renderHint trong core/hintbar.ts): khác giá trị này sẽ khiến thanh vẽ lại. */
  hintKey: string;
  /** Độ rung mạnh của góc nhìn (tiếp đất từ cột trượt, xóc trong xe, giật mình), giảm dần về 0. */
  thud: number;
  /** Thẻ issue trên tay bạn, lấy từ bảng issue của tầng này (xem features/carrying), hoặc null. */
  carrying: CarriedIssue | null;
  /** Vị trí hiện tại của bạn: trên sân thượng (true), hoặc ở một tầng trong văn phòng. */
  upTop: boolean;
  /** Chuyến đi sang tầng khác đang diễn ra (xem Trip, và core/travel.ts). */
  trip: Trip | null;
}

/**
 * Context và trạng thái riêng của văn phòng đằng sau nó. Được dựng trước các thành phần nó cung cấp, vốn đã
 * nằm trong `parts` trước khi bất kỳ thứ gì yêu cầu tới (xem main.ts).
 */
export function createCtx(parts: Parts): { ctx: Ctx; core: CoreState } {
  const core: CoreState = { hintKey: '', thud: 0, carrying: null, upTop: false, trip: null };
  const ctx: Ctx = {
    get scene() {
      return parts.stage.scene;
    },
    get camera() {
      return parts.stage.camera;
    },
    get renderer() {
      return parts.stage.renderer;
    },
    get canvas() {
      return parts.stage.canvas;
    },
    get office() {
      return parts.stage.office;
    },
    get sky() {
      return parts.stage.sky;
    },
    get player() {
      return parts.player;
    },
    get me() {
      return parts.me;
    },
    get hands() {
      return parts.hands;
    },
    get net() {
      return parts.net;
    },
    get voice() {
      return parts.voice;
    },
    get sound() {
      return parts.sound;
    },
    get settings() {
      return parts.settings;
    },
    get confetti() {
      return parts.confetti;
    },
    get smoke() {
      return parts.smoke;
    },
    get reduceMotion() {
      return parts.reduceMotion;
    },
    get hud() {
      return parts.hud.hud;
    },
    world: () => parts.worlds.world(),
    plan: () => parts.worlds.plan(),
    inOffice: () => parts.worlds.inOffice(),
    upTop: () => core.upTop,
    trip: () => core.trip,
    carrying: () => core.carrying,
    holdingBall: () => parts.hoops.holding(),
    hint: {
      // Không dùng '': giá trị đó mang nghĩa "không hiện gợi ý", khiến gợi ý đang mở (như gợi ý golf) bị giữ nguyên.
      invalidate: () => void (core.hintKey = 'stale'),
      draw: (el, k, drawn) => {
        if (k === core.hintKey) return;
        core.hintKey = k;
        el.replaceChildren(...drawn());
        el.classList.remove('hidden');
      },
    },
    shake: (amount, replace = false) => {
      if (!parts.reduceMotion.matches) core.thud = replace ? amount : Math.max(core.thud, amount);
    },
    messages: new Messages((m) => store.apply(m)),
    keys: new Keys<KeyboardEvent>(),
    ticks: new Ticks(),
    activities: new Activities<StopWhy, KeyboardEvent, HTMLElement>(ACTIVITY_ORDER),
    interactions: new Interactions<OfficeInteraction>(),
    view: new View<Grip>(),
    usables: new Usables<Interactable, THREE.Object3D>(),
    windowOpened: new Hooks(),
  };
  return { ctx, core };
}
