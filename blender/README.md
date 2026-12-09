# Các mô hình tạo bằng Blender

Phần lớn văn phòng được dựng bằng mã từ các hình hộp và hình cầu (`src/client/world/`). Những vật thể
được dựng mô hình trong Blender đều do một script Python trong `blender/scripts/` tạo ra, không bao giờ làm thủ công:
script là mã nguồn, còn tệp `.glb` mà nó xuất ra `src/client/models/` là đầu ra. Muốn sửa một mô hình,
hãy sửa script của nó rồi chạy lại.

| Tệp | Mô tả |
| --- | --- |
| `scripts/aokit.py` | Bộ công cụ mà mọi script đều dùng: hình khối, lớp vỏ mượt liền khối, các mảng tô màu, rig và clip, xuất tệp, ảnh render để kiểm tra |
| `scripts/build_<name>.py` | Một mô hình (hoặc một bộ nhỏ), xuất ra `src/client/models/<name>.glb` |
| `scripts/build_dog.py`, `scripts/dog_breeds.py` | Chú chó văn phòng theo mọi giống chó (các cấu hình mẫu nằm trong `dog_breeds.py`), mỗi giống xuất ra `src/client/models/dog-<breed>.glb` với cùng hệ xương, socket, vật liệu và clip |

Hàm trợ giúp mà chỉ một mô hình cần thì đặt ngay trong script của mô hình đó. Hàm nào nhiều mô hình cùng dùng
có thể thêm vào bộ công cụ dưới dạng hàm mới: các hàm có sẵn trong bộ công cụ là thứ mọi script hiện tại đều phụ thuộc,
nên chỉ thay đổi chúng khi đã build lại và kiểm tra toàn bộ các script.

## Chạy script

Chạy headless từ thư mục gốc của repo (Blender 5.2, dùng `--factory-startup` để cài đặt cục bộ không ảnh hưởng):

```bash
blender --background --factory-startup --python blender/scripts/build_dog.py -- --shots
```

`-- --shots` còn xuất ảnh render để kiểm tra (Workbench, có viền nét) vào thư mục `ao-shots/` trong thư mục tạm của bạn
và in ra đường dẫn. Nhiều script có thể chạy headless cùng lúc; mỗi script là một tiến trình Blender riêng.

Thay vào đó, qua cầu nối Blender MCP, một script có thể chạy và xem trực tiếp trong cửa sổ Blender đang mở. Chỉ có
một tiến trình Blender và một scene duy nhất, và mọi script build đều xóa sạch scene đó trước tiên, nên tại một thời điểm
chỉ nên có một phiên điều khiển nó.

## Quy chuẩn mọi mô hình phải tuân theo

Đây là những điều mã nguồn văn phòng mặc định là đúng. Một mô hình phá vỡ quy chuẩn sẽ hiển thị sai hoặc không hiện ra.

1. **Không gian.** Đơn vị mét. Blender lấy trục Z hướng lên; mô hình quay mặt về hướng **-Y**, trình xuất sẽ đổi thành **+Z**,
   tức hướng phía trước của văn phòng; bên trái là +X. Khi thay thế vật thể vốn được dựng bằng mã, hãy giữ nguyên
   gốc tọa độ và diện tích đáy của trình dựng đó để mã đặt vị trí, collider và vùng tương tác của nó
   không bị thay đổi.
2. **Vật liệu được nhận diện theo tên.** Văn phòng tô lại mọi vật liệu bằng vật liệu toon riêng của mình dựa theo tên
   trong tệp `.glb` (`paintModel()` và `palette()` trong `world/models.ts`), nên màu sắc trong script chỉ dùng
   cho ảnh render kiểm tra. Hãy dùng các màu mà mã đã dùng cho bộ phận đó, và đặt cho mỗi màu một tên riêng
   (`Body`, `Trim`, `Chrome`, ...). Tên nào mã không có màu tương ứng sẽ hiển thị thành màu hồng cánh sen (magenta).
