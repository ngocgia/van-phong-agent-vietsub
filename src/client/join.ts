export {}; // một mô-đun, để tên trong đó không xung đột với các script của trang khác

// Liên kết mời, /join#<token>: tự tạo tài khoản rồi vào văn phòng. Mã mời nằm trong phần
// fragment, nên không bao giờ xuất hiện trong nhật ký máy chủ hay tiêu đề Referer.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const token = location.hash.slice(1);
const form = $<HTMLFormElement>('form');
const name = $<HTMLInputElement>('name');
const password = $<HTMLInputElement>('password');
const again = $<HTMLInputElement>('again');
const submit = $<HTMLButtonElement>('submit');
const error = $('error');

function fail(msg: string) {
  $('sub').textContent = '';
  form.hidden = true;
  error.textContent = msg;
  $('login').hidden = false;
}

async function post(body: Record<string, unknown>): Promise<{ ok: boolean; body: any }> {
  const res = await fetch('/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, ...body }) });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
}

async function peek() {
  if (!token) return fail('Liên kết này thiếu mã mời. Hãy nhờ người gửi cung cấp liên kết đầy đủ.');
  try {
    const r = await post({ peek: true });
    if (!r.ok) return fail(r.body.error ?? 'Liên kết mời này không hoạt động.');
    const { name: invited, role, by, project } = r.body as { name?: string; role: string; by: string; project: string };
    $('title').textContent = `Tham gia văn phòng ${project}`;
    const sub = $('sub');
    sub.replaceChildren(`${by} đã mời bạn${role === 'admin' ? ' với vai trò ' : '. '}`);
    if (role === 'admin') {
      const pill = document.createElement('span');
      pill.className = 'role';
      pill.textContent = 'admin';
      sub.append(pill, '.');
    }
    sub.append(' Hãy tự tạo tài khoản để vào văn phòng.');
    if (invited) {
      name.value = invited;
      name.readOnly = true;
      name.title = 'Tên được dùng để mời bạn';
    }
    form.hidden = false;
    (invited ? password : name).focus();
  } catch {
    fail('Không thể kết nối đến máy chủ.');
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  error.textContent = '';
  if (password.value !== again.value) {
    error.textContent = "Hai mật khẩu không khớp";
    again.select();
    return;
  }
  submit.disabled = true;
  try {
    const r = await post({ name: name.value.trim(), password: password.value });
    if (!r.ok) {
      error.textContent = r.body.error ?? 'Không thể tạo tài khoản của bạn';
      return;
    }
    try {
      localStorage.setItem('agent-office.login-name', r.body.name);
    } catch {
      // quyền lưu trữ bị chặn
    }
    location.replace('/');
  } catch {
    error.textContent = 'Không thể kết nối đến máy chủ';
  } finally {
    submit.disabled = false;
  }
});

void peek();
