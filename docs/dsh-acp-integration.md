# DeepSeek Harness (DSH) như một provider thứ tư, qua ACP

Trạng thái: **đã triển khai** (Giai đoạn 1–4; các đo đạc ở Giai đoạn 0 và một mục vẫn còn mở được ghi lại
ở cuối tài liệu). Mục tiêu: agent-office `main`, DSH `0.1.7-rc.2`.

## Tóm tắt

agent-office chạy một agent CLI trong một PTY cho mỗi worker và phản chiếu terminal đó tới mọi người trong
phòng. Claude Code, OpenCode và Codex đều phù hợp với mô hình này; **DSH thì không**, vì nó không có
terminal tương tác. Giao diện tương tác của nó là một ứng dụng trình duyệt.

Tài liệu này đề xuất tích hợp DSH thông qua **ACP profile** của nó (`dsh acp`), một giao thức JSON-RPC qua stdio,
thay cho PTY. ACP cung cấp cho văn phòng các phiên, prompt, vòng đời công cụ, yêu cầu cấp quyền,
mức sử dụng và khôi phục phiên có cấu trúc — những thông tin mà hiện tại văn phòng phải tái tạo lại bằng cách
thu thập từ các hook và tệp transcript, nhưng được gửi trực tiếp và ít thiếu sót hơn.

Worker ACP vẫn giữ nguyên cửa sổ terminal, scrollback và khả năng chia sẻ của văn phòng bằng cách **kết xuất
transcript vào headless terminal sẵn có**, nhờ đó phía client hầu như không cần thêm UI mới.

## Vì sao cần đưa ra quyết định ngay từ đầu

`dsh` là một trình khởi chạy profile, không phải là một terminal agent:

```
dsh [--profile] <name> [options] [app-args...]
```

Các mẫu profile đi kèm chỉ gồm đúng `acp`, `web`, `headless`, `sdk` và `sdk-minimal`
(`PROFILE_TEMPLATES` trong `@deepseek-ai/dsh-app-boot`). Không có profile `tui` nào, và cũng không có
dependency readline/Ink/blessed nào trong toàn bộ cây cài đặt. Thư mục profile chỉ xuất hiện
sau khi được tạo, nằm tại `$DSH_HOME/profiles/<name>`.

Vì vậy "thêm DSH làm một provider" không thể mang nghĩa "khởi chạy `dsh` trong PTY tại bàn làm việc" theo cách ba
provider còn lại hoạt động. Cần phải có thứ gì đó thay đổi; câu hỏi duy nhất là thay đổi điều gì.

### So sánh các bề mặt giao tiếp

| Bề mặt | Cung cấp những gì | Mức độ phù hợp làm worker |
|---|---|---|
| `dsh acp` | ACP v1 qua stdio: phiên, prompt, vòng đời công cụ, cấp quyền, mức sử dụng, khôi phục phiên | **Được chọn.** Có cấu trúc, đầy đủ, có thể kiểm thử mà không cần cài DSH |
| `dsh web` | Máy chủ HTTP + GUI trên trình duyệt | PTY sẽ chỉ hiển thị một URL; cần một cửa sổ nhúng mới và kiểm tra framing/CSP |
| `dsh headless` | Một tác vụ, in kết quả, thoát | Ổn cho tác vụ trong hàng đợi, không phù hợp với worker tương tác |

## Các phương án thay thế đã cân nhắc

### Tái sử dụng các hook bridge đi kèm

DSH đi kèm `@deepseek-ai/dsh-hooks-claude-code` và `@deepseek-ai/dsh-hooks-codex`. Mỗi gói gắn một
bridge để chạy cấu hình `hooks.json` của Claude Code hoặc cấu hình hook của Codex sẵn có trên các điểm chặn
của DSH. Trỏ một bridge vào tệp cấu hình do văn phòng tự sinh (`claude-hooks.json`, được ghi trong
`src/server/providers/claude.ts`) trông có vẻ gần như miễn phí: các hook là các lệnh shell dùng `curl` gọi
tới loopback endpoint của văn phòng mang theo `$AGENT_OFFICE_HOOK_URL`, `$AGENT_OFFICE_HOOK_TOKEN` và
`$AGENT_OFFICE_WORKER_ID`, tất cả đều đã được văn phòng thiết lập sẵn trong môi trường tiến trình con.

Hai khoảng trống đã được ghi nhận trong tài liệu khiến phương án này không thể làm nền tảng:

- **Không có `PermissionRequest` và không có `Notification`.** Claude bridge chỉ hỗ trợ
  `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart` và
  `SubagentStop`; Codex bridge chỉ hỗ trợ năm sự kiện và hoàn toàn không có sự kiện cấp quyền. Văn phòng
  suy ra trạng thái `needs_input` từ chính những sự kiện bị thiếu đó (`claudeHook`, `codexHook` trong
  `src/server/providers/`), nên worker DSH sẽ không bao giờ báo hiệu được rằng nó đang chờ người dùng — hiệu ứng
  nhảy, tiếng ting và bóng đèn ăng-ten sẽ không kích hoạt.
- **`transcript_path` không bao giờ được điền** — là chuỗi rỗng trong Claude bridge, và `null` trong Codex
  bridge, vì nhật ký phiên của DSH được nén bằng Zstandard và các script hook không đọc được. Điều đó
  làm hỏng cả cơ chế tính chi phí từ transcript kiểu Claude lẫn trình đọc rollout của Codex, khiến thông tin sử dụng bị mất hẳn.

