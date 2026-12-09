import type http from 'node:http';
import type { Session } from '../auth.js';
import { RELAY_LOGIN, relayRequest, signInPage, stoppedPage, tunneledService } from '../relay.js';
import type { Ctx } from '../office/context.js';
import { login, loginOptions } from './routes/auth.js';
import { send } from './util.js';

/** Yêu cầu mà một tuyến xử lý: `path` là đường dẫn của URL đã được giải mã. */
export interface RouteRequest {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  path: string;
}

/** Các yêu cầu mà một tuyến xử lý: khớp chính xác `path` (hoặc một trong các đường dẫn), hay mọi đường dẫn dưới `prefix`. */
type Where = { path: string | readonly string[]; prefix?: never } | { prefix: string; path?: never };

interface Answers {
  /** Chỉ nhận yêu cầu dùng phương thức này; nếu không chỉ định thì nhận mọi phương thức, và tuyến tự xử lý phần còn lại. */
  method?: 'GET' | 'POST';
}

/**
 * Một trong các tuyến HTTP của văn phòng. Tuyến `public` xử lý yêu cầu từ bất kỳ ai; tuyến `session` chỉ nhận yêu cầu
 * từ trình duyệt đã đăng nhập sau bước kiểm tra đăng nhập; các trường hợp khác được chuyển đến trang đăng nhập (hoặc nhận mã 401).
 */
export type Route = Where &
  Answers &
  (
    | { auth: 'public'; handle(ctx: Ctx, r: RouteRequest): unknown }
    | { auth: 'session'; handle(ctx: Ctx, r: RouteRequest & { session: Session }): unknown }
  );

const matches = (route: Route, method: string | undefined, p: string) =>
  (!route.method || route.method === method) && (route.prefix !== undefined ? p.startsWith(route.prefix) : typeof route.path === 'string' ? p === route.path : route.path.includes(p));

/**
 * Bộ xử lý yêu cầu của văn phòng: chuyển tiếp đường hầm dịch vụ trước, rồi tuyến khớp đầu tiên (theo thứ tự trong `routes`)
 * sẽ xử lý yêu cầu; các tuyến công khai chạy trước bước kiểm tra đăng nhập, các tuyến còn lại chạy sau.
 */
export function requestHandler(ctx: Ctx, routes: readonly Route[]) {
  const open = routes.filter((r) => r.auth === 'public');
  const signedIn = routes.filter((r) => r.auth === 'session');
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const { cfg, auth } = ctx;
    try {
      // Đường hầm dịch vụ (localhost:5173 -> văn phòng): chuyển tiếp đến máy chủ của nhân viên đó.
      const tunneled = tunneledService(req, cfg.port, cfg.tailnet, (port) => ctx.services.lookup(port));
      if (tunneled) {
        if (req.method === 'POST' && req.url === RELAY_LOGIN) return await login(ctx, req, res);
        if (!auth.fromAnyCookie(req)) return signInPage(res, tunneled.port, loginOptions(ctx));
        if (tunneled.svc === 'gone') return stoppedPage(res, tunneled.port);
        return relayRequest(req, res, tunneled.svc);
      }
      let url: URL;
      let p: string;
      try {
        url = new URL(req.url ?? '/', 'http://x');
        p = decodeURIComponent(url.pathname);
      } catch {
        return send(res, 400, { error: 'Bad request' });
      }
      const r: RouteRequest = { req, res, url, path: p };
      for (const route of open) if (route.auth === 'public' && matches(route, req.method, p)) return await route.handle(ctx, r);

      const session = auth.fromRequest(req);
      if (!session) {
        if (p.startsWith('/api/')) return send(res, 401, { error: 'Not logged in' });
        // Quay lại chế độ xem 2D sau khi đăng nhập nếu đó là nơi họ định đến.
        res.writeHead(302, { location: p === '/lite' ? '/login?next=/lite' : '/login' }).end();
        return;
      }
      for (const route of signedIn) if (route.auth === 'session' && matches(route, req.method, p)) return await route.handle(ctx, { ...r, session });
    } catch (err) {
      console.error(err);
      if (!res.headersSent) send(res, 500, { error: 'Internal error' });
    }
  };
}
