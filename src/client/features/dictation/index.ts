/**
 * Khi đọc lời nhắc (nút 🎤 trong ui/dictate.ts) lúc đang trò chuyện thoại và bật mic, văn phòng
 * tắt mic của bạn trong suốt thời gian nhận giọng nói, để người khác không nghe bạn nói với nhân viên.
 */
import type { Ctx } from '../../core/context';
import { onDictating } from '../../ui/dictate';

export function installDictation(ctx: Ctx) {
  const { voice } = ctx;
  /** Tính năng nhập bằng giọng nói đã tắt mic của bạn, nên chính nó sẽ bật lại mic. */
  let muted = false;
  onDictating((on) => {
    if (on) {
      if (!voice.inVoice || voice.muted) return;
      voice.setMuted(true);
      muted = true;
    } else if (muted) {
      muted = false;
      if (voice.inVoice && voice.muted) voice.setMuted(false);
    }
  });
}
