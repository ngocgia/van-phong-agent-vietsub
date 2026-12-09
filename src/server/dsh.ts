// DeepSeek Harness là nhà cung cấp thứ tư, qua ACP (xem docs/dsh-acp-integration.md).
//
// `dsh` không có terminal tương tác: cấu hình ACP truyền JSON-RPC v1 phân cách bằng dòng mới qua
// stdio. Vì vậy nhân viên DSH vẫn dùng terminal không giao diện của văn phòng, nhưng không có nội dung nào được
// sao chép vào đó — tin nhắn trợ lý đã chốt, suy nghĩ, vòng đời công cụ và lời nhắc
// xin quyền được hiển thị tại đây dưới dạng các dòng ANSI.
//
// Mô-đun này quản lý kết nối. Lõi chuyển đổi phía trên kết nối là thuần túy, nên bộ kiểm thử
// có thể điều khiển agent ACP giả qua stdio mà không cần cài DSH (tests/dsh.test.ts).

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { commandAction, toolAction } from '../shared/actions.js';
import type { AgentEffort, Usage, WorkerAction, WorkerStatus } from '../shared/protocol.js';

export const DSH_PROFILE_DEFAULT = 'acp';
/** Nơi tầng lưu các phiên mà văn phòng liệt kê và tiếp tục (trong thư mục .agent-office của tầng). */
export const DSH_SESSIONS_DIR = 'dsh-sessions';
export const DSH_PATCH_FILE = 'dsh-patch.yml';

const ESC = '\x1b[';
const RESET = `${ESC}0m`;
const DIM = `${ESC}2m`;
const BOLD = `${ESC}1m`;
const ITALIC = `${ESC}3m`;
const UNDERLINE = `${ESC}4m`;

/** Màu chữ 24 bit, dùng cho màu mang ý nghĩa riêng của harness trên terminal tối của văn phòng. */
function fg(hex: string): string {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return `${ESC}38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
}

/** Màu nền 24 bit cho các khối mã của harness. */
function bg(hex: string): string {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  return `${ESC}48;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
}

/**
 * Các token thiết kế riêng của DeepSeek Harness, lấy từ giao diện (`body[data-ds-dark-theme]`, chế độ
 * tương ứng với terminal tối của văn phòng) và chuyển sang ANSI tại đây. Mọi màu trong tệp đều lấy
 * từ bảng này, để bản ghi và trò chuyện web của harness thống nhất.
 */
const V = {
  /** `label-primary`: văn bản của trợ lý. */
  text: fg('#F9FAFB'),
  /** `label-secondary`: tiêu đề công cụ. */
  secondary: fg('#CFD3D6'),
  /** `label-tertiary`: suy luận, tóm tắt công cụ, chú thích. */
  muted: fg('#ADB2B8'),
  /** `label-caption`: dấu chấm giữa tiêu đề công cụ và tóm tắt. */
  faint: fg('#81858C'),
  /** `link` (tối): màu xanh của harness cho thông báo và dòng nhập của người dùng. */
  brand: fg('#7AAAFF'),
  /** `state-success-primary`. */
  ok: fg('#22C55E'),
  /** `state-warn-primary`, với `-secondary` cho viền phê duyệt. */
  warn: fg('#F59E0B'),
  warnEdge: fg('#F7AD31'),
  /** `state-error-primary` (tối). */
  bad: fg('#F25A5A'),
  /** Mã: harness hiển thị bằng màu nội dung trên khối nền riêng dịu nhẹ. */
  code: fg('#E1E5EE'),
  inlineCodeBg: bg('#292929'),
  blockCodeBg: bg('#1B1B1C'),
  /** `label-dimmed`, dùng cho lề của khối mã có hàng rào. */
  faintBg: fg('#81858C'),
  reset: RESET,
  bold: BOLD,
  italic: ITALIC,
  underline: UNDERLINE,
  dim: DIM,
} as const;

/** Đường kẻ trái đánh dấu khối suy luận, phân biệt với câu trả lời. */
const THOUGHT_RULE = '│';
/** Dấu nối tới kết quả của lời gọi công cụ. */
const TOOL_ELBOW = '└';

/** Giới hạn nội dung đọc từ kết nối, để agent dài dòng hoặc độc hại không làm terminal phình ra. */
const MAX_TEXT = 4000;
const MAX_LINE = 2000;
const MAX_FRAME = 4_000_000;
/** Một dòng nhập vào terminal DSH trước Enter: xấp xỉ sức chứa của ô lời nhắc. */
const MAX_TYPED = 20_000;
/** Yêu cầu cấp quyền không cần nhiều lựa chọn hơn mức người dùng có thể đọc. */
const MAX_OPTIONS = 20;
const CONTROL_TIMEOUT_MS = 30_000;
/** Đầu ra công cụ mỗi lần cập nhật: đủ hữu ích mà không lấn át lượt xử lý. */
const MAX_TOOL_OUTPUT_LINES = 8;

type Rec = Record<string, unknown>;