Các bridge vẫn hữu ích như một giải pháp tạm thời chỉ lấy trạng thái, nhưng không thể mang `needs_input` hay thông tin sử dụng.

### Chạy `dsh web` cho từng worker

Mỗi worker sẽ có một máy chủ `dsh web` riêng trên một cổng loopback, và văn phòng sẽ nhúng
GUI đó vào. Cách này giữ được giao diện thực của DSH, nhưng tốn thêm một loại cửa sổ mới, một iframe (mà
hành vi framing/CSP chưa được kiểm chứng), việc quản lý cổng và vòng đời theo từng worker, đồng thời vẫn phải đẩy
trạng thái và mức sử dụng sang các hook bridge ở trên. Bị loại khỏi hướng đi chính; xem Giai đoạn 5.

## Bề mặt ACP

`dsh --profile acp` giao tiếp bằng ACP v1 qua JSON-RPC phân tách theo dòng trên stdio. Thư viện client là
`@agentclientprotocol/sdk` (1.4.0), một gói npm công khai mà agent-office sẽ thêm làm
dependency.

Các lời gọi được hỗ trợ, theo đặc tả `dsh-acp`:

| Lời gọi | Cung cấp những gì |
|---|---|
| `initialize` | ACP v1 kèm `session/list`, `session/resume`, `session/close` |
| `session/new` | Một agent bền vững mới cho một đường dẫn tuyệt đối `cwd`, kèm toàn bộ trạng thái tùy chọn cấu hình của nó |
| `session/list` | Các trang xếp mới nhất trước gồm các phiên gốc đã lưu và có thể khôi phục, với bộ lọc đường dẫn tuyệt đối `cwd` tùy chọn |
| `session/resume` | Một phiên không hoạt động đã lưu, khôi phục nhật ký mà không phát lại các bản cập nhật cũ |
| `session/set_config_option` | Cập nhật tuần tự cho `model` hoặc `reasoning_effort` được công bố |
| `session/prompt` | Mỗi lần một prompt trên mỗi phiên; hoàn tất sau khi agent rảnh và giao đủ các bản cập nhật theo thứ tự |
| `session/cancel` | Luồng hủy gắn với prompt đang chạy |
| `session/update` | Tin nhắn và suy nghĩ đã chốt của trợ lý, vòng đời công cụ tổng quát, thay đổi cấu hình, mức sử dụng ngữ cảnh |
| `session/request_permission` | Một lời nhắc xin quyền với các lựa chọn cho phép/từ chối một lần |
| `session/close` | Hủy êm, xả hết các bản cập nhật, ghi xuống bộ lưu trữ bền vững |

Những phần **không được hỗ trợ** một cách rõ ràng, và do đó không khả dụng với worker DSH: `session/load`,
xóa và fork phiên, các thư mục bổ sung, chế độ (modes), lệnh (commands), kế hoạch (plans), terminal, thao tác hệ thống tệp phía client
và elicitation. Tổn thất thực tế là các lệnh gạch chéo như `/compact`, thứ mà ba
provider kia phơi bày qua terminal của chúng. Xem mục Rủi ro.

## Ánh xạ vào agent-office

### Các điểm ghép nối provider

Việc thêm một provider gồm ba phần, và bước typecheck sẽ báo lỗi cho đến khi đủ cả ba (bảng metadata
và các adapter đều được đánh khóa theo `AgentProvider`):

| Thành phần | Tệp |
|---|---|
| Id của nó trong `AGENT_PROVIDERS`, và dòng của nó trong `PROVIDER_META`: nhãn hiển thị, tệp thực thi, các model và mức effort mà nó nhận, cách hộp thoại thuê hỏi model (`models`), và cách hiển thị chi phí | `src/shared/providers.ts` (các kiểu truyền tải re-export từ `src/shared/protocol/agents.ts`) |
| Adapter của nó, một `ProviderAdapter`: cách khởi chạy, tuyến hook, màn hình hiển thị gì, cách đọc mức sử dụng | một tệp mới `src/server/providers/<id>.ts` |
| Mục đăng ký của nó trong `PROVIDERS` | `src/server/providers/index.ts` |

Mọi phần còn lại đều đọc từ những chỗ đó và không cần sửa riêng:

- Kiểu hợp `AgentProvider` và `isAgentProvider` đều xuất phát từ `AGENT_PROVIDERS`.
- Danh sách cho phép lưu trữ bền vững (`src/server/workers/persist.ts`), các hàm kiểm tra tệp thực thi, model và effort
  (`configuredProvider`, `validateWorkerModel` và `validateWorkerEffort` trong
  `src/server/agents.ts`, vốn cũng được dùng bởi hàng đợi và các cuộc họp) cùng danh sách provider mà một tầng cung cấp
  (`agentProviders`, trong cùng tệp) đều dựa vào bảng đó.
- Các nhãn, huy hiệu, trạng thái sử dụng và ghi chú phía client (`src/client/ui/provider.ts`, được
  `terminal.ts`, `workers-panel.ts`, `queue.ts` và `usage.ts` bên cạnh sử dụng), cùng các trường model và effort của hộp thoại
  thuê (`agentFields` tại đó) cũng vậy: trường `models` của provider cho biết
  model được chọn từ danh sách hay nhập tay, còn `takesEffort` cấp cho nó trường effort.
