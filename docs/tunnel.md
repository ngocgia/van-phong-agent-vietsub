# Máy chủ của worker trên chính máy tính của bạn

Quay lại [README](../README.md).

Khi văn phòng chạy trên một máy chủ, các máy chủ web mà worker khởi chạy (`npm run dev`, bản preview build, `python -m http.server`) lắng nghe trên máy đó, không phải trên máy của bạn. `agent-office tunnel` mang chúng về máy bạn: chạy nó một lần trên máy tính của bạn và để nó chạy, và mỗi khi một worker khởi chạy máy chủ, đúng cổng đó sẽ mở trên máy tính của bạn. `http://localhost:5173` trong trình duyệt của bạn chính là `localhost:5173` của worker. Khi worker dừng máy chủ, cổng đó sẽ tự đóng lại sau vài giây. Không cần chạy lệnh riêng cho từng máy chủ, và không cần khởi động lại gì khi có máy chủ mới xuất hiện.

```bash
agent-office tunnel office@203.0.113.7
```

Đó là địa chỉ SSH mà **👥 Invite teammates** hiển thị (trên Railway, Fly.io và Dokploy nó có dạng `ssh://office@host:2222`). Nó mở đường hầm SSH tới văn phòng, mở văn phòng trong trình duyệt của bạn, rồi theo dõi các worker:

```
  🔌 agent-office tunnel

  opening the tunnel to office@203.0.113.7…
  the office: http://localhost:4600 (over SSH to office@203.0.113.7)

  Every web server a worker starts opens on the same port here. Leave this running; Ctrl-C closes them all.

  + http://localhost:5173  Vite App — vite --port 5173 (Byte on agent-office)
  + http://localhost:3000  api — tsx watch src/server.ts (Mochi on agent-office)
  - localhost:5173 closed: Byte stopped the server
```

Đã mở sẵn văn phòng trong trình duyệt? Hãy đưa địa chỉ đó thay thế, và nó sẽ giữ nguyên cách bạn truy cập tới đó:

```bash
agent-office tunnel                              # http://localhost:4600: deploy/aws.sh open, or the ssh command, is running
agent-office tunnel http://localhost:4601        # a tunnel on another port
agent-office tunnel https://office.example.com   # an office on its own domain
agent-office tunnel https://agent-office.tail1234.ts.net   # or on your tailnet
```

Bảng **🌐 Services** trong văn phòng hiển thị sẵn lệnh ứng với cách bạn đã vào, chỉ việc sao chép.

## Cài đặt lệnh