function isRec(value: unknown): value is Rec {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function bounded(text: string, max = MAX_TEXT): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function oneLine(text: string, max = MAX_LINE): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ---------------------------------------------------------------------------
// Phần giao thức kết nối mà văn phòng cần
// ---------------------------------------------------------------------------

export interface DshPermissionOption {
  optionId: string;
  name: string;
  kind: string;
  /** ACP chỉ cung cấp lựa chọn dùng một lần; giữ lại để hiển thị lời nhắc. */
  once: boolean;
}

/** Các lựa chọn của yêu cầu cấp quyền, được đọc thận trọng từ kết nối. */
export function permissionOptions(params: unknown): DshPermissionOption[] {
  const raw = isRec(params) && Array.isArray(params.options) ? params.options : [];
  const options: DshPermissionOption[] = [];
  for (const entry of raw) {
    if (options.length >= MAX_OPTIONS) break;
    if (!isRec(entry)) continue;
    const optionId = str(entry.optionId);
    if (!optionId) continue;
    const kind = str(entry.kind) ?? 'other';
    options.push({ optionId, name: oneLine(str(entry.name) ?? optionId, 120), kind, once: kind.includes('once') });
  }
  return options;
}

/** Ý nghĩa dòng nhập khi lời nhắc cấp quyền đang mở: một lựa chọn, hoặc không có gì. */
export function permissionChoice(line: string, options: DshPermissionOption[]): DshPermissionOption | undefined {
  const text = line.trim();
  if (!text) return undefined;
  if (/^\d+$/.test(text)) return options[Number(text) - 1];
  return options.find((o) => o.optionId === text) ?? options.find((o) => o.name.toLowerCase() === text.toLowerCase());
}

/** Thông báo một dòng từ chính văn phòng, thay vì mô hình. */
function notice(kind: 'info' | 'warn' | 'bad' | 'quiet', text: string): string {
  const glyph = kind === 'bad' ? '✖' : kind === 'warn' ? '▲' : kind === 'quiet' ? '·' : '◆';
  const paint = kind === 'bad' ? V.bad : kind === 'warn' ? V.warn : kind === 'quiet' ? V.muted : V.brand;
  const body = kind === 'quiet' ? V.muted : paint;
  return `${paint}${glyph}${V.reset} ${body}${escapeText(text)}${V.reset}\r\n`;
}

/**
 * Các dòng lời nhắc cho yêu cầu cấp quyền đang chờ. `remembered` là việc dòng của lời gọi công cụ
 * cho biết sẽ thực hiện (xem DshRenderer.toolDetail), dùng khi yêu cầu chỉ mang id lời gọi.
 */
export function renderPermission(params: unknown, options: DshPermissionOption[], remembered?: string): string {
  const toolCall = isRec(params) && isRec(params.toolCall) ? params.toolCall : {};
  // Thẻ phê duyệt đặt tên công cụ giống harness và hiển thị nội dung sẽ chạy bên dưới,
  // đầy đủ: nội dung được phê duyệt không được cắt bớt hay chỉ dựa vào mô tả của mô hình.
  const label = str(toolCall.title) ?? str(toolCall.name);
  const detail = (isRec(toolCall.rawInput) ? toolSummary(toolCall.rawInput, DETAIL_KEYS) : undefined) ?? remembered;
  const what = label ? oneLine(label, 120) : undefined;
  const lines = [
    `\r\n${V.warn}${BOLD}  ▲ Đang chờ phê duyệt${V.reset} ${V.secondary}${what ? `Công cụ ${escapeText(what)} yêu cầu thực thi với đặc quyền` : 'Một lời gọi công cụ yêu cầu thực thi với đặc quyền'}${V.reset}\r\n`,
  ];
  if (detail && detail !== label) lines.push(`    ${V.code}${escapeText(oneLine(detail, MAX_TEXT))}${V.reset}\r\n`);
  const width = options.reduce((max, option) => Math.max(max, option.name.length), 0);
  options.forEach((option, index) => {
    // Thẻ tô từ chối bằng màu lỗi và cho phép bằng màu cảnh báo; ở đây cũng vậy.
    const paint = /reject|cancel|deny/.test(option.kind) ? V.bad : V.warnEdge;
    lines.push(`  ${paint}${BOLD}${index + 1}${V.reset}${V.faint})${V.reset} ${V.secondary}${escapeText(option.name.padEnd(width))}${V.reset}  ${V.faint}${escapeText(option.kind)}${V.reset}\r\n`);
  });
  const hint = allowOption(options) ? 'Enter cho phép một lần, Esc từ chối, hoặc nhập số để chọn mục khác.' : 'Nhập số để chọn, hoặc Esc để từ chối.';
  lines.push(`  ${V.muted}${hint}${V.reset}\r\n`);
  return lines.join('');
}

/**
 * Lựa chọn khi nhấn Enter trong harness: chỉ cho phép một lần. Yêu cầu không có lựa chọn cho phép
 * một lần (chẳng hạn chỉ có "luôn luôn") cần nhập số, để Enter nhầm không cho phép nhiều lần gọi.
 */
function allowOption(options: DshPermissionOption[]): DshPermissionOption | undefined {
  return options.find((option) => option.once && /allow|approve|accept/.test(option.kind));
}

/** Đối tượng lời gọi công cụ tác động, cụ thể nhất trước: thẻ phê duyệt hiển thị nội dung này thay mô tả của mô hình. */
const DETAIL_KEYS = ['command', 'path', 'file_path', 'query', 'pattern', 'url', 'description'];

/** Lựa chọn khi nhấn Escape: từ chối, nếu công cụ có cung cấp. */
function rejectOption(options: DshPermissionOption[]): DshPermissionOption | undefined {
  return options.find((option) => /reject|cancel|deny/.test(option.kind));
}

/**
 * Ánh xạ `ToolKind` của ACP → hành động văn phòng (docs/dsh-acp-integration.md). Loại mang ý nghĩa ngữ nghĩa,
 * nên được ưu tiên hơn tên công cụ; lời gọi không có loại dùng được sẽ quay về cùng bộ ánh xạ
 * theo tên mà các nhà cung cấp khác sử dụng.
 */
export function toolKindAction(kind: unknown, name: unknown, title: unknown, rawInput: unknown): WorkerAction | undefined {
  const k = str(kind);
  if (k === 'read') return 'read';
  if (k === 'edit' || k === 'delete' || k === 'move') return 'edit';
  if (k === 'fetch') return 'web';
  if (k === 'execute') {
    const command = isRec(rawInput) ? str(rawInput.command) : undefined;
    return command ? commandAction(command) : undefined;
  }
  if (k === 'search') {
    // Tìm trong mã là đọc; tìm trên web là duyệt web. Tiêu đề thể hiện sự khác biệt.
    const haystack = `${str(title) ?? ''} ${str(name) ?? ''}`.toLowerCase();
    return /web|fetch|http|url|brows/.test(haystack) ? 'web' : 'read';
  }
  if (!k) return toolAction(name ?? title, rawInput);
  return undefined; // think, switch_mode, other: chỉ gõ văn bản
}

/**
 * `usage_update` của ACP là mức sử dụng ngữ cảnh cộng chi phí tích lũy nếu có — không phải
 * phân chia đầu vào/đầu ra/bộ nhớ đệm mà kiểu Usage cần. Token ngữ cảnh được báo là `input`
 * với `totalTokens` chuẩn xác, và chi phí chỉ hiển thị khi agent cung cấp
 * (docs/dsh-acp-integration.md, phương án sử dụng 1).
 */
export function dshUsage(update: unknown): Usage | undefined {
  if (!isRec(update)) return undefined;
  const used = num(update.used);
  const size = num(update.size);
  if (used === undefined || size === undefined) return undefined;
  const cost = isRec(update.cost) ? num(update.cost.amount) : undefined;
  return {
    input: Math.max(0, Math.round(used)),
    output: 0,
    reasoning: 0,
    cacheWrite: 0,
    cacheRead: 0,
    cost: cost !== undefined ? Math.max(0, cost) : 0,
    costKnown: cost !== undefined,
    calls: 0,
    callsKnown: false,
    totalTokens: Math.max(0, Math.round(used)),
    contextSize: Math.max(0, Math.round(size)),
  };
}

export interface RenderedUpdate {
  /** Văn bản ANSI cho terminal nhân viên (rỗng nếu cập nhật không đáng hiển thị một dòng). */
  text: string;
  /** Hành động nhân viên nên thể hiện lúc này. */
  action?: WorkerAction;
  /** Lời gọi công cụ thất bại, dùng cho tư thế ôm đầu. */
  failed?: boolean;
  /** Mức sử dụng ngữ cảnh, nếu cập nhật có chứa. */
  usage?: Usage;
}

/**
 * Hiển thị các cập nhật ACP đã chốt thành dòng terminal, theo phong cách trực quan của harness.
 *
 * Văn bản được đệm theo dòng thay vì ghi ngay khi truyền: dòng chỉ được xuất khi
 * hoàn chỉnh, để markdown được định dạng trọn vẹn, đoạn không bị chia giữa các khối và mỗi dòng kết thúc bằng
 * CRLF (LF đơn làm con trỏ lệch, khiến đầu ra bản đầu tiên thành bậc thang). Suy luận
 * là khối "Suy nghĩ" của harness, mỗi lời gọi công cụ là một dòng có tiêu đề và
 * tóm tắt riêng; lời gọi hoàn tất được thu gọn như trong trò chuyện, còn phê duyệt hiển thị
 * như thẻ phê duyệt. Nội dung văn phòng không hiểu sẽ bị bỏ qua, không gây lỗi nghiêm trọng.
 */
export class DshRenderer {
  private mode: 'text' | 'thought' | undefined;
  private buffer = '';
  private fence = false;
  /** Lời gọi công cụ theo id, để cập nhật chỉ mang id vẫn biết công cụ là gì. */
  private tools = new Map<string, ToolRow>();
  private toolCalls = 0;

  /** Nội dung lời gọi công cụ `id` cho biết sẽ tác động, dùng cho thẻ phê duyệt. */
  toolDetail(id: string | undefined): string | undefined {
    return id ? this.tools.get(id)?.detail : undefined;
  }

  /**
   * Kết thúc lượt: xuất phần còn lại, đóng hàng rào mã đang mở và báo lượt xử lý theo cách
   * dòng tiến trình trong trò chuyện thể hiện ("Đã xử lý · 3 lần gọi công cụ").
   */
  endTurn(outcome: 'Worked' | 'Stopped' | 'Failed' = 'Worked'): string {
    const out: string[] = [];
    this.flush(out, true);
    this.closeFence(out);
    this.mode = undefined;
    const calls = this.toolCalls;
    this.toolCalls = 0;
    const paint = outcome === 'Failed' ? V.bad : outcome === 'Stopped' ? V.warn : V.muted;
    const count = calls ? ` · ${calls} lần gọi công cụ${calls === 1 ? '' : ''}` : '';
    out.push(`${paint}  ${outcome}${count}${V.reset}\r\n`);
    return out.join('');
  }

  render(update: unknown): RenderedUpdate {
    const out: string[] = [];
    if (!isRec(update)) return { text: '' };
    const kind = str(update.sessionUpdate);

    if (kind === 'agent_message_chunk' || kind === 'agent_thought_chunk') {
      const text = isRec(update.content) ? str(update.content.text) : undefined;
      if (!text) return { text: '' };
      this.write(out, kind === 'agent_thought_chunk' ? 'thought' : 'text', text);
      return { text: out.join('') };
    }

    if (kind === 'tool_call') {
      this.closeFence(out);
      this.flush(out, true);
      const id = str(update.toolCallId);
      const row = toolRow(update);
      if (id) this.tools.set(id, row);
      this.toolCalls++;
      out.push(toolLine(row));
      return { text: out.join(''), action: toolKindAction(update.kind, update.name, update.title, update.rawInput) };
    }

    if (kind === 'tool_call_update') {
      const id = str(update.toolCallId);
      const remembered = id ? this.tools.get(id) : undefined;
      const row = toolRow(update, remembered);
      if (id) this.tools.set(id, row);
      const status = str(update.status);
      if (status === 'failed') {
        this.closeFence(out);
        this.flush(out, true);
        const why = toolError(update);
        out.push(`  ${V.faint}${TOOL_ELBOW}${V.reset} ${V.bad}${escapeText(row.title)} thất bại${V.reset}${why ? ` ${V.faint}·${V.reset} ${V.muted}${escapeText(why)}${V.reset}` : ''}\r\n`);
        out.push(...this.toolOutput(update));
        return { text: out.join(''), action: 'failing', failed: true };
      }
      // completed: harness giữ lời gọi công cụ hoàn tất ở trạng thái thu gọn, không có dấu kiểm, nên
      // không cần thêm gì vào dòng công cụ này đã in.
      const action = toolKindAction(update.kind, update.name, update.title, update.rawInput);
      return action ? { text: '', action } : { text: '' };
    }

    if (kind === 'usage_update') return { text: '', usage: dshUsage(update) };

    if (kind === 'config_option_update') {
      this.closeFence(out);
      this.flush(out, true);
      for (const option of Array.isArray(update.configOptions) ? update.configOptions : []) {
        if (!isRec(option)) continue;
        const id = str(option.id);
        const value = str(option.currentValue) ?? (typeof option.currentValue === 'boolean' ? String(option.currentValue) : undefined);
        if (id && value) out.push(`  ${V.muted}${escapeText(id)} ${V.faint}→${V.reset} ${V.muted}${escapeText(oneLine(value, 120))}${V.reset}\r\n`);
      }
      return { text: out.join('') };
    }

    // plan, current_mode, available_commands và nội dung mới hơn: không thuộc giao diện này.
    return { text: '' };
  }

  /** Đệm văn bản truyền đến cho `mode`, xuất trọn dòng khi hoàn tất. */
  private write(out: string[], mode: 'text' | 'thought', text: string): void {
    if (this.mode !== mode) {
      const wasThinking = this.mode === 'thought';
      this.closeFence(out);
      this.flush(out, true);
      this.mode = mode;
      // Trò chuyện mở đầu suy luận bằng dòng "Suy nghĩ"; đặt cùng tiêu đề cho khối và để
      // câu trả lời bắt đầu tách biệt.
      if (mode === 'thought') out.push(`${V.secondary}  ✻ Suy nghĩ${V.reset}\r\n`);
      else if (wasThinking) out.push('\r\n');
    }
    this.buffer += text;
    this.flush(out, false);
  }

  private flush(out: string[], final: boolean): void {
    // Văn bản mô hình không đáng tin cậy: giữ xuống dòng và tab, loại toàn bộ chuỗi thoát (màu,
    // di chuyển con trỏ, tiêu đề cửa sổ) trước mọi bước xử lý khác, để không còn dấu vết nào
    // hiển thị như thể mô hình đã gõ chúng.
    this.buffer = escapeText(this.buffer.replace(/\r\n?/g, '\n'));
    for (;;) {
      const nl = this.buffer.indexOf('\n');
      if (nl < 0) break;
      const line = this.buffer.slice(0, nl);
      this.buffer = this.buffer.slice(nl + 1);
      out.push(this.line(line));
    }
    // Một dòng kéo dài không kết thúc vẫn phải hiển thị gì đó trước khi hoàn tất.
    if (this.buffer.length > 4000) {
      out.push(this.line(this.buffer));
      this.buffer = '';
    }
    if (final && this.buffer) {
      out.push(this.line(this.buffer));
      this.buffer = '';
    }
  }

  /** Một dòng hoàn chỉnh, định dạng theo nội dung: mã có hàng rào, suy luận hoặc câu trả lời. */
  private line(raw: string): string {
    const text = raw.replace(/\t/g, '  ').replace(/\s+$/, '');
    const probe = text.trim();
    if (probe.startsWith('```')) {
      const opening = !this.fence;
      this.fence = opening;
      if (opening) {
        const language = oneLine(probe.slice(3), 40);
        return `  ${V.faintBg}┌─${language ? ` ${V.code}${V.blockCodeBg}${escapeText(language)}` : ''}${V.reset}\r\n`;
      }
      return `  ${V.faintBg}└─${V.reset}\r\n`;
    }
    if (this.fence) return `  ${V.blockCodeBg}${V.code}${escapeText(text)}${V.reset}\r\n`;
    if (this.mode === 'thought') return `${V.muted}  ${THOUGHT_RULE} ${markdown(text, V.muted)}${V.reset}\r\n`;
    return `${markdown(text, V.text)}${V.reset}\r\n`;
  }

  private closeFence(out: string[]): void {
    if (!this.fence) return;
    this.fence = false;
    out.push(`  ${V.faintBg}└─${V.reset}\r\n`);
  }

  /** Đầu ra công cụ thất bại, lấy phần cuối trước, để nêu lý do mà không lấn át lượt xử lý. */
  private toolOutput(update: Rec): string[] {
    const text = contentText(update);
    if (!text) return [];
    const lines = text.split('\n').map((line) => line.replace(/\s+$/, ''));
    while (lines.length && !lines.at(-1)?.trim()) lines.pop();
    const shown = lines.slice(-MAX_TOOL_OUTPUT_LINES);
    const omitted = lines.length - shown.length;
    const out = shown.map((line) => `      ${V.muted}${escapeText(oneLine(line, MAX_LINE))}${V.reset}\r\n`);
    if (omitted > 0) out.unshift(`      ${V.faint}… ${omitted} dòng nữa${omitted === 1 ? '' : ''}${V.reset}\r\n`);
    return out;
  }
}

/** Một lời gọi công cụ như trong trò chuyện: biểu tượng đầu dòng, tiêu đề và tóm tắt một dòng. */
interface ToolRow {
  icon: string;
  title: string;
  summary?: string;
  /** Đối tượng tác động (lệnh, đường dẫn), dùng khi phê duyệt chỉ nêu id lời gọi. */
  detail?: string;
}

/**
 * Các dòng công cụ riêng của harness: chọn tiêu đề và đối số cần tóm tắt theo tên công cụ trên
 * kết nối (ứng dụng khách không có bảng biểu tượng theo ToolKind), nên mô phỏng bảng đó sát nhất trong
 * khả năng terminal. Các ký tự biểu tượng thay cho SVG giao diện trò chuyện vẽ.
 */
const TOOL_ROWS: { name: RegExp; icon: string; title: string; keys: string[] }[] = [
  { name: /^(pwsh|bash)$/, icon: '❯', title: 'Bash', keys: ['description', 'command'] },
  { name: /^run_code$/, icon: '{ }', title: 'Mã', keys: ['description'] },
  { name: /^read_image$/, icon: '▤', title: 'Đọc ảnh', keys: ['path', 'file_path'] },
  { name: /^read$/, icon: '▤', title: 'Đọc', keys: ['path', 'file_path', 'url'] },
  { name: /^web_fetch$/, icon: '⇅', title: 'Tải về', keys: ['url'] },
  { name: /^web_search$/, icon: '⌕', title: 'Tìm kiếm', keys: ['query', 'url'] },
  { name: /^grep$/, icon: '⌕', title: 'Grep', keys: ['pattern', 'path'] },
  { name: /^glob$/, icon: '⌕', title: 'Glob', keys: ['pattern', 'path'] },
  { name: /^write$/, icon: '✎', title: 'Ghi', keys: ['path', 'file_path'] },
  { name: /^edit$/, icon: '✎', title: 'Chỉnh sửa', keys: ['path', 'file_path'] },
];

/** Phương án dự phòng cho công cụ văn phòng không biết, dựa trên loại ngữ nghĩa. */
function kindRow(kind: unknown): { icon: string; title: string; keys: string[] } {
  const k = str(kind);
  if (k === 'read') return { icon: '▤', title: 'Đọc', keys: ['path', 'file_path'] };
  if (k === 'edit' || k === 'delete' || k === 'move') return { icon: '✎', title: 'Chỉnh sửa', keys: ['path', 'file_path'] };
  if (k === 'execute') return { icon: '❯', title: 'Bash', keys: ['description', 'command'] };
  if (k === 'search') return { icon: '⌕', title: 'Tìm kiếm', keys: ['query', 'pattern'] };
  if (k === 'fetch') return { icon: '⇅', title: 'Tải về', keys: ['url'] };
  return { icon: '✦', title: 'Lời gọi công cụ', keys: [] };
}

/** Khóa tóm tắt đầu tiên của harness mà công cụ thực sự gửi, nếu không thì chuỗi ngắn đầu tiên. */
function toolSummary(input: Rec, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = str(input[key]);
    if (value) return value;
  }
  for (const value of Object.values(input)) {
    if (typeof value === 'string' && value.trim() && value.length <= 160) return value;
  }
  return undefined;
}

