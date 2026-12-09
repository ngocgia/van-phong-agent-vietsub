// ⚙️ Cài đặt: thông báo nhóm, giới hạn nhân viên, nâng cấp, chủ đề ngày lễ, bản đồ tòa nhà,
// lời nhắc và nhân viên mặc định của văn phòng, cùng việc nhân viên tự về nhà sau khi hợp nhất.
import path from 'node:path';
import { OPEN_CODE_MODEL_MAX } from '../../../shared/providers.js';
import { MAX_WORKER_LIMIT, parseWorkerLimit } from '../../machine.js';
import { OFFICE_MAP } from '../../../shared/maps/index.js';
import { isThemePick } from '../../../shared/theme.js';
import { PROMPTS, PROMPT_MAX, isPromptId } from '../../../shared/prompts.js';
import type { SettingsClientMsg } from '../../../shared/protocol.js';
import type { Ctx } from '../../office/context.js';
import { str } from '../../office/input.js';
import type { HandlerMap, ViewPieces } from './types.js';

/** Bảng Dịch vụ của tầng: các máy chủ web của nhân viên trên tầng. */
export const servicesView: ViewPieces['services'] = (ctx, floor) => ctx.servicesState(floor);

/**
 * Thông báo bản đồ cho mọi người sau khi chọn hoặc đọc thư mục. Khi bản đồ mọi người đang dùng
 * thay đổi (trước đó là `was`), mọi người rời ghế (trình duyệt cũng xóa trạng thái ghế, xem
 * 'map' phía máy khách), và nhận thông báo mới: `who` đã chọn, hoặc bản đồ riêng bị lỗi hay hoạt động lại.
 */
export const mapNews = (ctx: Ctx, was: string, who?: string) => {
  const { maps } = ctx;
  const now = maps.pick();
  if (now !== was) for (const other of ctx.clients.values()) delete other.peer.seat;
  ctx.broadcast({ t: 'map', state: maps.state() });
  if (now === was) return;
  const plan = maps.plan();
  // Nếu không có lựa chọn mới, bản đồ riêng bị lỗi (về văn phòng) hoặc đã sửa xong (quay lại bản đồ đó).
  const why = now === OFFICE_MAP ? `: không tải được bản đồ "${was}" (xem ⚙️ Cài đặt)` : ': đã tải được trở lại';
  ctx.toastAll(who ? `${who} đã đổi bản đồ tòa nhà thành ${plan.icon} ${plan.name}` : `Bản đồ tòa nhà hiện là ${plan.icon} ${plan.name}${why}`);
};

