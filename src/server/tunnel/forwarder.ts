import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import type { Office } from './office.js';
import { LOOPBACK_NAME, SERVICE_HEADER, type Forward } from './wire.js';

// Phần lắng nghe của `agent-office tunnel`: với mỗi máy chủ web do nhân viên chạy, mở cùng cổng
// trên máy này. Dữ liệu tới đó được gửi tới văn phòng cùng phiên của máy khách và cổng
// đích, rồi văn phòng chuyển tiếp tới máy chủ của nhân viên (relay.ts), kể cả WebSockets. Vì vậy
// http://localhost:5173 tại đây là localhost:5173 của nhân viên, cho trình duyệt, curl hay công cụ khác.

/** Cả hai địa chỉ của máy này mà `ssh -L` lắng nghe: trình duyệt có thể thử một trong hai cho "localhost". */
const ADDRESSES = ['127.0.0.1', '::1'];

/**
 * Thời gian giữ cổng mở sau khi máy chủ biến mất khỏi danh sách của văn phòng. Máy chủ phát triển khởi động lại, hoặc
 * văn phòng bỏ sót trong một lần kiểm tra trên máy bận, không có nghĩa là nhân viên đã dừng nó; trong lúc đó
 * văn phòng phản hồi thay bằng trang "không chạy".
 */
const LINGER_MS = 10_000;

/** Thông báo của máy khách khi mở và đóng cổng. */
export interface ForwardEvents {
  /** localhost:<port> hiện đã kết nối tới máy chủ của nhân viên. */
  opened(f: Forward): void;
  /** Máy chủ của nhân viên đã dừng, localhost:<port> cũng đã đóng. */
  closed(f: Forward): void;
  /** Không thể mở cổng tại đây: cổng đã bị chiếm trên máy này hoặc chỉ root mới mở được. Thử lại mỗi lần đồng bộ. */
  busy(f: Forward, why: 'taken' | 'denied'): void;
}

interface Open {
  forward: Forward;
  servers: http.Server[];
  /** Thời điểm mục này biến mất khỏi danh sách của văn phòng, nếu vẫn chưa xuất hiện lại. */
  goneAt?: number;
}

/** Có ứng dụng nào trên máy này phản hồi ở cổng đó, trên một trong hai địa chỉ hay không. */
async function taken(port: number): Promise<boolean> {
  const answers = (host: string) =>
    new Promise<boolean>((resolve) => {
      const s = net.connect(port, host);
      s.setTimeout(1000, () => s.destroy());
      s.on('connect', () => (s.destroy(), resolve(true)));
      s.on('error', () => resolve(false));
      s.on('close', () => resolve(false));
    });
  return (await Promise.all(ADDRESSES.map(answers))).some(Boolean);
}

function listen(server: http.Server, port: number, host: string): Promise<NodeJS.ErrnoException | undefined> {
  return new Promise((resolve) => {
    server.once('error', resolve);
    server.listen(port, host, () => {
      server.off('error', resolve);
      resolve(undefined);
    });
  });
}

function refuse(res: http.ServerResponse, status: number, text: string) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`${text}\n`);
}

export class Forwarder {
  private open = new Map<number, Open>();
  /** Các cổng không thể mở trên máy này và đã được thông báo. */
  private busy = new Set<number>();
  private closed = false;

  constructor(
    private office: Office,
    private events: ForwardEvents,
    /** Các cổng không bao giờ lắng nghe: cổng dùng để truy cập chính văn phòng. */
    private skip: ReadonlySet<number> = new Set(),
    private linger = LINGER_MS,
  ) {}

  /** Các cổng đang mở. */
  ports(): number[] {
    return [...this.open.keys()].sort((a, b) => a - b);
  }

  /** Chỉ lắng nghe trên cổng của các máy chủ này: mở cổng mới, đóng cổng đã dừng một thời gian. */
  async sync(items: Forward[], now = Date.now()) {
    const wanted = new Map(items.filter((f) => !this.skip.has(f.port)).map((f) => [f.port, f]));
    for (const [port, o] of this.open) {
      if (wanted.has(port)) {
        o.goneAt = undefined;
        continue;
      }
      o.goneAt ??= now;
      if (now - o.goneAt < this.linger) continue;
      this.shut(o);
      this.open.delete(port);
      this.events.closed(o.forward);
    }
    for (const port of this.busy) if (!wanted.has(port)) this.busy.delete(port);
    for (const [port, forward] of wanted) {
      const cur = this.open.get(port);
      if (cur) {
        cur.forward = forward;
        continue;
      }
      const servers = await this.listen(port);
      if (typeof servers === 'string') {
        if (!this.busy.has(port)) this.events.busy(forward, servers);
        this.busy.add(port);
        continue;
      }
      if (this.closed) {
        for (const s of servers) s.close();
        return;
      }
      this.busy.delete(port);
      this.open.set(port, { forward, servers });
      this.events.opened(forward);
    }
  }

