/**
 * Vị trí hiện tại và việc đưa bạn đến đâu đó: trong buồng thang máy, đứng tại một điểm, nơi bản đồ
 * đón bạn vào, ngồi lên ngai vàng của nó; và vị trí bạn đang đứng để quay lại sau.
 */
import { ELEVATOR, ELEVATOR_CAR, FLOOR, POLE, SLAB, STOREY, WALL_HEIGHT, inElevator, inWing } from '../../shared/layout';
import { ROOF, ROOF_NAME } from '../../shared/rooftop';
import type { Arrival } from '../features/climbing/controller';
import { rememberSpot, store, type Spot } from '../state';
import type { Ctx } from './context';
import type { CoreState } from './ctx';
import { builtFloors } from './floors';
import type { Parts } from './parts';

export function installPlace(ctx: Ctx, core: CoreState, parts: Pick<Parts, 'worlds' | 'seating' | 'climbing' | 'cars'>) {
  const { player, me, net } = ctx;
  const { inOffice, plan } = parts.worlds;

  /** Trong buồng thang máy, hướng mặt ra cửa: nơi bạn đứng khi đến một tầng, hoặc xuống nhà xe (`garage`). */
  function placeInCar(at?: { x: number; z: number }, garage = false) {
    if (!inOffice()) return placeAtSpawn();
    const spot = at && inElevator(at.x, at.z) ? at : { x: ELEVATOR.x, z: (ELEVATOR_CAR.minZ + ELEVATOR_CAR.maxZ) / 2 };
    placeAt({ x: spot.x, y: garage ? player.street : 0, z: spot.z, rotY: 0 });
  }

  /** Ở dưới nhà xe (hoặc ngoài đường phố) bên dưới tầng bạn đang ở. */
  function downstairs(): boolean {
    return !core.upTop && player.pos.y < -SLAB - 1;
  }

  /**
   * Bên trong văn phòng trên tầng của bạn, kể cả khu văn phòng phía sau trong phạm vi đã xây: không phải ngoài
   * ban công, cầu thang thoát hiểm, đường phố hay sân golf đối diện, cũng không phải dưới nhà xe.
   */
  function indoors(): boolean {
    const p = player.pos;
    if (core.upTop || !inOffice() || p.y < -1 || p.y > WALL_HEIGHT) return false;
    return (p.x > FLOOR.minX && p.x < FLOOR.maxX && p.z > FLOOR.minZ && p.z < FLOOR.maxZ) || inWing(p.x, p.z, parts.worlds.officeWing());
  }

  /** Đứng trên hai chân tại `at`, xoay hướng `rotY` và nhìn thẳng về phía trước. */
  function placeAt(at: { x: number; y: number; z: number; rotY: number }) {
    if (player.seat) parts.seating.standUp();
    // Ra khỏi xe, dù bạn đang ở đâu (trước khi có xe thì chưa ai ngồi trong xe cả).
    ctx.activities.stop('driver', 'desk');
    player.pos.set(at.x, at.y, at.z);
    player.vy = 0;
    player.facing = at.rotY;
    player.camYaw = player.facing - Math.PI;
    player.lookPitch = -0.08;
  }

  /** Vị trí bạn đang đứng để quay lại sau (xem lastSpot): không có khi bạn đang chuyển tầng, hoặc đang leo giữa các tầng. */
  function spotHere(): Spot | null {
    if (!store.floor || core.trip || parts.climbing.climber.active) return null;
    // Đang ngồi thì là chỗ bạn sẽ đứng dậy; đang trong xe thì là chỗ bạn sẽ bước ra.
    const { driver } = parts.cars;
    const at = (driver.active ? driver.wayOut() : player.standingSpot()) ?? player.pos;
    const name = store.floor === ROOF ? ROOF_NAME : (store.currentFloor()?.name ?? '');
    return { floor: store.floor, name, map: plan().id, x: at.x, y: at.y, z: at.z, facing: player.facing, ...(onThrone() ? { throne: true } : {}) };
  }

  function saveSpot() {
    const s = spotHere();
    if (s) rememberSpot(s);
  }

  /**
   * Vị trí của bạn để đến đúng điểm tương ứng trên tầng `to`. Nếu đang ở dưới đường (hoặc bậc thang dẫn xuống),
   * thì sang đó cũng ở ngoài đường. Trên bản đồ riêng mỗi tầng đều là cùng một sảnh ở mặt đất, nên xuống
   * hầm ngục của tầng này cũng là xuống hầm ngục của tầng kia.
   */
  function standingAt(to: string): Arrival {
    const floors = builtFloors();
    const from = floors.findIndex((f) => f.id === store.floor);
    const there = floors.findIndex((f) => f.id === to);
    const below = inOffice() && player.pos.y < -SLAB - 0.05 && from >= 0 && there >= 0;
    return { x: player.pos.x, y: below ? player.pos.y + (from - there) * STOREY : player.pos.y, z: player.pos.z, rotY: player.facing };
  }

  /** Đến đúng chỗ có lỗ cột trượt trên tầng này: bước ra khỏi đó theo lối vào. */
  function unstick() {
    const { office } = ctx;
    if (!inOffice() || !office.stack.polesGoDown()) return;
    const p = player.pos;
    const spot = office.stack.poles().find((s) => Math.max(Math.abs(p.x - s.x), Math.abs(p.z - s.z)) <= POLE.rail + 0.35);
    if (!spot) return;
    const out = POLE.rail + 0.7;
    p.set(spot.x + Math.sin(spot.open) * out, Math.max(0, p.y), spot.z + Math.cos(spot.open) * out);
  }

  /** Nơi bạn xuất hiện trên bản đồ riêng: ngồi trên ngai vàng nếu chưa có ai, ngược lại đứng tại điểm bản đồ chỉ định. */
  function placeAtSpawn() {
    const p = plan();
    const at = p.spawn;
    placeAt({ x: at.x, y: parts.worlds.groundHere(at.x, at.z, 1.5), z: at.z, rotY: at.rotY });
    // Không phải đang trên đường sang tầng khác: ngai vàng này là của tầng hiện tại.
    if (!core.trip) sitOnThrone();
  }

  /** Ngồi lên ngai vàng của bản đồ, nếu bản đồ có và chưa ai ngồi. */
  function sitOnThrone() {
    const seat = plan().throne && parts.seating.freePlace(plan().throne!);
    if (!seat || core.upTop) return;
    if (player.seat) player.stand();
    player.sit(seat);
    me.sit(seat.hips);
    if (store.floor) net.send({ t: 'sit', seat: seat.key });
  }

  /** Đang ngồi trên ngai vàng của bản đồ. */
  function onThrone(): boolean {
    const id = plan().throne?.id;
    return !!id && player.seat?.seatId === id;
  }

  return { placeInCar, downstairs, indoors, placeAt, spotHere, saveSpot, standingAt, unstick, placeAtSpawn, sitOnThrone, onThrone };
}
