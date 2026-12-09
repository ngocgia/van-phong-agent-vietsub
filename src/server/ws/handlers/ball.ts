// Quả bóng rổ cạnh rổ bóng trên mỗi tầng.
import type { Floor } from '../../floor.js';
import type { BallClientMsg } from '../../../shared/protocol.js';
import type { Ctx } from '../../office/context.js';
import type { Client } from '../../office/client.js';
import { num } from '../../office/input.js';
import type { FeatureHooks, HandlerMap, ViewPieces } from './types.js';

export const ballView: ViewPieces['ball'] = (_ctx, floor) => floor?.court.state() ?? {};
export const ballChanged = (ctx: Ctx, floor: Floor) => ctx.toFloor(floor, { t: 'ball', ball: floor.court.state() });

/** Nhặt hoặc ném bóng. */
function ball(ctx: Ctx, c: Client, msg: BallClientMsg) {
  const floor = ctx.floorOf(c);
  if (!floor) return;
  const changed = msg.t === 'ball.take' ? floor.court.take(c.id) : floor.court.throw(c.id, { x: num(msg.x), y: num(msg.y), z: num(msg.z), vx: num(msg.vx), vy: num(msg.vy), vz: num(msg.vz) });
  // Ai không lấy được bóng (người khác đã bắt trước) sẽ được báo vị trí thực của bóng.
  if (changed) ballChanged(ctx, floor);
  else ctx.sendTo(c, { t: 'ball', ball: floor.court.state() });
}

export const ballHandlers = {
  'ball.take': ball,
  'ball.throw': ball,
} satisfies HandlerMap<BallClientMsg>;

export const ballHooks: FeatureHooks = {
  leaving(ctx, c, was) {
    // Bóng vẫn ở tầng cũ, trở về dưới rổ. Tầng đó chỉ nhận thông báo sau khi người chơi rời đi (xem
    // arrived trong office/navigation.ts), nếu không trang của họ sẽ đặt bóng xuống trước khi biết họ đã rời tầng.
    const ballLeft = !!was?.court.left(c.id);
    if (ballLeft && was) return () => ballChanged(ctx, was);
  },
  closedOn(ctx, c, floor) {
    if (floor.court.left(c.id)) ballChanged(ctx, floor);
  },
};