export const settingsHandlers = {
  'notify.webhook'(ctx, c, msg) {
    const who = c.peer.name;
    const url = str(msg.url, 4096).trim();
    const err = ctx.webhook.set(url, who);
    ctx.warn(c, err);
    if (!err) ctx.toastAll(url ? `📣 ${who} đã thiết lập thông báo nhóm` : `${who} đã tắt thông báo nhóm`);
  },
  'notify.test'(ctx, c) {
    const who = c.peer.name;
    void ctx.webhook.test(who).then((err) => ctx.sendTo(c, { t: 'toast', text: err ?? '📣 Đã gửi tin nhắn thử', level: err ? 'warn' : 'info' }));
  },
  'machine.limit'(ctx, c, msg) {
    const who = c.peer.name;
    if (!ctx.meOf(c.accountId).admin) return ctx.warn(c, 'Chỉ quản trị viên mới có thể thay đổi giới hạn nhân viên');
    const limit = msg.limit === null ? undefined : parseWorkerLimit(msg.limit);
    if (msg.limit !== null && limit === undefined) return ctx.warn(c, `Giới hạn nhân viên phải là số nguyên từ 1 đến ${MAX_WORKER_LIMIT}`);
    const err = ctx.machine.setLimit(limit, who);
    if (err) return ctx.warn(c, err);
    const now = ctx.machine.limit;
    ctx.toastAll(limit !== undefined ? `⚙️ ${who} đã đặt giới hạn nhân viên là ${now}` : now === undefined ? `⚙️ ${who} đã bỏ giới hạn nhân viên` : `⚙️ ${who} đã khôi phục giới hạn nhân viên về ${now} (--max-workers)`);
    ctx.pumpQueues();
  },
  'upgrade.check'(ctx) {
    void ctx.upgrader.check();
  },
  'upgrade.start'(ctx, c) {
    const who = c.peer.name;
    void ctx.upgrader.start(who).then((err) => {
      if (err) ctx.warn(c, err);
      else ctx.toastAll(`${who} đang nâng cấp văn phòng — văn phòng sẽ khởi động lại khi bản dựng phiên bản mới hoàn tất`);
    });
  },
  'theme.set'(ctx, c, msg) {
    const who = c.peer.name;
    if (!isThemePick(msg.pick)) return;
    if (msg.pick === ctx.themes.state().pick) return;
    ctx.themes.set(msg.pick, who);
    const now = ctx.themes.state().active;
    ctx.toastAll(
      msg.pick === 'halloween'
        ? `🎃 ${who} đã trang trí văn phòng cho Halloween`
        : msg.pick === 'christmas'
          ? `🎄 ${who} đã trang trí văn phòng cho Giáng sinh`
          : msg.pick === 'off'
            ? `${who} đã gỡ đồ trang trí ngày lễ`
            : `📅 ${who} đã đặt trang trí theo lịch${now ? ` (đang là mùa ${now === 'halloween' ? 'Halloween 🎃' : 'Giáng sinh 🎄'})` : ''}`,
    );
  },
  'sky.clock'(ctx, c, msg) {
    const real = msg.real === true;
    if (real === !!ctx.sky.state.realTime) return;
    ctx.sky.setClock(real);
    ctx.toastAll(real ? `🕰️ ${c.peer.name} đã đặt bầu trời theo thời gian thực trong ngày` : `⏩ ${c.peer.name} đã đặt bầu trời chạy trọn một ngày mỗi giờ`);
  },
  'map.set'(ctx, c, msg) {
    const who = c.peer.name;
    // Khi có người mở danh sách hoặc chọn bản đồ, thư mục bản đồ riêng đều được đọc lại trước.
    const was = ctx.maps.pick();
    const reloaded = ctx.maps.reload();
    if (msg.map === undefined || !ctx.maps.set(str(msg.map, 64), who)) {
      if (reloaded) mapNews(ctx, was);
      if (msg.map !== undefined) ctx.warn(c, 'Không có bản đồ mang tên đó hoặc không tải được: xem ⚙️ Cài đặt');
      return;
    }
    mapNews(ctx, was, who);
  },
  'leaveOnMerge.set'(ctx, c, msg) {
    const who = c.peer.name;
    const on = msg.on === true;
    if (on === ctx.leaveOnMerge.on) return;
    ctx.leaveOnMerge.set(on, who);
    ctx.toastAll(on ? `🏠 ${who} đã đặt nhân viên tự về nhà khi yêu cầu kéo của họ được hợp nhất` : `🪑 ${who} đã đặt nhân viên có yêu cầu kéo được hợp nhất ở lại cho đến khi được cho về`);
    // Những nhân viên đã hợp nhất yêu cầu kéo sẽ về ngay.
    if (on) for (const f of ctx.floors.values()) f.sendLandedHome();
  },
  'prompts.set'(ctx, c, msg) {
    const who = c.peer.name;
    if (!ctx.meOf(c.accountId).admin) return ctx.warn(c, 'Chỉ quản trị viên mới có thể thay đổi lời nhắc của văn phòng');
    if (!isPromptId(msg.id) || (msg.text !== null && typeof msg.text !== 'string')) return;
    const custom = !!ctx.prompts.state().custom[msg.id];
    const err = ctx.prompts.setPrompt(msg.id, msg.text === null ? null : str(msg.text, PROMPT_MAX + 1), who);
    if (err) return ctx.warn(c, err);
    const now = !!ctx.prompts.state().custom[msg.id];
    const { label } = PROMPTS[msg.id];
    if (now) ctx.toastAll(`📝 ${who} đã viết lại lời nhắc “${label}”`);
    else if (custom) ctx.toastAll(`📝 ${who} đã khôi phục lời nhắc mặc định “${label}”`);
  },
  'prompts.agent'(ctx, c, msg) {
    const who = c.peer.name;
    if (!ctx.meOf(c.accountId).admin) return ctx.warn(c, 'Chỉ quản trị viên mới có thể chọn nhân viên mặc định của văn phòng');
    const ch = msg.choice;
    if (ch !== null && (!ch || typeof ch !== 'object')) return;
    const choice = ch && {
      provider: ch.provider,
      model: ch.model === undefined || ch.model === '' ? undefined : str(ch.model, OPEN_CODE_MODEL_MAX + 1),
      effort: ch.effort === undefined ? undefined : ch.effort,
    };
    const err = ctx.prompts.setAgent(choice, who);
    if (err) return ctx.warn(c, err);
    ctx.toastAll(choice ? `🤖 ${who} đã đặt nhân viên mặc định của văn phòng` : `🤖 ${who} đã khôi phục nhân viên mặc định của văn phòng về ${path.basename(ctx.cfg.agentCmd)}`);
  },
} satisfies HandlerMap<SettingsClientMsg>;
