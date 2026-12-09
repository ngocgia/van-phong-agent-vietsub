import type { Floor } from '../../floor.js';
import type { FloorView } from '../../../shared/protocol.js';
import type { Ctx } from '../../office/context.js';
import type { Client } from '../../office/client.js';

/**
 * Mỗi loại thông điệp trong `M` có một trình xử lý nhận thông điệp đúng loại. Bản đồ của một miền
 * `satisfies HandlerMap<ItsClientMsg>`, nên loại bị thiếu hoặc viết sai sẽ gây lỗi biên dịch.
 */
export type HandlerMap<M extends { t: string }> = { [K in M['t']]: (ctx: Ctx, c: Client, msg: Extract<M, { t: K }>) => void };

/**
 * Việc tính năng thực hiện khi ai đó rời tầng hoặc văn phòng, với trạng thái lưu cho từng người
 * trên một tầng. Các tính năng chạy theo thứ tự liệt kê trong ws/handlers/index.ts.
 */
export interface FeatureHooks {
  /**
   * `c` đang rời `was` (undefined nếu ở sân thượng hoặc sảnh) để đến nơi khác: giải phóng những gì
   * thuộc về họ ở đó. Hàm trả về sẽ chạy khi họ đến nơi, sau khi mọi người đã thấy họ rời đi.
   */
  leaving?(ctx: Ctx, c: Client, was: Floor | undefined): (() => void) | void;
  /** `c` đã rời văn phòng (socket đã đóng): chạy hàm này trước, cho từng tính năng... */
  closed?(ctx: Ctx, c: Client): void;
  /** ...rồi hàm này, trên mọi tầng, cho từng tính năng. */
  closedOn?(ctx: Ctx, c: Client, floor: Floor): void;
}

/** Một phần dữ liệu gửi cho người đến tầng (xem FloorView), hoặc dữ liệu sảnh khi `floor` là undefined. */
export type ViewPieces = { [K in Exclude<keyof FloorView, 'floor'>]: (ctx: Ctx, floor: Floor | undefined) => FloorView[K] };
