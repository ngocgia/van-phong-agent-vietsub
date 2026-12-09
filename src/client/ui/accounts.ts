import './accounts.css';
import type { AccountInvite, AccountRole, ServerMsg } from '../../shared/protocol';
import type { Net } from '../net';
import { store } from '../state';
import { h, openModal, timeAgo } from './dom';
import { confirmDialog } from './prompt';
import { copyButton } from './team';

export const inviteLink = (v: AccountInvite) => `${location.origin}/join#${v.token}`;

function expiresIn(t: number): string {
  const d = Math.round((t - Date.now()) / 86_400_000);
  return d >= 1 ? `hết hạn sau ${d} ngày${d === 1 ? '' : ''}` : 'hết hạn hôm nay';
}

let onInvited: ((msg: Extract<ServerMsg, { t: 'accounts.invited' }>) => void) | null = null;

export function routeAccountsMessage(msg: ServerMsg) {
  if (msg.t === 'accounts.invited') onInvited?.(msg);
}

/** 🔑 Accounts, for admins: invite people by link, list them, change their role or revoke them. */
export function openAccounts(net: Net) {
  let status: HTMLElement | null = null;
  /** The invite just made, shown big until the next one. */
  let fresh: AccountInvite | null = null;
  const body = h('div.body.team.accounts');
  const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
  const signedInAs = h('span.grow');
  const el = h(
    'div.modal',
    { role: 'dialog', 'aria-label': 'Tài khoản', style: 'width:min(680px,100%)' },
    h('header', {}, h('h2', {}, '🔑 Tài khoản'), close),
    body,
    h('footer', {}, signedInAs),
  );

  const nameInput = h('input', { type: 'text', maxlength: 24, placeholder: 'Tên của họ (không bắt buộc)', 'aria-label': 'Tên của họ', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const roleSelect = h('select', { 'aria-label': 'Vai trò' }, h('option', { value: 'member' }, 'Thành viên'), h('option', { value: 'admin' }, 'Quản trị viên')) as HTMLSelectElement;
  const inviteBtn = h('button.btn.primary', { type: 'submit' }, 'Tạo liên kết mời');
  const form = h('form.invite-row', {}, nameInput, roleSelect, inviteBtn) as HTMLFormElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    inviteBtn.disabled = true;
    net.send({ t: 'accounts.invite', name: nameInput.value.trim() || undefined, role: roleSelect.value as AccountRole });
  });

  const render = () => {
    const s = store.accounts;
    const me = store.me;
    signedInAs.textContent = me.account ? `Bạn đã đăng nhập với tên ${me.account.name} (${me.account.role}).` : "Bạn đã đăng nhập bằng mật khẩu chung của văn phòng.";
    const typing = document.activeElement === nameInput;
    body.replaceChildren();
    if (!s) return body.append(h('p.empty', {}, 'Đang tải…'));

    body.append(
      h('label', {}, 'Mời người khác'),
      form,
      h('p.note', {}, 'Bạn sẽ nhận được liên kết để tạo một tài khoản với tên và mật khẩu riêng. Liên kết chỉ dùng được một lần và hết hạn sau 7 ngày. Để trống tên để người được mời tự chọn.'),
    );
    if (status) body.append(status);
    if (fresh) {
      const v = fresh;
      body.append(h('div.cmd', {}, h('pre', {}, inviteLink(v)), copyButton('Sao chép', () => inviteLink(v))));
    }
    if (store.invites) body.append(h('p.note', {}, 'Ở văn phòng này, trước tiên họ cũng cần có cách truy cập: xem 👥 Mời đồng đội.'));

    const list = h('ul.team-list');
    for (const a of s.accounts) {
      const you = me.account?.name === a.name;
      const seen = a.online ? 'đang ở văn phòng' : a.lastSeenAt ? `hoạt động ${timeAgo(a.lastSeenAt)}` : 'chưa từng vào';
      const role = h('button.btn', { type: 'button', title: a.role === 'admin' ? 'Thu hồi quyền quản trị' : 'Cho phép họ quản lý tài khoản' }, a.role === 'admin' ? 'Đặt làm thành viên' : 'Đặt làm quản trị viên');
      role.addEventListener('click', () => net.send({ t: 'accounts.role', accountId: a.id, role: a.role === 'admin' ? 'member' : 'admin' }));
      const revoke = h('button.btn.danger', { type: 'button', title: `Xóa tài khoản của ${a.name}` }, 'Thu hồi');
      revoke.addEventListener('click', () =>
        confirmDialog(
          `Thu hồi tài khoản của ${a.name}?`,
          `Tài khoản của họ sẽ bị xóa và họ sẽ bị đăng xuất ngay trên mọi thiết bị. Các terminal họ đã dùng vẫn tiếp tục chạy. ${s.sharedPassword ? `Nếu ${a.name} cũng biết mật khẩu chung của văn phòng, họ vẫn có thể dùng mật khẩu đó: hãy tắt bên dưới.` : ''}`,
          'Thu hồi',
          () => net.send({ t: 'accounts.revoke', accountId: a.id }),
        ),
      );
      list.append(
        h(
          'li',
          {},
          h('span.dot', { class: a.online ? 'on' : '', title: seen }),
          h('span.name', {}, a.name, you ? h('span.you', {}, ' (bạn)') : null),
          h('span.role', { class: a.role }, a.role),
          h('span.keys', { title: `Được mời bởi ${a.createdBy}` }, seen),
          you ? null : role,
          you ? null : revoke,
        ),
      );
    }
    if (!s.accounts.length) list.append(h('li.empty', {}, 'Chưa ai có tài khoản'));
    body.append(h('h4', {}, 'Mọi người ', h('span.count', {}, String(s.accounts.length))), list);

    if (s.invites.length) {
      const invites = h('ul.team-list');
      for (const v of s.invites) {
        const cancel = h('button.btn', { type: 'button', title: 'Liên kết sẽ ngừng hoạt động' }, 'Hủy');
        cancel.addEventListener('click', () => {
          if (fresh?.id === v.id) fresh = null;
          net.send({ t: 'accounts.cancel', inviteId: v.id });
        });
        invites.append(
          h(
            'li',
            {},
            h('span.name', {}, v.name ?? h('i', {}, 'họ tự chọn tên')),
            h('span.role', { class: v.role }, v.role),
            h('span.keys', { title: `Được tạo bởi ${v.createdBy} ${timeAgo(v.createdAt)}` }, expiresIn(v.expiresAt)),
            copyButton('Sao chép liên kết', () => inviteLink(v)),
            cancel,
          ),
        );
      }
      body.append(h('h4', {}, 'Lời mời còn hiệu lực ', h('span.count', {}, String(s.invites.length))), invites);
    }

    // The shared password: the old way in, kept as a fallback until everyone has an account.
    const toggle = h('button.btn', { type: 'button', class: s.sharedPassword ? 'danger' : '' }, s.sharedPassword ? 'Tắt' : 'Bật lại');
    const canSwitchOff = me.account?.role === 'admin';
    if (s.sharedPassword && !canSwitchOff) toggle.setAttribute('disabled', '');
    toggle.addEventListener('click', () => {
      if (!s.sharedPassword) return net.send({ t: 'accounts.shared', on: true });
      confirmDialog(
        'Tắt mật khẩu chung?',
        'Từ bây giờ, chỉ những người có tài khoản riêng mới có thể đăng nhập. Tất cả những người đăng nhập bằng mật khẩu chung sẽ bị đăng xuất ngay.',
        'Tắt',
        () => net.send({ t: 'accounts.shared', on: false }),
      );
    });
    body.append(
      h('div.team-head', {}, h('h4', {}, 'Mật khẩu chung của văn phòng'), toggle),
      h(
        'p.note',
        {},
        s.sharedPassword
          ? 'Đang bật. Bất kỳ ai biết mật khẩu đều có thể vào với quyền quản trị và chọn tên tùy ý. Khi mọi người đã có tài khoản, hãy tắt mật khẩu chung để việc thu hồi tài khoản thực sự chặn họ truy cập.'
          : 'Đang tắt: chỉ tài khoản mới có thể đăng nhập. Nếu tất cả quản trị viên đều bị chặn truy cập, hãy chạy agent-office accounts password on trên máy của văn phòng.',
        s.sharedPassword && !canSwitchOff ? h('b', {}, ' Hãy tạo tài khoản quản trị cho mình và đăng nhập bằng tài khoản đó trước khi tắt.') : null,
      ),
    );
    if (typing) nameInput.focus();
  };

  onInvited = (msg) => {
    inviteBtn.disabled = false;
    if (msg.error || !msg.invite) {
      status = h('p.team-status.error', {}, msg.error ?? 'Không thể tạo lời mời');
      return render();
    }
    fresh = msg.invite;
    nameInput.value = '';
    status = h('p.team-status.ok', {}, `✅ Gửi liên kết này cho ${msg.invite.name ?? 'họ'}. Liên kết chỉ dùng được một lần và hết hạn sau 7 ngày.`);
    render();
  };
  // No longer an admin (someone changed your role): the list isn't yours to see any more.
  const unsubs = [store.on('accounts', render), store.on('me', () => (store.me.admin ? render() : modal.close()))];
  const modal = openModal(el, {
    onClose: () => {
      unsubs.forEach((u) => u());
      onInvited = null;
    },
  });
  close.addEventListener('click', () => modal.close());
  render();
  setTimeout(() => nameInput.focus(), 30);
  net.send({ t: 'accounts.get' });
}