- Một provider có CLI liệt kê danh sách model (`models.catalog`) cũng sẽ có trình liệt kê trong `MODEL_LISTERS`
  (`src/server/models.ts`), do `GET /api/agents/<id>/models` phục vụ; có bài kiểm thử xác minh cả hai khớp nhau.
- Một adapter có `hook` sẽ nhận tuyến của nó, `/hooks/<id>`, trên máy chủ hook loopback
  (`src/server/hooks/server.ts`).
- Một adapter có CLI chỉ đọc cài đặt từ thư mục mà nó đang chạy (như
  `.cursor/hooks.json` của Cursor) được trao thư mục đó tại `launch`, và được báo qua `exited` khi phiên chạy
  kết thúc (tiến trình dừng, worker được cho về nhà, hoặc văn phòng tắt), để dọn bỏ chúng lại.

Các hàm hỗ trợ hook dài hơn vài dòng (tệp cấu hình, plugin, trình phân tích payload) được đặt trong một module
riêng mà adapter import vào, giống như cách `src/server/codex.ts` và `src/server/grok.ts` làm. Còn một
chỗ vẫn gọi tên từng provider một: câu chữ của `usageLabel` và `usageTitle` trong
`src/client/ui/usage.ts`.

Hai quy tắc kiểm tra hợp lệ cần thay đổi thực sự thay vì chỉ thêm một nhánh mới:

- `validateWorkerEffort` hiện trả về `"Reasoning effort can only be selected for Claude Code
  workers"`. DSH công bố tùy chọn cấu hình `reasoning_effort`, vì vậy DSH phải đứng cùng Claude ở đây.
- `validateWorkerModel` hiện cho phép các bí danh của Claude và các id dạng `provider/model` của OpenCode. Các model hợp lệ
  của DSH là **các option id mờ đục lấy từ danh mục trực tiếp** (trạng thái tùy chọn cấu hình của `session/new`),
  chứ không phải một mẫu cú pháp mà văn phòng có thể kiểm tra tĩnh. Việc kiểm tra model của DSH chỉ nên
  giới hạn độ dài và ký tự điều khiển, còn UI nên ưu tiên các lựa chọn được công bố.

### Trạng thái worker

`WorkerStatus` đã có sẵn mọi trạng thái mà DSH cần, nên kiểu hợp này không thay đổi. Cách suy ra:

| Trạng thái | Tác nhân kích hoạt ACP |
|---|---|
| `starting` | Tiến trình con đã được khởi chạy, trước khi `initialize` / phiên sẵn sàng |
| `idle` | Phiên đã sẵn sàng và không có prompt nào đang chạy; prompt đầu tiên chưa được đưa vào |
| `working` | Có một yêu cầu `session/prompt` đang chạy |
| `needs_input` | Có một yêu cầu `session/request_permission` đang chờ xử lý |
| `done` | Prompt đã hoàn tất với một `stopReason` |
| `exited` | Tiến trình con đã kết thúc |
| `offline` | Được khôi phục từ đĩa sau khi khởi động lại, rồi gọi `session/resume` |

Đây là một mô hình tốt hơn luồng hook: `session/request_permission` là một *yêu cầu mà văn phòng
bắt buộc phải trả lời*, chứ không phải thông báo gửi đi rồi bỏ đó, nên `needs_input` mang tính xác thực thay vì
suy đoán.

### Hành động của worker

`src/shared/actions.ts` ánh xạ *tên* công cụ sang một `WorkerAction`. Thay vào đó, ACP cung cấp một
`ToolKind` mang ngữ nghĩa (`read`, `edit`, `delete`, `move`, `search`, `execute`, `think`, `fetch`,
`switch_mode`, `other`), đáng tin cậy hơn so với so khớp theo tên. Thêm một bộ ánh xạ song song:

| ACP `ToolKind` | `WorkerAction` |
|---|---|
| `read` | `read` |
| `edit`, `delete`, `move` | `edit` |
| `execute` | `commandAction(rawInput.command)` — `test` hoặc `read`, ngược lại là gõ phím thông thường |
| `search` | `read` (tìm mã nguồn); kiểm tra `title`/`rawInput` để định tuyến tìm kiếm web sang `web` |
| `fetch` | `web` |
| `think`, `switch_mode`, `other` | không có (gõ phím thông thường) |

`failing` đến từ một `tool_call_update` có `status` là `failed`, thay thế cho bước quét
`outputFailed` hiện tại — hoặc bổ sung thêm cho nó, từ `rawOutput`.

### Mức sử dụng

`usage_update` của ACP mang theo `used` (số token trong ngữ cảnh), `size` (cửa sổ ngữ cảnh) và một
trường `cost` tích lũy tùy chọn. Đó là mức độ đầy của ngữ cảnh cùng với, có thể, chi phí — không phải phần
phân tách input/output/cacheWrite/cacheRead mà kiểu `Usage` của văn phòng mong muốn.

Hai phương án, được quyết định qua bước thăm dò Giai đoạn 0:

1. **Nếu `cost` được điền**, nối thẳng nó vào `Usage.cost` và để phần phân rã token
   ở trạng thái không khả dụng, giống cách Codex hiện báo chi phí là không khả dụng.
