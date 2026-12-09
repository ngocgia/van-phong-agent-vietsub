import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { Office } from './office.js';

// Đăng nhập `agent-office tunnel` vào văn phòng: dùng phiên đã lưu từ lần trước, hoặc
// hỏi mật khẩu trong terminal. Phiên tương tự cookie của trình duyệt, có hiệu lực hai
// tuần và được lưu trong tệp mà chỉ người dùng này đọc được, nên chỉ cần hỏi mật khẩu một lần.

/** Nơi lưu các phiên, mỗi văn phòng một phiên. */
export function sessionsFile(): string {
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'agent-office', 'tunnel.json');
}

function saved(): Record<string, string> {
  try {
    const all = JSON.parse(readFileSync(sessionsFile(), 'utf8'));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

/** Lưu phiên cho văn phòng này (hoặc xóa nếu không có phiên). */
function keep(office: string, token: string | undefined) {
  const all = saved();
  if (token) all[office] = token;
  else delete all[office];
  const file = sessionsFile();
  try {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
  } catch {
    // Không lưu được: lần sau sẽ hỏi lại mật khẩu.
  }
}

const tildify = (file: string) => (file.startsWith(os.homedir() + path.sep) ? `~${file.slice(os.homedir().length)}` : file);

/** Có người đang dùng terminal để trả lời câu hỏi. */
const interactive = () => !!process.stdin.isTTY && !!process.stdout.isTTY;

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** Hỏi mà không hiển thị nội dung được nhập. */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  return new Promise((resolve) => {
    let typed = '';
    const done = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const onData = (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (text.startsWith('\u001b')) return; // phím mũi tên hoặc tương tự
      for (const ch of text) {
        if (ch === '\r' || ch === '\n') {
          done();
          return resolve(typed);
        }
        // Ctrl-C và Ctrl-D: terminal không gửi tín hiệu khi đang ẩn nội dung nhập.
        if (ch === '\u0003' || ch === '\u0004') {
          done();
          process.emit('SIGINT');
          return;
        }
        if (ch === '\u007f' || ch === '\b') typed = typed.slice(0, -1);
        else if (ch >= ' ') typed += ch;
      }
    };
    // Trước khi hiện câu hỏi: nội dung được nhập ngay lúc đó cũng phải được ẩn.
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
    stdout.write(question);
  });
}

export interface Credentials {
  /** Tên tài khoản; nếu không có thì mật khẩu là mật khẩu chung của văn phòng. */
  name?: string;
  password?: string;
}

/**
 * Đăng nhập vào văn phòng: dùng phiên đã lưu từ lần trước (`key` xác định văn phòng trong
 * tệp), nếu không thì dùng mật khẩu được cung cấp hoặc hỏi người dùng. Trả về lý do thất bại, hoặc '' khi
 * `office.token` hợp lệ.
 */
export async function signIn(office: Office, key: string, given: Credentials, say: (line: string) => void): Promise<string> {
  const kept = saved()[key];
  if (kept) {
    office.token = kept;
    if ((await office.forwards()) !== 'signed-out') return '';
    office.token = '';
    keep(key, undefined);
  }
  if (given.password !== undefined) {
    const err = await office.signIn(given.name ?? '', given.password);
    if (!err) keep(key, office.token);
    // AGENT_OFFICE_PASSWORD có thể thuộc văn phòng khác (chạy trên máy này): hỏi lại thay vì dùng nó.
    if (!err || !interactive()) return err;
    say(`  ${err}`);
  }
  if (!interactive()) return 'Not signed in. Run it in a terminal to type the password, or set AGENT_OFFICE_PASSWORD (and --name for an account of your own).';

  const opts = await office.loginOptions();
  const askName = given.name === undefined && (opts.accounts || !opts.shared);
  say(`  Sign in to the office at ${office.origin} (asked once: the session is kept in ${tildify(sessionsFile())})`);
  for (let tries = 0; tries < 3; tries++) {
    const name = askName ? await ask(opts.shared ? '  Your name (Enter for the office password): ' : '  Your name: ') : (given.name ?? '');
    const err = await office.signIn(name, await askHidden(name ? '  Password: ' : '  Office password: '));
    if (!err) {
      keep(key, office.token);
      return '';
    }
    say(`  ${err}`);
    if (/too many/i.test(err)) return err;
  }
  return 'Sign-in failed';
}

/** Phiên không còn hiệu lực (mật khẩu đã đổi, tài khoản bị thu hồi): xóa phiên. */
export function forget(office: Office, key: string) {
  office.token = '';
  keep(key, undefined);
}
