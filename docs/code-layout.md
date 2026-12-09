# Bố cục mã nguồn

Quay lại [README](../README.md).

Nơi mã nguồn được đặt và vị trí của từng phần trong một tính năng mới. Trước đây văn phòng mở rộng bằng cách chèn thêm vào giữa một vài tệp lớn: khối switch xử lý tin nhắn của máy chủ, trình xử lý phím của trang, vòng lặp khung hình và store của nó. Giờ đây mỗi thứ đó đều là một registry, còn mỗi tính năng là một thư mục riêng cộng với một dòng trong mỗi danh sách mà nó tham gia. Nếu một thay đổi khiến bạn phải sửa vào giữa `main.ts`, `server.ts`, store hoặc `protocol.ts`, nhiều khả năng nó nên nằm ở nơi khác.

Có ba phần: `src/client` (trang web, build bằng Vite, dùng three.js), `src/server` (Node) và `src/shared` (các kiểu dữ liệu và mã thuần mà cả hai bên cùng dùng, không có import của Node).

## Client

### `main.ts` và context

`src/client/main.ts` là danh sách cài đặt: tệp này tạo scene, lần lượt gọi `install…(ctx, …)` của từng phần rồi khởi chạy. Thứ tự đó chính là thứ tự mọi thứ được đăng ký (tin nhắn, phím bấm, tick, các topic của store) và được giữ nguyên có chủ đích, nên dòng của tính năng mới sẽ đặt ở cuối nhóm của nó trừ khi cần chạy trước một phần khác.

Mỗi phần đều nhận `ctx`: kiểu `Ctx` trong `core/context.ts`, được tạo bởi `createCtx` trong `core/ctx.ts`. Nó chứa scene, camera, người chơi, socket (`net`), âm thanh, cài đặt, vật bạn đang cầm, thanh gợi ý, `shake` và các registry. Một tính năng chỉ import `Ctx` dưới dạng kiểu (type) và không bao giờ import `main.ts` (có bài kiểm thử kiểm tra việc này). Khi một phần cần phần khác, nó khai báo rõ cần phần nào: một đối tượng `deps` nhỏ chứa các callback do `main.ts` truyền vào (`GongDeps` trong `features/gong/index.ts`), hoặc một `Pick` từ `Parts` (`core/parts.ts`, liệt kê mọi phần mà `main.ts` tạo ra theo tên). Các phần chỉ được đọc khi có sự kiện xảy ra chứ không đọc trong lúc cài đặt, nhờ đó một phần có thể truy cập tới phần được cài đặt sau nó.

### Các registry

Chúng nằm trong `core/registry.ts`, và mỗi cái là một trường của `ctx`. Mỗi lần đăng ký đều trả về một hàm `Off` để gỡ đăng ký đó ra.

| Registry | Công dụng |
| --- | --- |
| `ctx.messages` | Tin nhắn từ máy chủ. `on(type, fn)` chạy `fn` sau khi store đã áp dụng tin nhắn (truyền `'before'` làm tham số thứ ba để chạy trước khi áp dụng); `onAny(fn)` chạy với mọi tin nhắn. |
| `ctx.keys` | Phím bấm. `add(stage, fn)` dành cho các giai đoạn trước các phím riêng của văn phòng (`guard`, `activity`, `emote`), và `bind({ code, when, run })` dành cho một phím riêng của văn phòng. |
| `ctx.ticks` | Những gì chạy ở mỗi khung hình. `add(phase, fn)`, trong đó các pha chạy theo thứ tự `TICK_PHASES`: `pre`, `steer`, `vehicles`, `move`, `moved`, `play`, `me`, `others`, `world`, `env`, `aim`, `hud`, `render`. Trong cùng một pha, các tick chạy theo thứ tự cài đặt. |
| `ctx.activities` | Một hoạt động bạn đang thực hiện và tạm thời chiếm quyền điều khiển (thang leo, bệ phát bóng golf, xe hơi). Nó nhận phím trước các phím của văn phòng, vẽ thanh gợi ý và bị dừng bởi `stopAll(why)` khi bạn bắt đầu một hoạt động khác. Vị trí của nó so với các hoạt động khác nằm trong `ACTIVITY_ORDER` tại `core/ctx.ts`. |
| `ctx.interactions` | Hành vi của từng loại vật thể bạn có thể tương tác: `define(kind, { reach, hint, use })`, định nghĩa một lần cho mỗi loại. |
| `ctx.view` | Tác động của hành động hiện tại lên góc nhìn của bạn ở mỗi khung hình: vật bạn đang cầm, trường nhìn (field of view), lớp che màn hình hoặc bộ lọc (hiệu ứng nhìn say). |
| `ctx.windowOpened` | Những trạng thái cần buông ra khi một cửa sổ mở lên (cú đánh đang lấy đà, vòng chọn biểu cảm). |
| `ctx.usables` | Những vật có thể tương tác nhưng không thuộc kiến trúc tòa nhà và có thể di chuyển (các bức tranh, chú chó, quả bóng): thao tác dùng của từng vật và vùng mà tâm ngắm có thể trỏ vào. |

