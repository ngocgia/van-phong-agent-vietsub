export {}; // là mô-đun để các tên không trùng với mã lệnh của các trang khác

const form = document.getElementById('form') as HTMLFormElement;
const nameRow = document.getElementById('name-row') as HTMLLabelElement;
const nameInput = document.getElementById('name') as HTMLInputElement;
const nameNote = document.getElementById('name-note') as HTMLParagraphElement;
const sub = document.getElementById('sub') as HTMLParagraphElement;
const input = document.getElementById('password') as HTMLInputElement;
const error = document.getElementById('error') as HTMLParagraphElement;
const submit = document.getElementById('submit') as HTMLButtonElement;

const NAME_KEY = 'agent-office.login-name';
/** Đích đến sau khi đăng nhập: giao diện 2D nếu đang định đến đó (xem loginUrl trong net.ts), nếu không thì vào văn phòng. */
const NEXT = new URLSearchParams(location.search).get('next') === '/lite' ? '/lite' : '/';

// Liên kết đăng nhập từ terminal của văn phòng (/login#key=…): chỉ dùng một lần, nên xóa khỏi
// thanh địa chỉ và đổi lấy một phiên. Khóa nằm sau dấu # nên không bao giờ vào nhật ký máy chủ.
const linkKey = new URLSearchParams(location.hash.slice(1)).get('key');
if (linkKey) {
  history.replaceState(null, '', location.pathname + location.search);
  void fetch('/api/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: linkKey }) })
    .then(async (res) => {
      if (res.ok) return location.replace(NEXT);
      error.textContent = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Không thể đăng nhập';
    })
    .catch(() => void (error.textContent = 'Không thể kết nối đến máy chủ'));
}

// Yêu cầu tên khi mọi người đã có tài khoản; tên là tùy chọn khi mật khẩu chung vẫn dùng được.
void fetch('/api/login', { cache: 'no-store' })
  .then((r) => r.json())
  .then(({ accounts, shared }: { accounts: boolean; shared: boolean }) => {
    if (!accounts && shared) return;
    nameRow.hidden = false;
    nameInput.required = !shared;
    nameNote.hidden = !shared;
    sub.textContent = shared ? 'Cốc cốc. Ai đấy?' : 'Cốc cốc. Ai đấy? Đăng nhập bằng tài khoản của bạn.';
    try {
      nameInput.value = localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      // bộ nhớ bị chặn
    }
    (nameInput.value ? input : nameInput).focus();
  })
  .catch(() => {});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  error.textContent = '';
  submit.disabled = true;
  const name = nameRow.hidden ? '' : nameInput.value.trim();
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, password: input.value }),
    });
    if (res.ok) {
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        // bộ nhớ bị chặn
      }
      location.href = NEXT;
      return;
    }
    const body = await res.json().catch(() => ({}));
    error.textContent = body.error ?? 'Không thể đăng nhập';
    input.select();
  } catch {
    error.textContent = 'Không thể kết nối đến máy chủ';
  } finally {
    submit.disabled = false;
  }
});
