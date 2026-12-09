# Điều khiển

Quay lại [README](../README.md).

| Phím | Hành động |
| --- | --- |
| W A S D / phím mũi tên | Đi bộ (giữ Shift để chạy); trên thang, W và S để leo; trong xe ô tô, W là ga, S phanh và lùi, A và D lái |
| Space | Nhảy (bạn có thể đáp lên bàn làm việc, ghế sofa và xe trong gara); trong xe ô tô, phanh |
| Kéo chuột / con lăn | Xoay / thu phóng camera |
| E | Tương tác: thuê worker, mở terminal của worker, đọc bảng, lấy ghi chú issue khỏi bảng, giao prompt cho agent trên bảng, triệu tập họp trong phòng họp, vẽ lên bảng trắng, đọc tài liệu ở giá sách, xem TV, ngồi xuống (hoặc đứng dậy), đi thang máy, leo thang (hoặc xuống thang), trượt xuống cột cứu hỏa, lấy cà phê, nghỉ hút thuốc, phát bóng tại tee golf, vuốt ve chó, nhặt bóng rổ (rồi giữ E và thả ra để ném rổ), gọi đồ uống tại quầy bar sân thượng, thổi kèn hơi của DJ, bước lên bảng phi tiêu hoặc làn ném rìu trên sân thượng (rồi giữ Space và thả ra để ném), lên một trong các xe ô tô trong gara (vào ghế lái hoặc ngồi cạnh người đang lái) hoặc xuống xe, đập xuyên bức tường phía bắc qua chiếc cồng để mở thêm 2 bàn làm việc (tại biển **🚧 Room to grow**). Trong [lâu đài](maps.md#the-castle): ngồi lên ngai vàng, nơi E dành cho người đứng đầu hàng (hoặc Hand of the King nếu không có ai đang chờ), và nói chuyện với Hand để cử một worker mới đi làm việc. Trên [trạm không gian](maps.md#the-space-station), đó là ghế thuyền trưởng và First Officer |
| K | Khi ngồi trên ngai vàng của lâu đài (hoặc ghế thuyền trưởng trên trạm không gian): nói chuyện với Hand of the King (hoặc First Officer) để cử một worker mới |
| P | Prompt: giao nhiệm vụ cho một worker mới hoặc cho worker đang ở bàn này |
| C | Thay đổi: xem các tệp worker tại bàn này đã chỉnh sửa và phần diff của chúng; commit, hủy bỏ hoặc mở PR |
| B | Mở một shell dùng chung tại một bàn trống |
| R | Đánh thức worker đang ngủ (hoặc khởi động lại shell) |
| X | Cho worker về nhà (giải phóng bàn; worker có worktree riêng sẽ hỏi bạn muốn xử lý thế nào). Trong [lâu đài](maps.md#the-castle), Kingsguard sẽ đưa nó xuống ngục tối; trên [trạm không gian](maps.md#the-space-station), lực lượng An ninh sẽ đưa nó ra khỏi khoang khóa khí |
| L | Treo một biển hiệu lớn phía trên bàn bạn đang hướng mặt vào (*Operations*, *Code cleanup*) với một trong bảy màu; nhấn lại để đổi hoặc gỡ xuống |
| O | Mở pull request cho worker đang chạy trên branch riêng, hoặc xem PR hiện có (worker làm việc trên nhiều dự án sẽ có một PR ở mỗi dự án) |
| N | Đi tới worker đã chờ phản hồi từ ai đó lâu nhất; nhấn lại để chuyển sang worker tiếp theo |
| F | Treo một bức ảnh từ web lên tường (cuộn chuột để chỉnh kích thước, nhấp chuột để treo) |
| Q | Đặt lại thẻ issue bạn đang cầm hoặc thả quả bóng rổ xuống |
| H | Xem bảng điều khiển này; trong xe ô tô, bấm còi |
| T / Enter | Trò chuyện |
| G / 1–6 | Biểu cảm: giữ G để mở vòng tròn chọn (trỏ vào rồi thả ra) hoặc nhấn 1–6 để vẫy tay, giơ ngón cái, vỗ tay, nhảy, chỉ tay hoặc ôm mặt; mọi người cùng tầng đều thấy |
| / | Tìm kiếm trong khung trò chuyện và mọi terminal trên tầng của bạn |
| Ctrl + K (⌘K trên Mac) | Bảng lệnh (Command palette): tìm worker, issue, PR, service, bảng, đồng đội hoặc hành động; Enter để mở, Shift+Enter để đi tới chỗ đó trước |
| V | Tham gia kênh thoại; khi đang trong kênh thoại, giữ để nói (thả ra sẽ tự tắt mic) |
| M | Tắt / bật mic trong kênh thoại |
| Ctrl + Space | Đọc chính tả trong terminal của worker hoặc ô nhập prompt: giữ phím và nói, nội dung bạn nói sẽ được gõ vào khi thả ra. Nhấn nhanh một lần sẽ giữ chế độ nghe cho đến lần nhấn tiếp theo. Nút **🎤** cũng có tác dụng tương tự |
| Tab | Menu ☰: mọi cửa sổ và những gì hiển thị trên màn hình |
| Esc | Đóng mọi cửa sổ và quay lại chế độ nhìn xung quanh. Trong terminal, **Hide**, **✕** và Esc chỉ ẩn cửa sổ terminal đi; worker vẫn tiếp tục chạy |
| Ctrl + [ | Gửi Esc vào terminal để đóng menu như `/skills` của Claude hoặc ngắt Claude. Nút **⎋ Esc** trên thanh tiêu đề của terminal cũng có tác dụng tương tự |

Bạn cũng có thể nhấp vào một bàn làm việc ở gần để tương tác, hoặc nhấp vào một worker trong bảng Workers (**🤖 Workers**, góc trên bên phải) để mở terminal của worker đó.

Trên điện thoại, hãy dùng giao diện 2D tại `/lite`: terminal ở đó có một hàng phím bên dưới (**1** **2** **3**, các phím mũi tên, Enter, Tab, Esc, Ctrl+C) và một ô để gửi prompt. Xem thêm [Tính năng](features.md).

## Trong terminal

Ô nhập prompt hỗ trợ thao tác chỉnh sửa giống như trong terminal của bạn (*Natural Text Editing* của iTerm2 hoặc VS Code), áp dụng đồng nhất cho Claude Code, Codex, OpenCode và shell:

| Phím | Hành động |
| --- | --- |
| Shift + Enter | Xuống dòng mới trong prompt của agent mà không gửi đi (trong shell sẽ chạy dòng lệnh, giống như Enter) |
| Ctrl + Space | Đọc chính tả: giữ phím và nói, nội dung bạn nói sẽ được gõ tại vị trí con trỏ khi thả ra (xem [Tính năng](features.md)). Nút **🎤 Dictate** trên thanh tiêu đề của terminal cũng có tác dụng tương tự |
| Ctrl + ⌫ / ⌥ + ⌫ | Xóa từ đứng trước con trỏ |
| ⌘ + ⌫ | Xóa đến đầu dòng (Mac) |
| ⌘ + ⌦ | Xóa đến cuối dòng (Mac) |
| ⌘ + ← / → | Nhảy tới đầu / cuối dòng (Mac) |
