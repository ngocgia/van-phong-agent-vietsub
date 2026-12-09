import './ui.css';
import { isDocPath, resolveDocLink, type DocFile, type DocList, type DocText } from '../../../shared/docs';
import { clip, h, openModal, setDoing, timeAgo, toast } from '../../ui/dom';
import { markdownFile } from '../../ui/markdown';

// Giá sách: mọi tệp Markdown trong dự án của tầng, để đọc ngay trong văn phòng.
// Ô lọc phía trên danh sách tìm tài liệu khi bạn nhập (các chữ cái đúng thứ tự, không nhất thiết
// liền nhau; thêm từ để lọc kỹ hơn), dùng ↑ ↓ và Enter để mở, rồi đọc bên cạnh danh sách,
// hiển thị như trên GitHub: liên kết tới tài liệu khác mở ngay tại đây, ảnh lấy từ dự án,
// và menu mục lục chuyển tới tiêu đề. Khi cửa sổ mở, nhân vật của bạn đọc một cuốn sách mở.

const LAST_KEY = 'agent-office.bookshelf';

export interface ShelfDeps {
  /** Tầng chứa dự án và tên dự án. */
  floor: string;
  project?: string;
  /** Dự án trên GitHub, dùng cho liên kết tới các tệp không phải tài liệu. */
  repoUrl?: string;
  /** Bạn lật trang (mở tài liệu hoặc cuộn hết một màn hình): sách trên tay cũng lật một trang. */
  onTurn(): void;
  /** Lật trang có phát âm thanh hay không (cài đặt ⚙️), và nút 🔈 phía trên để bật hoặc tắt. */
  pageSound: boolean;
  onPageSound(on: boolean): void;
}

/** Tài liệu qua bộ lọc: mức độ khớp và các chữ cái khớp trong tiêu đề và đường dẫn. */
interface Hit {
  doc: DocFile;
  score: number;
  title: Set<number>;
  path: Set<number>;
}

const nameOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** Vị trí các chữ cái của `q` (chữ thường) trong `text`, theo thứ tự: liền nhau nếu được, nếu không thì sớm nhất có thể. */
function find(q: string, text: string): number[] | null {
  const lower = text.toLowerCase();
  const at = lower.indexOf(q);
  if (at >= 0) return Array.from(q, (_, i) => at + i);
  const out: number[] = [];
  for (let j = 0; j < lower.length && out.length < q.length; j++) if (lower[j] === q[out.length]) out.push(j);
  return out.length === q.length ? out : null;
}

/** Độ khớp của kết quả: liền nhau tốt hơn rải rác, đầu từ tốt hơn giữa từ. */
function rate(at: number[], text: string): number {
  let score = 0;
  for (let k = 0; k < at.length; k++) {
    const p = at[k];
    const prev = text[p - 1] ?? '';
    if (p === 0 || /[\s/_.-]/.test(prev) || (/[a-z]/.test(prev) && /[A-Z]/.test(text[p]))) score += 8;
    if (k > 0) score += at[k - 1] === p - 1 ? 5 : -Math.min(6, p - at[k - 1] - 1) * 0.5;
  }
  return score - at[0] * 0.05;
}

/** Tài liệu khớp mọi từ trong `query`, khớp nhất trước; nếu không có từ thì lấy tất cả theo thứ tự trên giá. */
export function filterDocs(files: DocFile[], query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return shelfOrder(files).map((doc) => ({ doc, score: 0, title: new Set(), path: new Set() }));
  const hits: Hit[] = [];
  for (const doc of files) {
    const name = nameOf(doc.path);
    const dir = doc.path.length - name.length;
    const hit: Hit = { doc, score: 0, title: new Set(), path: new Set() };
    let all = true;
    for (const w of words) {
      // Tên tệp có trọng số cao nhất, rồi đến tiêu đề, sau đó là mọi vị trí trong đường dẫn.
      const inName = find(w, name);
      const inTitle = doc.title ? find(w, doc.title) : null;
      const inPath = inName ? null : find(w, doc.path);
      const options: [number, () => void][] = [];
      if (inName) options.push([rate(inName, name) + 20, () => inName.forEach((i) => hit.path.add(dir + i))]);
      if (inTitle) options.push([rate(inTitle, doc.title!) + 10, () => inTitle.forEach((i) => hit.title.add(i))]);
      if (inPath) options.push([rate(inPath, doc.path), () => inPath.forEach((i) => hit.path.add(i))]);
      if (!options.length) {
        all = false;
        break;
      }
      const best = options.reduce((a, b) => (b[0] > a[0] ? b : a));
      hit.score += best[0];
      best[1]();
    }
    if (all) hits.push(hit);
  }
  return hits.sort((a, b) => b.score - a.score || a.doc.path.length - b.doc.path.length || a.doc.path.localeCompare(b.doc.path));
}