/** Dòng lời gọi công cụ, giữ nội dung đã hiển thị khi cập nhật chỉ mang id. */
function toolRow(update: Rec, remembered?: ToolRow): ToolRow {
  const wireName = (str(update.name) ?? str(update.title) ?? '').toLowerCase();
  const known = TOOL_ROWS.find((row) => row.name.test(wireName));
  const kind = str(update.kind);
  // Chọn công cụ biết theo tên, rồi theo việc lời gọi thực hiện, rồi theo nội dung dòng đã có.
  const described = known ?? (wireName || kind ? kindRow(kind) : undefined);
  const base = described ?? remembered ?? kindRow(undefined);
  const input = isRec(update.rawInput) ? update.rawInput : undefined;
  let summary = input ? toolSummary(input, described?.keys ?? []) : undefined;
  if (!summary) summary = remembered?.summary;
  // Dòng công cụ chưa biết mở đầu bằng tên riêng của công cụ, giống dòng chung trong trò chuyện.
  const raw = str(update.title) ?? str(update.name);
  if (!described && raw) summary = summary && summary !== raw ? `${oneLine(raw, 60)} · ${summary}` : oneLine(raw, 60);
  const detail = (input ? toolSummary(input, DETAIL_KEYS) : undefined) ?? remembered?.detail;
  return { icon: base.icon, title: base.title, summary: summary ? oneLine(summary, 160) : undefined, detail: detail ? bounded(detail) : undefined };
}

