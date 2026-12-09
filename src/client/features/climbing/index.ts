/**
 * Thang và các cột trượt cứu hỏa giữa các tầng: leo lên xuống thang qua cửa sập, trượt xuống cột
 * (xoay một vòng quanh cột ở tầng dưới cùng), và hiệu ứng lên góc nhìn của bạn dọc đường.
 */
import * as THREE from 'three';
import { LADDER, POLE, POLES, WALL_HEIGHT } from '../../../shared/layout';
import type { FloorInfo } from '../../../shared/protocol';
import { Climber, type Arrival, type Grip, type Way } from './controller';
import type { Ctx } from '../../core/context';
import { builtFloors } from '../../core/floors';
import { aside, hintTitle, key, onE } from '../../core/hint';
import { DESK_KEYS } from '../../interaction';
import { store } from '../../state';
import { $, h, toast } from '../../ui/dom';

// Các loại đối tượng có thể tương tác do mô-đun này định nghĩa (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    ladder: true;
    pole: true;
  }
}

export interface ClimbingDeps {
  /** Xuyên qua trần khi leo lên thang, hoặc xuyên qua sàn khi leo xuống (xem travel trong core/travel.ts). */
  travel(floorId: string, how: Grip, at: Arrival): void;
  /** Đứng dậy khỏi chỗ bạn đang ngồi (xem features/seating). */
  standUp(): void;
  /** Dừng việc đang đi bộ tới chỗ ai đó, nếu có. */
  stopWalking(): void;
}

