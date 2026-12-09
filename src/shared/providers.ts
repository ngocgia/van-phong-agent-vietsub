// Các agent mà nhân viên có thể chạy và thông tin văn phòng biết về từng agent trong một bảng: tên,
// tệp thực thi, các mô hình và mức suy luận được hỗ trợ, cùng cách hiển thị
// chi phí. Bộ điều hợp trong server/providers/ quy định cách máy chủ khởi chạy và theo dõi từng agent.
//
// Dùng an toàn trong trình duyệt: không nhập mô-đun node, hộp thoại tuyển dụng cũng đọc tệp này.

export const AGENT_PROVIDERS = ['claude', 'opencode', 'codex', 'grok', 'muse', 'dsh', 'pi', 'cursor', 'custom'] as const;

export type AgentProvider = (typeof AGENT_PROVIDERS)[number];

export function isAgentProvider(value: unknown): value is AgentProvider {
  return (AGENT_PROVIDERS as readonly unknown[]).includes(value);
}

/** Bí danh mô hình Claude mà hộp thoại tuyển dụng và hàng đợi có thể yêu cầu rõ ràng (xem server/agents.ts). */
export type ClaudeModel = 'fable' | 'opus' | 'sonnet' | 'haiku';
export const CLAUDE_MODELS: readonly ClaudeModel[] = ['fable', 'opus', 'sonnet', 'haiku'];
export function isClaudeModel(value: unknown): value is ClaudeModel {
  return value === 'fable' || value === 'opus' || value === 'sonnet' || value === 'haiku';
}

/**
 * Mô hình mà mỗi bí danh đại diện trong Claude Code hiện tại, để các cửa sổ cho biết nhân viên
 * nhận mô hình nào ("Opus 5.5", thay vì "Opus"). Claude Code tự phân giải bí danh thành bản mới nhất: mỗi
 * thế hệ mô hình mới cần tên mới ở đây. Khi nhân viên đã phản hồi, thẻ sẽ dùng mô hình mà
 * phiên báo cáo (xem claudeModelName).
 */
export const CLAUDE_MODEL_NAMES: Record<ClaudeModel, string> = {
  fable: 'Fable 5.1',
  opus: 'Opus 5.5',
  sonnet: 'Sonnet 5.5',
  haiku: 'Haiku 4.5',
};

/**
 * Tên gọi của id mô hình Claude: "Opus 5.5" cho `claude-opus-5-5`, "Haiku 4.5" cho
 * `claude-haiku-4-5-20251001`, "Sonnet 3.5" cho bản cũ `claude-3-5-sonnet-20241022`, có hoặc
 * không có tiền tố và hậu tố của dịch vụ đám mây. Trả về undefined nếu không phải mô hình Claude.
 */
export function claudeModelName(id: string): string | undefined {
  const cap = (family: string) => family[0].toUpperCase() + family.slice(1);
  const version = (major: string, minor?: string) => (minor ? `${major}.${minor}` : major);
  const now = /claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?![0-9])/.exec(id);
  if (now) return `${cap(now[1])} ${version(now[2], now[3])}`;
  const old = /claude-(\d{1,2})(?:-(\d{1,2}))?-([a-z]+)/.exec(id);
  return old ? `${cap(old[3])} ${version(old[1], old[2])}` : undefined;
}

/** Các mức `--effort` của Claude Code, từ nhanh/rẻ nhất đến kỹ lưỡng nhất. */
export type AgentEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export const AGENT_EFFORTS: readonly AgentEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
export function isAgentEffort(value: unknown): value is AgentEffort {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh' || value === 'max';
}

export const OPEN_CODE_MODEL_MAX = 256;
export const GROK_MODEL_MAX = 64;
export const MUSE_MODEL_MAX = 128;
export const PI_MODEL_MAX = 256;
export const CURSOR_MODEL_MAX = 128;
export const CODEX_MODEL_MAX = 128;

/**
 * Id mô hình DeepSeek Harness là id tùy chọn không thể suy ra cấu trúc từ danh mục trực tiếp (trạng thái
 * configuration-option của `session/new`), nên văn phòng không thể kiểm tra cú pháp như với
 * bí danh Claude hoặc id `provider/model` của OpenCode: chỉ giới hạn độ dài và từ chối ký tự
 * điều khiển. Id đã lưu bị lỗi thời sẽ được xử lý dự phòng tại `session/new` thay vì làm khởi chạy thất bại.
 */
