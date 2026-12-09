import './signins.css';
import type { SignInKind, SignInState } from '../../shared/protocol';
import type { Net } from '../net';
import { store } from '../state';
import { h, openModal, type Modal } from './dom';
import { confirmDialog } from './prompt';
import { copyButton } from './team';

const NAMES: Record<SignInKind, string> = { claude: 'Claude', github: 'GitHub' };

let open: { modal: Modal; say(why?: string): void } | null = null;

/**
 * 🔐 Your sign-ins: the Claude plan your workers run on and the GitHub account the office acts as
 * for you, both your own (see server/signins.ts). The office runs the sign-in itself and hands you
 * the page to open; or paste a token; admins may use the office machine's own instead.
 * `why` says what sent you here (hiring a worker before signing in, say).
 */
export function openSignIns(net: Net, why?: string) {
  if (open) return open.say(why);
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const banner = h('p.team-status', { hidden: true });
  const cards = h('div.signins');
  const el = h(
    'div.modal',
    { role: 'dialog', 'aria-label': 'Thông tin đăng nhập của bạn', style: 'width:min(640px,100%)' },
    h('header', {}, h('h2', {}, '🔐 Thông tin đăng nhập của bạn'), close),
    h(
      'div.body.team',
      {},
      h('p.note.lead', {}, 'Nhân viên của bạn sử dụng gói Claude của bạn, và văn phòng thao tác trên GitHub thay bạn: bình luận, hợp nhất và pull request đều mang tên bạn. Chỉ nhân viên của bạn sử dụng các tài khoản này.'),
      banner,
      cards,
      h('p.note', {}, 'Hoặc mở 🐚 shell tại bất kỳ bàn nào: shell chạy dưới tài khoản của bạn, nên ', h('code', {}, 'claude auth login'), ' và ', h('code', {}, 'gh auth login'), ' nhập tại đó cũng giúp bạn đăng nhập.'),
    ),
  );

  // Kept across renders, so a half-typed code or token survives the next update.
  const inputs = {
    code: h('input', { type: 'text', placeholder: 'Dán mã vào đây', 'aria-label': 'Mã từ trang đăng nhập', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement,
    claude: h('input', { type: 'password', placeholder: 'sk-ant-oat01-…', 'aria-label': 'Token Claude', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement,
    github: h('input', { type: 'password', placeholder: 'ghp_… hoặc github_pat_…', 'aria-label': 'Token GitHub', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement,
  };

  const say = (text?: string) => {
    banner.hidden = !text;
    banner.textContent = text ?? '';
  };

  const button = (label: string, onClick: () => void, cls = '') => {
    const b = h('button.btn', { type: 'button', class: cls }, label);
    b.addEventListener('click', onClick);
    return b;
  };

  const tokenRow = (which: SignInKind) => {
    const input = inputs[which];
    const save = h('button.btn', { type: 'submit' }, 'Lưu');
    const form = h('form.invite-row', {}, input, save) as HTMLFormElement;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const token = input.value.trim();
      if (!token) return input.focus();
      net.send({ t: 'signins.token', which, token });
      input.value = '';
    });
    return form;
  };

  const card = (which: SignInKind, s: SignInState, office: boolean) => {
    const status =
      s.status === 'ok'
        ? h('span.signin-who.ok', {}, '✅ ', s.how === 'office' ? `Tài khoản của văn phòng${s.who ? ` (${s.who})` : ''}` : (s.who ?? 'Đã đăng nhập'))
        : s.status === 'busy'
          ? h('span.signin-who', {}, '⏳ Đang đăng nhập…')
          : h('span.signin-who.none', {}, 'Chưa đăng nhập');
    const head = h('div.team-head', {}, h('h4', {}, which === 'claude' ? '✳️ Claude' : '🐙 GitHub'), status);
    const body = h('div.signin-body');
    const box = h('section.signin', { class: s.status }, head, body);
    if (s.error) body.append(h('p.team-status.error', {}, s.error));

    if (s.pending) {
      const url = s.pending.url && /^https:\/\//.test(s.pending.url) ? s.pending.url : undefined;
      if (!url) {
        body.append(h('p.note', {}, `Đang bắt đầu đăng nhập ${NAMES[which]}…`));
      } else if (which === 'claude') {
        const send = h('button.btn.primary', { type: 'submit' }, s.pending.sent ? 'Đang kiểm tra…' : 'Gửi');
        if (s.pending.sent) send.setAttribute('disabled', '');
        const form = h('form.invite-row', {}, inputs.code, send) as HTMLFormElement;
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const code = inputs.code.value.trim();
          if (!code) return inputs.code.focus();
          net.send({ t: 'signins.code', code });
          inputs.code.value = '';
        });
        body.append(
          h('ol.signin-steps', {}, h('li', {}, h('a.btn.primary', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Mở trang đăng nhập Claude ↗'), ' và đăng nhập bằng tài khoản của bạn.'), h('li', {}, 'Trang sẽ hiển thị một mã. Dán mã vào đây:', form)),
        );
      } else {
        const code = s.pending.code ?? '';
        body.append(
          h(
            'ol.signin-steps',
            {},
            h('li', {}, 'Sao chép mã dùng một lần của bạn:', h('div.cmd', {}, h('pre.signin-code', {}, code), copyButton('Sao chép', () => code))),
            h('li', {}, h('a.btn.primary', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Mở github.com/login/device ↗'), ' và nhập mã tại đó.'),
            h('li', {}, 'Thông tin sẽ tự cập nhật khi GitHub xác nhận.'),
          ),
        );
      }
      body.append(h('div.signin-actions', {}, button('Hủy', () => net.send({ t: 'signins.cancel', which }))));
      return box;
    }

    if (s.status === 'ok') {
      const change = button(s.how === 'office' ? 'Dùng tài khoản của tôi' : 'Đăng xuất', () => {
        if (s.how === 'office') return net.send({ t: 'signins.signout', which });
        confirmDialog(`Đăng xuất khỏi ${NAMES[which]}?`, which === 'claude' ? 'Nhân viên bạn thuê từ bây giờ cần đăng nhập lại. Những nhân viên đang chạy vẫn tiếp tục làm việc.' : 'Văn phòng sẽ ngừng thao tác trên GitHub thay bạn cho đến khi bạn đăng nhập lại.', 'Đăng xuất', () => net.send({ t: 'signins.signout', which }));
      });
      body.append(h('div.signin-actions', {}, change));
      return box;
    }

    // Not signed in (or busy looking): the ways in.
    const start = button(`Đăng nhập bằng ${NAMES[which]}`, () => net.send({ t: 'signins.start', which }), 'primary');
    const actions = h('div.signin-actions', {}, start);
    if (office) actions.append(button('Dùng tài khoản của văn phòng', () => net.send({ t: 'signins.office', which })));
    body.append(
      actions,
      which === 'claude'
        ? h('p.note', {}, 'Hoặc dán token: chạy ', h('code', {}, 'claude setup-token'), ' trên máy tính của bạn (hoặc dùng khóa API Anthropic).')
        : h('p.note', {}, 'Hoặc dán token GitHub (', h('a', { href: 'https://github.com/settings/tokens/new?scopes=repo,read:org,workflow&description=Agent%20Office', target: '_blank', rel: 'noopener noreferrer' }, 'tạo token'), ' với các quyền repo, read:org và workflow).'),
      tokenRow(which),
    );
    return box;
  };

  const render = () => {
    const s = store.signins;
    const typing = document.activeElement;
    cards.replaceChildren();
    if (!s) {
      cards.append(h('p.empty', {}, store.me.account ? 'Đang tải…' : 'Khi dùng mật khẩu chung của văn phòng, nhân viên sử dụng tài khoản đăng nhập của văn phòng.'));
      return;
    }
    cards.append(card('claude', s.claude, s.office), card('github', s.github, s.office));
    if (typing instanceof HTMLInputElement && Object.values(inputs).includes(typing) && typing.isConnected) typing.focus();
    // Once both are sorted, whatever sent you here is too.
    if (s.claude.status === 'ok' && s.github.status === 'ok') say();
  };

  const unsub = store.on('signins', render);
  const modal = openModal(el, {
    onClose: () => {
      unsub();
      open = null;
    },
  });
  close.addEventListener('click', () => modal.close());
  open = { modal, say };
  say(why);
  render();
  net.send({ t: 'signins.get' });
}

/** Whether the panel should greet someone who just came in: their Claude sign-in still to do. */
export function needsSigningIn(): boolean {
  const s = store.signins;
  return !!store.me.account && !!s && s.claude.status === 'none' && s.claude.how === 'login';
}