2. **Nếu không**, đặt dòng `session-persistence-jsonl` của profile thành `compression: 'none'` với một
   `root` thuộc quyền quản lý của văn phòng, rồi tổng hợp các bản ghi token từ nhật ký JSONL thuần — cùng kiểu xử lý
   mà `src/server/usage.ts` đang làm cho transcript của Claude.

Cờ `--budget` của văn phòng hiện chủ ý chỉ áp dụng cho Claude. Việc chi phí DSH có tham gia vào đó hay không là một
quyết định về sản phẩm, không phải kỹ thuật; tài liệu này mặc định là **không** tham gia, giống OpenCode và Codex.

## Kiến trúc

```
                        ┌──────────────────────────────────────────┐
                        │ office server                            │
                        │                                          │
   browser ── ws ──────▶│  Workers                                 │
                        │   ├─ PTY workers ──▶ ptyhost ──▶ claude  │
                        │   │                   (out of process)   │
                        │   └─ DSH worker ───▶ DshSession          │
                        │                        │ ACP/stdio       │
                        │                        ▼                 │
                        │                   dsh --profile acp      │
                        │                        │                 │
                        │              .agent-office/dsh-sessions  │
                        └──────────────────────────────────────────┘
```

Quyết định thiết kế cốt lõi: **một worker DSH vẫn có một headless terminal.** Các bản cập nhật ACP được kết xuất
vào đó dưới dạng các dòng ANSI. Mọi thành phần phía sau — `screenSnapshot`, `SCROLLBACK`, lưu trữ
scrollback, phát sóng `worker.attach`, tìm kiếm, kết nối lại — đều tiếp tục hoạt động mà không cần sửa đổi.

### Module mới: `src/server/dsh.ts`

Phản chiếu vai trò của `src/server/opencode.ts` và `src/server/codex.ts`:

- Tìm tệp thực thi `dsh` và tên profile (`--dsh-profile`, biến môi trường
  `AGENT_OFFICE_DSH_PROFILE`, mặc định `acp`).
- Khởi chạy tiến trình con với `cwd` của worker, môi trường dùng chung `AGENT_OFFICE_*` và, đối với các
  board agent, đưa `office-queue` lên đầu `PATH` — khối thiết lập môi trường sẵn có trong
  `src/server/workers/manager.ts` vốn đã làm cả hai việc đó, nên được tái sử dụng nguyên vẹn.
- Quản lý kết nối ACP: `initialize`, `session/new`, `session/prompt`, `session/cancel`,
  `session/set_config_option`, `session/list`, `session/resume`, `session/close`.
- Chuyển đổi `session/update` và `session/request_permission` sang bộ từ vựng trạng thái, hành động và
  mức sử dụng của văn phòng.
- Kết xuất các dòng transcript vào headless terminal của worker.

### Các điểm tích hợp

| Hành vi | Hiện tại | Đối với DSH |
|---|---|---|
| Khởi chạy | adapter của mỗi provider tạo argv (`launch`, `src/server/providers/`), và `src/server/workers/manager.ts` chuyển nó cho `host.spawn` | Không tạo argv; thay vào đó khởi động một `DshSession` |
| Dữ liệu nhập terminal | `term.input` → `workers.write` → PTY | Rẽ nhánh trong `write`: đệm byte thành từng dòng, gửi đi khi nhấn Enter qua `session/prompt`; Esc/Ctrl+C → `session/cancel` |
| Đổi kích thước | `workers.resize` → PTY | ACP không có kích thước terminal; chỉ thay đổi kích thước headless terminal của văn phòng để transcript lấp đầy cửa sổ |
| Trạng thái | `claudeHook` / `codexHook` / `openCodeHook` (`src/server/providers/`) | Trình xử lý sự kiện `DshSession` mới gọi cùng hàm `setStatus` |
| Khôi phục (R) | `--resume` / `--session` / `codex resume` argv | `session/resume` với session id đã lưu của worker; tạo mới `session/new` nếu harness không còn giữ nó nữa (không bao giờ lấy phiên mới nhất của bàn khác: các bàn không dùng worktree dùng chung bản checkout) |
| Cho về nhà / dừng | Kết thúc PTY | `session/cancel`, sau đó `session/close`, rồi dừng tiến trình con |
| Sống sót qua khởi động lại | `ptyhost` giữ cho PTY chạy sống ngoài tiến trình chính | **Khác biệt.** Tiến trình con ACP chết theo máy chủ; đánh dấu worker là `offline` khi khởi động và khôi phục qua `session/resume` từ thư mục lưu trữ trên đĩa |

Khác biệt khi khởi động lại cần được nêu rõ ràng: các worker DSH **không** tiếp tục làm việc xuyên qua
một lần khởi động lại văn phòng như các worker PTY. Chúng quay lại ở trạng thái có thể khôi phục, mang lại trải nghiệm
hiển thị tương tự phím R trên một worker Claude đã thoát, nhưng agent sẽ không chạy trong khoảng thời gian đó.

### Cấu hình profile

Văn phòng không nên phụ thuộc vào việc profile `~/.dsh` của người dùng đã được thiết lập sẵn. Hai cơ chế:

- `--patch <path>` áp dụng thêm một lớp phủ (overlay) sau lớp profile. Văn phòng ghi một tệp patch
  theo từng worker để đặt `root` lưu trữ bền vững tại `<dir>/.agent-office/dsh-sessions` (và
  `compression: 'none'` nếu Giai đoạn 3 cần đọc nhật ký) đồng thời cố định các dòng model/provider.