/** Một dòng công cụ: biểu tượng, tiêu đề, rồi dấu chấm phân cách của harness trước tóm tắt. */
function toolLine(row: ToolRow): string {
  const summary = row.summary ? ` ${V.faint}·${V.reset} ${V.muted}${escapeText(row.summary)}${V.reset}` : '';
  return `  ${V.faint}${row.icon}${V.reset} ${V.secondary}${escapeText(row.title)}${V.reset}${summary}\r\n`;
}

/** Lý do công cụ thất bại, lấy từ đầu ra thô hoặc các khối nội dung. */
function toolError(update: Rec): string | undefined {
  const raw = update.rawOutput;
  if (isRec(raw)) {
    const message = str(raw.message) ?? str(raw.error);
    if (message) return oneLine(message, 200);
  }
  if (typeof raw === 'string' && raw.trim()) return oneLine(raw, 200);
  const text = contentText(update);
  return text ? oneLine(text, 200) : undefined;
}

/** Văn bản các khối nội dung trong cập nhật công cụ, theo thứ tự. */
function contentText(update: Rec): string | undefined {
  const items = Array.isArray(update.content) ? update.content : [];
  const parts: string[] = [];
  for (const item of items) {
    if (!isRec(item)) continue;
    const direct = str(item.text);
    if (direct) {
      parts.push(direct);
      continue;
    }
    if (isRec(item.content)) {
      const nested = str(item.content.text);
      if (nested) parts.push(nested);
    }
  }
  return parts.length ? parts.join('\n') : undefined;
}