export const DSH_MODEL_MAX = 256;

/** Id mô hình OpenCode là giá trị argv, nên từ chối mọi thứ có thể gây mơ hồ hoặc mất an toàn. */
export function isValidOpenCodeModel(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > OPEN_CODE_MODEL_MAX) return false;
  if (/[\s\p{Cc}\p{Cf}]/u.test(value)) return false;
  const parts = value.split('/');
  return parts.length >= 2 && /^[A-Za-z0-9_.][A-Za-z0-9_.-]*$/.test(parts[0]) && parts.slice(1).every((part) => part.length > 0);
}

/** Id mô hình Grok là giá trị argv (`grok-4.6`), nên từ chối mọi thứ có thể gây mơ hồ hoặc mất an toàn. */
export function isValidGrokModel(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > GROK_MODEL_MAX) return false;
  if (/[\s\p{Cc}\p{Cf}]/u.test(value)) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
}

/** Id mô hình Muse là giá trị argv (`muse-spark-1.3-contributor`), nên từ chối mọi thứ mơ hồ hoặc mất an toàn. */
export function isValidMuseModel(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MUSE_MODEL_MAX) return false;
  if (/[\s\p{Cc}\p{Cf}]/u.test(value)) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
}

/**
 * Id mô hình Codex là giá trị argv: của chính nó (`gpt-5.5`), hoặc của nhà cung cấp cục bộ (`gpt-oss:20b`,
 * `openai/gpt-oss-20b`). Chỉ chấp nhận ký tự dùng trong tên mô hình và không bao giờ cho phép bắt đầu bằng '-'.
 */
export function isValidCodexModel(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= CODEX_MODEL_MAX && /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value);
}

/**
 * Pi nhận id mô hình, tên mô hình khớp gần đúng và mẫu provider/model (`sonnet`, `openai/gpt-4.1`,
 * `sonnet:high`). Đây là giá trị argv, và trình khởi chạy `.cmd` trên Windows chuyển qua cmd.exe, nên
 * chỉ chấp nhận ký tự dùng trong tên mô hình và không bao giờ cho phép bắt đầu bằng '-'.
 */
export function isValidPiModel(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= PI_MODEL_MAX && /^[A-Za-z0-9._:/@+][A-Za-z0-9._:/@+-]*$/.test(value);
}

/**
 * Id mô hình Cursor là giá trị argv (`gpt-5`, `sonnet-4-thinking`), mô hình có tham số chứa
 * các giá trị ghi đè trong ngoặc vuông (`claude-opus-4-8[context=1m,effort=high]`). Chỉ chấp nhận các ký tự đó
 * và không bao giờ cho phép bắt đầu bằng '-'.
 */
export function isValidCursorModel(value: unknown): value is string {
  return typeof value === 'string' && value.length <= CURSOR_MODEL_MAX && /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\[[A-Za-z0-9._-]+=[A-Za-z0-9._-]+(?:,[A-Za-z0-9._-]+=[A-Za-z0-9._-]+)*\])?$/.test(value);
}

/** Id danh mục DSH không thể suy ra cấu trúc, nên ở đây chỉ kiểm tra độ dài và ký tự điều khiển. */
export function isValidDshModel(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > DSH_MODEL_MAX) return false;
  return !/[\p{Cc}\p{Cf}]/u.test(value);
}

/** Một mô hình nhà cung cấp có, dùng cho hộp thoại tuyển dụng: cố định hoặc do CLI liệt kê (xem server/models.ts). */
export interface ModelOption {
  id: string;
  /** Tên gọi, khi có tên ngoài id ("GPT-5.5", "Opus 5.5"). */
  name?: string;
  /** Các mức suy luận được hỗ trợ nếu danh mục có nêu; nếu không thì hỗ trợ mọi mức. */
  efforts?: AgentEffort[];
}