- `session/set_config_option` xử lý model và reasoning effort theo từng worker ở thời điểm chạy, nên
  tệp patch không cần thay đổi theo từng worker cho các thiết lập đó.

## Các giai đoạn

### Giai đoạn 0 — thăm dò (bản nháp bỏ đi)

Mục tiêu: thay thế các giả định bằng đo đạc thực tế trước khi chốt ước lượng.

- [x] Khởi chạy `dsh --profile acp` và hoàn tất `initialize` + `session/new` với một đường dẫn tuyệt đối `cwd`.
- [ ] Xác nhận `session/prompt` truyền luồng `session/update`, và ghi lại chính xác các biến thể cập nhật mà DSH phát ra.
- [ ] Xác định xem `usage_update.cost` có được điền hay không, và `used`/`size` chứa gì.
- [~] Kích hoạt một `session/request_permission` và trả lời nó; xác nhận nó bị chặn cho tới khi nhận phản hồi.
- [x] Xác nhận `session/list` + `session/resume` hoạt động xuyên qua một lần khởi động lại tiến trình.
- [x] Xác nhận các tùy chọn cấu hình được công bố bao gồm `model` và `reasoning_effort`.
- [x] Quyết định giữa profile `acp` đi kèm so với một thư mục profile do văn phòng quản lý.

Đầu ra: một ghi chú kết quả ngắn được nối vào cuối tài liệu này, và quyết định về mức sử dụng (phương án 1 hoặc 2).

### Giai đoạn 1 — hạ tầng ghép nối provider

- [x] Thêm `'dsh'` vào `AgentProvider` và `isAgentProvider`; cập nhật các danh sách cho phép lưu trữ bền vững.
- [x] Ánh xạ tệp thực thi `dsh` trong `configuredProvider`; thêm các quy tắc `validateWorkerModel` và
      `validateWorkerEffort`.
- [x] Thêm `'dsh'` vào `agentProviders` trong `src/server/agents.ts`.
- [x] Thêm `PROVIDER_LABEL.dsh = 'DeepSeek Harness'` và bao phủ `supportedProviders`, `modelBadge`,
      `providerUsageTracked`, `providerUsageState`, `providerUsageNote`.
- [x] Bao phủ các nhánh nhãn mức sử dụng trong `terminal.ts`, `workers-panel.ts`, `queue.ts`, `usage.ts`
      (một hàm dùng chung `providerWaitingLabel` thay thế cho các biểu thức ba ngôi theo từng provider).
- [x] Truyền thông tin provider/model xuyên suốt `queue.ts` và `meetings.ts`.
- [x] Kiểm thử: mở rộng `tests/agents.test.ts`, `tests/queue.test.ts` (phần lưu trữ bền vững của worker được bao phủ trong
      `tests/dsh.test.ts`, vì `tests/workers.test.ts` dựa trên PTY không thể chạy nếu không có PTY).

### Giai đoạn 2 — runtime cho worker ACP

- [x] `src/server/dsh.ts`: tìm `dsh`, khởi chạy tiến trình con, quản lý kết nối ACP.
- [x] Suy ra trạng thái từ `session/new`, việc hoàn tất `session/prompt` và `session/request_permission`.
- [x] Ánh xạ hành động từ `ToolKind`, song song với bộ ánh xạ theo tên hiện có.
- [x] Kết xuất transcript vào headless terminal; giữ cho scrollback, chia sẻ và tìm kiếm hoạt động.
- [x] Rẽ nhánh `workers.write` cho dữ liệu nhập theo dòng; Esc/Ctrl+C gọi `session/cancel`.
- [x] Khôi phục phiên qua `session/resume` bằng id đã lưu của worker; nối chức năng phím R.
- [x] Luồng khởi động lại: đánh dấu các worker DSH là `offline` khi khởi động và khôi phục từ thư mục gốc lưu trữ.
- [x] Cấu hình: `--dsh-profile`, `AGENT_OFFICE_DSH_PROFILE`, bản patch theo từng tầng với thư mục gốc
      lưu trữ thuộc văn phòng, `--agent dsh` làm mặc định.
- [x] Kiểm thử: `tests/dsh.test.ts` điều khiển một ACP agent giả lập qua stdio, để bộ kiểm thử không cần cài
      DSH. Bao phủ chuyển đổi trạng thái, cấp quyền → `needs_input`, các loại công cụ → hành động, hủy,
      và khôi phục.

### Giai đoạn 3 — mức sử dụng và ngân sách

- [x] Nối `usage_update` vào `Usage` theo quyết định ở Giai đoạn 0 (phương án 1: mức chiếm dụng ngữ cảnh, chi phí
      chỉ khi harness có gửi).
- [x] ~~Nếu cần, đọc nhật ký phiên JSONL thuần để lấy phần phân rã token.~~ Không cần thiết: văn phòng
      chỉ đặt `root` lưu trữ bền vững, giữ nguyên cơ chế nén riêng của DSH.
- [x] Cập nhật các nhãn và ghi chú mức sử dụng thêm ở Giai đoạn 1 từ "chưa theo dõi" sang các trạng thái chính xác.
- [x] Quyết định việc tham gia ngân sách: DSH đứng ngoài `--budget`, giống OpenCode và Codex, và
      README đã nêu rõ điều đó.

