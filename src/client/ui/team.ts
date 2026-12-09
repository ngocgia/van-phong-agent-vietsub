import './team.css';
import type { ServerMsg, TeamState } from '../../shared/protocol';
import type { Net } from '../net';
import { store } from '../state';
import { h, openModal } from './dom';
import { confirmDialog } from './prompt';

export type Os = 'mac' | 'linux' | 'windows';
export const OS_LABEL: Record<Os, string> = { mac: 'macOS', linux: 'Linux', windows: 'Windows' };

export function guessOs(): Os {
  const p = navigator.userAgent;
  return /Windows/i.test(p) ? 'windows' : /Mac/i.test(p) ? 'mac' : 'linux';
}

/** Opens a URL in the browser, for ssh's LocalCommand. */
export function openCommand(url: string, os: Os): string {
  return os === 'mac' ? `open ${url}` : os === 'windows' ? `start ${url}` : `xdg-open ${url} >/dev/null 2>&1 &`;
}

/** One command that opens the tunnel and, once it's up, the office in their browser. */
export function tunnelCommand(t: TeamState, os: Os): string {
  // LocalCommand runs after the forward is listening, so the page loads on the first try.
  const open = openCommand(`http://localhost:${t.port}`, os);
  return `ssh -o ExitOnForwardFailure=yes -o PermitLocalCommand=yes -o LocalCommand="${open}" -L ${t.port}:localhost:${t.port} ${t.ssh}`;
}

function inviteMessage(t: TeamState, os: Os): string {
  const project = store.project?.name ?? 'chúng ta';
  return [
    `Bạn được mời vào Agent Office của ${project}. Chạy lệnh này trong terminal (${OS_LABEL[os]}):`,
    '',
    tunnelCommand(t, os),
    '',
    `Lệnh sẽ mở văn phòng tại http://localhost:${t.port} — hãy đăng nhập (bằng mật khẩu văn phòng hoặc liên kết tài khoản tôi gửi) và giữ terminal mở khi sử dụng.`,
    t.fingerprint ? `Lần đầu, ssh sẽ hỏi có tin cậy máy chủ hay không. Chỉ trả lời yes nếu dấu vân tay hiển thị là ${t.fingerprint}` : '',
  ]
    .filter((l, i, all) => l || all[i - 1])
    .join('\n')
    .trim();
}

/** On an office on a Tailscale network: the link, and how to get onto the network. */
function tailnetMessage(t: TeamState): string {
  const project = store.project?.name ?? 'chúng ta';
  return [
    `Bạn được mời vào Agent Office của ${project}: https://${t.tailnet}`,
    '',
    "Văn phòng nằm trong mạng Tailscale của chúng ta. Nếu bạn chưa tham gia: cài Tailscale (https://tailscale.com/download), đăng nhập và chấp nhận lời mời tôi gửi qua Tailscale. Sau đó mở liên kết và đăng nhập bằng mật khẩu văn phòng hoặc liên kết tài khoản tôi gửi.",
  ].join('\n');
}

const TAILSCALE_ADMIN = 'https://login.tailscale.com/admin';