/** Cách hộp thoại tuyển dụng yêu cầu mô hình của nhà cung cấp (xem phía máy khách ui/provider.ts). */
export interface ModelField {
  /** Chọn từ danh sách (cố định hoặc danh mục), hoặc nhập với các gợi ý từ danh mục. */
  pick: 'list' | 'typed';
  /** Các mô hình luôn có (bí danh của Claude Code). */
  fixed?: readonly ModelOption[];
  /** CLI liệt kê chúng: văn phòng truy vấn tại /api/agents/<provider>/models. */
  catalog?: boolean;
  /** Kết quả khi giữ nguyên: "Mặc định (cài đặt Grok)". */
  unset: string;
  /** Độ dài id tối đa được chấp nhận khi nhập. */
  max?: number;
  /** Dòng bên dưới các trường. */
  hint: string;
  /** Thông báo khi id nhập vào bị từ chối. */
  invalid?: string;
}

export interface ProviderMeta {
  /** Tên gọi trong các cửa sổ văn phòng. */
  label: string;
  /** Tên gọi trong thông báo máy chủ và --help, nếu ngắn hơn ("Muse"). */
  name: string;
  /** Tệp thực thi: văn phòng khởi động với `--agent <bin>` sẽ chạy nó (xem server/agents.ts). Không có với --agent tùy chỉnh. */
  bin?: string;
  /** Nhận mô hình chọn riêng cho mỗi nhân viên: các id được phép (được đưa vào dòng lệnh nên cần kiểm tra). */
  validModel?: (value: unknown) => value is string;
  /** Thông báo khi mô hình được yêu cầu bị `validModel` từ chối. */
  invalidModel?: string;
  /** Cách hộp thoại tuyển dụng yêu cầu mô hình đó. Nhà cung cấp nhận mô hình cũng có trường này (có kiểm thử). */
  models?: ModelField;
  /** Nhận mức suy luận chọn riêng cho mỗi nhân viên. */
  takesEffort?: boolean;
  /** Tên gọi mức suy luận nếu khác "Mức suy luận". */
  effortLabel?: string;
  /** Lý do không có mô hình hoặc mức suy luận để chọn, dùng trong hộp thoại tuyển dụng. */
  unpicked?: string;
  /** Cách chi phí hiển thị trên thẻ nhân viên, trong danh sách nhân viên và hàng đợi (xem phía máy khách ui/provider.ts). */
  usage: {
    /** Theo dõi từ lúc khởi chạy, dù có số liệu hay không: văn phòng tự đọc từ phiên. */
    tracked?: boolean;
    /** Tự báo cáo số liệu: trước báo cáo đầu tiên, trạng thái là chờ báo cáo thay vì không theo dõi. */
    reports?: boolean;
    /** Báo cáo không có chi phí trừ khi xác nhận đã biết chi phí. */
    noCost?: boolean;
    /** Nội dung hiển thị khi chờ số liệu đầu tiên. */
    waiting?: string;
    /** Ghi chú dưới bộ chọn nhà cung cấp. */
    note: string;
  };
}

