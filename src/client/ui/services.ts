import './services.css';
import type { ServiceInfo, ServicesState } from '../../shared/protocol';
import { store } from '../state';
import { h, openModal, timeAgo } from './dom';
import { copy, copyButton, guessOs, openCommand, OS_LABEL, type Os } from './team';

/** Whether this page came over the office's Tailscale network, where every server has its own link. */
function onTailnet(s: ServicesState): boolean {
  return !!s.tailnet && location.hostname === s.tailnet;
}

export function serviceUrl(port: number, s = store.services): string {
  // Tailscale Serve points <office>.ts.net:<port> at the office, which relays it by the port.
  if (onTailnet(s)) return `https://${s.tailnet}:${port}`;
  // The tunnel lands on the office's own port, so it speaks whatever the office speaks.
  return `${location.protocol}//localhost:${port}`;
}

/**
 * One command that tunnels localhost:<port> to the office, which relays it to the worker's
 * server, and opens it once the tunnel is up. It uses the same SSH access as the office itself.
 */
export function serviceTunnel(s: ServicesState, port: number, os: Os): string {
  const open = openCommand(serviceUrl(port), os);
  return `ssh -N -o ExitOnForwardFailure=yes -o PermitLocalCommand=yes -o LocalCommand="${open}" -L ${port}:localhost:${s.port} ${s.ssh ?? 'you@your-server'}`;
}

/**
 * The command that opens every worker's server on someone's own computer by itself, as each one
 * starts (`agent-office tunnel`, src/server/tunnel/). It reaches the office the way this page did.
 */
export function autoTunnel(origin = location.origin): string {
  return origin === 'http://localhost:4600' ? 'agent-office tunnel' : `agent-office tunnel ${origin}`;
}

/** Whether the office is likely on another machine than this browser, so its workers' ports aren't already here. */
function elsewhere(s: ServicesState): boolean {
  return !!s.ssh || !/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}

function describe(svc: ServiceInfo): { who: string; color: string; branch?: string } {
  const w = store.workers.get(svc.workerId);
  return { who: w?.name ?? 'Một nhân viên', color: w?.color ?? '#8d99ae', branch: w?.worktree?.branch };
}

