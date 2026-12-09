import { openBrowser } from '../browser.js';
import { Forwarder } from './forwarder.js';
import { Office } from './office.js';
import { forget, signIn, type Credentials } from './session.js';
import { SshTunnel, sshArgs } from './ssh.js';
import type { Forward } from './wire.js';

// `agent-office tunnel`, chạy trên máy của bạn: mỗi máy chủ web do nhân viên khởi động trong văn phòng
// ở nơi khác sẽ tự mở cùng cổng tại đây và đóng khi nhân viên dừng máy chủ. Công cụ
// hỏi văn phòng danh sách máy chủ mỗi vài giây (wire.ts) và lắng nghe trên cổng của từng
// máy chủ (forwarder.ts). Nếu có địa chỉ SSH, nó cũng mở đường hầm tới văn phòng (ssh.ts).

const DEFAULT_PORT = 4600;
/** Tần suất hỏi văn phòng danh sách máy chủ do nhân viên chạy. Văn phòng tự kiểm tra mỗi 4 giây. */
const POLL_MS = 2000;

const HELP = `agent-office tunnel — tự mở mọi máy chủ web của nhân viên trên máy này

Cách dùng:
  agent-office tunnel [where] [options] [-- <ssh options>]

Chạy trên máy của bạn và để công cụ tiếp tục chạy. Khi một nhân viên trong văn phòng
khởi động máy chủ web (npm run dev, bản dựng xem trước), cùng cổng sẽ mở tại đây:
http://localhost:5173 trên máy này là localhost:5173 của nhân viên. Cổng sẽ đóng
khi nhân viên dừng máy chủ. Không cần lệnh riêng cho từng máy chủ hay khởi động lại.

Địa chỉ văn phòng:
  office@203.0.113.7      Địa chỉ SSH (hiển thị trong 👥 Mời đồng đội, cũng có thể
  ssh://office@host:2222  dùng ssh:// hoặc Host trong cấu hình ssh). Đồng thời mở
                          đường hầm tới văn phòng, mở văn phòng trong
                          trình duyệt và mở lại đường hầm khi mất kết nối
  http://localhost:4600   Văn phòng đã có thể mở trong trình duyệt: qua
  https://office.example  đường hầm đang chạy, tên miền hoặc tailnet của bạn.
                          Mặc định là http://localhost:4600

Công cụ đăng nhập như trình duyệt. Lần đầu, công cụ hỏi mật khẩu văn phòng
(hoặc tên và mật khẩu riêng của bạn) rồi lưu phiên cho lần sau.

Tùy chọn:
  -p, --port <n>          Với địa chỉ SSH: cổng dành cho văn phòng trên
                          máy này (mặc định: giống --office-port)
      --office-port <n>   Với địa chỉ SSH: cổng của văn phòng trên
                          máy chủ của nó (mặc định ${DEFAULT_PORT})
      --name <name>       Đăng nhập bằng tài khoản này (biến môi trường AGENT_OFFICE_NAME)
      --password <pw>     Mật khẩu để dùng thay vì hỏi khi đăng nhập
                          (biến môi trường AGENT_OFFICE_PASSWORD)
      --no-open           Với địa chỉ SSH: không mở văn phòng trong trình duyệt
      --insecure          Chấp nhận chứng chỉ không được bảo chứng (--self-signed)
  -h, --help              Hiển thị trợ giúp này

Mọi thứ sau -- được chuyển cho ssh, ví dụ  agent-office tunnel office@host -- -i ~/.ssh/office
`;

interface Options {
  where: string;
  /** Cổng dành cho văn phòng trên máy này qua SSH. */
  port?: number;
  officePort: number;
  credentials: Credentials;
  open: boolean;
  insecure: boolean;
  ssh: string[];
}

function parsePort(v: string, flag: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`${flag} needs a port number`);
  return n;
}

/** Đọc dòng lệnh; ném lỗi nếu không hợp lệ. Trả về undefined khi có --help. */
export function parseArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): Options | undefined {
  const o: Options = { where: '', officePort: DEFAULT_PORT, credentials: { name: env.AGENT_OFFICE_NAME || undefined, password: env.AGENT_OFFICE_PASSWORD || undefined }, open: !env.AGENT_OFFICE_NO_OPEN, insecure: false, ssh: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '-h' || a === '--help') return undefined;
    else if (a === '--') {
      o.ssh = argv.slice(i + 1);
      break;
    } else if (a === '-p' || a === '--port') o.port = parsePort(value(), a);
    else if (a === '--office-port') o.officePort = parsePort(value(), a);
    else if (a === '--name') o.credentials.name = value();
    else if (a === '--password') o.credentials.password = value();
    else if (a === '--no-open') o.open = false;
    else if (a === '--insecure') o.insecure = true;
    else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else if (o.where) throw new Error(`one office at a time: ${o.where} or ${a}?`);
    else o.where = a;
  }
  return o;
}