Đây là một phần của `agent-office`, nên cần Node.js 20 trở lên và văn phòng được cài đặt trên máy tính của bạn (bạn không cần phải chạy văn phòng trên đó). Để cài đặt mà không khởi động văn phòng:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/install.sh | AGENT_OFFICE_INSTALL_ONLY=1 bash
```

```powershell
$env:AGENT_OFFICE_INSTALL_ONLY = 1; irm https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/install.ps1 | iex
```

Văn phòng mà nó kết nối tới phải đủ mới để liệt kê các máy chủ của worker. Nếu không, lệnh sẽ báo cho bạn biết: hãy nâng cấp văn phòng (**⬆️ Upgrade the office** trong menu **☰**, hoặc lệnh `update` của script triển khai).

## Đăng nhập

Nó đăng nhập giống như cách trình duyệt làm. Lần đầu tiên, nó hỏi mật khẩu văn phòng (hoặc tên và mật khẩu riêng của bạn, nếu bạn có tài khoản) trong terminal. Nó lưu phiên làm việc, chứ không lưu mật khẩu, trong `~/.config/agent-office/tunnel.json`, tệp chỉ bạn mới đọc được, nên sẽ không hỏi lại trong hai tuần. Xóa tệp đó để đăng xuất.

Khi dùng trong script, hãy đặt `AGENT_OFFICE_PASSWORD` (và `--name` hoặc `AGENT_OFFICE_NAME` cho tài khoản).

## Những gì được mở, và dành cho ai

- **Đúng cổng đó, hoặc không mở gì cả.** Máy chủ của worker trên cổng 5173 chính là `localhost:5173` trên máy tính của bạn, nên các liên kết, chuyển hướng và front end gọi tới `localhost:3000` đều hoạt động y như đối với worker. Nếu thứ gì đó trên máy tính của bạn đã chiếm cổng đó, đường hầm sẽ báo cho biết và bỏ qua nó, rồi tự mở ngay khi cổng trống trở lại.
- **Các máy chủ web.** Những máy chủ trên bảng **🌐 Services**: các cổng phản hồi HTTP, bao gồm cả WebSockets, nên hot reload hoạt động. Máy chủ của mọi tầng đều được mở, không chỉ tầng bạn đang đứng.
- **Cho mọi thứ trên máy tính của bạn.** Đường hầm đã đăng nhập sẵn, nên trình duyệt, `curl`, lần chạy test hay một agent khác trên máy tính của bạn đều có thể dùng các cổng này mà không cần đăng nhập văn phòng. Chúng chỉ lắng nghe trên `127.0.0.1` và `::1`, và chỉ nhận yêu cầu dành cho `localhost`, nên một trang web ở đâu đó khác không thể trỏ tên miền riêng của nó vào chúng. Ctrl-C sẽ đóng tất cả.
- **Đi qua văn phòng.** Mọi thứ đều đi qua cổng riêng của văn phòng, và văn phòng chuyển tiếp nó tới máy chủ của worker. Nhờ đó, một khóa SSH được mời — vốn chỉ được phép chuyển tiếp tới đúng một cổng đó và không gì khác — là đủ, và không cần mở thêm cổng mới nào trên máy chủ văn phòng. Máy chủ của worker không bao giờ thấy phiên làm việc của văn phòng.
- **Khởi động lại không phải là dừng.** Một cổng sẽ giữ mở khoảng mười giây sau khi máy chủ của nó biến mất khỏi danh sách của văn phòng, để một dev server tự khởi động lại, hoặc một văn phòng quá bận chưa kịp nhìn thấy nó trong giây lát, sẽ không làm bạn bị ngắt kết nối. Cho đến khi nó chạy lại, văn phòng sẽ phản hồi bằng một trang báo rằng máy chủ chưa chạy.
- **Đường hầm bị rớt sẽ tự kết nối lại.** Khi được cung cấp địa chỉ SSH, nó nhận ra trong vòng một phút rằng kết nối đã mất (laptop vào chế độ ngủ, đổi Wi-Fi) và tự mở lại. Các cổng vẫn giữ mở trong lúc đó.

## Tùy chọn

```
agent-office tunnel [where] [options] [-- <ssh options>]

  -p, --port <n>          With an SSH address: the port the office gets on this computer
                          (default: the same as --office-port)
      --office-port <n>   With an SSH address: the office's port on its own machine (default 4600)
      --name <name>       Sign in with this account (env AGENT_OFFICE_NAME)
      --password <pw>     The password, instead of being asked for it (env AGENT_OFFICE_PASSWORD)
      --no-open           With an SSH address: don't open the office in a browser
      --insecure          Accept a certificate nobody vouches for (an office started with --self-signed)
```

Mọi thứ sau `--` được chuyển cho `ssh`, dành cho khóa không phải khóa mặc định của bạn: `agent-office tunnel office@203.0.113.7 -- -i ~/.ssh/office`.

Mở từng máy chủ một vẫn hoạt động mà không cần cài đặt gì: nhấp vào nó trên bảng **🌐 Services** để sao chép một lệnh `ssh` chỉ mở đúng máy chủ đó (*Xem lại những gì các worker xây dựng* trong [tài liệu tham khảo AWS](aws.md)).