  close() {
    this.closed = true;
    for (const o of this.open.values()) this.shut(o);
    this.open.clear();
  }

  private shut(o: Open) {
    for (const s of o.servers) {
      s.close();
      s.closeAllConnections();
    }
  }

  /** Các máy chủ lắng nghe trên cổng, hoặc lý do không thể mở cổng trên máy này. */
  private async listen(port: number): Promise<http.Server[] | 'taken' | 'denied'> {
    // Kiểm tra trước: cổng bị chiếm trên mọi địa chỉ (0.0.0.0) vẫn có thể được gắn trên một địa chỉ, và
    // khi đó ứng dụng đang dùng cổng sẽ không còn nhận được lượt truy cập của nó.
    if (await taken(port)) return 'taken';
    const servers: http.Server[] = [];
    for (const host of ADDRESSES) {
      const server = http.createServer((req, res) => this.relay(port, req, res));
      // Việc tải lên lâu hoặc truyền luồng do máy chủ của nhân viên xử lý, giống như khi không có đường hầm.
      server.requestTimeout = 0;
      server.on('upgrade', (req, socket, head) => this.upgrade(port, req, socket, head));
      server.on('clientError', (_err, socket) => socket.destroy());
      const err = await listen(server, port, host);
      if (!err) servers.push(server);
      // Máy không có IPv6 thì không có ::1 để lắng nghe, điều này bình thường. Lỗi khác: không thể dùng cổng.
      else if (err.code === 'EADDRINUSE' || err.code === 'EACCES' || host === ADDRESSES[0]) {
        for (const s of servers) s.close();
        return err.code === 'EACCES' ? 'denied' : 'taken';
      }
    }
    return servers;
  }

  /**
   * Văn phòng nhận được: yêu cầu nguyên gốc, kèm phiên của máy khách và cổng. Chỉ tên của
   * máy này được chấp nhận làm Host, để trang ở nơi khác không thể trỏ tên riêng của nó
   * tới cổng rồi đọc dữ liệu từ máy chủ của nhân viên qua đó.
   */
  private headers(port: number, req: http.IncomingMessage): http.OutgoingHttpHeaders | undefined {
    if (!LOOPBACK_NAME.test(req.headers.host ?? '')) return undefined;
    const headers: http.OutgoingHttpHeaders = { ...req.headers, [SERVICE_HEADER]: String(port), cookie: this.office.cookie(req.headers.cookie) };
    // Văn phòng có địa chỉ riêng được truy cập bằng tên đó; nó chuyển lại localhost:<port>
    // cho máy chủ của nhân viên. Qua đường hầm SSH, Host vẫn giữ nguyên giá trị trình duyệt gửi.
    if (!this.office.local) headers.host = this.office.host;
    return headers;
  }

  private relay(port: number, req: http.IncomingMessage, res: http.ServerResponse) {
    const headers = this.headers(port, req);
    if (!headers) return refuse(res, 421, `Đây là localhost:${port}, được chuyển tiếp bởi agent-office tunnel. Hãy mở bằng http://localhost:${port}.`);
    const up = this.office.request(req.method, req.url, headers, (ur) => {
      res.writeHead(ur.statusCode ?? 502, ur.statusMessage, ur.headers);
      ur.pipe(res);
      // Ngắt giữa chừng (đường hầm mất kết nối): báo cho trình duyệt biết để khỏi chờ phần còn lại.
      ur.on('close', () => {
        if (!ur.complete) res.destroy();
      });
    });
    up.on('error', () => {
      if (!res.headersSent) refuse(res, 502, `agent-office tunnel không thể kết nối tới văn phòng tại ${this.office.origin}. Công cụ vẫn đang thử lại — hãy tải lại sau giây lát.`);
      else res.destroy();
    });
    res.on('close', () => up.destroy());
    req.pipe(up);
  }

  /** WebSockets (tải lại nóng và tương tự): gửi lại bước bắt tay tới văn phòng rồi nối các socket. */
  private upgrade(port: number, req: http.IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => socket.destroy());
    const headers = this.headers(port, req);
    if (!headers) return void socket.destroy();
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (const [k, v] of Object.entries(headers)) {
      for (const one of Array.isArray(v) ? v : [v]) if (one !== undefined) lines.push(`${k}: ${one}`);
    }
    const up = this.office.connect(() => {
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    const close = () => {
      up.destroy();
      socket.destroy();
    };
    up.on('error', close);
    up.on('close', close);
    socket.on('close', close);
  }
}
