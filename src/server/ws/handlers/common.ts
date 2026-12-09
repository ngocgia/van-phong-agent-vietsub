// Các phép tra cứu dùng ở đầu hầu hết trình xử lý.
import type { Floor } from '../../floor.js';
import type { Ctx } from '../../office/context.js';
import type { Client } from '../../office/client.js';
import { str } from '../../office/input.js';

/** Tầng mà `c` đang ở, hoặc thông báo rằng họ cần đến một tầng. */
export const here = (ctx: Ctx, c: Client): Floor | undefined => {
  const f = ctx.floorOf(c);
  if (!f) ctx.warn(c, 'Hãy đi thang máy đến một tầng trước');
  return f;
};

/** Nhân viên theo id, kèm tầng nơi nhân viên đang ngồi. */
export const workerOf = (ctx: Ctx, id: unknown) => {
  const wid = str(id, 32);
  const floor = ctx.workerFloor(wid);
  return floor ? { wid, floor, info: floor.workers.get(wid)! } : undefined;
};
