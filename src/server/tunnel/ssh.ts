import { spawn, type ChildProcess } from 'node:child_process';
import type { Office } from './office.js';

// Phần SSH của `agent-office tunnel office@<address>`: nối localhost:<port> tại đây tới cổng của văn phòng
// trên máy chủ của nó, đích duy nhất mà khóa được mời có thể chuyển tiếp tới. Mọi thao tác khác của máy khách
// đều đi qua kết nối chuyển tiếp đó. Đường hầm bị ngắt (máy tính xách tay ngủ, Wi-Fi thay đổi)
// sẽ được mở lại.

/** Tần suất kiểm tra xem văn phòng có phản hồi qua đường hầm đang mở hay không. */
const LOOK_MS = 300;
const RETRY_MS = 2000;
const MAX_RETRY_MS = 30_000;

/** Các tham số ssh chuyển tiếp localhost:<localPort> tới cổng của văn phòng trên máy chủ của nó. */
export function sshArgs(target: string, localPort: number, officePort: number, extra: string[] = []): string[] {
  return [
    '-N',
    '-o', 'ExitOnForwardFailure=yes',
    // Phát hiện đầu bên kia mất kết nối trong vòng một phút để có thể mở lại đường hầm.
    '-o', 'ServerAliveInterval=15',
    '-o', 'ServerAliveCountMax=3',
    '-L', `${localPort}:localhost:${officePort}`,
    ...extra,
    target,
  ];
}

export interface SshEvents {
  /** Đã mở nhưng vừa mất kết nối; đang được mở lại. */
  dropped(): void;
  /** Đã mở lại sau khi mất kết nối. */
  back(): void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class SshTunnel {
  private child?: ChildProcess;
  private stopped = false;

  constructor(
    private args: string[],
    /** Văn phòng ở đầu cục bộ của đường hầm. */
    private office: Office,
    private events: SshEvents,
  ) {}

  /**
   * Mở đường hầm và giữ kết nối. Trả về lý do không mở được, hoặc '' khi văn phòng
   * phản hồi qua đường hầm. ssh hỏi cụm mật khẩu hoặc xác nhận tin cậy máy chủ trong terminal.
   */
  async open(): Promise<string> {
    const err = await this.once();
    if (!err) void this.keep();
    return err;
  }

  stop() {
    this.stopped = true;
    this.child?.kill();
  }

  /** Một lần chạy ssh: trả về '' khi văn phòng phản hồi qua đường hầm, hoặc lý do không có phản hồi. */
  private once(): Promise<string> {
    return new Promise((resolve) => {
      let over = false;
      const child = spawn('ssh', this.args, { stdio: ['ignore', 'inherit', 'inherit'] });
      this.child = child;
      const finish = (err: string) => {
        if (over) return;
        over = true;
        resolve(err);
      };
      child.on('error', (err) => finish((err as NodeJS.ErrnoException).code === 'ENOENT' ? "ssh isn't installed on this computer" : `couldn't run ssh: ${err.message}`));
      child.on('exit', (code) => finish(`ssh couldn't open the tunnel${code ? ` (it exited with ${code})` : ''}`));
      void (async () => {
        while (!over && !(await this.office.up())) await sleep(LOOK_MS);
        finish('');
      })();
    });
  }

  /** Chờ đường hầm mất kết nối rồi mở lại, thử liên tục cho đến khi thành công. */
  private async keep() {
    for (let wait = RETRY_MS; !this.stopped; ) {
      await exited(this.child!);
      if (this.stopped) return;
      this.events.dropped();
      for (;;) {
        await sleep(wait);
        if (this.stopped) return;
        if (!(await this.once())) break;
        wait = Math.min(wait * 2, MAX_RETRY_MS);
      }
      if (this.stopped) return;
      wait = RETRY_MS;
      this.events.back();
    }
  }
}

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.once('error', () => resolve());
  });
}
