/** Các agent bảng: vai trò của từng agent và những agent đang chờ cạnh bảng trước khi có ai hỏi gì. */
import { STATION_AGENT, type StationKind } from '../../shared/layout';
import { Worker } from '../world/character';
import type { DeskView } from '../world/types';
import type { World } from '../world/world';
import { noOutline } from './outline';

/** Vai trò của từng agent bảng: biểu tượng của bảng, lời mời trên thẻ phía trên đầu và một câu hỏi ví dụ. */
export const STATION_INFO: Record<StationKind, { icon: string; offer: string; does: string; example: string }> = {
  issues: { icon: '📌', offer: 'Hỏi tôi về các issue', does: 'Tôi tạo, tìm, phân loại, gắn nhãn và đóng chúng', example: 'Tạo một issue: con chó đi xuyên thẳng qua máy hát tự động' },
  pulls: { icon: '🔀', offer: 'Hỏi tôi về các PR', does: 'Tôi tóm tắt, duyệt, bình luận và gộp chúng', example: 'Duyệt PR mới nhất và cho tôi biết nó đã sẵn sàng gộp chưa' },
  queue: { icon: '📋', offer: 'Nhờ tôi xếp hàng công việc', does: 'Tôi chuyển nó thành tác vụ cho các nhân viên mới', example: 'Xếp hàng mọi issue lỗi đang mở, ưu tiên quan trọng nhất trước' },
};

/** Một agent bảng đang chờ cạnh bảng trước khi có ai hỏi gì (xem buildKiosk), cùng vị trí của nó. */
export interface IdleAgent {
  model: Worker;
  view: DeskView;
}

/** Các agent bảng đang chờ cạnh bảng của chúng trong `w`. */
export function idleAgentsIn(w: World): IdleAgent[] {
  return w.plan.stations.map((def) => {
    const kind = def.station!;
    const agent = STATION_AGENT[kind];
    const model = new Worker(agent.name, agent.color);
    model.setStatus('idle', false);
    model.setTask({ name: STATION_INFO[kind].offer, summary: STATION_INFO[kind].does });
    model.setOutfit(w.plan.agents.outfit === 'peasant' ? 'peasant' : null);
    const view = w.desks.get(def.id)!;
    view.vacancy.children[0].add(model.root);
    noOutline(model.root);
    return { model, view };
  });
}
