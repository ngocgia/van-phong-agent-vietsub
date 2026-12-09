/**
 * HUD: vài nút trên thanh trên cùng, các mục còn lại trong menu ☰ (Tab), nhấn H để xem cách điều khiển
 * và F để treo tranh; dự án ở góc (nhấp để xem các tầng); phần Cài đặt và
 * nhân vật của bạn.
 */
import { ROOF } from '../../../shared/rooftop';
import type { Ctx } from '../../core/context';
import type { CoreState } from '../../core/ctx';
import { builtFloors } from '../../core/floors';
import type { Parts } from '../../core/parts';
import { waitingInOrder, waitingLabel } from '../../nextup';
import { saveSettings, store } from '../../state';
import { openAccounts } from '../../ui/accounts';
import { openBoard } from '../../ui/boards';
import { openCharacter } from '../../ui/character';
import { $ } from '../../ui/dom';
import { toggleFloorMenu } from '../../ui/floormenu';
import { openHelp } from '../../ui/hud';
import { mountHud } from '../../ui/menu';
import { openServices } from '../../ui/services';
import { openSettings, type SettingsPane } from '../../ui/settings';
import { needsSigningIn, openSignIns } from '../../ui/signins';
import { openTeam } from '../../ui/team';
import { openUpgrade } from '../../ui/upgrade';
import { openWhiteboard } from '../whiteboard/ui';
import { describeSky } from '../../world/sky';

export type HudParts = Pick<Parts, 'worlds' | 'place' | 'travel' | 'you' | 'actions' | 'waiting' | 'meeting' | 'bookshelf' | 'hanging' | 'talk' | 'notifier'>;