3. **Các bộ phận chuyển động phải là đối tượng riêng,** đặt tên theo kiểu `snake_case`, có gốc tọa độ đặt đúng tại trục xoay
   mà mã dùng để xoay chúng (`aokit.set_origin`). Mọi bộ phận đứng yên được gộp thành một đối tượng duy nhất, nhờ đó mỗi đạo cụ
   chỉ tốn một draw call cho mỗi vật liệu chứ không phải cho mỗi bộ phận.
4. **Bộ phận phát sáng hoặc đổi màu** (đèn, dải LED, màn hình hiển thị) cần có tên vật liệu riêng,
   để mã nguồn có thể gán riêng cho bộ phận đó một vật liệu có hoạt ảnh.
5. **Bề mặt mà mã vẽ canvas lên** (màn hình, biển hiệu) phải là đối tượng riêng, được trải UV từ 0 đến 1 phủ kín
   bề mặt đó, và mô hình phải được xuất với `uvs=True`.
6. **Các mô hình có rig và hoạt ảnh** (chú chó) dùng `aokit.armature`, tên xương dùng dấu gạch dưới (three
   tự bỏ dấu chấm khỏi tên), các clip tạo từ `aokit.key_clips`, và các đối tượng rỗng (empty) tạo từ `aokit.socket` tại nơi
   mã gắn thêm đồ lên chúng. Những xương do mã tự điều khiển phải được giữ ở tư thế nghỉ trong mọi clip.
7. **Ngân sách hình học.** Một đạo cụ tối đa vài nghìn tam giác, một sinh vật khoảng 12 nghìn; chỉ giữ số lượng vật liệu
   vừa đủ cho đạo cụ cần dùng (mỗi vật liệu là một draw call).
8. **Mượt, không gãy cạnh.** Những khối cần trông như một hình thể mềm liền mạch được hòa trộn bằng `aokit.fuse`
   (voxel remesh, làm mượt, rồi chia quad đều), và các mảng màu trên đó được cắt bằng
   `aokit.paint` dọc theo các đường biên mượt. Những vật có cạnh sắc (tủ, quầy, thân vỏ xe) giữ nguyên dạng
   hình hộp vát cạnh và đường viền, đổ bóng phẳng hoặc mượt tùy theo phù hợp.

## Kiểm tra mô hình

- **Ảnh render kiểm tra** từ script (`-- --shots`), để xem hình dáng và tỷ lệ.
- **Các trang lab**, nơi hiển thị mô hình bằng chính mã nguồn, ánh sáng và viền nét của văn phòng:
  `src/client/lab/props.html?show=<name>` cho đạo cụ (thêm mô hình của bạn vào `SHOW` trong `props.ts`) và
  `src/client/lab/dog.html` cho các chú chó. Mô hình dùng để dựng thế giới (đọc qua `model(name)`) được đánh dấu
  `preload` trong `world/models.ts`; mô hình chỉ vài trang cần dùng thì nạp bằng `loadModel(name)`. Chúng chạy trên Vite dev server (`npx vite`), và
  `node src/client/lab/shot.mjs <url> <out.png>` chụp ảnh màn hình ở chế độ headless và in ra những gì trang phát hiện được.
- **Một bài kiểm thử** cho mỗi mô hình, `tests/<name>-model.test.ts`, đọc tệp `.glb` bằng `tests/glb.ts` và kiểm tra những gì
  mã nguồn trông đợi: tên các node và vật liệu cần tìm, cùng kích thước và hướng quay mặt.

## Git

Commit tệp script và tệp `.glb` cùng nhau. Hai lần chạy cùng một script sẽ tạo ra cùng một mô hình nhưng không giống hệt
từng byte (thứ tự tam giác của trình xuất thay đổi), nên chỉ commit tệp `.glb` khi mô hình thực sự thay đổi.
