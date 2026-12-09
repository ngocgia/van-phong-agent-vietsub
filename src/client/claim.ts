// Hiển thị mật khẩu một lần: /claim?t=<token>. Máy chủ xóa bản rõ ngay sau khi trả lời.
const $ = (id: string) => document.getElementById(id)!;
const token = new URLSearchParams(location.search).get('t') ?? '';
// Xóa token dùng một lần khỏi thanh địa chỉ và lịch sử.
history.replaceState(null, '', '/claim');

function fail(msg: string) {
  $('sub').textContent = '';
  $('error').textContent = msg;
  $('login').hidden = false;
}

async function claim() {
  if (!token) return fail('Liên kết này thiếu token nhận mật khẩu.');
  try {
    const res = await fetch('/api/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return fail(body.error ?? 'Không thể mở khóa văn phòng.');
    $('sub').textContent = 'Một việc cuối trước khi bạn vào:';
    $('pw').textContent = body.password;
    $('reveal').hidden = false;
  } catch {
    fail('Không thể kết nối với máy chủ.');
  }
}

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('pw').textContent ?? '');
    $('copy').textContent = 'Đã sao chép ✓';
  } catch {
    getSelection()?.selectAllChildren($('pw'));
  }
});
($('saved') as HTMLInputElement).addEventListener('change', (e) => {
  ($('enter') as HTMLButtonElement).disabled = !(e.target as HTMLInputElement).checked;
});
$('enter').addEventListener('click', () => location.replace('/'));
window.addEventListener('beforeunload', (e) => {
  if (!$('reveal').hidden && !($('saved') as HTMLInputElement).checked) e.preventDefault();
});
void claim();