`tests/client-registry.test.ts` khóa chặt cách mỗi registry sắp xếp thứ tự và điều phối.

### Các thư mục

- **`features/<name>/`** là nơi đặt một tính năng. `index.ts` chứa hàm `install<Name>(ctx, deps)` của nó, còn bên cạnh là mọi thứ nó cần: `controller.ts` (logic tương tác với bạn), `world.ts` (các đối tượng 3D của nó), `sound.ts` (các công thức âm thanh của nó), `ui.ts` và `ui.css` (cửa sổ giao diện của nó). `features/workers/` là ngoại lệ duy nhất không có `index.ts`: các hàm cài đặt của nó nằm trong `actions.ts` và `views.ts`. `tests/client-structure.test.ts` kiểm tra rằng `main.ts` gọi hàm cài đặt của mỗi tính năng đúng một lần.
- **`core/`** là các phần cốt lõi của văn phòng không phải một tính năng riêng: trình kết xuất và scene (`scene.ts`), vòng lặp khung hình (`loop.ts`), bản đồ tòa nhà (`worlds.ts`, `maps.ts`), các tầng và thang máy (`travel.ts`), trạng thái lúc mới vào (`arrival.ts`), vị trí hiện tại của bạn (`place.ts`), và thanh gợi ý (`hintbar.ts`, cùng các thành phần cấu tạo nên mọi gợi ý trong `hint.ts`).
- **`input/`** quản lý bàn phím (`keyboard.ts`, nơi chuyển mọi phím bấm sang `ctx.keys`), ngắm và nhấp chuột (`pointer.ts`), cùng cơ chế luân phiên quyền nhận phím và chuột giữa cửa sổ giao diện và trò chơi (`focus.ts`).
- **`state/`** là store. `store.ts` khai báo các trường cốt lõi (bạn là ai, mọi người, các tầng, và tầng bạn đang đứng cùng các worker, màn hình, bảng và hàng đợi của tầng đó), còn `core.ts` giữ cho chúng luôn được cập nhật. Mọi thứ khác đều là một slice trong `state/slices/`: một module bổ sung trường và topic của nó vào `Store` và `Topics` (`declare module '../store'`), thiết lập giá trị ban đầu (`init`), và quy định nó nhận dữ liệu gì từ mỗi tin nhắn máy chủ (`on`) cũng như từ mỗi tầng bạn bước vào (`enter`). Các slice chạy theo thứ tự của `SLICES` trong `state/slices/index.ts`, cũng là thứ tự các topic của chúng phát ra, nên slice mới luôn được thêm vào cuối. Các tính năng theo dõi một topic bằng `store.on('<topic>', fn)`. Những gì trình duyệt lưu lại giữa các lần truy cập nằm trong `persist.ts`.
- **`ui/`** là lớp khung giao diện ứng dụng: HUD, menu và các cửa sổ (cài đặt, bảng lệnh palette, terminal, thay đổi, hàng đợi và các cửa sổ GitHub trong `ui/github/`). Mỗi module tự import stylesheet của riêng mình (`import './palette.css'`), giống như cách `ui.ts` của một tính năng làm (`import './ui.css'`).
- **`world/`** là phần dựng hình và bối cảnh: vật liệu và hình khối phong cách toon (`toon.ts`), nhân vật (`world/character/`), tầng văn phòng (`world/office/`), lâu đài (`world/castle/`), trạm không gian (`world/station/`), vòng cảnh quan, bầu trời và thành phố. Các kiểu dữ liệu dùng chung giữa chúng (vật cản va chạm, vật có thể tương tác, chỗ ngồi, `Office`) nằm trong `world/types.ts`.
- **`sound/`** là hệ thống âm thanh của văn phòng. `OfficeSound` (`sound/index.ts`, chính là `ctx.sound` mà mọi phần sử dụng) là một lớp bọc (facade) trên `AudioCore` (`sound/core.ts`: audio context, các bus âm thanh, vị trí lắng nghe của bạn) và các công thức âm thanh, mỗi công thức nằm trong một tệp riêng, ngay tại đây (`weather.ts`, `steps.ts`) hoặc trong thư mục tính năng tương ứng (`features/gong/sound.ts`).
- **`shared/`** (`src/client/shared/`) chứa phần mà cả văn phòng 3D lẫn giao diện 2D tại `/lite` đều dùng chung: tiêu đề tab và tuyển dụng. Giao diện 2D không nạp three.js và không nạp bất cứ thứ gì từ `core/`, `features/`, `input/`, `world/` hay `player/`; `tests/client-structure.test.ts` lần theo các import của `lite.ts` để kiểm tra điều này.