/**
 * Loại ký tự điều khiển và toàn bộ chuỗi thoát khỏi văn bản harness gửi, để chúng không điều khiển
 * terminal — và để phần còn lại của chuỗi (`[2J`) không hiển thị như thể mô hình đã gõ.
 */
function escapeText(text: string): string {
  return text
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '') // OSC … BEL/ST (tiêu đề, siêu liên kết)
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '') // CSI (màu, con trỏ, xóa)
    .replace(/\x1b[@-Z\\-_]/g, '') // các chuỗi thoát hai byte khác
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ''); // phần còn lại: BEL, C1 8 bit (CSI, OSC), ghi đè hướng văn bản
}

/** Văn bản văn phòng ghi vào terminal DSH không đi qua bộ hiển thị (lời nhắc, lỗi). */
export function terminalSafe(text: string): string {
  return escapeText(text);
}

/**
 * Bộ hiển thị markdown nhỏ cho terminal, thay văn bản có định dạng: tiêu đề, đường kẻ,
 * trích dẫn, dấu đầu dòng, đậm, nghiêng, mã nội dòng và liên kết. Luồng được đệm theo dòng phía trước, nên
 * đoạn văn bản không bị chia giữa các khối.
 */
function markdown(text: string, base: string): string {
  const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(text);
  if (heading) return `${V.bold}${V.underline}${escapeText(heading[2])}${V.reset}${base}`;
  if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(text)) return `${V.faint}${'─'.repeat(24)}${V.reset}${base}`;
  const quote = /^\s{0,3}>\s?(.*)$/.exec(text);
  if (quote) return `${V.muted}${THOUGHT_RULE} ${inline(quote[1], V.muted)}${V.reset}`;
  const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(text);
  if (bullet) return `${bullet[1]}${V.faint}•${V.reset}${base} ${inline(bullet[2], base)}`;
  return inline(text, base);
}

/**
 * Các đoạn nội dòng, luôn trở về màu của dòng sau mỗi đoạn.
 *
 * Mỗi đoạn được thay bằng ký hiệu giữ chỗ trước khi chạy mẫu tiếp theo, rồi ANSI được thay vào
 * ở cuối: bản thân chuỗi thoát chứa `[`, nếu không mẫu liên kết sẽ khớp ngược
 * vào đó, làm hỏng mọi đoạn trên dòng.
 */
