// Những gì trình duyệt này ghi nhớ giữa các lần truy cập, trong localStorage: hồ sơ, cài đặt, tầng
// bạn ở gần nhất và vị trí bạn đang đứng. Mọi thao tác đọc và ghi đều bỏ qua lỗi nếu bộ nhớ bị chặn.

import { randomLook, sanitizeLook, type Look } from '../../shared/avatar';

export interface Profile {
  name: string;
  color: string;
  look: Look;
}

const PROFILE_KEY = 'agent-office.profile';
export const AVATAR_COLORS = ['#ff8a5b', '#4f86f7', '#06d6a0', '#ef476f', '#ffd166', '#9d4edd', '#00b4d8', '#f77f00'];

/** Hồ sơ đã lưu của bạn. `look` sẽ thiếu nếu bạn tham gia trước khi có màn hình chọn nhân vật. */
export function loadProfile(): (Omit<Profile, 'look'> & { look?: Look }) | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
    if (p && typeof p.name === 'string' && typeof p.color === 'string') {
      return { name: p.name, color: p.color, look: p.look ? sanitizeLook(p.look, randomLook()) : undefined };
    }
  } catch {
    // bộ nhớ bị chặn
  }
  return null;
}

/** Khi chưa có ngoại hình (look), văn phòng 3D vẫn yêu cầu bạn chọn nhân vật (giao diện 2D chỉ lưu tên). */
export function saveProfile(p: Omit<Profile, 'look'> & { look?: Look }) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    // bộ nhớ bị chặn
  }
}

export type ViewMode = 'first' | 'third';

/** Các bảng bạn có thể hiện hoặc ẩn trên màn hình, từ menu ☰. */
export type HudPanel = 'workers' | 'people' | 'spend' | 'limits' | 'chat' | 'floor';
/** Gọn gàng theo mặc định: chỉ hiện khung chat cho đến khi bạn bật phần còn lại. */
export const HUD_DEFAULTS: Record<HudPanel, boolean> = { workers: false, people: false, spend: false, limits: false, chat: true, floor: false };

/** Cách văn phòng đổ chuông khi một nhân viên cần bạn: tắt hẳn, một lần, hoặc lặp lại liên tục cho đến khi có người mở terminal của nhân viên đó. */
export const NEEDS_YOU_SOUNDS = ['off', 'once', 'remind'] as const;
export type NeedsYouSound = (typeof NEEDS_YOU_SOUNDS)[number];

export interface Settings {
  view: ViewMode;
  /** Âm thanh văn phòng, 0–1. */
  volume: number;
  muted: boolean;
  /** Máy phát nhạc khu nghỉ ngơi, 0–1, tách biệt với âm thanh văn phòng. */
  music: number;
  musicMuted: boolean;
  /** Tiếng lật trang sột soạt khi bạn đọc sách tại giá sách. */
  pageTurns: boolean;
  /** Trò chuyện thoại mặc định tắt tiếng và giữ phím V để nói, thay vì mở mic liên tục. */
  pushToTalk: boolean;
  /** Thông báo trên màn hình khi một nhân viên cần nhập liệu hoặc hoàn thành lúc bạn đang ở tab khác (khi trình duyệt cho phép). */
  notify: boolean;
  /** Chuông báo khi một nhân viên dừng lại để hỏi bạn điều gì đó: tắt hẳn, một lần, hoặc lặp lại mỗi nửa phút cho đến khi có người mở terminal của nhân viên đó. */
  needsYouSound: NeedsYouSound;
  /** Các bảng nào được hiển thị trên màn hình. */
  hud: Record<HudPanel, boolean>;
  /** Các thao tác từ menu ☰ mà bạn đã ghim lên thanh trên cùng, theo id. */
  pins: string[];
}

const SETTINGS_KEY = 'agent-office.settings';
const FLOOR_KEY = 'agent-office.floor';

/** Tầng bạn ở gần nhất, để quay lại đó sau khi tải lại trang. */
export function lastFloor(): string | null {
  try {
    return localStorage.getItem(FLOOR_KEY);
  } catch {
    return null;
  }
}

export function rememberFloor(id: string | null) {
  try {
    if (id) localStorage.setItem(FLOOR_KEY, id);
  } catch {
    // bộ nhớ bị chặn
  }
}

const SPOT_KEY = 'agent-office.spot';

/** Vị trí bạn đang đứng, ở tầng nào (hoặc sân thượng), để quay lại đúng chỗ đó khi bạn vào lại. */
export interface Spot {
  floor: string;
  /** Tên của tầng đó, để thông báo nếu tới lúc quay lại tầng không còn nữa. */
  name: string;
  /** Bản đồ của tòa nhà lúc đó (xem shared/maps): vị trí trên bản đồ khác không tồn tại trên bản đồ này. */
  map?: string;
  /** Đang ngồi trên ngai vàng của tầng. */
  throne?: boolean;
  x: number;
  y: number;
  z: number;
  facing: number;
}

/** Vị trí gần nhất bạn từng đứng, nếu trình duyệt này có lưu. */
export function lastSpot(): Spot | null {
  try {
    const s = JSON.parse(localStorage.getItem(SPOT_KEY) ?? 'null');
    const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    if (s && typeof s.floor === 'string' && s.floor && finite(s.x) && finite(s.y) && finite(s.z) && finite(s.facing)) {
      return { floor: s.floor, name: typeof s.name === 'string' ? s.name : '', ...(typeof s.map === 'string' ? { map: s.map } : {}), ...(s.throne === true ? { throne: true } : {}), x: s.x, y: s.y, z: s.z, facing: s.facing };
    }
  } catch {
    // bộ nhớ bị chặn
  }
  return null;
}

export function rememberSpot(s: Spot) {
  try {
    localStorage.setItem(SPOT_KEY, JSON.stringify(s));
  } catch {
    // bộ nhớ bị chặn
  }
}

export function loadSettings(): Settings {
  const s: Settings = { view: 'first', volume: 0.7, muted: false, music: 0.5, musicMuted: false, pageTurns: true, pushToTalk: false, notify: true, needsYouSound: 'once', hud: { ...HUD_DEFAULTS }, pins: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (saved?.view === 'first' || saved?.view === 'third') s.view = saved.view;
    if (typeof saved?.volume === 'number' && Number.isFinite(saved.volume)) s.volume = Math.max(0, Math.min(1, saved.volume));
    if (typeof saved?.muted === 'boolean') s.muted = saved.muted;
    if (typeof saved?.music === 'number' && Number.isFinite(saved.music)) s.music = Math.max(0, Math.min(1, saved.music));
    if (typeof saved?.musicMuted === 'boolean') s.musicMuted = saved.musicMuted;
    if (typeof saved?.pageTurns === 'boolean') s.pageTurns = saved.pageTurns;
    if (typeof saved?.pushToTalk === 'boolean') s.pushToTalk = saved.pushToTalk;
    if (typeof saved?.notify === 'boolean') s.notify = saved.notify;
    if (NEEDS_YOU_SOUNDS.includes(saved?.needsYouSound)) s.needsYouSound = saved.needsYouSound;
    for (const k of Object.keys(s.hud) as HudPanel[]) if (typeof saved?.hud?.[k] === 'boolean') s.hud[k] = saved.hud[k];
    if (Array.isArray(saved?.pins)) s.pins = saved.pins.filter((p: unknown): p is string => typeof p === 'string').slice(0, 30);
  } catch {
    // bộ nhớ bị chặn
  }
  return s;
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // bộ nhớ bị chặn
  }
}