export const PROVIDER_META: Record<AgentProvider, ProviderMeta> = {
  claude: {
    label: 'Claude Code',
    name: 'Claude Code',
    bin: 'claude',
    validModel: isClaudeModel,
    invalidModel: 'Mô hình Claude không hợp lệ (cần fable, opus, sonnet hoặc haiku)',
    models: {
      pick: 'list',
      fixed: CLAUDE_MODELS.map((id) => ({ id, name: CLAUDE_MODEL_NAMES[id] })),
      unset: 'Mặc định (--agent-args)',
      hint: 'Bảng chi phí theo dõi riêng từng mô hình.',
    },
    takesEffort: true,
    usage: { tracked: true, note: 'Mức sử dụng và ngân sách văn phòng theo dõi Claude Code.' },
  },
  opencode: {
    label: 'OpenCode',
    name: 'OpenCode',
    bin: 'opencode',
    validModel: isValidOpenCodeModel,
    invalidModel: 'Mô hình OpenCode không hợp lệ (cần provider/model không có khoảng trắng)',
    models: {
      pick: 'typed',
      catalog: true,
      unset: 'Mặc định (cài đặt OpenCode)',
      max: OPEN_CODE_MODEL_MAX,
      hint: 'provider/model tùy chọn: chọn một gợi ý hoặc tự nhập. Mức suy luận là biến thể của mô hình trong OpenCode.',
      invalid: 'Dùng định dạng provider/model không có khoảng trắng hoặc ký tự điều khiển (tối đa 256 ký tự).',
    },
    takesEffort: true,
    usage: { reports: true, waiting: 'đang chờ số liệu', note: 'OpenCode cung cấp số liệu ước tính của mô hình/nhà cung cấp sau báo cáo đầu tiên; đây không phải số liệu thanh toán.' },
  },
  codex: {
    label: 'Codex',
    name: 'Codex',
    bin: 'codex',
    validModel: isValidCodexModel,
    invalidModel: 'Mô hình Codex không hợp lệ (cần id mô hình như gpt-5.5, không có khoảng trắng)',
    models: {
      pick: 'list',
      catalog: true,
      unset: 'Mặc định (cài đặt Codex)',
      max: CODEX_MODEL_MAX,
      hint: 'Mô hình và mức suy luận tùy chọn cho nhân viên này.',
      invalid: 'Dùng id mô hình Codex không có khoảng trắng (tối đa 128 ký tự).',
    },
    takesEffort: true,
    usage: {
      reports: true,
      noCost: true,
      waiting: 'đang chờ báo cáo đầu tiên',
      note: 'Xem các hook của văn phòng trong /hooks để bật theo dõi. Codex báo cáo token của phiên gốc; không gồm agent con và không có số liệu chi phí.',
    },
  },
  grok: {
    label: 'Grok',
    name: 'Grok',
    bin: 'grok',
    validModel: isValidGrokModel,
    invalidModel: 'Mô hình Grok không hợp lệ',
    models: {
      pick: 'list',
      catalog: true,
      unset: 'Mặc định (cài đặt Grok)',
      max: GROK_MODEL_MAX,
      hint: 'Mô hình và mức suy luận tùy chọn cho nhân viên này.',
      invalid: 'Dùng id mô hình Grok không có khoảng trắng (tối đa 64 ký tự).',
    },
    takesEffort: true,
    usage: { note: 'Văn phòng không đo chi phí Grok; tổng token nằm trong cửa sổ dòng lệnh của nhân viên.' },
  },
  muse: {
    label: 'Muse Code',
    name: 'Muse',
    bin: 'muse',
    validModel: isValidMuseModel,
    invalidModel: 'Mô hình Muse không hợp lệ',
    models: {
      pick: 'typed',
      unset: 'Mặc định (cài đặt Muse)',
      max: MUSE_MODEL_MAX,
      hint: 'Id mô hình (ví dụ muse-spark-1.3-contributor) và mức suy luận tùy chọn cho nhân viên này.',
      invalid: 'Dùng id mô hình Muse không có khoảng trắng hoặc ký tự điều khiển (tối đa 128 ký tự).',
    },
    takesEffort: true,
    usage: { note: 'Văn phòng không đo chi phí Muse; tổng token nằm trong cửa sổ dòng lệnh của nhân viên.' },
  },
  dsh: {
    label: 'DeepSeek Harness',
    name: 'DeepSeek Harness',
    bin: 'dsh',
    validModel: isValidDshModel,
    invalidModel: 'Mô hình DeepSeek Harness không hợp lệ (cần id mô hình trong danh mục, tối đa 256 ký tự)',
    models: {
      pick: 'typed',
      unset: 'Mặc định (hồ sơ DSH)',
      max: DSH_MODEL_MAX,
      hint: 'Id mô hình từ danh mục DeepSeek Harness và mức suy luận là tùy chọn; để trống để dùng mặc định của hồ sơ.',
      invalid: 'Dùng id mô hình trong danh mục DeepSeek Harness, tối đa 256 ký tự, không có ký tự điều khiển.',
    },
    takesEffort: true,
    usage: { reports: true, waiting: 'đang chờ báo cáo đầu tiên', note: 'DeepSeek Harness báo cáo mức sử dụng ngữ cảnh qua ACP sau lượt đầu tiên; có thể không có số liệu chi phí.' },
  },
  pi: {
    label: 'Pi',
    name: 'Pi',
    bin: 'pi',
    validModel: isValidPiModel,
    invalidModel: 'Mô hình Pi không hợp lệ (cần tên mô hình hoặc provider/model không có khoảng trắng)',
    models: {
      pick: 'typed',
      unset: 'Mặc định (cài đặt Pi)',
      max: PI_MODEL_MAX,
      hint: 'Tên mô hình hoặc provider/model là tùy chọn; giữ Mặc định để dùng cài đặt Pi.',
      invalid: 'Dùng tên mô hình Pi hoặc provider/model: chữ cái, chữ số và . _ : / @ + - (tối đa 256 ký tự).',
    },
    takesEffort: true,
    effortLabel: 'Suy nghĩ',
    usage: { note: 'Pi dùng thông tin đăng nhập và cài đặt Pi hiện có. Mức sử dụng và chi phí nằm trong cửa sổ dòng lệnh; văn phòng không đo các số liệu này.' },
  },
  cursor: {
    label: 'Cursor',
    name: 'Cursor',
    bin: 'cursor-agent',
    validModel: isValidCursorModel,
    invalidModel: 'Mô hình Cursor không hợp lệ (cần id mô hình như gpt-5, các giá trị ghi đè đặt trong ngoặc vuông)',
    models: {
      pick: 'typed',
      catalog: true,
      unset: 'Mặc định (cài đặt Cursor)',
      max: CURSOR_MODEL_MAX,
      hint: 'Id mô hình là tùy chọn; gợi ý lấy từ `cursor-agent models` sau khi đăng nhập Cursor trên máy văn phòng. Mức suy luận đặt trong ngoặc vuông phía sau: model[effort=high].',
      invalid: 'Dùng id mô hình Cursor: chữ cái, chữ số và . _ -, với các giá trị ghi đè trong ngoặc vuông, như model[effort=high] (tối đa 128 ký tự).',
    },
    usage: { note: 'Cursor dùng thông tin đăng nhập Cursor CLI trên máy văn phòng. Mức sử dụng và chi phí nằm trong cửa sổ dòng lệnh và tài khoản Cursor; văn phòng không đo các số liệu này.' },
  },
  custom: {
    label: 'Tùy chỉnh',
    name: 'Tùy chỉnh',
    unpicked: '--agent tùy chỉnh chạy theo cấu hình có sẵn: đặt mô hình và mức suy luận trong --agent-args.',
    usage: { note: 'Mức sử dụng không được theo dõi trừ khi các hook Claude Code tương thích báo cáo.' },
  },
};