### Stylesheet

`style.css` là stylesheet của văn phòng 3D. Nó kéo vào `styles/base.css` (bảng màu, reset, các bảng điều khiển, nút bấm và khung cửa sổ, tệp mà `lite.css` của giao diện 2D cũng nạp), `styles/hud.css` và `styles/loading.css`. Mọi stylesheet khác đều nằm cạnh module của nó và được nạp cùng module đó. Stylesheet của một module không có thứ tự nạp cố định so với `base.css`, vì vậy một quy tắc CSS trong module muốn ghi đè quy tắc nền có cùng độ đặc hiệu (specificity) phải có độ đặc hiệu cao hơn, hoặc đặt ở cuối `base.css` cùng các quy tắc ghi đè khác tại đó.

## Server

- **`server.ts`** là điểm ghép nối gốc (composition root): `startServer` xây dựng context của văn phòng theo từng giai đoạn, khởi chạy hook server, mở các tầng và trao context đó cho trình xử lý HTTP cùng WebSocket.
- **`office/`** là chính context đó (`Ctx` trong `office/context.ts`: các dịch vụ dùng chung toàn tòa nhà, gửi dữ liệu tới trình duyệt, các tầng, những người đang trong văn phòng, di chuyển giữa các tầng và các bước kiểm tra trước khi một hành động diễn ra) cùng các mảnh ghép tạo nên nó.
- **`ws/`** xử lý các kết nối socket. Tin nhắn của từng miền được xử lý trong `ws/handlers/<domain>.ts`, là một bảng ánh xạ từ loại tin nhắn sang hàm xử lý tuân theo `satisfies HandlerMap<ItsClientMsg>`, và `ws/handlers/index.ts` gộp tất cả lại thành một `HandlerMap<ClientMsg>` duy nhất: một loại tin nhắn không có hàm xử lý, hoặc một hàm xử lý cho loại không tồn tại, đều sẽ khiến bước typecheck báo lỗi. Chính tệp đó cũng liệt kê các tính năng lưu trạng thái theo từng người trên một tầng (`features`: phần mà mỗi tính năng giải phóng khi ai đó `leaving` khỏi tầng và khi socket của họ đã `closed`) cùng các mảnh dữ liệu gửi cho người mới bước vào tầng (`views`, mỗi trường của `FloorView` một phần, được ghép lại bởi `office/views.ts`).
- **`http/`** phản hồi HTTP dựa trên một bảng định tuyến. Mỗi tệp trong `http/routes/` xuất ra các route của nó, và `http/routes/index.ts` liệt kê chúng theo thứ tự sẽ được thử khớp. Mọi route đều phải khai báo `auth` (`public`, hoặc `session` cho trình duyệt đã đăng nhập), và kiểu `Route` sẽ không cho phép bạn bỏ sót trường này.
- **`hooks/`** là hook server chỉ lắng nghe trên loopback để các worker gọi vào: các sự kiện hook từ agent của chúng (`/hooks/<provider>`), hàng đợi của các board agent (`/office/queue`) và `office-workers` (`/office/workers`).
- **`workers/`** là trình quản lý worker (`WorkerManager` trong `workers/manager.ts`) và các thành phần của nó: worktree, pull request, tác vụ, terminal, ACP worker và việc lưu xuống `workers.json`. `src/server/workers.ts` tái xuất (re-export) nó cho các module vốn import từ đường dẫn đó.
- **`providers/`** chứa một adapter cho mỗi agent CLI (xem [Thêm nhà cung cấp agent](#adding-an-agent-provider)).
- **`tunnel/`** là `agent-office tunnel`, phần duy nhất chạy trên máy cá nhân của người dùng thay vì trên máy văn phòng: nó hỏi văn phòng danh sách máy chủ web của các worker (`/api/services`, trong `http/routes/services.ts`) rồi lắng nghe trên cổng tương ứng của từng cái ngay tại máy đó. Nó không import gì từ văn phòng ngoài giao thức trao đổi giữa hai bên (`tunnel/wire.ts`) và tên cookie.

Phần còn lại của `src/server/` là mỗi dịch vụ hoặc mỗi thứ mà một tầng nắm giữ tương ứng với một module (`dog.ts`, `jukebox.ts`, `queue.ts`, `meetings.ts`), được tạo ra bởi văn phòng hoặc bởi từng `Floor` (`floor.ts`).

## Shared

- **`protocol.ts`** là giao thức truyền tin (wire protocol). Nó gom các tệp theo miền trong `protocol/<domain>.ts` lại với nhau (`export *`) và tạo ra hai kiểu hợp nhất `ClientMsg` và `ServerMsg` mà mọi khung tin đều thuộc một trong hai. Hãy giữ `import type` giữa các tệp miền: một số tệp tham chiếu kiểu dữ liệu của nhau (chẳng hạn `floors.ts` và `presence.ts`), điều mà chỉ type import mới làm được mà không gây vòng lặp phụ thuộc lúc chạy.
- **`providers.ts`** là bảng nhà cung cấp: liệt kê mọi agent mà một worker có thể chạy, cùng những thông tin văn phòng biết về từng agent.

Phần còn lại là dữ liệu và mã thuần mà cả hai phía cùng dùng: bố cục mặt bằng tầng, bản đồ (`shared/maps/`), mặt trời, nhà xe, v.v.

## Thêm tính năng mới

Một tính năng mới chỉ thêm các tệp của riêng nó và một dòng vào mỗi danh sách mà nó tham gia. Với một thứ đặt trên tầng mà mọi người ở đó đều thấy và dùng được, các bước gồm:

1. **Tin nhắn của tính năng** trong một tệp miền giao thức (ví dụ `src/shared/protocol/toys.ts`). Một tệp miền mới cũng phải được thêm vào `protocol.ts`: gồm `import type`, `export *` và các thành viên của nó trong các kiểu union.
2. **Một tệp xử lý phía máy chủ**, `src/server/ws/handlers/<name>.ts`, và một dòng của nó trong `handlers` ở `ws/handlers/index.ts`. Nếu nó lưu trạng thái theo từng người, `FeatureHooks` của nó đặt trong `features` ngay tại tệp đó; nếu người mới vào tầng cần trạng thái của nó, hãy thêm một trường vào `FloorView` (`protocol/floors.ts`) và phần tương ứng trong `views`. Những gì một tầng nắm giữ sẽ nằm trong module riêng ở `src/server/`, do `Floor` khởi tạo.
3. **Một state slice**, `src/client/state/slices/<name>.ts`, và một dòng cho nó ở cuối `SLICES` trong `state/slices/index.ts`.
4. **`src/client/features/<name>/`** cùng hàm `install<Name>(ctx, deps)` của nó, và một dòng trong `main.ts`. Nếu phần khác cần giá trị nó trả về, thêm một dòng vào `Parts` (`core/parts.ts`) nữa.
5. **Vật có thể tương tác.** Tệp gọi `ctx.interactions.define('<kind>', …)` cũng đồng thời khai báo loại đó bằng cách mở rộng `InteractKinds` trong `world/types.ts` (`declare module '../../world/types'`); `tests/client-registry.test.ts` kiểm tra mỗi loại chỉ được định nghĩa đúng một lần, ngay trong tệp đã thêm nó. Một vật đặt cố định trong văn phòng là một fixture: `export const <name>: Fixture<'<field>'>` trong `world.ts` của nó, dùng cùng cách đó để thêm trường mà nó cung cấp cho `Office` vào `OfficeHandles`, cùng một dòng trong `floorPlan()` ở `world/office/build.ts` (typecheck sẽ không qua nếu còn trường nào trong `OfficeHandles` chưa có fixture cung cấp). `features/gong/` làm cả hai việc này.
6. **Một dòng trợ giúp** trong `HELP_ROWS` tại `src/client/ui/help.ts`.
7. **Một công thức âm thanh** trong `sound.ts` của nó (một hàm hoặc lớp nhận `AudioCore`), và phương thức trên `OfficeSound` để phát âm thanh đó.
8. **Tệp CSS của nó** đặt ngay cạnh module UI và được import từ đó.

Các route HTTP của nó (nếu có) đặt trong `http/routes/`, còn các bài kiểm thử đặt trong `tests/`.

## Thêm nhà cung cấp agent

Một tệp adapter trong `src/server/providers/`, một mục trong `PROVIDERS` tại `src/server/providers/index.ts`, và một dòng trong `src/shared/providers.ts` (id của nó trong `AGENT_PROVIDERS`, mục của nó trong `PROVIDER_META`). Bước typecheck sẽ báo lỗi cho tới khi có đủ cả ba chỗ. Dòng khai báo đó cho biết nó nhận những model và mức effort nào cũng như cách hộp thoại tuyển dụng hiển thị tùy chọn cho chúng; nhà cung cấp nào có CLI liệt kê được danh sách model thì cần thêm hàm liệt kê trong `src/server/models.ts` nữa. Những nơi đọc thông tin này, cùng chỗ duy nhất vẫn còn liệt kê từng nhà cung cấp một, nằm trong [Các điểm nối provider](dsh-acp-integration.md#provider-seams).

## Giới hạn kích thước tệp

`tests/size.test.ts` giới hạn mọi tệp `.ts` và `.css` dưới `src/` không vượt quá 600 dòng. Nó lấy danh sách tệp qua `git ls-files` (các tệp đang được theo dõi và các tệp mới không bị ignore) thay vì duyệt thư mục, nhờ đó một worktree checkout bên trong repo sẽ không làm nó báo nhầm. Những tệp vốn đã dài hơn khi quy tắc này ra đời được liệt kê trong `CEILINGS`, mỗi tệp kèm theo độ dài tại thời điểm đó: chúng chỉ có thể ngắn đi, không bao giờ được dài vượt mức đó. Khi một tệp rút xuống còn 600 dòng trở xuống, hoặc bị xóa, bài kiểm thử sẽ thất bại cho đến khi bạn gỡ nó khỏi danh sách, vì vậy danh sách này chỉ ngày càng ngắn lại.

Khi kiểm thử này thất bại, hãy tách tệp theo các registry: mã của tính năng đưa vào thư mục riêng của nó, hàm xử lý tin nhắn đưa vào tệp miền tương ứng, tick hay phím bấm đưa vào đúng tính năng cần dùng nó, và trạng thái mà trang lưu giữ cho nó đưa vào slice riêng. Nâng trần giới hạn hay thêm một tệp vào danh sách chỉ là đẩy vấn đề sang người làm sau, nên cách đàng hoàng để tạo thêm chỗ là tách tệp ra. Khi bạn rút ngắn một tệp có tên trong danh sách, hãy hạ mức trần của nó xuống đúng độ dài mới ngay trong cùng thay đổi đó để nó không phình to trở lại.
