# Bản đồ

Quay lại [README](../README.md).

Văn phòng chỉ là một trong những bản đồ mà tòa nhà có thể mang hình dáng. Trong **⚙️ Settings → 🏢 Building → Map**, ai cũng có thể đổi bản đồ cho mọi người trên tất cả các tầng: sang **🏰 Castle**, sang **🚀 Space station**, hoặc sang bản đồ của riêng bạn. Mọi thứ giúp văn phòng vận hành đều đi theo: các worker và terminal của chúng, bảng issue và PR, hàng đợi tác vụ cùng agent của nó, bảng dịch vụ, các cuộc họp, chiêng merge, ngân sách và các giới hạn. Các worker vẫn giữ nguyên chỗ ngồi của mình vì mọi bản đồ đều bố trí cùng một hệ thống chỗ ngồi (xem [Chỗ ngồi](#seats)), nên có thể đổi bản đồ ngay trong lúc chúng đang làm việc.

Văn phòng có nhiều tiện ích riêng mà các bản đồ khác không có (thang máy, ban công, quán bar trên sân thượng, phòng chờ, chú chó, tranh treo tường). Trên bản đồ khác, bạn chuyển sang dự án khác từ danh sách tầng ở góc trên bên trái (hoặc **☰ → Floors**), và đại sảnh của mỗi dự án mang màu sắc riêng của nó: cờ hiệu và khiên của lâu đài, các dải đèn của trạm vũ trụ.

## Lâu đài

Một đại sảnh bằng đá dài với mái gỗ, hàng cột và vòm nhọn dọc hai bên, cửa kính màu trên cao và lửa cháy khắp nơi.

- **Ngai vàng.** Ở cuối sảnh, trên bục cao, là chiếc ngai làm bằng những lưỡi kiếm sắt. Bạn sẽ xuất hiện ngay trên đó (nếu chưa có ai ngồi). Bước xuống hoặc nhảy để đứng dậy; nhấn **E** tại ngai để ngồi lại.
- **Hàng chờ.** Một worker đã làm xong hoặc đang chờ bạn sẽ rời khỏi bàn và đến xếp hàng trước ngai vàng, người chờ lâu nhất đứng đầu hàng. Từ trên ngai, **E** tương tác với người đầu hàng (terminal của nó; **P** để gửi prompt, **O** để xem PR, **X** để cho về nhà, giống như tại bàn làm việc). Sau khi được xử lý, nó đi về chỗ ngồi và những người còn lại bước lên. Hàng đủ chỗ cho tám người: ai đứng ngoài số đó sẽ chờ tại bàn và nhảy lên xuống như trong văn phòng.
- **Hand of the King.** Ông đứng bên trái bạn. Nói chuyện với ông (**E** khi đứng cạnh ông, **K** từ trên ngai, hoặc **E** từ trên ngai khi không có ai xếp hàng) và cho biết worker mới cần làm gì: nó sẽ chạy đến chỗ trống đầu tiên ở các bàn và bắt đầu làm việc. Đưa cho ông một thẻ issue và ông sẽ cử người đi xử lý. Worker do hàng đợi tác vụ cử đến sẽ đi vào qua cánh cổng lớn.
- **Các dãy bàn.** Hai dãy bàn dài dọc mỗi bên đại sảnh, với ghế băng chạy dọc theo. Các worker làm việc bên những cuốn sách lớn mở sẵn, các trang sách hiển thị terminal của chúng. Những chỗ hướng về phía giữa sảnh được lấp đầy trước; những chỗ dọc sát tường sẽ xuất hiện khi các chỗ kia đã kín, giống như ghế lười trong văn phòng.
- **Hao mòn theo thời gian.** Worker ở đây ăn mặc như nông dân, và càng làm việc lâu trông chúng càng tiều tụy: bộ râu mọc dài ra và chuyển từ nâu sang xám rồi bạc trắng chạm đất, quần áo lấm bẩn và chắp vá, mắt thâm quầng, lưng còng và dáng đi chậm chạp hơn. Nó sẽ hoàn toàn kiệt sức sau 30 phút làm việc (`agents.ageMinutes`). Chỉ thời gian thực sự làm việc mới được tính trong suốt thời gian ở lại của worker, và văn phòng vẫn lưu giữ thông tin này qua các lần khởi động lại.
- **Ngục tối.** Cho một worker về nhà (**X**) và nó sẽ không tự bước ra ngoài: **Kingsguard**, đang canh gác dưới ngục tối, sẽ chạy lên cầu thang tới chỗ ngồi của nó, nói vài lời, đứng đợi nó thu dọn đồ đạc vào thùng, rồi đặt tay lên vai áp giải nó đi dọc tấm thảm, xuống cầu thang sát tường phía đông, tới một xà lim. Cánh cửa bật mở, gã ném nó vào trong rồi sập cửa lại. Nó sẽ bị giam ở đó mãi mãi. Mọi worker từng bị cho về nhà đều bị giữ lại và héo mòn dần: gầy gò và tái nhợt đi theo từng giờ, cho đến sau một ngày thì chết đói (☠️ trên thẻ tên) và gục xuống nền rơm. Sau đó nó phân hủy dần, lộ xương ra ngoài, rồi thành bộ xương khô (💀) nửa ngày sau đó. Bạn có thể đi xuống cầu thang (phía sau lan can ở phía nam các bàn bên đông) để ngó vào thăm chúng; những kẻ còn sống thỉnh thoảng sẽ lầm bầm với bạn. Có 67 chỗ trong 9 xà lim, được xếp lần lượt mỗi xà lim một người: khi tất cả đã kín chỗ, những người cũ nhất sẽ bị ném lên đống xương ở đầu phía tây. Điều tương tự áp dụng cho các worker tự về nhà khi pull request được merge, bị worker khác cho về nhà, hoặc bị hàng đợi tác vụ cho về nhà để nhường chỗ; riêng các worker trong cuộc họp, khi tan họp vẫn chỉ tự đi ra ngoài. Mỗi tầng có ngục tối riêng (lưu trong `.agent-office/jail.json` của dự án).
- **Các bảng thông tin** treo trên tường hai bên, với một người chép sử đứng bên giá đọc sách dưới mỗi bảng issue, hàng đợi và PR (các board agent). Chiếc bàn tròn của **tiểu hội đồng**, gần bục ngai, là phòng họp: nhấn **E** tại đó để mở cuộc họp, và giá vẽ của nó hiển thị nội dung cuộc họp ghi lại. Chiêng nằm cạnh bục ngai, và có bia bên lò sưởi (công dụng giống cà phê trong văn phòng).

## Trạm vũ trụ

Một khoang điều áp dài trên quỹ đạo: các tấm vỏ trắng và tấm ốp tối màu, khung sườn vòm trên đầu, và các ô cửa sổ cắt xuyên qua lớp vỏ nhìn ra không gian. Bên ngoài, Trái Đất xoay bên dưới, được chiếu sáng một nửa, các thành phố sáng đèn ở phần tối; Mặt Trăng treo phía mũi tàu, một hành tinh có vành đai ở mạn trái và một hành tinh đỏ ở mạn phải, phía sau là Mặt Trời và Dải Ngân Hà. Trên đó không có ngày hay đêm và cũng không có thời tiết: mọi tầng vào mọi giờ đều giống nhau, và nguồn ánh sáng Mặt Trời duy nhất là thứ lọt qua các ô cửa sổ.

- **Cầu chỉ huy.** Ở đầu phía trước, bước lên hai bậc, dưới một bức tường kính: ghế thuyền trưởng, với bàn lái ở hai bên. Bạn sẽ xuất hiện ngay trên ghế (nếu chưa có ai ngồi). Nhấn **E** tại ghế để ngồi lại, còn tên dự án hiện phía trên các ô cửa kính.
- **Hàng chờ.** Giống như ở lâu đài, một worker đã làm xong hoặc đang chờ bạn sẽ đến xếp hàng trước ghế thuyền trưởng, người chờ lâu nhất đứng đầu hàng, và từ ghế bạn có thể dùng **E**, **P**, **O** và **X** cho người đứng đầu hàng.
- **First Officer** đứng bên trái bạn. Nói chuyện với họ (**E** khi đứng cạnh họ, **K** từ trên ghế) và cho biết worker mới cần làm gì: nó sẽ chạy đến chỗ trống đầu tiên. Worker do hàng đợi tác vụ cử đến sẽ đi vào qua cổng cập bến ở phía đuôi tàu.
- **Các dãy bàn dài.** Hai dãy ghế dài dọc mỗi bên sàn khoang, nơi các worker ngồi bên laptop của mình. Những chỗ hướng về phía giữa được lấp đầy trước.
- **Các bảng thông tin** là màn hình trên tường hai bên (*Incoming signals* cho issue, *Mission queue*, *Docking requests* cho pull request, *Subsystems* cho dịch vụ), với một board agent tại bàn điều khiển dưới ba bảng đầu tiên. **Bàn giao ban**, ở phía đuôi bên mạn phải, là phòng họp, với màn hình đặt trên chân đế bên cạnh. Chiêng merge ở cạnh cầu chỉ huy, có máy rót đồ uống ở phía đuôi (giống cà phê), và một bàn ảnh ba chiều ở giữa sàn với Trái Đất xoay phía trên.
- **Buồng khóa khí.** Cho một worker về nhà (**X**) và **Security**, đang trực cạnh buồng khóa khí ở tường mạn phải, sẽ đến tìm nó, nói vài lời, chờ nó thu dọn thùng đồ, rồi áp giải nó băng qua sàn. Cửa trong trượt lên, nó bị đẩy vào trong, rồi cửa sập xuống phía sau: bạn có thể thấy nó qua ô cửa tròn dưới ánh đèn đỏ. Sau đó cửa ngoài tách ra và nó bị thổi bay ra ngoài không gian, lộn nhào cùng cả thùng đồ. **Hãy đứng ở một trong hai cửa sổ quan sát lớn hai bên buồng khóa khí để xem nó bay đi.** Nó không quay lại nữa: tất cả những ai từng bị tống ra ngoài vẫn đang trôi dạt ngoài kia, mỗi người theo một hướng riêng và xoay vòng khi trôi đi, ban đầu nhanh rồi chậm dần theo từng giờ, ra xa tới khoảng 40 m. Chúng héo mòn giống như tù nhân ở lâu đài: gầy đi trong một giờ cho tới khi hết không khí (☠️ trên thẻ tên), rồi rã thành bộ xương (💀) trong mười hai giờ tiếp theo. 30 người gần nhất vẫn có thể nhìn thấy; những người trước đó đã trôi khuất tầm mắt. Điều tương tự áp dụng cho các worker tự về nhà khi pull request được merge, bị worker khác cho về nhà, hoặc bị hàng đợi tác vụ cho về nhà để nhường chỗ; riêng các worker trong cuộc họp vẫn chỉ đi bộ ra khỏi cổng cập bến. Mỗi tầng có danh sách riêng, và dùng chung danh sách với ngục tối của lâu đài (`.agent-office/jail.json` của dự án): đổi tòa nhà từ trạm vũ trụ sang lâu đài và những kẻ đang trôi dạt sẽ xuất hiện trong các xà lim.

## Bản đồ của riêng bạn

Một bản đồ đơn thuần là JSON. Đặt file vào thư mục `.agent-office/maps/` của văn phòng: `~/agent-office/.agent-office/maps/` cho văn phòng khởi động không kèm dự án, hoặc `<dir>/.agent-office/maps/` cho `agent-office <dir>`. Thư mục này được đọc lại mỗi khi có ai mở ⚙️ Settings hoặc tham gia vào văn phòng, nên không cần khởi động lại gì cả: mở Settings lên là bản đồ đã có trong danh sách. Bản đồ nào không tải được sẽ hiện kèm lý do.

Cách dễ nhất là bắt đầu từ lâu đài và chỉ sửa những gì bạn muốn. Ví dụ này dời bảng issue, cùng giá đọc sách của agent Issues bên dưới nó, lùi ba gian dọc theo tường phía tây và rút ngắn hàng chờ lại:

```json
{
  "id": "my-hall",
  "name": "My hall",
  "extends": "castle",
  "boards": { "issues": { "z": 3 } },
  "stations": { "issues": { "z": 3 } },
  "lineup": { "count": 5 }
}
```

`extends` tự động điền mọi phần bạn bỏ trống từ bản đồ mà bạn chỉ định. Các object được gộp theo từng key (vì vậy `boards.issues.z` chỉ đổi một con số của một bảng), còn danh sách sẽ thay thế toàn bộ danh sách (cung cấp `tables` hoặc `props` thì toàn bộ danh sách đó là của bạn). `null` sẽ gỡ bỏ một trong các phần tùy chọn (`"herald": null`: không có Hand of the King). Một bản đồ có thể kế thừa một bản đồ khác của riêng bạn, sâu vài cấp. Bản thân văn phòng được dựng bằng code nên không thể kế thừa; hãy kế thừa từ `castle` hoặc `station`.

Trạm vũ trụ cũng hoạt động tương tự. Bản đồ này có phi hành đoàn trầm lắng hơn: không có First Officer, hàng chờ ngắn hơn và Security lịch sự hơn khi tiễn khách.

```json
{
  "id": "outpost",
  "name": "The outpost",
  "icon": "🛰️",
  "extends": "station",
  "herald": null,
  "lineup": { "count": 4 },
  "sendHome": {
    "steps": [
      { "do": "fetch", "run": false },
      { "do": "pack" },
      { "do": "say", "who": "escort", "text": "This way, please. Watch your step." },
      { "do": "walk", "to": "airlock" },
      { "do": "eject" },
      { "do": "return" }
    ]
  }
}
```

Để chỉnh sửa các danh sách (dời một cây cột, đổi kích thước đại sảnh và mọi thứ bên trong), hãy bắt đầu từ bản sao của toàn bộ bản đồ: [`docs/maps/castle.json`](maps/castle.json) là lâu đài dưới dạng bản đồ riêng mang tên *My castle*, và [`docs/maps/station.json`](maps/station.json) là trạm vũ trụ mang tên *My station*. Sao chép một trong hai vào thư mục là nó sẽ xuất hiện trong Settings; từ đó bạn muốn sửa gì tùy ý.

Hoặc tự viết từ con số không. Đây là cấu hình tối thiểu cho một bản đồ: một đại sảnh, một cánh cửa, các dãy bàn đủ 32 chỗ ngồi, các board agent, một bàn họp và bốn bảng thông tin. Mọi thứ khác (ngai vàng, hàng chờ, sứ giả, đạo cụ) đều là tùy chọn:

```json
{
  "id": "barn",
  "name": "The barn",
  "icon": "🐄",
  "style": "castle",
  "hall": { "width": 20, "length": 30, "height": 8 },
  "door": { "x": 0, "z": 13.6 },
  "tables": [
    { "name": "West table", "x": -5, "z": 0, "length": 12, "seats": 5 },
    { "name": "Middle table", "x": 0, "z": -2, "length": 10, "seats": 6 },
    { "name": "East table", "x": 5, "z": 0, "length": 12, "seats": 5 }
  ],
  "stations": {
    "issues": { "x": -8.6, "z": -11, "rotY": -1.5708 },
    "queue": { "x": -8.6, "z": 9, "rotY": -1.5708 },
    "pulls": { "x": 8.6, "z": -11, "rotY": 1.5708 }
  },
  "council": { "x": 0, "z": -11, "rotY": 0 },
  "boards": {
    "issues": { "x": -9.92, "y": 3, "z": -6, "rotY": 1.5708, "width": 4, "height": 2.4 },
    "queue": { "x": -9.92, "y": 3, "z": 5, "rotY": 1.5708, "width": 4, "height": 2.4 },
    "pulls": { "x": 9.92, "y": 3, "z": -6, "rotY": -1.5708, "width": 4, "height": 2.4 },
    "services": { "x": 9.92, "y": 3, "z": 5, "rotY": -1.5708, "width": 4, "height": 2.4 }
  },
  "props": [{ "kind": "brazier", "x": 0, "z": 6, "light": true }]
}
```

24 file đầu tiên trong thư mục sẽ được đọc, mỗi file tối đa 256 KB, và mỗi bản đồ có thể có tối đa 40 bàn, 12 chỗ ngồi mỗi bên và 400 đạo cụ.

Đơn vị đo là mét. Đại sảnh trải từ `x = -width/2` (tây) đến `width/2` (đông) và từ `z = -length/2` (bắc) đến `length/2` (nam); `y` hướng lên trên. Góc (`rotY`) tính bằng radian: `0` quay về phía nam (+z), `π/2` (1.5708) hướng đông, `π` hướng bắc và `-π/2` hướng tây. Đặt các bảng thông tin ở mặt trong của tường (`±(width/2 - 0.08)`), quay mặt vào trong sảnh.

### Khi bản đồ bị lỗi

Một bản đồ không tải được (JSON sai cú pháp, có thứ nằm ngoài đại sảnh, quá ít chỗ ngồi, đạo cụ vươn qua tường…) sẽ hiện màu đỏ trong Settings kèm lý do và không thể chọn được. Nếu đó là bản đồ tòa nhà đang dùng, tòa nhà sẽ tự quay về văn phòng cho tất cả mọi người kèm thông báo lý do, và tự động chuyển lại bản đồ của bạn khi file tải lại được. Thư mục được đọc lại mỗi khi có ai mở Settings hoặc tham gia. Để đưa tòa nhà về văn phòng thủ công, chọn 🏢 Office trong Settings, hoặc xóa `.agent-office/map.json`.

### Cấu trúc của một bản đồ

| Trường | Ý nghĩa |
| --- | --- |
| `id` | Chữ thường, chữ số và dấu gạch ngang, tối đa 40 ký tự. Lựa chọn của tòa nhà được lưu theo giá trị này. **Bắt buộc.** |
| `name`, `icon`, `description` | Thông tin hiển thị trong Settings. `name` là **bắt buộc**. |
| `extends` | `id` của một bản đồ khác để kế thừa. |
| `style` | Trình dựng nào sẽ xây bản đồ: `"castle"` (đại sảnh đá) hoặc `"station"` (trạm vũ trụ). Mỗi loại có bộ đạo cụ riêng (xem [Đạo cụ](#props)); lâu đài có thể có ngục tối, trạm vũ trụ có thể có buồng khóa khí. **Bắt buộc.** |
| `hall` | `{ width, length, height }`: kích thước căn phòng (8 đến 110 m mỗi chiều) và chiều cao tường (4 đến 40 m). **Bắt buộc.** |
| `spawn` | `{ x, z, rotY }`: vị trí bạn đứng khi mới vào mà ngai vàng đã có người ngồi. Nếu bỏ trống, đứng ở cửa và quay mặt vào giữa sảnh. |
| `door` | `{ x, z }`: ngay bên trong lối ra vào. Cửa đi được đặt trên bức tường gần nhất; các worker đi vào và về nhà qua đây. **Bắt buộc.** |
| `throne` | `{ x, z, rotY, dais: { width, depth, height, steps }, label }`: chỗ ngồi của bạn, trên bục cao vươn ra 2.4 m phía trước và phần còn lại ở phía sau, với `steps` bậc thang (tối đa 10) ở mặt trước. Nếu không khai báo `dais`, mặc định là 8 m x 4.5 m, cao 0.9 m với 3 bậc. `label` là nội dung gợi ý hiển thị (`👑 Throne`). Tùy chọn. |
| `herald` | `{ x, z, rotY, name, says, ask, button }`: người cử worker mới đi làm. `says` hiện dưới tên của họ, `ask` hiện trong ô bạn gõ, và `button` hiện trên nút bấm. Tùy chọn. |
| `lineup` | `{ x, z, rotY, step: [dx, dz], count }`: vị trí đầu tiên trong hàng chờ, mỗi vị trí tiếp theo cách một đoạn `step`, tất cả đều quay theo hướng `rotY`. Tùy chọn. |
| `tables` | `[{ x, z, length, seats, width?, rotY?, sides?, name? }]`: nơi các worker ngồi. `seats` là số chỗ mỗi bên (1 đến 12); `width` mặc định là 1.4 m nếu không chỉ định; `sides` là `"both"` (mặc định), `"inner"` hoặc `"outer"`; `rotY` bằng 0 đặt bàn chạy dọc theo trục z. **Bắt buộc.** |
| `stations` | `{ issues, queue, pulls }`, mỗi mục `{ x, z, rotY }`: giá đọc sách của các board agent. Agent đứng cách giá đọc sách 0.55 m theo hướng `rotY` (thường quay vào tường) và nhìn ngược qua giá vào trong sảnh. **Bắt buộc.** |
| `council` | `{ x, z, rotY }`: bàn họp. Năm chiếc ghế đặt xung quanh, đầu bàn ở phía `rotY`, và giá vẽ đặt cách 3.1 m về phía ngược lại. Bàn rộng 2.6 m và các ghế cách tâm bàn 1.7 m, nên hãy chừa khoảng trống khoảng 2.3 m xung quanh (3.5 m về phía giá vẽ). **Bắt buộc.** |
| `boards` | `{ issues, queue, pulls, services }`, mỗi mục `{ x, y, z, rotY, width, height, label? }`: các bảng trên tường, `rotY` là hướng mặt bảng quay về. **Bắt buộc.** |
| `props` | `[{ kind, x, z, … }]`: mọi thứ còn lại, lấy từ danh sách bên dưới. |
| `agents` | `{ outfit: "peasant" \| "none", ageMinutes }`: trang phục của các worker, và số phút làm việc cho đến khi trông kiệt sức (`0`, mặc định: không bao giờ). |
| `palette` | Màu CSS: lâu đài dùng `{ stone, floor, carpet, wood, trim }`, trạm vũ trụ dùng `{ hull, deck, panel, metal, glow }`. Cờ hiệu và khiên của lâu đài, cùng các dải đèn của trạm vũ trụ, lấy theo màu riêng của từng tầng. |
| `dungeon` | Ngục tối bên dưới đại sảnh trên lâu đài: xem [Ngục tối](#the-dungeon). Tùy chọn (`null` để bỏ ngục tối của lâu đài). |
| `airlock` | Buồng khóa khí trên tường của trạm vũ trụ: xem [Buồng khóa khí](#the-airlock). Tùy chọn (`null` để bỏ buồng khóa khí của trạm vũ trụ, và `sendHome` đi kèm cũng phải bỏ theo). |
| `sendHome` | Điều gì xảy ra khi một worker bị cho về nhà: xem [Cho worker về nhà](#sending-workers-home). Nếu không có (hoặc `null`), nó sẽ dọn đồ và tự đi bộ ra khỏi cửa. |

### Chỗ ngồi

Mọi bản đồ đều có cùng các chỗ ngồi, định danh theo id, để server, hàng đợi tác vụ, các cuộc họp và các worker đã lưu hoạt động được trên bất kỳ bản đồ nào: 16 chỗ ngồi thường (`desk-1` đến `desk-16`), 4 chỗ cho khu hậu cần của văn phòng (`desk-17` đến `desk-20`, chỉ có người ngồi khi khu hậu cần của tầng đó đã mở rộng tới mức đó), thêm 12 chỗ xuất hiện khi các chỗ kia đã kín (`beanbag-1` đến `beanbag-12`), vị trí của ba board agent và năm ghế họp. Chỗ ngồi của các bàn được phân bổ theo thứ tự: trước hết là mặt hướng về giữa sảnh của mỗi bàn (mặt trong), lần lượt từng bàn theo thứ tự khai báo, sau đó đến mặt kia theo cùng cách đó. Dọc theo một bàn, thứ tự chạy từ đầu này sang đầu kia, từ bắc xuống nam đối với bàn chạy dọc trục z. Vì vậy `desk-1` là chỗ đầu tiên ở mặt trong của bàn đầu tiên, và tổng số chỗ trên các bàn của bản đồ phải đạt ít nhất 32; mọi chỗ thừa ra chỉ là ghế băng trống.

### Đạo cụ

Của lâu đài:

| `kind` | Ý nghĩa |
| --- | --- |
| `pillar` | Cột đá từ sàn tới mái. Các cột xếp thẳng hàng (cùng `x`, cách nhau tối đa 9 m) sẽ có vòm nhọn nối giữa chúng. `scale` làm cột to hơn. |
| `torch` | Ngọn đuốc trong giá sắt, ở độ cao `y` trên tường hoặc cột, hướng lửa về `rotY`. |
| `brazier` | Chậu lửa bằng sắt có chân đế. |
| `chandelier` | Đèn chùm nến hình vòng treo từ mái ở độ cao `y`. |
| `banner` | Cờ hiệu treo trên tường, mép trên ở độ cao `y`, kích thước `width` x `height`, quay theo hướng `rotY`. Lá cờ rộng từ 3 m trở lên là cờ đại, có hiển thị tên dự án. |
| `window` | Cửa sổ kính màu vòm nhọn cao, bậu cửa ở độ cao `y`, kích thước `width` x `height`. |
| `rose` | Cửa sổ kính màu hình tròn, tâm ở độ cao `y`, đường kính `width`. |
| `carpet` | Thảm trải sàn dài, kích thước `width` x `length` dọc theo `rotY`. |
| `statue` | Tượng hiệp sĩ bằng đá trên bệ. |
| `armor` | Bộ áo giáp kèm kích. |
| `shield` | Khiên và hai thanh kiếm bắt chéo, treo ở độ cao `y`. |
| `hearth` | Lò sưởi áp tường, chiều rộng `width`, quay theo hướng `rotY`. |
| `gong` | Chiêng merge (tối đa một cái). |
| `cask` | Thùng bia: nhấn **E** để uống một cốc giúp tỉnh táo hơn, giống cà phê trong văn phòng. |
| `table` | Bàn không có chỗ ngồi, kích thước `width` x `length`. |
| `candles` | Chân nến sắt đứng cao. |

Thêm `"light": true` vào `torch`, `brazier` hoặc `hearth` để nó thực sự chiếu sáng căn phòng (tám nguồn đầu tiên chiếu sáng thật; các nguồn còn lại chỉ phát sáng bề mặt). Những thứ đứng trên sàn sẽ được worker đi vòng qua và bạn sẽ va chạm phải; những thứ treo tường không chắn lối đi.

Của trạm vũ trụ:

| `kind` | Ý nghĩa |
| --- | --- |
| `viewport` | Cửa sổ cắt xuyên qua bức tường nó gắn lên (trong phạm vi 1 m tính từ tường), bậu cửa ở độ cao `y`, kích thước `width` x `height`: nhìn xuyên ra không gian. Mặc định cao 1.1 m so với sàn, kích thước 5 m x 3.6 m nếu không chỉ định. Cần chừa 0.6 m tường phía trên nó, ở mỗi đầu bức tường, và giữa nó với vật khoét tường kế tiếp (một viewport khác, lối vào, buồng khóa khí). Cửa rộng trên 5.2 m được chia kính thành hai ô, trên 7 m chia thành ba ô. |
| `rib` | Khung sườn vỏ tàu vắt ngang sảnh tại tọa độ `z`: một trụ dọc hai tường dài và một xà ngang trần nối giữa chúng. |
| `lamp` | Đèn treo thả từ trần xuống độ cao `y`. |
| `strip` | Dải đèn âm sàn, kích thước `width` x `length` dọc theo `rotY`, mang màu của tầng. |
| `screen` | Màn hình gắn tường, tâm ở độ cao `y`, kích thước `width` x `height`, quay theo hướng `rotY`. |
| `hologram` | Bàn ảnh ba chiều hình tròn với quả địa cầu xoay phía trên. |
| `planter` | Bồn trồng thủy canh, chiều rộng `width`. |
| `crate` | Các thùng hàng. |
| `gong` | Chiêng merge (tối đa một cái). |
| `dispenser` | Máy rót đồ uống: nhấn **E** để lấy một cốc giúp tỉnh táo hơn, giống cà phê trong văn phòng. |
| `table` | Bàn điều khiển không có chỗ ngồi, kích thước `width` x `length`. |

Thêm `"light": true` vào `lamp` để nó thực sự chiếu sáng sàn khoang (sáu đèn đầu tiên chiếu sáng thật; các đèn còn lại chỉ phát sáng bề mặt).

### Ngục tối

`dungeon` đào một căn hầm bên dưới đại sảnh: `{ x, z, width, length, depth, stairs, cells, pillars, torches, ossuary }`. Nó phải nằm bên dưới đại sảnh (thụt vào 0.2 m so với tường), mặt sàn thấp hơn sàn sảnh `depth` mét (2.6 đến 20). Trần hầm chính là mặt dưới của sàn đại sảnh.

| Trường | Ý nghĩa |
| --- | --- |
| `x`, `z`, `width`, `length`, `depth` | Căn hầm: tâm, kích thước (`width` theo trục x, `length` theo trục z) và độ sâu xuống dưới. **Bắt buộc.** |
| `stairs` | `{ x, z, rotY, width }`: tâm mép bậc trên cùng và hướng đi xuống (`rotY`, theo góc phần tư: `0` đi xuống về phía +z). Một lỗ mở sẽ được khoét trên sàn đại sảnh phía trên cầu thang, có lan can đá bao quanh ba mặt. Mỗi bậc đi xuống tiến 0.34 m và cao không quá 0.24 m cho đến khi chạm sàn hầm, nên hầm càng sâu cầu thang càng dài: cầu thang phải nằm gọn trong hầm và trồi lên không vướng bàn hay đạo cụ. Một bức tường thấp chạy dọc bên nào không áp tường hầm. `width` mặc định là 2.2 m nếu không chỉ định. **Bắt buộc.** |
| `cells` | `[{ x, z, rotY, width, depth }]`: mặt trước của mỗi xà lim (tâm hàng song sắt), hướng song sắt quay ra (`rotY`, theo góc phần tư, hướng vào trong hầm), chiều rộng ngang song sắt (2 đến 12 m) và chiều sâu phía sau (1.8 đến 10 m). Một cửa song sắt ở giữa hàng song sắt; tường ngăn giữa các xà lim và tường sau trừ khi mặt đó trùng với tường hầm. Tù nhân ngồi dọc theo tường sau, rồi dọc theo hai bên, cách nhau khoảng 1.15 m. Tối đa 40 xà lim. **Bắt buộc.** |
| `pillars` | `[{ x, z }]`: các cột đá chống đỡ hầm. |
| `torches` | `[{ x, z, rotY }]`: các ngọn đuốc trên tường hoặc cột, hướng lửa về `rotY`. Khi bạn ở dưới đó, các nguồn lửa đang cháy của đại sảnh sẽ chuyển sang chiếu sáng những ngọn đuốc gần bạn nhất. |
| `ossuary` | `{ x, z }`: nơi chất đống xương một khi tất cả chỗ ngồi trong mọi xà lim đã kín. |

### Buồng khóa khí

`airlock` là `{ x, z }`: một điểm ngay bên trong cửa trong của buồng. Giống như lối vào, nó được gắn vào bức tường gần nhất: một cánh cửa có ô cửa tròn rộng 2 m, một buồng dài 3.6 m nhô ra ngoài vỏ tàu ở phía sau, và cửa ngoài ở đầu kia. Nó không được dùng chung đoạn tường với lối vào hoặc cửa sổ quan sát, và khoảng cách 1.5 m phía trước cửa phải thông thoáng. Đặt một `viewport` ở mỗi bên để đứng nhìn.

Một worker có kịch bản `sendHome` chứa bước `eject` sẽ bị thổi ra khỏi buồng này và được lưu lại: nó trôi khỏi cửa ngoài theo hướng riêng, lệch hẳn sang một bên của buồng khóa khí để có thể nhìn thấy từ cửa sổ bên đó, rồi héo mòn dần theo `sendHome.starveHours` và `rotHours` như một tù nhân (của trạm vũ trụ là `1` và `12`).

### Cho worker về nhà

`sendHome` là một kịch bản: các bước (`steps`) mà một worker bị cho về nhà lần lượt trải qua, cùng một người áp giải (`escort`) đến đón nó. Kịch bản của lâu đài là:

```json
{
  "id": "castle-script",
  "name": "The castle's script",
  "extends": "castle",
  "sendHome": {
    "escort": { "name": "Kingsguard", "post": { "x": 6.3, "z": 21.8, "rotY": -1.5708, "below": true }, "color": "#8e1b1b" },
    "steps": [
      { "do": "fetch" },
      { "do": "say", "who": "escort", "text": ["By order of the crown, you’re coming with me.", "Up. The dungeon’s waiting."] },
      { "do": "pack" },
      { "do": "say", "text": ["🙏 Mercy, my liege!", "😰 But my pull request…"] },
      { "do": "walk", "to": "cell" },
      { "do": "jail" },
      { "do": "say", "who": "escort", "text": "🔒 Rot in there." },
      { "do": "return" }
    ],
    "starveHours": 24,
    "rotHours": 12
  }
}
```

| Bước | Tác dụng |
| --- | --- |
| `{ "do": "pack" }` | Nó thu dọn đồ đạc vào thùng tại chỗ ngồi, và laptop (hoặc cuốn sách) của nó đóng lại. |
| `{ "do": "fetch", "run": false }` | Người áp giải chạy từ vị trí trực đến chỗ worker (hoặc đi bộ nếu `"run": false`) và đứng cạnh nó. |
| `{ "do": "say", "who": "escort", "text": […] }` | Worker (hoặc người áp giải nếu có `"who": "escort"`) nói một câu phía trên đầu: `text` là một dòng, hoặc một danh sách để chọn ngẫu nhiên một câu. |
| `{ "do": "walk", "to": …, "run": true }` | Worker đứng dậy và đi tới một nơi nào đó, người áp giải đặt tay lên vai áp giải đi cùng nếu trước đó đã đến đón. `to` là `"door"` (ra ngoài qua cửa), `"stairs"` (đầu cầu thang ngục tối), `"dungeon"` (chân cầu thang), `"cell"` (cửa xà lim của chính nó), `"airlock"` (trước cửa trong buồng khóa khí), `"post"` (vị trí trực của người áp giải), hoặc `{ "x", "z", "below" }` (một điểm trong sảnh, hoặc dưới ngục tối nếu `"below": true`). Tự đi lên xuống cầu thang khi cần. |
| `{ "do": "jail" }` | Nó bị ném vào xà lim và khóa trái lại mãi mãi. Cần có `dungeon`. |
| `{ "do": "eject" }` | Nó bị đẩy vào buồng khóa khí (đi tới đó trước nếu kịch bản chưa làm), cửa trong đóng xuống sau lưng, đèn chuyển đỏ, và cửa ngoài thổi nó ra ngoài không gian mãi mãi. Từng người một: những người khác đứng chờ đến lượt trước cửa. Cần có `airlock`. |
| `{ "do": "leave" }` | Nó thu nhỏ rồi biến mất ngay tại chỗ đang đứng. |
| `{ "do": "wait", "seconds": 2 }` | Tạm dừng (tối đa 30 s). |
| `{ "do": "return" }` | Người áp giải đi bộ về vị trí trực của mình. |

Một khi đã bị nhốt, tống ra ngoài hoặc biến mất, chỉ các bước của người áp giải mới có thể chạy tiếp. Kịch bản kết thúc mà worker vẫn đứng quanh đó sẽ khiến nó tự thu nhỏ biến mất, và người áp giải không được lệnh quay về sẽ tự đi bộ trở lại. Tối đa 30 bước. Khi có bước `jail` hoặc `eject`, mọi người bị cho về nhà trên bản đồ này đều được văn phòng lưu lại (xem [ngục tối](#the-castle) và [buồng khóa khí](#the-space-station)) và héo mòn dần: gầy đi cho đến khi chết đói sau `starveHours` (mặc định 24 nếu không chỉ định), rồi phân hủy thành xương sau thêm `rotHours` nữa (12). Hãy thử `"starveHours": 0.05` để xem toàn bộ quá trình diễn ra trong ba phút.

`escort` có dạng `{ name, post: { x, z, rotY, below }, color }`: người đến đón các worker, nơi họ đứng gác (ở dưới ngục tối với `"below": true`) và màu áo choàng ngoài của họ. Một bản đồ kế thừa lâu đài và đưa người áp giải lên trên sảnh phải ghi rõ `"below": false`, vì các object được gộp với nhau. Nếu có nhiều hơn một worker bị cho về nhà cùng lúc, tối đa ba người nữa giống họ sẽ ra phụ giúp rồi quay vào sau đó.

Một bản đồ không có ngục tối vẫn có thể có kịch bản riêng: ví dụ một người gác dẫn từng worker ra tận cửa.

```json
{
  "id": "walked-out",
  "name": "Walked out",
  "extends": "castle",
  "dungeon": null,
  "sendHome": {
    "escort": { "name": "Steward", "post": { "x": -3, "z": 26, "rotY": 0, "below": false }, "color": "#1f4d3a" },
    "steps": [{ "do": "fetch", "run": false }, { "do": "pack" }, { "do": "say", "who": "escort", "text": "This way, please." }, { "do": "walk", "to": "door" }, { "do": "leave" }, { "do": "return" }]
  }
}
```

### Những gì chưa làm được (hiện tại)

- Các vòm của lâu đài chỉ nối các cột thẳng hàng theo trục z, và giàn mái chạy ngang trục x, giống như khung sườn của trạm vũ trụ: đại sảnh kéo dài theo trục z.
- Để đổi kích thước lâu đài hoặc trạm vũ trụ, cần sửa cả đạo cụ của nó nữa: `extends` không thể dịch chuyển từng phần tử trong danh sách, nên hãy bắt đầu từ [`castle.json`](maps/castle.json) hoặc [`station.json`](maps/station.json).
- Ngoại hình của các worker chỉ có kiểu văn phòng hoặc kiểu nông dân. Chúng làm việc bên những cuốn sách lớn trong lâu đài, và bên laptop trên trạm vũ trụ.
- Trạm vũ trụ có một buồng khóa khí và không có ngục tối; lâu đài có ngục tối và không có buồng khóa khí.
- Khung cảnh bên ngoài cửa sổ trạm vũ trụ (Trái Đất, Mặt Trăng, các hành tinh và vị trí Mặt Trời) là giống nhau ở mọi trạm.

## Mở rộng mã nguồn

- **Mô hình dữ liệu** nằm trong [`src/shared/maps/`](../src/shared/maps): `types.ts` là schema, `index.ts` kiểm tra cấu hình và tính toán bố cục (mọi chỗ ngồi, hàng chờ, các bàn và bàn họp với các phần bỏ trống được điền sẵn, các bảng và vật cản cần đi vòng qua), `props.ts` chứa các đạo cụ của lâu đài, diện tích sàn mỗi đạo cụ chiếm và chiều cao của nó (`station-props.ts` cho trạm vũ trụ), còn `castle.ts` và `station.ts` là lâu đài và trạm vũ trụ ([`docs/maps/castle.json`](maps/castle.json) và [`station.json`](maps/station.json) được sinh ra từ chúng: `UPDATE_CASTLE_JSON=1 node --import tsx --test tests/maps.test.ts`). Server lưu lựa chọn của tòa nhà trong `.agent-office/map.json` ([`src/server/maps.ts`](../src/server/maps.ts)) và kiểm tra vị trí ngồi của mọi người theo bản đồ.
- **Loại đạo cụ mới** gồm tên của nó trong danh sách loại của phong cách tương ứng (`PROP_KINDS` trong `props.ts` cho lâu đài, `STATION_PROP_KINDS` trong `station-props.ts` cho trạm vũ trụ), diện tích sàn nó chiếm và chiều cao bên cạnh đó, cùng cách dựng hình của nó trong bảng `PROPS` của trình dựng phong cách ([`src/client/world/castle/props.ts`](../src/client/world/castle/props.ts), [`src/client/world/station/props.ts`](../src/client/world/station/props.ts)), nếu thiếu sẽ không biên dịch được.
- **Trạm vũ trụ** được dựng trong [`src/client/world/station/`](../src/client/world/station): `shell.ts` (sàn khoang, vỏ tàu và các ô khoét xuyên qua nó, lấy từ `openings` của bố cục), `airlock.ts`, `seats.ts`, `boards.ts`, `props.ts`, `people.ts`, và `space.ts` cùng `planets.ts` cho khung cảnh bên ngoài. Không gian được vẽ trước tiên, phía sau mọi thứ và không ghi chiều sâu, di chuyển theo góc nhìn của bạn; một tấm màn bao quanh giúp che đi bầu trời riêng của văn phòng.
- **Phong cách mới** gồm tên của nó trong `MAP_STYLES`, các đạo cụ của nó trong `STYLE_PROPS` (`shared/maps/index.ts`), và một trình dựng trong [`src/client/world/styles.ts`](../src/client/world/styles.ts) chuyển một bố cục thành `World` ([`src/client/world/world.ts`](../src/client/world/world.ts)): một nhóm scene, các collider, các đối tượng tương tác được, góc nhìn cho từng chỗ ngồi, bốn bảng thông tin, lưới di chuyển, các lối ra vào, căn phòng của nó (độ dày tường, có mái hay không), và tùy chọn chiêng, bảng họp, sứ giả, ngục tối hoặc buồng khóa khí, cách phát âm thanh, cách chiếu sáng (`mood`) và `dispose`. [`src/client/core/worlds.ts`](../src/client/core/worlds.ts), nơi dựng thế giới, không cần thêm gì khác. Bố cục đặt các chỗ ngồi, giá đọc sách, ghế họp và ngai vàng tại đúng vị trí nội thất của lâu đài (ghế băng cách mỗi chỗ ở bàn 0.85 m, v.v.), và đó là những gì worker đi vòng qua, nên phong cách mới sẽ dựng nội thất tại đúng các vị trí đó.
- **Di chuyển của worker** (xếp hàng, quay về chỗ, chạy tới chỗ ngồi) nằm trong [`src/client/world/court.ts`](../src/client/world/court.ts), áp dụng cho mọi bản đồ ngoài văn phòng.
- **Ngục tối và cho worker về nhà**: [`src/shared/maps/dungeon.ts`](../src/shared/maps/dungeon.ts) kiểm tra `dungeon` và `sendHome` của bản đồ, tính toán căn hầm, cầu thang và chỗ ngồi trong xà lim, mức độ héo mòn của tù nhân (`wasting`) và đường đi giữa đại sảnh với ngục tối (`levelRoute`). Client dựng nó trong [`src/client/world/dungeon.ts`](../src/client/world/dungeon.ts), diễn hoạt kịch bản trong [`src/client/features/workers/sendhome.ts`](../src/client/features/workers/sendhome.ts) và hiển thị các tù nhân trong [`src/client/features/workers/jail.ts`](../src/client/features/workers/jail.ts); server lưu tù nhân của từng tầng trong `.agent-office/jail.json` ([`src/server/jail.ts`](../src/server/jail.ts)) và phát chúng kèm sự kiện `worker.remove` đã đưa họ đi. **Loại bước mới** gồm tên của nó trong `SEND_HOME_STEPS`, phần kiểm tra trong `planSendHome`, và `begin` cùng `tick` trong `features/workers/sendhome.ts`; bước nào có nhiều diễn hoạt sẽ có file riêng bên cạnh (`lockup.ts` cho `jail`, `eject.ts` cho `eject`).
- **Buồng khóa khí và những người đang trôi dạt**: [`src/shared/maps/airlock.ts`](../src/shared/maps/airlock.ts) kiểm tra `airlock` của bản đồ, tính toán các ô khoét xuyên tường của trạm (`wallOpenings`) và vị trí một người bị tống ra đã trôi đến tính tới lúc này (`adrift`, dựa trên id và thời điểm bị tống ra để mọi trình duyệt hiển thị giống nhau). Client hiển thị họ trong [`src/client/features/workers/adrift.ts`](../src/client/features/workers/adrift.ts), từ cùng danh sách lưu tù nhân của ngục tối.