/** Địa chỉ văn phòng khi `where` là địa chỉ trình duyệt mở được; địa chỉ SSH không thuộc loại này. */
export function officeUrl(where: string): URL | undefined {
  if (!/^https?:\/\//i.test(where)) return undefined;
  try {
    return new URL(where);
  } catch {
    throw new Error(`${where} isn't an address`);
  }
}

const say = (line = '') => console.log(line);

function describe(f: Forward): string {
  const what = f.title === f.command ? f.title : `${f.title} — ${f.command}`;
  const who = [f.worker, f.floor].filter(Boolean).join(' on ');
  return who ? `${what} (${who})` : what;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Chạy đến khi nhấn Ctrl-C; chỉ trả về mã thoát khi không thể tiếp tục. */
export async function tunnelCommand(argv: string[]): Promise<number> {
  let parsed: Options | undefined;
  let url: URL | undefined;
  try {
    parsed = parseArgs(argv);
    if (parsed) url = officeUrl(parsed.where || `http://localhost:${DEFAULT_PORT}`);
  } catch (err) {
    console.error(`agent-office tunnel: ${(err as Error).message} (see agent-office tunnel --help)`);
    return 2;
  }
  if (!parsed) {
    console.log(HELP);
    return 0;
  }
  const o = parsed;
  const fail = (why: string) => {
    console.error(`agent-office tunnel: ${why}`);
    return 1;
  };

  const overSsh = !url;
  const office = new Office(url ?? new URL(`http://localhost:${o.port ?? o.officePort}`), o.insecure);
  const forwarder = new Forwarder(
    office,
    {
      opened: (f) => say(`  + http://localhost:${f.port}  ${describe(f)}`),
      closed: (f) => say(`  - localhost:${f.port} closed: ${f.worker ?? 'the worker'} stopped the server`),
      busy: (f, why) =>
        say(
          why === 'denied'
            ? `  ! localhost:${f.port} can't be opened on this computer without root: ${describe(f)}`
            : `  ! localhost:${f.port} is already in use on this computer, so it isn't opened: ${describe(f)}\n    Stop what's running there and it opens by itself.`,
        ),
    },
    // Cổng riêng của văn phòng tại đây luôn dành cho văn phòng, bất kể nhân viên chạy gì trên cổng đó ở máy kia.
    new Set(office.local ? [office.port] : []),
  );

  let ssh: SshTunnel | undefined;
  const close = () => {
    ssh?.stop();
    forwarder.close();
    office.close();
  };
  const stop = () => {
    close();
    say('\n  closed');
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    return await run();
  } finally {
    close();
  }

  async function run(): Promise<number> {
    say(`\n  🔌 agent-office tunnel\n`);
    if (overSsh) {
      // Có thể dùng đường hầm đã mở (lệnh này chạy hai lần hoặc đường hầm từ 👥 Mời đồng đội).
      if (await office.up()) say(`  the office is already open at ${office.origin}: using that tunnel`);
      else {
        say(`  opening the tunnel to ${o.where}…`);
        ssh = new SshTunnel(sshArgs(o.where, office.port, o.officePort, o.ssh), office, {
          dropped: () => say('  … the tunnel dropped: opening it again'),
          back: () => say('  ✓ the tunnel is open again'),
        });
        const err = await ssh.open();
        if (err) return fail(`${err}. Is localhost:${office.port} free on this computer (--port picks another), and is your SSH key invited to the office?`);
      }
    } else if (!(await office.up())) {
      return fail(`no office answers at ${office.origin}. Open the tunnel to it first, or give its SSH address: agent-office tunnel office@<address>`);
    }
    say(`  the office: ${office.origin}${overSsh ? ` (over SSH to ${o.where})` : ''}`);
    if (ssh && o.open) openBrowser(office.origin);

    const key = overSsh ? `ssh:${o.where}:${o.officePort}` : office.origin;
    try {
      const err = await signIn(office, key, o.credentials, say);
      if (err) return fail(err);
    } catch (err) {
      return fail(`couldn't sign in: ${(err as Error).message}`);
    }

    say(`\n  Every web server a worker starts opens on the same port here. Leave this running; Ctrl-C closes them all.\n`);
    let reachable = true;
    let first = true;
    for (;;) {
      const list = await office.forwards().catch(() => undefined);
      if (!list) {
        if (reachable) say("  … the office isn't answering: still trying");
        reachable = false;
      } else if (list === 'old') {
        return fail("this office is a version from before it could list its workers' servers. Upgrade it (⬆️ Upgrade the office in its ☰ menu, or the deploy script's update), then run this again.");
      } else if (list === 'signed-out') {
        forget(office, key);
        say('  … signed out of the office (the password changed, or the session ran out)');
        const err = await signIn(office, key, o.credentials, say).catch((e: Error) => e.message);
        if (err) return fail(err);
        continue;
      } else {
        if (!reachable) say('  ✓ the office is answering again');
        reachable = true;
        await forwarder.sync(list.items);
        if (first && !list.items.length) say('  No worker is running a web server yet. Ask one to start its dev server and it shows up here.');
        // Mọi cổng đều bị chiếm, ở văn phòng trên localhost mà lệnh này không tự tạo đường hầm tới.
        else if (first && !overSsh && office.local && !forwarder.ports().length) say("  If this office runs on this computer, there's nothing to tunnel: its workers' servers are on localhost already.");
        first = false;
      }
      await sleep(POLL_MS);
    }
  }
}