### Giai đoạn 4 — hoàn thiện

- [x] README: danh sách provider, luồng thuê worker, trạng thái, mức sử dụng, khôi phục phiên, mục riêng cho provider.
- [x] Nội dung `--help` trong `config.ts`.
- [x] `install.sh` / `install.ps1`: bổ sung DSH vào gợi ý "no provider found".
- [ ] Endpoint danh mục model tương tự `/api/agents/opencode/models`, nếu DSH cung cấp.
      (Nó có cung cấp một danh mục, trong các tùy chọn của `session/new`; xem phần kết quả. Bộ chọn vẫn nhận
      id nhập tay và phân giải nó theo danh mục đó lúc khởi chạy.)
- [x] Ghi chú trong `deploy/aws.sh`.

### Giai đoạn 5 — chế độ nhúng web tùy chọn

Không thay đổi, chưa bắt đầu.

Một cửa sổ chứa GUI `dsh web` thực thụ cho một worker, dành cho những ai thích nó hơn là
giao diện transcript. Yêu cầu kiểm tra framing/CSP, quản lý cổng và vòng đời theo từng worker, cùng một
loại cửa sổ mới phía client. Độc lập với các Giai đoạn 1–4.

## Rủi ro và câu hỏi mở

1. **DSH đang là bản release candidate.** `0.1.7-rc.2`. Profile ACP, các dòng cấu hình của nó và các
   hook bridge đều có thể thay đổi. Cần ghim một phiên bản đã kiểm thử và ghi chú trong README, như phần hỗ trợ Codex
   hiện đang làm (đã xác minh với CLI 0.154.0).
2. **Các lệnh gạch chéo không khả dụng.** ACP không phơi bày bề mặt lệnh, nên `/compact` và các lệnh tương tự
   không thể gõ được. Giảm thiểu: thêm nút trên giao diện văn phòng cho lệnh hủy và nén, hoặc dùng profile của văn phòng
   có gắn một plugin nhỏ. Cần quyết định trước khi đóng Giai đoạn 2.
3. **Ngữ nghĩa khởi động lại khác với mọi provider khác.** Đã nêu ở trên; README hiện đang
   hứa hẹn rằng các agent vẫn tiếp tục chạy qua lần khởi động lại, và câu đó cần thêm ngoại lệ cho DSH.
4. **Độ chi tiết của mức sử dụng chưa rõ cho đến khi thăm dò.** Nếu không có `cost` *và* nhật ký JSONL thiếu
   bản ghi token tính được giá, DSH chỉ hiển thị mức chiếm dụng ngữ cảnh và không có gì thêm.
5. **Các model id mờ đục.** Văn phòng không còn kiểm tra cú pháp model được nữa, nên một model đã lưu bị cũ
   phải hạ cấp êm ái tại `session/new` thay vì làm hỏng việc khởi chạy.
6. **`dsh` nằm trên `PATH`.** Giống như các provider khác, DSH phải được cài đặt và cấu hình dưới tài khoản người dùng
   chạy văn phòng. Cơ chế dự phòng `resolveCommand` của văn phòng (dùng login shell) đã bao phủ các bản cài nvm và
   asdf.
7. **Mỗi lần một prompt.** ACP tuần tự hóa các prompt theo từng phiên. Nếu hai người cùng gõ một lúc,
   người thứ hai phải xếp hàng hoặc bị từ chối; cần chọn một trong hai và hiển thị điều đó trong terminal.

## Chiến lược kiểm thử

Bộ kiểm thử của văn phòng chạy bằng `node --test` trên `tests/*.test.ts` và không bao giờ cần cài sẵn agent thực
— `tests/opencode.test.ts` và `tests/codex.test.ts` kiểm thử bridge được sinh ra và
việc chuẩn hóa payload, chứ không kiểm thử CLI gốc. DSH nên tuân theo quy ước đó:

- **`tests/dsh.test.ts`** — một tiến trình ACP agent giả lập giao tiếp JSON-RPC qua stdio, được điều khiển qua
  `DshSession` thực. Kiểm chứng chuyển đổi trạng thái, xử lý cấp quyền, ánh xạ từ loại công cụ sang hành động,
  hủy và khôi phục phiên.
- **`tests/agents.test.ts`** — provider mới và các quy tắc kiểm tra hợp lệ.
- **`tests/workers.test.ts`** — lưu trữ bền vững và khôi phục một worker `dsh`, bao gồm luồng khởi động
  `offline`.
- Giữ cho mọi bước phân tích cú pháp mới mang tính phòng vệ và không gây lỗi nghiêm trọng, tương tự `actions.ts` và `usage.ts`: một bản cập nhật mà
  văn phòng không hiểu sẽ được bỏ qua, không bao giờ gây chết tiến trình.

## Phụ lục: bằng chứng