/** Lắng nghe thao tác nhấp vào HUD và dự án, đăng ký các mục HUD theo dõi (xem mountHud), và gán phím Tab, H và F. */
export function installHud(ctx: Ctx, core: CoreState, parts: HudParts) {
  const { net, voice, settings, player, sound } = ctx;
  const { inOffice } = parts.worlds;
  const { travel, waiting, actions, hanging, talk } = parts;

  // Các nút không được giữ tiêu điểm, nếu không phím Space (nhảy) sẽ kích hoạt chúng lần nữa.
  $('hud').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (btn) setTimeout(() => btn.blur(), 0);
  });
  // Dự án ở góc là tầng bạn đang ở; nhấp để xem danh sách các tầng có thể đến.
  $('project').addEventListener('click', () => {
    if (!store.floor) return travel.showElevator();
    toggleFloorMenu($('project'), { go: travel.switchFloor, indoors: () => (!inOffice() && !core.upTop) || parts.place.indoors(), elevator: travel.showElevator, roof: inOffice() ? () => travel.ride(ROOF) : null });
  });

  // ---- HUD: vài nút trên thanh trên cùng, các mục còn lại trong menu ☰ ----------------------------
  const waitingNow = () => waitingInOrder(store.workers.values());
  const noMedia = () => (window.isSecureContext ? undefined : 'Trò chuyện thoại và chia sẻ màn hình cần HTTPS hoặc localhost — dùng proxy TLS, --self-signed hoặc đường hầm SSH');
  const hud = mountHud(
    [
      { id: 'issues', icon: '📌', label: 'Vấn đề', section: 'Open', count: () => store.issues.items.filter((i) => i.state === 'OPEN').length, run: () => openBoard('issues', net, actions.boardActions()) },
      { id: 'pulls', icon: '🔀', label: 'Yêu cầu hợp nhất', section: 'Open', count: () => store.pulls.items.filter((p) => p.state === 'OPEN').length, run: () => openBoard('pulls', net, actions.boardActions()) },
      { id: 'queue', icon: '📋', label: 'Hàng đợi tác vụ', section: 'Open', count: () => store.queue.tasks.filter((t) => t.status !== 'done').length, title: () => 'Các vấn đề và tác vụ đang chờ nhân viên', run: waiting.showQueue },
      { id: 'services', icon: '🌐', label: 'Dịch vụ', section: 'Open', count: () => store.services.items.length, title: () => 'Các máy chủ web nhân viên đang chạy', run: () => openServices() },
      { id: 'whiteboard', icon: '📝', label: 'Bảng trắng', section: 'Open', title: () => 'Cùng vẽ theo thời gian thực', run: () => openWhiteboard(net) },
      // Hiển thị trên thanh trên cùng khi đang họp: nội dung đang được xử lý trong phòng họp.
      {
        id: 'meeting',
        icon: '🤝',
        label: 'Phòng họp',
        section: 'Open',
        status: () => store.meeting.current?.status === 'running',
        chip: () => 'Đang họp',
        title: () => 'Mở cuộc họp: các nhân viên cùng giải quyết một câu hỏi hoặc tác vụ',
        run: () => parts.meeting.showMeeting(),
      },
      { id: 'search', icon: '🔎', label: 'Tìm kiếm', section: 'Open', key: '/', title: () => 'Tìm kiếm trong trò chuyện và mọi terminal', run: waiting.showSearch },
      // Văn phòng có kệ sách để chứa tài liệu; bản đồ riêng có thể không có.
      { id: 'docs', icon: '📚', label: 'Tài liệu', section: 'Open', shown: () => !inOffice(), title: () => 'Đọc tài liệu của dự án', run: parts.bookshelf.showBookshelf },
      { id: 'elevator', icon: '🛗', label: () => (inOffice() ? 'Thang máy' : 'Các tầng'), section: 'Open', count: () => store.floors.reduce((n, f) => n + (f.id === store.floor ? 0 : f.waiting), 0), title: () => (inOffice() ? 'Đi đến dự án khác' : 'Đi đến dự án khác hoặc thêm dự án'), run: travel.showElevator },
      { id: 'roof', icon: '🍸', label: 'Quầy bar sân thượng', section: 'Open', shown: () => !core.upTop && inOffice() && builtFloors().length > 0, title: () => 'Đi thang máy lên sân thượng: DJ, đồ uống và cảnh thành phố', run: () => travel.ride(ROOF) },
      // Khi trò chuyện thoại, V là phím nhấn để nói, nên chỉ có thể rời cuộc trò chuyện từ đây.
      { id: 'voice', icon: '🎙️', label: () => (voice.inVoice ? 'Rời trò chuyện thoại' : 'Tham gia trò chuyện thoại'), section: 'Together', key: () => (voice.inVoice ? undefined : 'V'), on: () => voice.inVoice, blocked: noMedia, run: () => void talk.toggleVoice() },
      // Khi bạn trò chuyện thoại, thanh trên cùng luôn có sẵn nút tắt mic. Tắt mic là trạng thái thường gặp khi nhấn để nói, nên lúc đó nút không được làm nổi bật.
      {
        id: 'mute',
        icon: () => (voice.muted ? '🔇' : '🎙️'),
        label: () => (voice.muted ? 'Bật mic' : 'Tắt mic'),
        section: 'Together',
        key: 'M',
        shown: () => voice.inVoice,
        status: () => voice.inVoice,
        on: () => voice.inVoice,
        tone: () => (voice.muted && !settings.pushToTalk ? 'danger' : undefined),
        title: () => (voice.muted ? 'Đã tắt mic: giữ V để nói hoặc nhấn M để bật mic' : 'Tắt mic (M) · giữ V để nói'),
        run: () => voice.toggleMute(),
      },
      { id: 'share', icon: '🖥️', label: () => (voice.sharing ? 'Dừng chia sẻ' : 'Chia sẻ màn hình'), section: 'Together', on: () => voice.sharing, status: () => voice.sharing, chip: () => 'Đang chia sẻ', blocked: noMedia, run: () => void talk.toggleShare() },
      { id: 'decor', icon: '🖼️', label: () => (hanging.hanger.active ? 'Dừng treo tranh' : 'Treo tranh'), section: 'Together', key: 'F', shown: () => inOffice(), on: () => hanging.hanger.active, status: () => hanging.hanger.active, run: () => (hanging.hanger.active ? hanging.hanger.cancel() : hanging.startHanging()) },
      { id: 'team', icon: '👥', label: 'Mời đồng đội', section: 'Together', shown: () => store.invites, run: () => openTeam(net) },
      { id: 'accounts', icon: '🔑', label: 'Tài khoản', section: 'Together', shown: () => store.me.admin, title: () => 'Mời mọi người, xem ai có tài khoản và thu hồi tài khoản', run: () => openAccounts(net) },
      { id: 'signins', icon: '🔐', label: 'Các phiên đăng nhập của bạn', section: 'Together', shown: () => !!store.me.account, tone: () => (needsSigningIn() ? 'danger' : undefined), status: needsSigningIn, chip: () => 'Đăng nhập Claude', title: () => 'Gói Claude và tài khoản GitHub mà nhân viên sử dụng: của chính bạn', run: () => openSignIns(net) },
      { id: 'settings', icon: '⚙️', label: 'Cài đặt', section: 'Office', run: showSettings },
      { id: 'help', icon: '❓', label: 'Điều khiển', section: 'Office', key: 'H', run: openHelp },
      { id: 'lite', icon: '📱', label: 'Chế độ xem 2D', section: 'Office', title: () => 'Nhân viên, terminal và các bảng ở dạng 2D: dành cho điện thoại hoặc máy tính chậm', run: () => location.assign('/lite') },
      {
        id: 'upgrade',
        icon: '⬆️',
        label: () => (store.upgrade.phase === 'building' ? 'Đang nâng cấp…' : store.upgrade.latest ? 'Cập nhật văn phòng' : 'Nâng cấp văn phòng'),
        section: 'Office',
        shown: () => store.upgrade.available,
        // Phiên bản mới hoặc đang được dựng sẽ hiển thị trên thanh trên cùng cho đến khi được cài đặt.
        status: () => !!store.upgrade.latest || store.upgrade.phase === 'building',
        chip: () => (store.upgrade.phase === 'building' ? 'Đang nâng cấp…' : 'Cập nhật'),
        tone: () => (store.upgrade.latest && store.upgrade.phase !== 'building' ? 'primary' : undefined),
        title: () => (store.upgrade.latest ? `Phiên bản mới: ${store.upgrade.latest.subject}` : 'Nâng cấp văn phòng'),
        run: () => openUpgrade(net),
      },
      // Hiển thị trên thanh trên cùng khi nhân viên chờ ai đó (phím N có cùng chức năng), cạnh nút Nhân viên.
      {
        id: 'waiting',
        icon: () => (waitingNow().some((w) => w.status === 'needs_input') ? '🙋' : '✅'),
        label: 'Nhân viên tiếp theo cần bạn',
        section: 'Open',
        key: 'N',
        shown: () => waitingNow().length > 0,
        status: () => waitingNow().length > 0,
        chip: () => waitingLabel(waitingNow()).replace(/^(🙋|✅) /, ''),
        on: () => waitingNow().every((w) => w.status === 'done'),
        tone: () => (waitingNow().some((w) => w.status === 'needs_input') ? 'danger' : undefined),
        title: () => 'Đến nhân viên tiếp theo đang chờ ai đó: ưu tiên người cần bạn (N)',
        run: waiting.goToNextWaiting,
      },
    ],
    settings,
    () => saveSettings(settings),
  );
  ctx.keys.bind({
    code: 'Tab',
    preventDefault: true,
    run: () => {
      hud.toggleMenu();
    },
  });
  ctx.keys.bind({
    code: 'KeyH',
    run: () => {
      openHelp();
    },
  });
  ctx.keys.bind({
    code: 'KeyF',
    run: () => {
      hanging.startHanging();
    },
  });
  function showSettings(pane?: SettingsPane) {
    openSettings(
      net,
      settings,
      (s) => {
        // Chuyển sang nhấn để nói sẽ tắt mic ngay; chuyển lại sang mic mở sẽ bật mic.
        const talkChanged = s.pushToTalk !== settings.pushToTalk;
        Object.assign(settings, s);
        saveSettings(settings);
        if (talkChanged) {
          voice.setMuted(settings.pushToTalk);
          hud.refresh();
        }
        player.setView(settings.view);
        sound.setVolume(settings.volume, settings.muted);
        sound.setMusicVolume(settings.music, settings.musicMuted);
      },
      editProfile,
      sound,
      parts.notifier,
      signOut,
      store.sky ? { now: describeSky(store.sky, store.officeNow()), live: !!store.sky.city } : undefined,
      pane,
    );
  }

  async function signOut() {
    await fetch('/api/logout', { method: 'POST' }).catch(() => {});
    location.href = '/login';
  }

  function editProfile() {
    openCharacter(false, (p) => {
      parts.you.showMyProfile(p);
      net.send({ t: 'profile', name: p.name, color: p.color, look: p.look });
    });
  }

  return { hud, showSettings, editProfile };
}
