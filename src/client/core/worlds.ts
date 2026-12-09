/**
 * Bản đồ của tòa nhà khi được dựng lên (xem shared/maps và world/world.ts): văn phòng, hoặc một bản đồ
 * riêng (lâu đài). Chỉ có một bản đồ hiện trong cảnh tại một thời điểm, giống văn phòng và sân thượng; core/maps.ts
 * sẽ dựng bản đồ mà tòa nhà đang dùng.
 */
import type { MapPlan } from '../../shared/maps';
import { ROOF } from '../../shared/rooftop';
import { groundAt } from '../player';
import { store } from '../state';
import { Court } from '../world/court';
import { BUILDERS } from '../world/styles';
import { officeWorld, type World } from '../world/world';
import type { Ctx } from './context';
import { noOutline } from './outline';
import { idleAgentsIn, type IdleAgent } from './stations';

/** Thế giới của một bản đồ, kèm triều đình (trên bản đồ kiểu lâu đài) và các agent bảng đang chờ trong đó. */
export interface MapWorld {
  world: World;
  court: Court | null;
  idle: IdleAgent[];
}

/** Độ sâu tối đa có thể đứng được trên bản đồ riêng: sàn ngục tối của nó, hoặc sàn đại sảnh. */
export const streetOf = (w: World) => w.dungeon?.plan.floor ?? 0;

/** Bản đồ riêng của văn phòng và các bản đồ tự tạo, cùng bản đồ tòa nhà đang dùng. Cần tạo ctx.office (và ctx.scene) trước. */
export function createWorlds(ctx: Ctx) {
  const { office, scene } = ctx;
  const theOffice = officeWorld(office, () => office.stack.state.index > 0, () => officeWing());
  let world: World = theOffice;
  /** Liệu tòa nhà có đang ở bản đồ của văn phòng hay không, với đầy đủ mọi thứ trong đó (thang máy, ban công, phòng chờ…). */
  const inOffice = () => world === theOffice;
  /** Vị trí của mọi thứ trên bản đồ tòa nhà: các chỗ ngồi theo id, và những nơi có thể ngồi. */
  const plan = (): MapPlan => world.plan;
  /** Trên bản đồ kiểu lâu đài: các nhân viên của nó đi lại giữa chỗ ngồi và hàng chờ trước ngai vàng. */
  let court: Court | null = null;
  /** Các agent đang chờ trong thế giới bạn đang đứng. */
  let idleAgents = idleAgentsIn(world);
  /** Các agent bảng đang chờ tại các quầy của văn phòng (những agent được tạo ngay từ đầu). */
  const officeIdle = idleAgents;
  /** Các thế giới được dựng cho các bản đồ riêng, theo map id, kèm kế hoạch dùng để dựng từng thế giới (bản đồ tùy chỉnh có thể thay đổi). */
  const built = new Map<string, { plan: MapPlan; world: World; court: Court; idle: IdleAgent[] }>();

  /** Thế giới dành cho `p`: văn phòng, hoặc thế giới do trình dựng theo phong cách của nó tạo ra trong lần đầu cần dùng. */
  function worldFor(p: MapPlan): MapWorld {
    if (p.style === 'office') return { world: theOffice, court: null, idle: officeIdle };
    let b = built.get(p.id);
    // Một bản đồ riêng đã được chỉnh sửa sau đó: cần dựng lại.
    if (b && b.plan !== p) {
      scene.remove(b.world.group);
      b.world.dispose?.();
      for (const a of b.idle) a.model.dispose();
      built.delete(p.id);
      b = undefined;
    }
    if (!b) {
      const w = BUILDERS[p.style](p);
      w.group.visible = false;
      scene.add(w.group);
      noOutline(w.group);
      const ground = (x: number, z: number, y: number) => Math.max(groundAt(w.colliders, x, z, y), w.dungeon?.plan.floor ?? 0);
      b = { plan: p, world: w, court: new Court(w.group, p, w.nav, ground, (x, y, z) => ctx.sound.stepAt(x, z, y)), idle: idleAgentsIn(w) };
      built.set(p.id, b);
    }
    return b;
  }

  /**
   * Số hàng mà khu hậu cần của văn phòng được mở rộng tại nơi bạn đang đứng: kế hoạch của tầng trong văn phòng,
   * bằng không trên sân thượng hoặc trên bản đồ riêng (đại sảnh có hình dạng riêng).
   */
  function officeWing(): number {
    return inOffice() && store.floor !== ROOF ? store.floorPlan.wing : 0;
  }

  /** Mặt trên của thứ đang ở dưới chân tại (x, z) cho bàn chân ở độ cao `y`, trong thế giới hiện tại: mặt sàn, bậc thềm, mặt đường. */
  const groundHere = (x: number, z: number, y: number) => Math.max(groundAt(world.colliders, x, z, y), ctx.player.street);

  return {
    /** Thế giới mà bản đồ của tòa nhà đang được dựng theo. */
    world: () => world,
    court: () => court,
    /** Các agent bảng đang chờ cạnh bảng của chúng trong thế giới bạn đang đứng. */
    idleAgents: () => idleAgents,
    inOffice,
    plan,
    officeWing,
    groundHere,
    worldFor,
    /** Tòa nhà giờ đang dùng bản đồ của `next` (xem applyMap trong core/maps.ts, nơi dỡ bỏ bản đồ cũ). */
    enter(next: MapWorld) {
      world = next.world;
      court = next.court;
      idleAgents = next.idle;
    },
  };
}