/** Tài liệu ở gốc dự án trước (README đứng đầu), rồi đến từng thư mục theo thứ tự đường dẫn. */
function shelfOrder(files: DocFile[]): DocFile[] {
  const rank = (p: string) => (p.includes('/') ? 2 : /^readme\./i.test(p) ? 0 : 1);
  return [...files].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
}

/** `text` với các chữ cái tại `at` được đánh dấu. */
function marked(text: string, at: Set<number>): (string | HTMLElement)[] {
  if (!at.size) return [text];
  const out: (string | HTMLElement)[] = [];
  let run = '';
  let on = false;
  for (let i = 0; i <= text.length; i++) {
    const hit = at.has(i);
    if (i === text.length || hit !== on) {
      if (run) out.push(on ? h('mark', {}, run) : run);
      run = '';
      on = hit;
    }
    if (i < text.length) run += text[i];
  }
  return out;
}

/** Điểm neo tiêu đề theo cách GitHub tạo: chữ thường, bỏ dấu câu, đổi khoảng trắng thành dấu gạch nối. */
function slug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

function size(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
}

function lastRead(floor: string): string | undefined {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}')[floor];
  } catch {
    return undefined;
  }
}

function rememberRead(floor: string, path: string) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}');
    all[floor] = path;
    localStorage.setItem(LAST_KEY, JSON.stringify(all));
  } catch {
    // Chế độ riêng tư hoặc bộ nhớ đầy: sẽ không mở lại vị trí đọc trước đó.
  }
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export function openBookshelf(deps: ShelfDeps) {
  const { floor, repoUrl } = deps;
  const q = (params: Record<string, string>) => new URLSearchParams({ floor, ...params }).toString();

  const filter = h('input', { type: 'text', placeholder: 'Lọc tài liệu…', 'aria-label': 'Lọc tài liệu', spellcheck: 'false', autocomplete: 'off' }) as HTMLInputElement;
  const count = h('div.bs-count', {}, 'Đang tìm trên giá sách…');
  const list = h('ul.bs-list', { role: 'listbox', 'aria-label': 'Tài liệu' });
  const crumbs = h('div.bs-crumbs');
  const meta = h('div.bs-meta');
  const toc = h('select.bs-toc', { 'aria-label': 'Chuyển đến tiêu đề', title: 'Chuyển đến tiêu đề' }) as HTMLSelectElement;
  const page = h('div.bs-page', { tabindex: -1 });
  let pageSound = deps.pageSound;
  const soundBtn = h('button.btn.bs-sound', { type: 'button', 'aria-label': 'Âm thanh lật trang' });
  const paintSound = () => {
    soundBtn.textContent = pageSound ? '🔈' : '🔇';
    soundBtn.title = pageSound ? 'Trang phát tiếng sột soạt khi lật: nhấp để tắt' : 'Lật trang không có tiếng: nhấp để nghe tiếng sột soạt';
    soundBtn.setAttribute('aria-pressed', String(pageSound));
  };
  paintSound();
  soundBtn.addEventListener('click', () => {
    pageSound = !pageSound;
    deps.onPageSound(pageSound);
    paintSound();
  });
  const el = h(
    'div.modal.bookshelf',
    { role: 'dialog', 'aria-label': 'Giá sách' },
    h('header', {}, h('h2', {}, '📚 Giá sách', deps.project ? h('span.bs-project', {}, ` · ${deps.project}`) : ''), soundBtn),
    h(
      'div.body',
      {},
      h('aside.bs-side', {}, h('div.bs-find', {}, filter), count, list),
      h('article.bs-reader', {}, h('div.bs-bar', {}, crumbs, meta, toc), page),
    ),
  );
  toc.hidden = true;
  page.append(h('div.bs-empty', {}, h('span.spinner')));

  let files: DocFile[] = [];
  let shown: Hit[] = [];
  /** Mục trong `shown` đang được chọn bằng ↑ ↓. */
  let sel = 0;
  /** Tài liệu đang mở và số thứ tự mỗi lần mở, để bỏ kết quả chậm đã bị yêu cầu mới vượt qua. */
  let current: string | null = null;
  let opening = 0;
  /** Vị trí trang ở lần lật trước (xem trình xử lý cuộn). */
  let turnedAt = 0;

  const modal = openModal(el, { doing: '📚 tại giá sách', reading: true });

  const renderList = () => {
    count.textContent = !files.length ? '' : filter.value.trim() ? `${shown.length} trên ${files.length} tài liệu` : `${files.length} tài liệu${files.length === 1 ? '' : ''}`;
    list.replaceChildren(
      ...shown.map((hit, i) => {
        const { doc } = hit;
        const title = doc.title ?? nameOf(doc.path);
        const li = h(
          'li.bs-item',
          { role: 'option', 'aria-selected': String(i === sel), class: `${i === sel ? 'sel' : ''} ${doc.path === current ? 'open' : ''}`, title: doc.path },
          h('div.bs-title', {}, ...(doc.title ? marked(title, hit.title) : marked(title, new Set([...hit.path].map((p) => p - (doc.path.length - title.length)))))),
          h('div.bs-path', {}, ...marked(doc.path, hit.path)),
        );
        li.addEventListener('mousedown', (e) => e.preventDefault());
        li.addEventListener('click', () => {
          sel = i;
          void openDoc(doc.path);
        });
        return li;
      }),
    );
    if (!files.length) list.append(h('li.bs-none', {}, 'Dự án này chưa có tệp Markdown nào.'));
    else if (!shown.length) list.append(h('li.bs-none', {}, 'Không có tài liệu phù hợp.'));
  };

  const refilter = () => {
    shown = filterDocs(files, filter.value);
    sel = 0;
    renderList();
    list.scrollTop = 0;
  };

  const move = (by: number) => {
    if (!shown.length) return;
    sel = (sel + by + shown.length) % shown.length;
    renderList();
    list.children[sel]?.scrollIntoView({ block: 'nearest' });
  };

  filter.addEventListener('input', refilter);
  filter.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = shown[sel];
      if (hit) void openDoc(hit.doc.path);
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      // Cuộn trang thay vì ô nhập: đọc tiếp mà không rời ô lọc.
      e.preventDefault();
      page.scrollBy({ top: (e.key === 'PageDown' ? 1 : -1) * page.clientHeight * 0.85, behavior: 'smooth' });
    }
  });

  /** Cuộn đến tiêu đề (hoặc điểm neo có tên) mà `hash` chỉ định trong tài liệu đang mở. */
  const jump = (hash: string) => {
    if (!hash) return page.scrollTo({ top: 0 });
    let id = hash;
    try {
      id = decodeURIComponent(hash);
    } catch {
      // Hóa ra không được mã hóa.
    }
    id = id.replace(/^user-content-/, '');
    const esc = CSS.escape(id);
    const at = page.querySelector(`[data-anchor="${esc}"]`) ?? page.querySelector(`[data-anchor="${CSS.escape(id.toLowerCase())}"]`) ?? page.querySelector(`[id="${esc}"], [name="${esc}"]`);
    at?.scrollIntoView({ block: 'start' });
  };

  /** Trỏ liên kết và ảnh trong tài liệu về dự án: tài liệu khác mở tại đây, phần còn lại trên GitHub. */
  const wire = (body: HTMLElement, path: string) => {
    const seen = new Map<string, number>();
    const heads: { level: number; text: string; anchor: string }[] = [];
    for (const hd of body.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
      const base = slug(hd.textContent ?? '');
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      const anchor = n ? `${base}-${n}` : base;
      hd.dataset.anchor = anchor;
      const level = Number(hd.tagName[1]);
      if (level <= 3 && hd.textContent?.trim()) heads.push({ level, text: hd.textContent.trim(), anchor });
    }
    for (const a of body.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const to = resolveDocLink(path, a.getAttribute('href') ?? '');
      if (!to) continue;
      if (to.path === path || isDocPath(to.path)) {
        a.removeAttribute('target');
        a.dataset.doc = to.path;
        a.dataset.hash = to.hash;
      } else if (repoUrl) {
        a.href = `${repoUrl}/blob/HEAD/${to.path.split('/').map(encodeURIComponent).join('/')}${to.hash ? `#${to.hash}` : ''}`;
      } else {
        a.removeAttribute('href');
        a.title = to.path;
      }
    }
    for (const img of body.querySelectorAll<HTMLImageElement>('img[src]')) {
      const to = resolveDocLink(path, img.getAttribute('src') ?? '');
      if (to) img.src = `/api/docs/picture?${q({ path: to.path })}`;
    }
    toc.replaceChildren(h('option', { value: '' }, '☰ Mục lục'), ...heads.map((x) => h('option', { value: x.anchor }, `${' '.repeat(x.level - 1)}${clip(x.text, 60)}`)));
    toc.hidden = heads.length < 3;
  };

  const openDoc = async (path: string, hash = '') => {
    if (path === current) return jump(hash);
    const mine = ++opening;
    let doc: DocText;
    try {
      doc = await getJson<DocText>(`/api/docs/file?${q({ path })}`);
    } catch (err) {
      if (mine !== opening) return;
      toast(`📚 Không thể mở ${nameOf(path)}: ${(err as Error).message}`, 'warn');
      if (!current) page.replaceChildren(h('div.bs-empty', {}, `Không thể mở ${path}.`));
      return;
    }
    if (mine !== opening || !el.isConnected) return;
    current = path;
    rememberRead(floor, path);
    const info = files.find((f) => f.path === path);
    const body = doc.text.trim() ? markdownFile(doc.text) : h('div.md', {}, h('p.none', {}, 'Tệp này trống.'));
    wire(body, path);
    page.replaceChildren(body);
    const dir = path.slice(0, path.length - nameOf(path).length);
    crumbs.replaceChildren(dir ? h('span.dir', {}, dir) : '', nameOf(path));
    crumbs.title = path;
    const words = doc.text.split(/\s+/).filter(Boolean).length;
    meta.replaceChildren(
      [`${Math.max(1, Math.round(words / 220))} phút đọc`, info ? size(info.size) : '', info ? `cập nhật ${timeAgo(info.mtime)}` : ''].filter(Boolean).join(' · '),
      repoUrl ? h('a', { href: `${repoUrl}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`, target: '_blank', rel: 'noopener noreferrer', title: 'Mở trên GitHub' }, 'GitHub ↗') : '',
    );
    turnedAt = 0;
    jump(hash);
    renderList();
    setDoing(modal, `📚 đang đọc ${info?.title ?? nameOf(path)}`);
    deps.onTurn();
  };

  page.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-doc]') : null;
    if (!a) return;
    e.preventDefault();
    void openDoc(a.dataset.doc!, a.dataset.hash ?? '');
  });
  // Mỗi khi bạn đọc hết một màn hình, sách trên tay lật một trang.
  page.addEventListener('scroll', () => {
    if (Math.abs(page.scrollTop - turnedAt) < page.clientHeight * 0.8) return;
    turnedAt = page.scrollTop;
    deps.onTurn();
  });
  toc.addEventListener('change', () => {
    jump(toc.value);
    toc.value = '';
  });

  // Chờ một chút để phím E dùng mở giá sách không bị nhập vào ô.
  setTimeout(() => filter.focus(), 30);
  getJson<DocList>(`/api/docs?${q({})}`)
    .then((r) => {
      if (!el.isConnected) return;
      files = r.files;
      refilter();
      if (r.more) count.textContent += ` (${files.length} tài liệu đầu tiên)`;
      const start = [lastRead(floor), ...shelfOrder(files).map((f) => f.path)].find((p) => p && files.some((f) => f.path === p));
      if (start) void openDoc(start);
      else page.replaceChildren(h('div.bs-empty', {}, '📭 Chưa có gì để đọc: dự án này chưa có tệp Markdown nào.'));
    })
    .catch((err: Error) => {
      if (!el.isConnected) return;
      count.textContent = '';
      page.replaceChildren(h('div.bs-empty', {}, `Không thể tìm trên giá sách: ${err.message}`));
    });
}