function inline(raw: string, base: string): string {
  const painted: string[] = [];
  const hold = (ansi: string): string => {
    painted.push(ansi);
    return `\u0001${painted.length - 1}\u0001`;
  };
  const text = escapeText(raw)
    .replace(/`([^`]+)`/g, (_all, code: string) => hold(`${V.inlineCodeBg}${V.code}${code}${V.reset}${base}`))
    .replace(/\*\*([^*]+)\*\*/g, (_all, bold: string) => hold(`${V.bold}${bold}${V.reset}${base}`))
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, (_all, before: string, italic: string) => before + hold(`${V.italic}${italic}${V.reset}${base}`))
    .replace(/(^|[\s(])_([^_\n]+)_/g, (_all, before: string, italic: string) => before + hold(`${V.italic}${italic}${V.reset}${base}`))
    .replace(/\[([^\][]{1,500})\]\(([^)\s]{1,2000})\)/g, (_all, label: string, url: string) => hold(`${V.underline}${label}${V.reset}${base} ${V.muted}${url}${V.reset}${base}`));
  return text.replace(/\u0001(\d+)\u0001/g, (_all, index: string) => painted[Number(index)] ?? '');
}

/** Các lựa chọn của tùy chọn cấu hình dạng danh sách, được làm phẳng qua các nhóm. */
export function configOptionValues(option: unknown): { value: string; name?: string }[] {
  if (!isRec(option) || !Array.isArray(option.options)) return [];
  const values: { value: string; name?: string }[] = [];
  const add = (entry: unknown): void => {
    if (!isRec(entry)) return;
    const value = str(entry.value);
    if (value) values.push({ value, name: str(entry.name) });
  };
  for (const entry of option.options) {
    // Các tùy chọn mô hình được nhóm theo nhà cung cấp: [{group, name, options: [...]}].
    if (isRec(entry) && Array.isArray(entry.options)) for (const inner of entry.options) add(inner);
    else add(entry);
  }
  return values;
}

/** Mô hình trong giá trị định tuyến được công bố, được DSH tuần tự hóa thành cặp JSON [provider, model]. */
function routeModel(value: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && typeof parsed[parsed.length - 1] === 'string') return String(parsed[parsed.length - 1]);
  } catch {
    // Không phải bộ giá trị định tuyến: giá trị đã là chính id.
  }
  return undefined;
}

/**
 * Đối chiếu nội dung nhập với danh mục hiện tại. Giá trị mô hình DSH là bộ định tuyến không minh bạch
 * (`["deepseek-official","deepseek-v4-pro"]`), nên người dùng thường nhập tên mô hình hơn:
 * chấp nhận giá trị chính xác, nhãn lựa chọn hoặc mô hình trong bộ. Nội dung không
 * khớp được chuyển nguyên trạng và harness quyết định cuối cùng.
 */
export function resolveConfigValue(input: string, option: unknown): string {
  const wanted = input.trim();
  const values = configOptionValues(option);
  if (!values.length) return wanted;
  const exact = values.find((entry) => entry.value === wanted);
  if (exact) return exact.value;
  const byLabel = values.find((entry) => entry.name?.toLowerCase() === wanted.toLowerCase());
  if (byLabel) return byLabel.value;
  const byModel = values.find((entry) => (routeModel(entry.value) ?? '').toLowerCase() === wanted.toLowerCase());
  return byModel ? byModel.value : wanted;
}

/**
 * Các mức nỗ lực của văn phòng trên thang DSH (`off`, `low`, `high`, `max`). Văn phòng dùng một
 * bộ chung cho Claude và DSH, nên các mức giữa được quy về bậc gần nhất DSH có.
 */
export function dshEffort(effort: AgentEffort): string {
  if (effort === 'low') return 'low';
  if (effort === 'xhigh' || effort === 'max') return 'max';
  return 'high'; // medium và high: mức cân bằng mặc định của DSH
}

// ---------------------------------------------------------------------------
// Cấu hình khởi chạy
// ---------------------------------------------------------------------------

export function dshSessionsRoot(dataDir: string): string {
  return path.join(dataDir, DSH_SESSIONS_DIR);
}

/**
 * argv của `dsh`: `--agent-args` của văn phòng trước (để nhân viên DSH tuân theo), rồi đến
 * cấu hình và các bản vá phủ lên. `--profile` ở cuối ưu tiên hơn mọi giá trị thêm phía trước.
 */
export function dshArgs(options: { profile: string; patches?: string[]; extra?: string[] }): string[] {
  const args = [...(options.extra ?? [])];
  args.push('--profile', options.profile);
  for (const patch of options.patches ?? []) args.push('--patch', patch);
  return args;
}

/**
 * Bản vá phủ lên giữ các phiên DSH của tầng trong thư mục riêng của văn phòng thay vì
 * `~/.dsh/sessions` của người dùng, để văn phòng liệt kê và tiếp tục đúng các phiên đã tạo.
 * Ghi một lần mỗi tầng; cùng một tệp phục vụ mọi nhân viên DSH trên tầng đó.
 */
export function writeDshPatch(dataDir: string): string {
  const file = path.join(dataDir, DSH_PATCH_FILE);
  const body = [
    '# Do văn phòng ghi: giữ các phiên DeepSeek Harness trong bản mã này.',
    '- id: session-persistence-jsonl',
    '  config:',
    `    root: ${JSON.stringify(dshSessionsRoot(dataDir))}`,
    '',
  ].join('\n');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileSync(file, body, { mode: 0o600 });
  chmodSync(file, 0o600);
  return file;
}

export interface DshLaunch {
  /** Tệp thực thi cần chạy: `dsh` đã cấu hình, hoặc tệp kiểm thử trỏ tới agent giả. */
  file: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Mô hình được chọn cho nhân viên này, áp dụng qua `session/set_config_option`. */
  model?: string;
  effort?: AgentEffort;
  /** Phiên cần tiếp tục, nếu có (R trên nhân viên đã thoát, hoặc khởi động lại). */
  resumeSessionId?: string;
  /** Gửi làm lời nhắc đầu tiên khi phiên sẵn sàng. */
  firstPrompt?: string;
}

export interface DshEvents {
  /** Văn bản ANSI cho terminal nhân viên. */
  output(text: string): void;
  status(status: WorkerStatus): void;
  action(action: WorkerAction | undefined): void;
  usage(usage: Usage): void;
  /** Id phiên agent trả về, dùng cho thẻ nhân viên và để tiếp tục phiên. */
  session(sessionId: string): void;
  /** Lời nhắc nhập vào terminal, dùng cho thẻ nhiệm vụ nhân viên. */
  prompted(text: string): void;
  /** Tiến trình con đã kết thúc. `quiet` đánh dấu lần đóng do văn phòng yêu cầu. */
  exit(code: number | null, error: string | undefined, quiet: boolean): void;
}

/**
 * Kết nối ACP của một nhân viên DSH. Tuần tự hóa lời nhắc (ACP cho phép một mỗi phiên), trả lời
 * yêu cầu cấp quyền từ người dùng tại terminal và hiển thị mọi cập nhật vào terminal
 * không giao diện của nhân viên qua `events.output`.
 */
export class DshSession {
  private child?: ChildProcessWithoutNullStreams;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (err: Error) => void }>();
  private nextId = 100;
  private sessionId?: string;
  private buffer = '';
  private line = '';
  private permission?: { id: unknown; options: DshPermissionOption[] };
  private configOptions: Rec[] = [];
  private renderer = new DshRenderer();
  private prompting = false;
  private finished = false;
  private closing = false;
  private started = false;

  constructor(
    private launch: DshLaunch,
    private events: DshEvents,
  ) {}

  get id(): string | undefined {
    return this.sessionId;
  }

  get running(): boolean {
    return this.started && !this.finished;
  }

  /** Tạo tiến trình con và thực hiện bắt tay ACP. Mọi thứ sau đó do các cập nhật điều khiển. */
  start(): void {
    if (this.started) return;
    this.started = true;
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(this.launch.file, this.launch.args, {
        cwd: this.launch.cwd,
        env: this.launch.env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.events.status('exited');
      this.events.exit(-1, reason(err), false);
      this.finished = true;
      return;
    }
    this.child = child;
    this.events.status('starting');

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.read(chunk));
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-MAX_TEXT);
    });
    child.on('error', (err) => this.finish(-1, err.message));
    child.on('exit', (code) => this.finish(code, stderr.trim() || undefined));

    void this.handshake();
  }

  /** Phím từ trình duyệt: hiển thị lại, đệm thành dòng, gửi khi nhấn Enter (xem tài liệu). */
  writeInput(data: string): void {
    if (this.finished || !this.started) return;
    if (data === '\x1b') {
      this.cancelTurn();
      return;
    }
    // Phím mũi tên/chức năng đến dưới dạng chuỗi thoát: bỏ qua thay vì nhập chúng.
    const cleaned = data.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1bO[@-~]/g, '');
    // Trình duyệt gửi riêng từng phím, nên Enter là một "\r" đơn lẻ. Nhiều ký tự cùng lúc là nội dung
    // dán, và dòng trống trong nội dung dán không được kích hoạt Enter phê duyệt (cho phép một lần); lựa chọn
    // được nhập ("1", tên tùy chọn) vẫn phải khớp một mục trong danh sách.
    const burst = [...cleaned].length > 1;
    let echo = '';
    const flushEcho = () => {
      if (echo) this.events.output(echo);
      echo = '';
    };
    for (const ch of cleaned) {
      if (ch === '\r' || ch === '\n') {
        if (burst && this.permission && !this.line.trim()) continue;
        flushEcho();
        this.submitLine();
      } else if (ch === '\x7f' || ch === '\b') {
        if (this.line) {
          this.line = [...this.line].slice(0, -1).join('');
          echo += '\b \b';
        }
      } else if (ch === '\x03') {
        flushEcho();
        this.cancelTurn();
      } else if (ch < ' ' || /[\x80-\x9f\u202a-\u202e\u2066-\u2069]/.test(ch)) continue;
      else if (this.line.length < MAX_TYPED) {
        this.line += ch;
        echo += ch;
      }
    }
    flushEcho();
  }

  /** Lời nhắc từ văn phòng (ô lời nhắc, hàng đợi, agent trên bảng): hiển thị lại rồi gửi. */
  prompt(text: string): void {
    const clean = text.replace(/\r\n?/g, '\n').trim();
    if (!clean) return;
    if (this.prompting) {
      this.events.output(notice('warn', 'mỗi lần một lời nhắc — lượt này vẫn đang chạy'));
      return;
    }
    this.events.output(`${V.brand}${V.bold}>${V.reset} ${V.text}${escapeText(bounded(clean, MAX_LINE)).replace(/\n/g, '\r\n  ')}${V.reset}\r\n`);
    this.sendPrompt(clean);
  }

  /**
   * Escape / Ctrl+C. Khi phê duyệt đang mở, đây là Từ chối của harness, được công cụ ghi nhận và
   * lượt xử lý tiếp tục; công cụ không có lựa chọn từ chối bị hủy hẳn. Khi không có
   * câu hỏi đang mở, thao tác này hủy lượt đang chạy.
   */
  cancelTurn(): void {
    if (this.finished) return;
    if (this.permission) {
      const reject = rejectOption(this.permission.options);
      this.answerPermission(reject?.optionId, !reject);
      if (!reject) this.notify('session/cancel', { sessionId: this.sessionId });
      return;
    }
    if (this.prompting) {
      this.events.output(`\r\n${notice('quiet', 'đã hủy')}`);
      this.notify('session/cancel', { sessionId: this.sessionId });
      return;
    }
    this.line = '';
    this.events.output('\r\n');
  }

  /** Cho về: đóng phiên một cách yên lặng rồi kết thúc tiến trình con. */
  close(): void {
    if (this.closing || this.finished) return;
    this.closing = true;
    if (this.sessionId) {
      // session/close là yêu cầu, nhưng văn phòng không chờ: tiến trình con vẫn kết thúc trong mọi trường hợp.
      this.send({ jsonrpc: '2.0', id: ++this.nextId, method: 'session/close', params: { sessionId: this.sessionId } });
    }
    const child = this.child;
    setTimeout(() => {
      try {
        child?.kill('SIGTERM');
      } catch {
        // đã kết thúc
      }
    }, 500).unref?.();
  }

  // --- bắt tay và mọi nội dung agent gửi lại -------------------

  private async handshake(): Promise<void> {
    try {
      await this.request('initialize', {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } },
        clientInfo: { name: 'agent-office', version: '0.1.0' },
      });
    } catch (err) {
      this.fail(`DeepSeek Harness không phản hồi initialize: ${reason(err)}`);
      return;
    }

    // Chỉ tiếp tục phiên riêng của nhân viên này. Mọi bàn không có worktree dùng chung bản mã,
    // nên "phiên mới nhất trong thư mục này" có thể thuộc nhân viên khác, thậm chí vẫn đang chạy.
    let ready = false;
    if (this.launch.resumeSessionId) ready = await this.tryResume(this.launch.resumeSessionId);
    if (!ready && !(await this.newSession())) return;

    await this.applyChoices();
    if (this.launch.firstPrompt) this.prompt(this.launch.firstPrompt);
    else this.events.status('idle');
  }

  private async newSession(): Promise<boolean> {
    try {
      const result = await this.request('session/new', { cwd: this.launch.cwd, mcpServers: [] });
      const id = isRec(result) ? str(result.sessionId) : undefined;
      if (!id) throw new Error('session/new không trả về id phiên');
      this.adopt(id, isRec(result) ? result.configOptions : undefined);
      this.events.output(notice('info', 'DeepSeek Harness đã sẵn sàng'));
      return true;
    } catch (err) {
      this.fail(`DeepSeek Harness không thể khởi tạo phiên: ${reason(err)}`);
      return false;
    }
  }

  private async tryResume(id: string): Promise<boolean> {
    try {
      const result = await this.request('session/resume', { sessionId: id, cwd: this.launch.cwd, mcpServers: [] });
      this.adopt(id, isRec(result) ? result.configOptions : undefined);
      this.events.output(notice('info', `đã tiếp tục phiên ${id}`));
      return true;
    } catch (err) {
      this.events.output(notice('quiet', `không thể tiếp tục phiên ${id}: ${oneLine(reason(err), 200)}`));
      return false;
    }
  }

  private adopt(id: string, configOptions: unknown): void {
    this.sessionId = id;
    this.configOptions = Array.isArray(configOptions) ? configOptions.filter(isRec) : [];
    this.events.session(id);
  }

  /** Mô hình và mức nỗ lực suy luận được chọn cho nhân viên này, nếu danh mục hiện tại có cung cấp. */
  private async applyChoices(): Promise<void> {
    if (this.launch.model) await this.setConfig('model', this.launch.model);
    if (this.launch.effort) await this.setConfig('reasoning_effort', dshEffort(this.launch.effort));
  }

  private async setConfig(configId: string, wanted: string): Promise<void> {
    const option = this.configOptions.find((entry) => str(entry.id) === configId);
    if (!option) {
      this.events.output(notice('quiet', `harness không cung cấp ${configId}; giữ mặc định của cấu hình`));
      return;
    }
    const value = resolveConfigValue(wanted, option);
    try {
      const result = await this.request('session/set_config_option', { sessionId: this.sessionId, configId, value });
      const options = isRec(result) ? result.configOptions : undefined;
      if (Array.isArray(options)) this.configOptions = options.filter(isRec);
      this.events.output(notice('quiet', `${configId} → ${oneLine(value, 160)}`));
    } catch (err) {
      // Mô hình đã lưu lỗi thời không được làm khởi chạy thất bại: cấu hình mặc định vẫn có hiệu lực.
      this.events.output(notice('warn', `${configId} "${oneLine(wanted, 120)}" không được chấp nhận (${oneLine(reason(err), 160)}); giữ mặc định của cấu hình`));
    }
  }

  private sendPrompt(clean: string): void {
    if (!this.sessionId) {
      this.events.output(notice('bad', 'chưa có phiên để gửi lời nhắc'));
      return;
    }
    this.prompting = true;
    this.events.status('working');
    this.request('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text: clean }] }, 0)
      .then((result) => {
        this.prompting = false;
        const stop = isRec(result) ? str(result.stopReason) : undefined;
        this.events.output(this.renderer.endTurn(stop === 'cancelled' ? 'Stopped' : 'Worked'));
        this.events.action(undefined);
        // "Worked" và "Stopped" là từ riêng của harness cho hai kiểu kết thúc đó.
        if (stop && stop !== 'end_turn' && stop !== 'cancelled') this.events.output(notice('quiet', oneLine(stop, 80)));
        this.events.status('done');
      })
      .catch((err) => {
        this.prompting = false;
        this.events.output(this.renderer.endTurn('Failed'));
        this.events.output(notice('bad', `gửi lời nhắc thất bại: ${oneLine(reason(err), 300)}`));
        this.events.action(undefined);
        this.events.status('done');
      });
  }

  private submitLine(): void {
    const text = this.line;
    this.line = '';
    this.events.output('\r\n');
    if (this.permission) {
      // Enter trên dòng trống là Cho phép một lần của harness; nhập số để chọn mục trong danh sách.
      if (!text.trim()) {
        const once = allowOption(this.permission.options);
        if (once) this.answerPermission(once.optionId);
        else this.events.output(notice('warn', 'không có lựa chọn cho phép một lần: nhập số trong danh sách, hoặc Esc'));
        return;
      }
      const pick = permissionChoice(text, this.permission.options);
      if (pick) {
        this.answerPermission(pick.optionId);
        return;
      }
      this.events.output(notice('warn', 'Enter cho phép một lần, Esc từ chối, hoặc nhập số trong danh sách'));
      return;
    }
    if (text.trim()) {
      const clean = text.trim();
      // Văn phòng biết lời nhắc nó tự gửi; lời nhắc này đến từ terminal nên cần thông báo lại.
      this.events.prompted(clean);
      this.sendPrompt(clean);
    }
  }

  private answerPermission(optionId: string | undefined, cancelled = false): void {
    const permission = this.permission;
    if (!permission) return;
    this.permission = undefined;
    const outcome = cancelled || !optionId ? { outcome: 'cancelled' } : { outcome: 'selected', optionId };
    this.send({ jsonrpc: '2.0', id: permission.id, result: { outcome } });
    const label = cancelled || !optionId ? 'đã hủy yêu cầu cấp quyền' : `đã trả lời yêu cầu cấp quyền: ${oneLine(optionId, 80)}`;
    this.events.output(notice('quiet', label));
    // Trả lời câu hỏi của lời nhắc đưa lượt xử lý trở lại làm việc; trả lời tác vụ tự động để
    // phiên sẵn sàng cho lời nhắc tiếp theo.
    this.events.status(this.prompting ? 'working' : 'idle');
  }

  private onPermission(id: unknown, params: unknown): void {
    const options = permissionOptions(params);
    this.permission = { id, options };
    const toolCall = isRec(params) && isRec(params.toolCall) ? params.toolCall : undefined;
    this.events.output(renderPermission(params, options, this.renderer.toolDetail(toolCall ? str(toolCall.toolCallId) : undefined)));
    this.events.status('needs_input');
  }

  private onUpdate(params: unknown): void {
    const update = isRec(params) ? params.update : undefined;
    const rendered = this.renderer.render(update);
    if (rendered.text) this.events.output(rendered.text);
    if (rendered.usage) this.events.usage(rendered.usage);
    if (rendered.action !== undefined) this.events.action(rendered.action);
  }

  // --- phân khung --------------------------------------------------------------

  private read(chunk: string): void {
    this.buffer += chunk;
    for (;;) {
      const nl = this.buffer.indexOf('\n');
      if (nl < 0) break;
      const frame = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!frame) continue;
      let message: unknown;
      try {
        message = JSON.parse(frame);
      } catch {
        this.events.output(notice('quiet', 'không đọc được khung ACP'));
        continue;
      }
      try {
        this.dispatch(message);
      } catch (err) {
        this.events.output(notice('quiet', `đã bỏ qua khung ACP: ${oneLine(reason(err), 200)}`));
      }
    }
    // Khung không bao giờ kết thúc không phải khung hợp lệ: bỏ đi thay vì để tăng vô hạn.
    if (this.buffer.length > MAX_FRAME) {
      this.buffer = '';
      this.events.output(notice('quiet', 'đã loại bỏ khung ACP quá lớn'));
    }
  }

  private dispatch(message: unknown): void {
    if (!isRec(message)) return;
    const method = str(message.method);
    const id = message.id;
    if (method && id !== undefined && id !== null) {
      if (method === 'session/request_permission') this.onPermission(id, message.params);
      else this.send({ jsonrpc: '2.0', id, error: { code: -32601, message: `unsupported: ${method}` } });
      return;
    }
    if (method) {
      if (method === 'session/update') this.onUpdate(message.params);
      return;
    }
    const waiter = typeof id === 'number' ? this.pending.get(id) : undefined;
    if (!waiter) return;
    this.pending.delete(id as number);
    if (message.error) waiter.reject(new Error(this.errorText(message.error)));
    else waiter.resolve(message.result);
  }

  private errorText(error: unknown): string {
    if (isRec(error)) return str(error.message) ?? 'lỗi không xác định';
    return 'lỗi không xác định';
  }

  private request(method: string, params: unknown, timeoutMs = CONTROL_TIMEOUT_MS): Promise<unknown> {
    if (!this.child || this.finished) return Promise.reject(new Error('tiến trình DeepSeek Harness không chạy'));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ jsonrpc: '2.0', id, method, params });
      if (timeoutMs > 0) {
        setTimeout(() => {
          if (this.pending.delete(id)) reject(new Error(`${method} đã hết thời gian chờ`));
        }, timeoutMs).unref?.();
      }
    });
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params });
  }

  private send(message: unknown): void {
    const child = this.child;
    if (!child || this.finished || !child.stdin.writable) return;
    try {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    } catch {
      // Bộ xử lý thoát báo lỗi đường ống bị hỏng.
    }
  }

  private fail(message: string): void {
    this.events.output(notice('bad', message));
    this.finish(-1, message);
  }

  private finish(code: number | null, error?: string): void {
    if (this.finished) return;
    this.finished = true;
    const quiet = this.closing;
    for (const waiter of this.pending.values()) waiter.reject(new Error('tiến trình DeepSeek Harness đã kết thúc'));
    this.pending.clear();
    this.child = undefined;
    this.events.exit(code, error, quiet);
  }
}