| Nhận định | Nguồn |
|---|---|
| `dsh` là trình khởi chạy profile; các mẫu gồm `acp`, `web`, `headless`, `sdk`, `sdk-minimal` | `dsh --help`; `PROFILE_TEMPLATES` trong `@deepseek-ai/dsh-app-boot/lib/index.js` |
| Không có terminal tương tác nào tồn tại | Không có mẫu `tui`; không có readline/Ink/blessed trong bất kỳ `package.json` nào đã cài |
| Ma trận lời gọi ACP và các bề mặt không được hỗ trợ | `@deepseek-ai/dsh-acp/README.md` |
| Các giá trị `ToolKind` | `@agentclientprotocol/sdk/dist/schema/types.gen.d.ts` |
| Các trường `UsageUpdate` (`used`, `size`, `cost?`) | như trên |
| Claude bridge không hỗ trợ `PermissionRequest`/`Notification`; `transcript_path` luôn rỗng | `@deepseek-ai/dsh-hooks-claude-code/README.md` |
| Codex bridge chỉ hỗ trợ năm sự kiện; `transcript_path` luôn là `null` | `@deepseek-ai/dsh-hooks-codex/README.md` |
| Nhật ký phiên có thể là JSONL không nén với thư mục gốc cấu hình được | `@deepseek-ai/dsh-session-persistence-jsonl/README.md` |
| Các biến môi trường hook và cấu trúc endpoint của văn phòng | `src/server/workers/manager.ts`, `src/server/codex.ts`, `src/server/opencode.ts` |

## Kết quả Giai đoạn 0 (đo năm 2026-xx, DSH 0.1.7-rc.2, Node 24)

Nơi đo giao thức trên đường truyền, và đo với đối tượng nào:

| Câu hỏi | Câu trả lời | Cách đo |
|---|---|---|
| `initialize` → `session/new` với đường dẫn tuyệt đối cwd | Hoạt động. `agentInfo` là `deepseek-harness-acp 0.0.1`; capabilities công bố `sessionCapabilities: {close, list, resume}`, MCP `http: true`, không hỗ trợ prompt hình ảnh | `DshSession` của văn phòng chạy với `dsh` thực |
| `session/list` + `session/resume` xuyên qua khởi động lại tiến trình | Hoạt động. Tiến trình thứ hai tìm thấy phiên của tiến trình đầu tiên qua `session/list` và khôi phục theo id | `DshSession` của văn phòng chạy với `dsh` thực |
| Các tùy chọn cấu hình được công bố | Chính xác là `model` và `reasoning_effort`, cả hai đều có `type: "select"` | Client của văn phòng; JSON-RPC thô |
| Cấu trúc tùy chọn model | **Không phải id thuần.** Giá trị là các tuple định tuyến dạng JSON — `"[\"deepseek-official\",\"deepseek-v4-pro\"]"` — và `options` được **nhóm** theo provider (`[{group, name, options:[…]}]`) | Phản hồi `session/new` |
| Cấu trúc tùy chọn effort | `off`, `low`, `high`, `max`. Các mức `medium`/`xhigh` của văn phòng **không** tồn tại, nên văn phòng ánh xạ về bậc gần nhất | Phản hồi `session/new` |
| Cơ chế báo lỗi `session/prompt` | Lỗi phía provider trả về dưới dạng **lỗi JSON-RPC** (`-32603`), không phải `stopReason`, nên văn phòng hiển thị lỗi đó và chốt bàn ở trạng thái *done* thay vì bị treo | `dsh` thực, không có thông tin xác thực trong một `DSH_HOME` cô lập |
| Ghi đè thư mục gốc lưu trữ bền vững | Hoạt động: các phiên nằm dưới thư mục gốc đã patch, trong một thư mục `--<normalized-cwd>--` | `--patch` với `session-persistence-jsonl.root` |
| `--help` không chiếm stdio | Đã xác nhận: `dsh acp --help` in phần trợ giúp của ứng dụng rồi thoát | `dsh` thực |

Các phát hiện mới làm thay đổi thiết kế:

1. **`dsh` ghi vào thư mục profile của chính nó mỗi lần khởi động** (`$DSH_HOME/profiles/<name>/cordis.yml`
   được `prepareProfile` tạo lại). Do đó văn phòng cần quyền *ghi* vào `$DSH_HOME`, và một
   thư mục home chỉ đọc, profile không ghi được, hoặc `~/.dsh` của người dùng khác sẽ làm thất bại khi khởi chạy với
   `EACCES` trước khi bất kỳ khung ACP nào được trao đổi. Đáng ghi một dòng trong README; đây không phải điều văn phòng có thể
   xử lý vòng qua.
2. **Việc chọn model cần danh mục trực tiếp.** Vì giá trị là các tuple định tuyến, văn phòng sẽ phân giải
   thứ người dùng nhập (giá trị chính xác, nhãn tùy chọn, hoặc model id thuần bên trong tuple) theo
   các tùy chọn của `session/new` trước khi gọi `session/set_config_option`. Nhờ vậy id nhập tay vẫn hoạt động;
   id không xác định sẽ được chuyển thẳng qua và hạ cấp về mặc định của profile kèm một dòng thông báo trong terminal.
3. **Effort cần một bảng ánh xạ.** Năm mức của văn phòng ánh xạ sang bốn mức của DSH: `low→low`,
   `medium→high`, `high→high`, `xhigh→max`, `max→max`.
4. **Lỗi JSON-RPC từ `session/prompt` là một kết quả bình thường** (một lượt thất bại), nên không được
   coi là phiên đã chết.

### Kết xuất transcript (được bổ sung sau khi lần chạy đầu trông bị sai)

Kết xuất ACP ra terminal là một phép chuyển dịch, không phải sự phản chiếu. Những gì bản triển khai đầu tiên làm
sai, và cách nó hoạt động hiện tại:

