/** Phòng họp: nhấn E ở đó (hoặc 🤝 trong menu) sẽ mở cửa sổ phòng họp, xem cuộc họp đang diễn ra thế nào hoặc biểu mẫu để mở cuộc họp. */
import { MEETING_PATTERNS, meetingStage } from '../../../shared/meetings';
import type { Ctx } from '../../core/context';
import { aside, hintTitle, key, onE } from '../../core/hint';
import type { Parts } from '../../core/parts';
import { store } from '../../state';
import { clip } from '../../ui/dom';
import { openMeeting, type MeetingPreset } from '../../ui/meeting';

// Các loại đối tượng có thể tương tác được định nghĩa ở đây (xem InteractKinds trong world/types.ts).
declare module '../../world/types' {
  interface InteractKinds {
    meeting: true;
  }
}

export function installMeeting(ctx: Ctx, parts: Pick<Parts, 'waiting' | 'actions'>) {
  /** Cửa sổ phòng họp: xem cuộc họp đang diễn ra thế nào, hoặc biểu mẫu để mở cuộc họp (điền sẵn từ một issue hoặc PR). */
  function showMeeting(preset?: MeetingPreset) {
    openMeeting(
      ctx.net,
      {
        openTerminal: (id) => parts.waiting.openWorkerTerminal(id),
        openPr: (id) => {
          const w = store.workers.get(id);
          if (w) parts.actions.pullRequestFor(w);
        },
      },
      preset,
    );
  }

  ctx.interactions.define('meeting', {
    reach: 7,
    hint: () => {
      const m = store.meeting.current;
      const p = m && MEETING_PATTERNS[m.pattern];
      const what = !m || !p ? 'trống' : m.status === 'running' ? `${p.icon} ${p.label} · ${meetingStage(m)}` : `${p.icon} ${p.label} ${m.status === 'done' ? 'xong ✅' : 'đã dừng ⛔'}`;
      return { k: what, parts: [hintTitle('🤝 Phòng họp'), aside(clip(what, 50)), key('E', m?.status === 'running' ? 'Xem tiến độ' : m ? 'Xem lại / mở cuộc họp' : 'Mở cuộc họp')] };
    },
    use: onE(() => showMeeting()),
  });

  return { showMeeting };
}
