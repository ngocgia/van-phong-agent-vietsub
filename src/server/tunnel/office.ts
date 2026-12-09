import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { COOKIE_NAME } from '../auth.js';
import { FORWARDS_PATH, LOOPBACK_NAME, type ForwardList } from './wire.js';

const TIMEOUT_MS = 10_000;

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** Văn phòng mà `agent-office tunnel` truy cập: qua đường hầm SSH trên localhost hoặc tại địa chỉ riêng. */
export class Office {
  readonly secure: boolean;
  readonly hostname: string;
  readonly port: number;
  /** Địa chỉ của văn phòng theo trình duyệt, ví dụ http://localhost:4600. */
  readonly origin: string;
  /** Giá trị Host mà văn phòng mong đợi từ người truy cập qua địa chỉ đó. */
  readonly host: string;
  /** Địa chỉ đó có thuộc máy này không (đường hầm SSH hoặc văn phòng chạy tại đây). */
  readonly local: boolean;
  /** Một nhóm kết nối cho mọi dữ liệu gửi tới văn phòng, được giữ mở giữa các yêu cầu. */
  private agent: http.Agent | https.Agent;
  /** Phiên mà máy khách này dùng để đăng nhập ('' cho đến khi đăng nhập). */
  token = '';

  constructor(
    url: URL,
    /** Chấp nhận chứng chỉ không được bảo chứng (văn phòng khởi động với --self-signed). */
    private insecure = false,
  ) {
    this.secure = url.protocol === 'https:';
    this.hostname = url.hostname.replace(/^\[|\]$/g, '');
    this.port = Number(url.port) || (this.secure ? 443 : 80);
    this.origin = url.origin;
    this.host = url.host;
    this.local = LOOPBACK_NAME.test(url.hostname);
    this.agent = this.secure ? new https.Agent({ keepAlive: true, rejectUnauthorized: !insecure }) : new http.Agent({ keepAlive: true });
  }

  /**
   * Tiêu đề Cookie dùng để xác thực yêu cầu, nối sau các cookie sẵn có trong `theirs`.
   * Văn phòng đặt tên cookie theo cổng nếu Host có cổng, nên gửi kèm cả hai tên.
   */
  cookie(theirs?: string): string {
    const mine = `${COOKIE_NAME}=${this.token}; ${COOKIE_NAME}_${this.port}=${this.token}`;
    return theirs ? `${theirs}; ${mine}` : mine;
  }

  /** Yêu cầu gửi tới văn phòng; giữ nguyên `headers`. */
  request(method: string | undefined, path: string | undefined, headers: http.OutgoingHttpHeaders, onResponse: (res: http.IncomingMessage) => void): http.ClientRequest {
    const opts = { host: this.hostname, port: this.port, method, path, headers, agent: this.agent };
    return this.secure ? https.request(opts, onResponse) : http.request(opts, onResponse);
  }

  /** Kết nối trực tiếp tới văn phòng cho WebSocket; gọi `ready` khi có thể ghi dữ liệu. */
  connect(ready: () => void): net.Socket {
    if (!this.secure) return net.connect(this.port, this.hostname, ready);
    const servername = net.isIP(this.hostname) ? undefined : this.hostname;
    return tls.connect({ host: this.hostname, port: this.port, servername, rejectUnauthorized: !this.insecure, ALPNProtocols: ['http/1.1'] }, ready);
  }

  close() {
    this.agent.destroy();
  }

  private call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const json = body === undefined ? undefined : JSON.stringify(body);
      const headers: http.OutgoingHttpHeaders = { accept: 'application/json' };
      if (json !== undefined) Object.assign(headers, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(json) });
      if (this.token) headers.cookie = this.cookie();
      const req = this.request(method, path, headers, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (text += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
        res.on('error', reject);
      });
      req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error('timed out')));
      req.on('error', reject);
      req.end(json);
    });
  }

  /** Văn phòng có phản hồi tại đó hay không. */
  async up(): Promise<boolean> {
    try {
      const r = await this.call('GET', '/api/health');
      return r.status === 200 && (parse(r.body) as { ok?: unknown })?.ok === true;
    } catch {
      return false;
    }
  }

  /** Các trường cần khi đăng nhập: tên khi có tài khoản, mật khẩu chung khi tùy chọn này được bật. */
  async loginOptions(): Promise<{ accounts: boolean; shared: boolean }> {
    const o = parse((await this.call('GET', '/api/login')).body) as { accounts?: unknown; shared?: unknown } | undefined;
    return { accounts: o?.accounts === true, shared: o?.shared !== false };
  }

  /** Đăng nhập; trả về lý do thất bại, hoặc '' khi thành công (và đã đặt `token`). */
  async signIn(name: string, password: string): Promise<string> {
    const r = await this.call('POST', '/api/login', { name, password });
    if (r.status !== 200) return (parse(r.body) as { error?: string } | undefined)?.error || `Sign-in failed (${r.status})`;
    for (const c of r.headers['set-cookie'] ?? []) {
      const m = new RegExp(`^${COOKIE_NAME}(?:_\\d+)?=([^;]+)`).exec(c);
      if (m) {
        this.token = decodeURIComponent(m[1]);
        return '';
      }
    }
    return "The office didn't answer with a session";
  }

  /**
   * Các máy chủ web của nhân viên. 'signed-out' khi phiên không còn hợp lệ, 'old' khi
   * phiên bản văn phòng quá cũ để cung cấp danh sách; ném lỗi khi không thể kết nối.
   */
  async forwards(): Promise<ForwardList | 'signed-out' | 'old'> {
    const r = await this.call('GET', FORWARDS_PATH);
    if (r.status === 401 || r.status === 302) return 'signed-out';
    const list = r.status === 200 ? (parse(r.body) as Partial<ForwardList> | undefined) : undefined;
    if (!list || !Array.isArray(list.items)) {
      if (r.status === 200 || r.status === 404) return 'old';
      throw new Error(`the office answered ${r.status}`);
    }
    const items = list.items.filter((f) => Number.isInteger(f?.port) && f.port > 0 && f.port < 65536);
    return { port: Number(list.port) || 0, items };
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