export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Not a secure context: fall back to a hidden textarea.
    const ta = h('textarea', { style: 'position:fixed;opacity:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function copyButton(label: string, text: () => string, cls = '') {
  const btn = h('button.btn', { type: 'button', class: cls }, label);
  btn.addEventListener('click', async () => {
    btn.textContent = (await copy(text())) ? '✓ Đã sao chép' : 'Sao chép thất bại';
    setTimeout(() => (btn.textContent = label), 1600);
  });
  return btn;
}

let onInvited: ((msg: Extract<ServerMsg, { t: 'team.invited' }>) => void) | null = null;

export function routeTeamMessage(msg: ServerMsg) {
  if (msg.t === 'team.invited') onInvited?.(msg);
}

export function openTeam(net: Net) {
  let os = guessOs();
  let status: HTMLElement | null = null;
  const body = h('div.body.team');
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const message = (t: TeamState) => (t.tailnet ? tailnetMessage(t) : inviteMessage(t, os));
  const copyMsg = copyButton('✉️ Sao chép lời mời', () => (store.team ? message(store.team) : ''), 'primary');
  const footer = h('footer', {}, h('span.grow', {}, 'Người được mời vẫn cần đăng nhập bằng mật khẩu văn phòng hoặc tài khoản từ 🔑 Tài khoản.'), copyMsg);
  const el = h('div.modal', { role: 'dialog', 'aria-label': 'Mời đồng đội', style: 'width:min(680px,100%)' }, h('header', {}, h('h2', {}, '👥 Mời đồng đội'), close), body, footer);

  const input = h('input', { type: 'text', maxlength: 40, placeholder: 'Tên người dùng GitHub', 'aria-label': 'Tên người dùng GitHub', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const inviteBtn = h('button.btn.primary', { type: 'submit' }, 'Mời');
  const form = h('form.invite-row', {}, input, inviteBtn) as HTMLFormElement;
  const setStatus = (text: string, kind: 'busy' | 'ok' | 'error') => {
    status = h('p.team-status', { class: kind }, text);
    render();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const github = input.value.trim();
    if (!github) return input.focus();
    inviteBtn.disabled = true;
    setStatus(`Đang lấy khóa của ${github} từ GitHub…`, 'busy');
    net.send({ t: 'team.invite', github });
  });

  let focused = false;
  const render = () => {
    const t = store.team;
    const typing = document.activeElement === input;
    body.replaceChildren();
    if (!t) return body.append(h('p.empty', {}, 'Đang tải…'));
    footer.classList.toggle('hidden', !!t.unavailable);
    if (t.unavailable) return body.append(h('p', { style: 'margin:0;font-weight:700' }, t.unavailable));
    if (t.tailnet) return renderTailnet(t);

    body.append(
      h('label', {}, 'Mời người khác bằng tên người dùng GitHub'),
      form,
      h('p.note', {}, 'Khóa SSH của họ từ github.com/<username>.keys chỉ cho phép mở đường hầm đến văn phòng này: không có quyền truy cập shell hay các cổng khác trên máy.'),
    );
    if (status) body.append(status);
    if (t.error) body.append(h('p.team-status.error', {}, t.error));

    const tabs = h(
      'div.os-tabs',
      {},
      ...(Object.keys(OS_LABEL) as Os[]).map((o) =>
        h('button.btn', { type: 'button', class: o === os ? 'on' : '', onclick: () => ((os = o), render()) }, OS_LABEL[o]),
      ),
    );
    body.append(
      h('div.team-head', {}, h('h4', {}, 'Sau đó gửi cho họ nội dung này'), tabs),
      h('div.cmd', {}, h('pre', {}, tunnelCommand(t, os)), copyButton('Sao chép', () => tunnelCommand(t, os))),
      h(
        'p.note',
        {},
        `Lệnh sẽ mở đường hầm và http://localhost:${t.port} trong trình duyệt của họ. Họ cần giữ terminal mở khi sử dụng. `,
        t.fingerprint ? h('span', {}, 'Lần đầu, ssh sẽ hỏi có tin cậy máy chủ hay không: dấu vân tay phải là ', h('code', {}, t.fingerprint), '.') : null,
      ),
    );
    // Railway's TCP proxy, a Fly.io app's IP address and the port Dokploy or Coolify publishes
    // (addresses with a port of their own) answer every IP; AWS's firewall doesn't.
    if (!t.ssh?.startsWith('ssh://')) {
      body.append(h('p.note', {}, 'SSH chỉ chấp nhận các địa chỉ IP bạn đã cho phép. Nếu IP của họ chưa được phép, hãy chạy ', h('code', {}, `${t.deploy ?? 'deploy/aws.sh'} allow <their-ip>`), ' (hoặc ', h('code', {}, 'allow anywhere'), ') trên máy của bạn.'));
    }

    body.append(h('h4', {}, `Đã mời `, h('span.count', {}, String(t.members.length))), memberList(t));
    if (typing || !focused) setTimeout(() => input.focus(), 30);
    focused = true;
  };

  // Tailscale decides who gets in: the panel says how to let someone onto the network.
  const renderTailnet = (t: TeamState) => {
    const url = `https://${t.tailnet}`;
    const link = (path: string, text: string) => h('a', { href: `${TAILSCALE_ADMIN}/${path}`, target: '_blank', rel: 'noopener' }, text);
    body.append(
      h('label', {}, 'Mọi người trong mạng Tailscale của bạn có thể mở'),
      h('div.cmd', {}, h('pre', {}, url), copyButton('Sao chép', () => url)),
      h('p.note', {}, 'Không cần chạy lệnh hay giữ terminal mở. Kết nối qua HTTPS nên có thể dùng thoại và chia sẻ màn hình.'),
      h('h4', {}, "Người chưa tham gia mạng"),
      h(
        'p.note',
        {},
        'Chia sẻ riêng máy này với họ: trên trang quản trị Tailscale, vào mục ',
        link('machines', 'Máy'),
        ' rồi mở ',
        h('code', {}, t.tailnet!.split('.')[0]),
        ', chọn Chia sẻ… rồi gửi liên kết cho họ. Sau khi chấp nhận, họ chỉ truy cập được máy này. Hoặc thêm họ vào mạng của bạn trong mục ',
        link('users', 'Người dùng'),
        '.',
      ),
    );
    if (status) body.append(status);
    if (t.error) body.append(h('p.team-status.error', {}, t.error));
    // People invited before the office went on the tailnet can still tunnel in, until they're removed.
    if (t.members.length) body.append(h('h4', {}, 'Đã mời bằng khóa SSH ', h('span.count', {}, String(t.members.length))), memberList(t));
  };

  const memberList = (t: TeamState) => {
    const list = h('ul.team-list');
    for (const m of t.members) {
      const remove = h('button.btn', { type: 'button', title: `Thu hồi quyền truy cập của ${m.name}` }, 'Xóa');
      remove.addEventListener('click', () =>
        confirmDialog(
          `Xóa ${m.name}?`,
          `Khóa của họ sẽ mất hiệu lực ngay lập tức. Mọi đường hầm đang mở cũng bị ngắt trong chốc lát (các đồng đội khác chỉ cần chạy lại lệnh). ${m.name} vẫn biết mật khẩu văn phòng.`,
          'Xóa',
          () => net.send({ t: 'team.remove', name: m.name }),
        ),
      );
      list.append(h('li', {}, h('span.name', {}, m.name), h('span.keys', {}, `${m.keys} khóa${m.keys === 1 ? '' : ''}`), remove));
    }
    if (!t.members.length) list.append(h('li.empty', {}, 'Chưa có ai'));
    return list;
  };

  onInvited = (msg) => {
    inviteBtn.disabled = false;
    if (msg.error) return setStatus(msg.error, 'error');
    input.value = '';
    setStatus(`✅ Đã mời ${msg.name} (${msg.keys} khóa${msg.keys === 1 ? '' : ''}). Hãy gửi cho họ lệnh bên dưới.`, 'ok');
  };
  const unsub = store.on('team', render);
  const modal = openModal(el, {
    onClose: () => {
      unsub();
      onInvited = null;
    },
  });
  close.addEventListener('click', () => modal.close());
  render();
  net.send({ t: 'team.get' });
}