export function installClimbing(ctx: Ctx, deps: ClimbingDeps) {
  const { office } = ctx;
  /** Tầng ngay trên (1) hoặc ngay dưới (-1) tầng hiện tại, nếu có. */
  function floorThere(way: Way): FloorInfo | undefined {
    const floors = builtFloors();
    const i = floors.findIndex((f) => f.id === store.floor);
    return i < 0 ? undefined : floors[i + way];
  }
  const climber = new Climber(ctx.player, {
    floorThere: (way) => floorThere(way)?.name,
    travel: (way, how, at) => {
      const f = floorThere(way);
      if (f) deps.travel(f.id, how, at);
      else climber.abort();
    },
    sound: (kind, speed = 0) => {
      const sound = ctx.sound;
      if (kind === 'grab') sound.rung(true);
      else if (kind === 'rung') sound.rung();
      else if (kind === 'slide') sound.slide();
      else if (kind === 'twirl') sound.twirl();
      else if (kind === 'bonk') {
        sound.bonk();
        toast(`🔝 ${store.currentFloor()?.name ?? 'Đây'} là tầng cao nhất — cửa sập không nhúc nhích`);
      } else if (kind === 'land') {
        sound.poleLanding(speed);
        landed(speed);
      }
    },
    done: () => ctx.hint.invalidate(),
  });
  ctx.activities.add({
    id: 'climber',
    active: () => climber.active,
    // Rời khỏi thang hoặc cột với mọi hành động trừ việc đi tới chỗ ai đó (việc đó sẽ đợi đến khi bạn xuống hẳn, xem walkTick).
    stop: (why) => {
      if (why !== 'walk') climber.abort();
    },
    // Khi ở trên thang, E giúp bạn xuống (và không tương tác được gì khác); W, S và Space để leo.
    key: (e) => {
      if (e.code !== 'KeyE' && e.code !== 'KeyF' && !(e.code in DESK_KEYS)) return false;
      if (e.code === 'KeyE') climber.letGo();
      return true;
    },
    hint: (el) => renderClimbHint(el),
  });
  /** Trượt xuống cột đáp lên đệm: góc nhìn rung nhẹ, bụi bay lên, và hiện thông báo tầng bạn vừa tới. */
  function landed(speed: number) {
    ctx.shake(Math.min(1, speed / 7), true);
    const at = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const player = ctx.player;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      at.set(player.pos.x + Math.sin(a) * 0.3, player.pos.y + 0.08, player.pos.z + Math.cos(a) * 0.3);
      ctx.smoke.exhale(at, dir.set(Math.sin(a), 0.15, Math.cos(a)).normalize());
    }
    const f = store.currentFloor();
    toast(`🚒 Vù! Đã xuống ${f?.name ?? 'tầng dưới'}`);
  }
  office.stack.onHatch = (where, open) => ctx.sound.hatch({ x: LADDER.x + 0.3, y: where === 'floor' ? 0 : WALL_HEIGHT, z: LADDER.z }, open);
  // Các vệt tốc độ quanh viền màn hình khi trượt xuống cột.
  const whoosh = h('div', { id: 'whoosh' });
  $('app').append(whoosh);

  /** Nhấn E ở thang: bám lên thang, mặt hướng vào tường. */
  function grabLadder() {
    if (ctx.trip() || climber.active) return;
    if (!floorThere(1) && !floorThere(-1)) return toast('Chưa có tầng nào khác — hãy thêm dự án trong thang máy', 'warn');
    if (ctx.player.seat) deps.standUp();
    ctx.activities.stopAll('start');
    deps.stopWalking();
    climber.grabLadder();
  }

  /** Nhấn E ở cột cứu hỏa: trượt xuống nếu có tầng bên dưới; nếu không (ở tầng dưới cùng) thì xoay một vòng quanh cột. */
  function usePole(i: number) {
    const spot = POLES[i];
    if (ctx.trip() || climber.active || !spot) return;
    if (ctx.player.seat) deps.standUp();
    ctx.activities.stopAll('start');
    deps.stopWalking();
    if (office.stack.polesGoDown()) climber.slide(spot);
    else climber.twirl(spot);
  }
  // Chạy trước khi xe cộ xử lý va chạm (xem tick 'moved' của chúng): xe chỉ húc bạn ngoài phố, không bao giờ ở lỗ cột trên tầng.
  ctx.ticks.add('moved', () => {
    const player = ctx.player;
    // Bước vào lỗ cột trượt: bạn bám lấy cột trên đường trượt xuống.
    const hole = ctx.inOffice() && office.stack.polesGoDown() ? office.stack.poles().find((s) => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) < POLE.hole - 0.15) : undefined;
    if (hole && !climber.active && !ctx.trip() && !player.seat && player.enabled && player.pos.y > -1.35 && player.pos.y < 0.6) climber.slide(hole);
  });

  ctx.interactions.define('ladder', {
    reach: 3,
    hint: () => {
      const up = floorThere(1)?.name;
      const down = floorThere(-1)?.name;
      const where = [up && `⬆ ${up}`, down && `⬇ ${down}`].filter(Boolean).join(' · ');
      return { k: where, parts: [hintTitle('🪜 Thang'), aside(where || 'chưa có tầng nào khác'), key('E', 'Leo lên')] };
    },
    use: onE(() => grabLadder()),
  });
  ctx.interactions.define('pole', {
    reach: 4,
    hint: () => {
      if (office.stack.polesGoDown()) {
        const down = floorThere(-1)?.name ?? 'tầng dưới';
        return { k: `down|${down}`, parts: [hintTitle('🚒 Cột cứu hỏa'), aside(`xuống ${down}`), key('E', 'Trượt xuống!')] };
      }
      const up = floorThere(1)?.name ?? 'tầng trên';
      return { k: `landing|${up}`, parts: [hintTitle('🚒 Cột cứu hỏa'), aside(`từ ${up} xuống`), key('E', 'Xoay vòng')] };
    },
    use: onE((it) => {
      if (it.pole !== undefined) usePole(it.pole);
    }),
  });

  /** Khi ở trên thang: cho biết có thể đi hướng nào và cách xuống. Khi trượt cột: chỉ việc bám chặt. */
  function renderClimbHint(el: HTMLElement) {
    const title = (text: string) => h('span.title', {}, text);
    const l = climber.ladder;
    let k: string;
    let parts: (HTMLElement | string)[];
    if (l) {
      const up = floorThere(1)?.name;
      const down = floorThere(-1)?.name;
      const atFloor = l.y < 0.4 && l.y > -0.05;
      const busy = l.waiting || l.auto;
      k = `ladder|${up}|${down}|${atFloor}|${busy}`;
      parts = busy
        ? [title('🪜 Đang leo…')]
        : [title('🪜 Đang trên thang'), up ? key('W', `Lên ${up}`) : aside('tầng cao nhất'), key('S', down ? `Xuống ${down}` : atFloor ? 'Bước xuống' : 'Xuống'), key('E', atFloor ? 'Bước xuống' : 'Buông tay')];
    } else {
      const how = climber.sliding;
      k = `pole|${how}`;
      parts = [title(how === 'twirl' ? '🚒 Vù!' : '🚒 Vùuuuuu!')];
    }
    ctx.hint.draw(el, k, () => parts);
  }

  /** Tốc độ trượt xuống cột, từ 0 đến 1: bằng 0 khi hệ thống bật giảm chuyển động. */
  const rush = () => (ctx.reduceMotion.matches ? 0 : climber.rush);
  ctx.view.add({
    // Khi ở trên thang hoặc cột, nhân vật được vẽ đang bám vào đó (và các cửa sập sẽ mở ra cho bạn).
    grip: () => climber.grip,
    // Khi trượt xuống cột: góc nhìn mở rộng và các viền màn hình có vệt tốc độ lướt qua.
    fov: (fov) => fov + rush() * 16,
    update: () => {
      const r = rush();
      whoosh.style.opacity = r > 0.02 ? String(r * 0.85) : '0';
    },
  });

  return { climber };
}