export function openServices() {
  let os = guessOs();
  let picked: number | null = null;
  let copied: number | null = null;
  const body = h('div.body.team.services');
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const tabs = h('div.os-tabs');
  const footer = h('footer', {}, h('span.grow', {}, 'Các đường hầm đi qua văn phòng nên mật khẩu văn phòng vẫn bảo vệ mọi trang. Hãy giữ terminal mở trong khi xem.'));
  const el = h(
    'div.modal',
    { role: 'dialog', 'aria-label': 'Dịch vụ', style: 'width:min(760px,100%)' },
    h('header', {}, h('h2', {}, '🌐 Dịch vụ'), tabs, close),
    body,
    footer,
  );

  const pick = async (svc: ServiceInfo) => {
    const s = store.services;
    picked = svc.port;
    copied = (await copy(onTailnet(s) ? serviceUrl(svc.port) : serviceTunnel(s, svc.port, os))) ? svc.port : null;
    render();
  };

  const render = () => {
    const s = store.services;
    const direct = onTailnet(s);
    tabs.replaceChildren(
      ...(direct ? [] : (Object.keys(OS_LABEL) as Os[])).map((o) =>
        h('button.btn', { type: 'button', class: o === os ? 'on' : '', onclick: () => ((os = o), (copied = null), render()) }, OS_LABEL[o]),
      ),
    );
    footer.firstElementChild!.textContent = direct
      ? 'Mọi liên kết đều đi qua văn phòng nên mọi trang vẫn được bảo vệ bằng bước đăng nhập văn phòng.'
      : 'Các đường hầm đi qua văn phòng nên mật khẩu văn phòng vẫn bảo vệ mọi trang. Hãy giữ terminal mở trong khi xem.';
    body.replaceChildren(
      h(
        'p.note',
        { style: 'margin:0 0 12px' },
        direct
          ? 'Các máy chủ web mà nhân viên đang chạy. Mỗi máy chủ có liên kết riêng trên mạng Tailscale của bạn: mở liên kết hoặc nhấp vào hàng để sao chép cho người khác trong mạng.'
          : 'Các máy chủ web mà nhân viên đang chạy. Nhấp vào một máy chủ để sao chép lệnh mở trên máy tính của bạn — chạy lệnh trong terminal và trang sẽ tự mở.',
      ),
    );
    if (!direct && elsewhere(s)) {
      body.append(
        h(
          'div.svc-auto',
          {},
          h('p', {}, '⚡ Tự động mở tất cả'),
          h(
            'p.note',
            {},
            'Chạy lệnh này trên máy tính của bạn và để nó tiếp tục chạy. Mỗi máy chủ do nhân viên khởi chạy sẽ mở trên cùng cổng ở máy bạn (',
            h('code', {}, 'localhost:5173'),
            ' là cổng của nhân viên), và đóng khi nhân viên dừng máy chủ. Máy tính của bạn cần có lệnh ',
            h('code', {}, 'agent-office'),
            ': xem dòng lệnh cài đặt trong README.',
          ),
          h('div.cmd', {}, h('pre', {}, autoTunnel()), copyButton('Sao chép', () => autoTunnel())),
        ),
      );
    }
    if (!s.items.length) {
      body.append(
        h(
          'div.svc-empty',
          {},
          h('p', {}, 'Chưa có máy chủ nào đang chạy.'),
          h('p.note', {}, 'Khi nhân viên khởi chạy máy chủ web — ', h('code', {}, 'npm run dev'), ', một bản dựng xem trước, ', h('code', {}, 'python -m http.server'), ' — máy chủ sẽ xuất hiện ở đây sau vài giây. Thử nhập lệnh: “khởi chạy máy chủ phát triển ở chế độ nền để chúng ta xem thử”.'),
        ),
      );
      return;
    }
    const list = h('ul.svc-list');
    for (const svc of s.items) {
      const { who, color, branch } = describe(svc);
      const on = picked === svc.port;
      const title = direct ? `Mở ${serviceUrl(svc.port)}` : `Mở ${serviceUrl(svc.port)} (cần đường hầm, trừ khi văn phòng chạy trên máy tính này)`;
      const open = h('a.btn', { href: serviceUrl(svc.port), target: '_blank', rel: 'noopener', title }, 'Mở ↗');
      open.addEventListener('click', (e) => e.stopPropagation());
      const li = h(
        'li',
        { class: on ? 'on' : '', tabindex: 0, role: 'button', title: direct ? 'Sao chép liên kết' : 'Sao chép lệnh tạo đường hầm' },
        h('span.dot', { style: `background:${color}` }),
        h(
          'div.svc-main',
          {},
          h('div.svc-title', {}, svc.title || svc.command),
          h('div.svc-meta', {}, [who, branch ? `🌿 ${branch}` : '', svc.title ? svc.command : '', `đã khởi chạy ${timeAgo(svc.since)}`].filter(Boolean).join(' · ')),
        ),
        h('span.svc-port', {}, `:${svc.port}`),
        open,
      );
      li.addEventListener('click', () => void pick(svc));
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void pick(svc);
        }
      });
      list.append(li);
    }
    body.append(list);

    const svc = s.items.find((i) => i.port === picked);
    if (svc && direct) {
      body.append(
        copied === svc.port
          ? h('p.team-status.ok', {}, `✅ Đã sao chép ${serviceUrl(svc.port)}. Bất kỳ ai trong mạng đã đăng nhập vào văn phòng đều có thể mở.`)
          : h('p.team-status', {}, `Liên kết cho :${svc.port}: ${serviceUrl(svc.port)}`),
      );
    } else if (svc) {
      const cmd = serviceTunnel(s, svc.port, os);
      body.append(
        copied === svc.port
          ? h('p.team-status.ok', {}, `✅ Đã sao chép. Dán vào terminal: lệnh sẽ mở ${serviceUrl(svc.port)} khi đường hầm sẵn sàng.`)
          : h('p.team-status', {}, `Lệnh cho :${svc.port} — chạy trong terminal để mở ${serviceUrl(svc.port)}.`),
        h('div.cmd', {}, h('pre', {}, cmd), copyButton('Sao chép', () => cmd)),
      );
    } else if (picked !== null) {
      body.append(h('p.team-status.error', {}, `Máy chủ trên :${picked} đã dừng.`));
    }
    if (direct) return;
    body.append(
      s.ssh
        ? h('p.note', {}, 'Dùng cùng quyền truy cập SSH với văn phòng. Bạn chưa tự mời mình (vì bạn là người thiết lập văn phòng)? Hãy chạy ', h('code', {}, `${s.deploy ?? 'deploy/aws.sh'} service <port>`), ' để thay thế.')
        : h('p.note', {}, 'Thay ', h('code', {}, 'you@your-server'), ' bằng thông tin bạn dùng để SSH vào máy chạy văn phòng. Nếu văn phòng chạy trên máy tính này, chỉ cần nhấp Mở.'),
    );
  };

  const unsubs = [store.on('services', render), store.on('workers', render)];
  // Keeps "up 5m" fresh.
  const tick = setInterval(render, 30_000);
  const modal = openModal(el, {
    doing: '🌐 đang xem bảng dịch vụ',
    onClose: () => {
      unsubs.forEach((u) => u());
      clearInterval(tick);
    },
  });
  close.addEventListener('click', () => modal.close());
  render();
}