| Triệu chứng | Nguyên nhân | Hiện tại |
|---|---|---|
| Các dòng xuống hàng bị giật bậc thang lệch dần sang phải ở mỗi dòng | văn bản truyền luồng được ghi chỉ với `LF` trần | văn bản được đệm theo dòng và mỗi dòng xuất ra đều kết thúc bằng `CRLF` |
| `## headings` và `**bold**` bị in nguyên bản thô | markdown của model đi thẳng ra terminal | một trình kết xuất markdown nhỏ (tiêu đề, in đậm, in nghiêng, inline code, gạch đầu dòng, trích dẫn, đường kẻ, liên kết, khối mã có rào chắn) |
| Các dòng `✔ call_00_IP67…` | `tool_call_update` chỉ mang theo id của lệnh gọi công cụ | các dòng công cụ được ghi nhớ theo id; bản cập nhật tái sử dụng tiêu đề và tóm tắt đã hiển thị |
| Các dòng công cụ ghi `bash` hai lần mỗi lượt gọi, kèm mọi kết quả | không có mô hình trình bày | mỗi lượt gọi một dòng, đặt tiêu đề và tóm tắt theo cách harness thực hiện |
| Phần suy luận dính liền vào câu trả lời | không có cấu trúc khối | một tiêu đề `✻ Think` và phần thân có đường kẻ dọc, khép lại bằng một dòng trống |

Bảng màu sử dụng chính các token giao diện tối của harness (`body[data-ds-dark-theme]` trong
`dsh-client-ui-theme`): `label-primary` #f9fafb cho văn bản chính, `label-secondary` #cfd3d6 cho tiêu đề
công cụ, `label-tertiary` #adb2b8 cho suy luận và tóm tắt, `label-caption` #81858c cho dấu chấm,
`link` #7aaaff cho thông báo, `state-success-primary` #22c55e, `state-error-primary` #f25a5a,
`state-warn-primary` #f59e0b cùng `-secondary` #f7ad31, và nền khối mã #292929/#1b1b1c.

Ba quy ước rút ra từ việc đọc `dsh-client-ui-tool` và `dsh-client-ui-approval` thay vì
đoán mò: khung chat **không có bảng biểu tượng theo từng `ToolKind`** (nó chọn tiêu đề và danh sách khóa tóm tắt theo
*tên trên đường truyền* của công cụ, với các biến thể `bash`/`read`/`search`/`write`/`edit`/`code`/tổng quát), một
**lệnh gọi công cụ đã hoàn tất được giữ ở trạng thái thu gọn không có dấu tích**, và thẻ phê duyệt gán **Enter cho
"Allow once" và Escape cho "Reject"**. Văn phòng tuân thủ cả ba — Esc từ chối công cụ mà không
kết thúc lượt, một phím Enter rỗng cho phép một lần, và chỉ công cụ không có lựa chọn từ chối mới hủy.
Enter không bao giờ chọn gì ngoài lựa chọn cho phép một lần (một yêu cầu chỉ có lựa chọn "always" cần phải
gõ số thứ tự của nó), một dòng trống trong đoạn dán không bị coi là Enter, và thẻ sẽ hiển thị đầy đủ lệnh đang được
phê duyệt, lấy từ chính dòng lệnh gọi công cụ khi yêu cầu chỉ nêu mỗi id của nó.

Các ký tự glyph thay thế cho biểu tượng SVG của khung chat (`❯` bash, `▤` read, `⌕` search, `✎` edit, `{ }` code, `⇅` fetch,
`✦` unknown, `✻` think); giao diện thực vẽ bằng biểu tượng và không có ký tự unicode tương đương.

Các quyết định:

- **Mức sử dụng: phương án 1.** `usage_update` được nối thẳng vào `Usage` dưới dạng mức chiếm dụng ngữ cảnh
  (`input`/`totalTokens`, cộng thêm `contextSize` cho cửa sổ) kèm `cost` chỉ khi harness
  cung cấp, còn lại là `costKnown: false`. Trình đọc JSONL (phương án 2) không được xây dựng, nên
  văn phòng chỉ đặt `root` lưu trữ bền vững và giữ nguyên cơ chế nén riêng của DSH.
- **Ngân sách: DSH đứng ngoài `--budget`**, giống OpenCode và Codex.
- **Profile: dùng profile `acp` đi kèm**, không tạo thư mục riêng của văn phòng. Văn phòng chỉ thêm một
  lớp phủ `--patch` theo từng tầng cho thư mục gốc lưu trữ phiên.

Vẫn còn mở (cần một bản cài DSH có thông tin xác thực hoạt động — sandbox dùng cho công việc này không có
`DEEPSEEK_API_KEY` và không thể ghi vào `~/.dsh` thực):

- Các biến thể `session/update` cụ thể mà DSH phát ra cho một lượt chạy thực, và chính xác các con số
  `usage_update.used`/`size`, bao gồm **liệu `cost` có bao giờ được điền hay không**. Hành vi của văn phòng
  là như nhau trong cả hai trường hợp: chi phí chỉ hiện ra nếu có gửi tới.
- Một `session/request_permission` thực (hành vi chặn đã được xác minh qua chính client của văn phòng
  điều khiển một ACP agent giả lập, đúng như những gì bộ kiểm thử đi kèm đang bao phủ).
