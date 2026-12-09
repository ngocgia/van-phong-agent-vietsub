/**
 * Trò chuyện thoại và chia sẻ màn hình: V để tham gia (sau đó nhấn giữ để nói), M để tắt mic, chia sẻ màn hình,
 * hình thu nhỏ của các màn hình được chia sẻ, xem toàn màn hình và chọn màn hình hiển thị trên TV văn phòng.
 */
import type { Ctx } from '../../core/context';
import { store } from '../../state';
import { $, h, openModal, toast } from '../../ui/dom';

export interface VoiceDeps {
  /** TV văn phòng, hiển thị màn hình đang được chia sẻ (xem features/tv). */
  tv: { show(stream: MediaStream | null): void };
}

/** Đăng ký V và M, các thông điệp thoại, đồng thời lắng nghe sự kiện nhả V (ở pha bắt) và cửa sổ mất tiêu điểm. */
export function installVoice(ctx: Ctx, deps: VoiceDeps) {
  const { voice } = ctx;

  async function toggleVoice() {
    if (voice.inVoice) voice.leaveVoice();
    else await joinVoice();
  }

  async function joinVoice() {
    const err = await voice.joinVoice(ctx.settings.pushToTalk);
    if (err) toast(err, 'warn');
    else if (ctx.settings.pushToTalk && voice.inVoice) toast('🎙️ Đã tham gia trò chuyện thoại, mic đang tắt: giữ V để nói');
  }
  ctx.keys.bind({
    code: 'KeyV',
    // Tham gia trò chuyện thoại; khi đã tham gia, nhấn giữ để nói (thả ra để tắt mic, xem keyup bên dưới).
    repeat: false,
    run: () => {
      if (voice.inVoice) voice.startTalking();
      else void joinVoice();
    },
  });
  // Thả V sẽ tắt mic trở lại, bất kể nhả phím ở đâu: cửa sổ hay terminal vừa được mở,
  // hoặc ứng dụng khác (trình duyệt không báo sự kiện nhả phím ở đó).
  window.addEventListener('keyup', (e) => e.code === 'KeyV' && voice.stopTalking(), true);
  window.addEventListener('blur', () => voice.stopTalking());
  ctx.keys.bind({
    code: 'KeyM',
    run: () => {
      voice.toggleMute();
    },
  });

  async function toggleShare() {
    if (voice.sharing) voice.stopShare();
    else {
      const err = await voice.startShare();
      if (err) toast(err, 'warn');
    }
  }

  function currentShares(): [string, MediaStream][] {
    const out: [string, MediaStream][] = [];
    const local = voice.localScreen;
    if (local) out.push(['You', local]);
    for (const [id, s] of voice.remoteScreens()) {
      const peer = store.peers.get(id);
      // Màn hình được chia sẻ ở tầng khác sẽ hiển thị trên TV của tầng đó.
      if (peer && !store.onMyFloor(peer)) continue;
      out.push([peer?.name ?? 'Ai đó', s]);
    }
    return out;
  }

  function refreshShares() {
    const shares = currentShares();
    // TV ưu tiên màn hình người khác chia sẻ; dù sao thì người khác cũng thấy màn hình bạn chia sẻ.
    const pick = shares.find(([who]) => who !== 'You') ?? shares[0];
    const stream = pick?.[1] ?? null;
    deps.tv.show(stream);
    const box = $('shares');
    box.replaceChildren(
      ...shares
        .filter(([who]) => who !== 'You')
        .map(([who, s]) => {
          const v = h('video', { autoplay: true, playsinline: true, muted: true }) as HTMLVideoElement;
          v.srcObject = s;
          return h('div.share-thumb', { onclick: () => watchShare(), title: 'Xem toàn màn hình' }, v, h('span.who', {}, `🖥️ ${who}`));
        }),
    );
    ctx.hint.invalidate();
  }

  /** Xem màn hình được chia sẻ ở chế độ toàn màn hình: ưu tiên người khác trước bạn. Nếu chưa ai chia sẻ, bạn chia sẻ màn hình của mình. */
  function watchShare() {
    const streams = currentShares();
    if (!streams.length) {
      void toggleShare();
      return;
    }
    const video = h('video', { autoplay: true, playsinline: true, muted: true }) as HTMLVideoElement;
    // Nội dung trên TV: ưu tiên màn hình của người khác trước màn hình của bạn.
    const [who, stream] = streams.find(([name]) => name !== 'You') ?? streams[0];
    video.srcObject = stream;
    const close = h('button.btn.close', { 'aria-label': 'Đóng' }, '✕');
    const el = h('div.modal.viewer', { role: 'dialog', 'aria-label': 'Chia sẻ màn hình' }, h('header', {}, h('h2', {}, `🖥️ Màn hình của ${who}`), close), video);
    const modal = openModal(el, { doing: `🖥️ đang xem màn hình của ${who}`, onClose: () => (video.srcObject = null) });
    close.addEventListener('click', () => modal.close());
  }

  voice.onChange(() => {
    ctx.hud.refresh();
    refreshShares();
  });
  // Chỉ thông báo một lần mỗi phiên cho mỗi người: thử lại (restartIce) vẫn thất bại như cũ trên cùng các mạng.
  const unreachable = new Set<string>();
  voice.onFailed((id) => {
    if (unreachable.has(id)) return;
    unreachable.add(id);
    const who = store.peers.get(id)?.name ?? 'ai đó';
    toast(`🎙️ Không thể kết nối thoại với ${who}: một mạng giữa hai bên chặn cuộc gọi trực tiếp. Văn phòng cần máy chủ TURN (xem tài liệu tự triển khai).`, 'warn');
  });
  ctx.messages.on('peer.join', () => voice.syncPeers());
  ctx.messages.on('peer.leave', () => voice.syncPeers());
  ctx.messages.on('rtc', (msg) => void voice.handleSignal(msg.from, msg.data as never));

  return { toggleVoice, toggleShare, currentShares, refreshShares, watchShare };
}