/** Thông tin trong bảng về `provider` nếu hợp lệ (trạng thái lưu và dữ liệu truyền có thể chứa bất kỳ giá trị nào). */
export function providerMeta(provider: unknown): ProviderMeta | undefined {
  return isAgentProvider(provider) ? PROVIDER_META[provider] : undefined;
}

/** Kiểm tra có thể chọn mô hình cho nhân viên trên `provider` hay không. */
export function takesModel(provider: unknown): boolean {
  return !!providerMeta(provider)?.validModel;
}

/** Kiểm tra có thể chọn mức suy luận cho nhân viên trên `provider` hay không. */
export function takesEffort(provider: unknown): boolean {
  return !!providerMeta(provider)?.takesEffort;
}

/** Mô hình đã lưu khi `provider` hỗ trợ; dành cho dữ liệu workers.json hoặc hàng đợi lưu lại, có thể từ bất kỳ nguồn nào. */
export function savedModel(provider: unknown, model: unknown): string | undefined {
  return providerMeta(provider)?.validModel?.(model) ? (model as string) : undefined;
}

/** Mức suy luận đã lưu khi `provider` hỗ trợ. */
export function savedEffort(provider: unknown, effort: unknown): AgentEffort | undefined {
  return takesEffort(provider) && isAgentEffort(effort) ? effort : undefined;
}

/** "a, b hoặc c": tên các nhà cung cấp thỏa mãn `has`, theo thứ tự trong bảng. */
export function providerNames(has: (meta: ProviderMeta) => boolean): string {
  const names = AGENT_PROVIDERS.map((p) => PROVIDER_META[p]).filter(has).map((m) => m.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} hoặc ${names[names.length - 1]}` : names.join('');
}
