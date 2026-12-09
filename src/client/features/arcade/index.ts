import type { Ctx } from '../../core/context';
import { Arcade } from './ui';

/** Màn hình của sếp ở tầng trên: Dò mìn, chơi từ ghế của sếp (nhấn E khi ngồi ghế để chơi, xem features/seating). */
export function installArcade(ctx: Ctx): Arcade {
  // Màn hình của sếp ở tầng trên: Dò mìn, chơi từ ghế của sếp.
  const arcade = new Arcade(ctx.office.bossScreen);
  ctx.ticks.add('play', ({ dt }) => arcade.update(ctx.camera, dt));
  // Khi camera đến gần màn hình, trò chơi chiếm toàn bộ màn hình: không vẽ bàn tay đè lên.
  ctx.view.add({ covers: () => arcade.zoomed });
  return arcade;
}
