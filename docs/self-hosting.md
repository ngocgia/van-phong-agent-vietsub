# Chạy trên máy chủ cho đội ngũ của bạn

Trên bất kỳ máy chủ Ubuntu hoặc Debian nào chỉ với một dòng lệnh, hoặc tự thiết lập thủ công phía sau Caddy hay nginx. Quay lại [README](../README.md).

Chạy lệnh này trên bất kỳ máy chủ Ubuntu hoặc Debian nào, với quyền root hoặc người dùng có sudo:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/deploy/provision.sh | bash
```

Hoặc chạy từ máy tính của bạn mà không cần đăng nhập trước: `ssh root@203.0.113.7 'curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/deploy/provision.sh | bash'`.

Lần đầu tiên sẽ mất vài phút:

1. Cài đặt Node.js 22, git, GitHub CLI và **Claude Code**. Khi chạy với quyền root, script sẽ tạo người dùng `agentoffice` và chạy văn phòng dưới tài khoản đó, nên các worker không bao giờ chạy bằng root.
2. Clone agent-office vào `/opt/agent-office` và chạy nó dưới dạng systemd. `Restart=always` giúp tự khởi động lại sau sự cố hoặc khi reboot, và `KillMode=process` giữ cho các worker tiếp tục chạy xuyên suốt quá trình khởi động lại. Văn phòng chỉ lắng nghe trên `127.0.0.1:4600`. Văn phòng lưu dữ liệu trong `~/agent-office` và clone các dự án vào `~/workspace/<owner>/<repo>`.
3. Thiết lập **👥 Invite teammates**. SSH key của đồng đội sẽ đăng nhập dưới một người dùng `office` riêng biệt chỉ có thể forward tới cổng của văn phòng: không mở được shell, không vào được cổng khác.
4. Đề nghị đăng nhập GitHub CLI, nếu script đang chạy trong một terminal.
5. In ra hướng dẫn truy cập:

```
  On your computer, open a tunnel and leave it running:

    ssh -N -L 4600:localhost:4600 root@203.0.113.7

  then open http://localhost:4600/claim?t=…
  It shows the office password once: write it down.
```

Mọi thứ đều đi qua SSH nên không cần quản lý chứng chỉ, và `localhost` được tính là nguồn an toàn (secure origin), do đó thoại và chia sẻ màn hình hoạt động bình thường. Claude đăng nhập ngay từ trong văn phòng: worker đầu tiên sẽ yêu cầu bạn gõ `/login` trong terminal của nó. Nếu GitHub chưa đăng nhập, hãy chạy `gh auth login` từ shell tại bất kỳ bàn làm việc nào (**B**). Hãy thực hiện cả hai khi bạn đang đăng nhập bằng mật khẩu văn phòng: đó là phiên đăng nhập chung của máy chủ. Đồng đội mà bạn cấp [tài khoản](../README.md#add-users) sẽ đăng nhập Claude và GitHub của riêng họ trong **☰ → 🔐 Your sign-ins**, và các worker của họ sẽ chạy bằng gói dịch vụ của chính họ. Để cập nhật, hãy chạy lại cùng dòng lệnh trên hoặc dùng **⬆️ Upgrade the office** trong menu **☰**. Các tùy chọn được truyền sau `bash -s --`: `--project owner/repo` clone một tầng đầu tiên, và `--help` liệt kê các tùy chọn còn lại.

**Trên tên miền riêng của bạn.** Trỏ một bản ghi DNS về máy chủ, mở cổng 80 và 443, rồi thêm `--domain`:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/deploy/provision.sh | bash -s -- --domain office.example.com
```

Script sẽ cài đặt [Caddy](https://caddyserver.com), tự động lấy chứng chỉ từ Let's Encrypt và phục vụ văn phòng tại https://office.example.com. Khi đó đường dẫn nhận mật khẩu sẽ là `https://office.example.com/claim?t=…`. Cấp cho mỗi đồng đội một đường dẫn mời từ **🔑 Accounts**.

**Trên mạng Tailscale của bạn.** Không cần tên miền và không cần mở cổng: thêm `--tailscale`, máy chủ sẽ tham gia vào tailnet của bạn và phục vụ văn phòng tại `https://agent-office.<your-tailnet>.ts.net` bằng [Tailscale Serve](https://tailscale.com/kb/1312/serve), có sẵn chứng chỉ riêng:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/deploy/provision.sh | bash -s -- --tailscale
```

Script sẽ in ra một đường dẫn để thêm máy vào tailnet của bạn (hoặc truyền `--tailscale-auth-key tskey-auth-…`), và trong lần đầu tiên sẽ in thêm một đường dẫn để bật MagicDNS và HTTPS Certificates cho tailnet. Script sẽ chờ hoàn tất từng bước. `--tailscale-hostname` đặt tên cho máy (mặc định là `agent-office`). Sau đó bất kỳ ai trong tailnet đều mở được đường dẫn đó, và các web server của worker cũng có đường dẫn riêng là `https://agent-office.<your-tailnet>.ts.net:<port>`, vẫn nằm sau màn hình đăng nhập của văn phòng. Với người ngoài tailnet, hãy chia sẻ máy đó cho họ từ trang Machines của Tailscale. Chạy lại script vẫn giữ máy nằm trên tailnet. Hãy tắt thời hạn hết hạn key (key expiry) cho máy trên trang đó, nếu không máy sẽ bị ngắt khỏi tailnet sau 180 ngày. Chi tiết và những thứ khác mà tailnet có thể truy cập trên máy nằm trong [tài liệu tham khảo AWS](aws.md#tailscale), vì `deploy/aws.sh up --tailscale` hoạt động theo cách tương tự.

**Tự thiết lập thủ công** (bản phân phối khác, hoặc proxy riêng của bạn): chạy `agent-office` (chỉ lắng nghe trên `127.0.0.1`) và truy cập thông qua `ssh -L 4600:localhost:4600 you@server`. Hoặc đặt nó phía sau HTTPS trên một tên miền — điều kiện cần cho thoại và chia sẻ màn hình — với Caddy:

```caddy
# /etc/caddy/Caddyfile
office.example.com {
    reverse_proxy 127.0.0.1:4600
}
```

```bash
agent-office setup --projects ~/workspace --project owner/repo   # once; or pick projects in the office
agent-office --host 127.0.0.1 --trust-proxy --password "$(openssl rand -base64 18)"
```

Caddy hỗ trợ proxy WebSocket ngay lập tức. Với nginx, hãy chuyển tiếp các header Host và Upgrade:

```nginx
location / {
    proxy_pass http://127.0.0.1:4600;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 1d;
}
```

Để giữ văn phòng luôn chạy, hãy dùng một systemd unit:

```ini
# /etc/systemd/system/agent-office.service
[Unit]
Description=Agent Office
After=network.target

[Service]
User=dev
WorkingDirectory=/home/dev
# generate with: openssl rand -base64 24
Environment=AGENT_OFFICE_PASSWORD=<a long random password>
ExecStart=/usr/bin/env agent-office --host 127.0.0.1 --trust-proxy
Restart=on-failure
# Restarting the office leaves the workers' terminals running for the next one to pick up.
KillMode=process

[Install]
WantedBy=multi-user.target
```

Nếu bạn không có tên miền, `--self-signed` sẽ phục vụ HTTPS trực tiếp. Trình duyệt sẽ hiển thị cảnh báo một lần cho mỗi người.

**Thoại qua các mạng NAT nghiêm ngặt.** Các máy ngang hàng kết nối trực tiếp bằng STUN công khai. Nếu một số đồng đội không nghe được nhau (thường gặp trên mạng công ty), hãy chạy một máy chủ TURN như coturn và truyền `--turn turn:user:pass@turn.example.com:3478`, hoặc đặt `AGENT_OFFICE_TURN` (nhiều giá trị cách nhau bằng dấu cách) — đây cũng là cách văn phòng chạy trong container (Railway, Fly.io, Dokploy) nhận cấu hình này. Khi cuộc gọi hoàn toàn không thể kết nối, văn phòng sẽ hiển thị thông báo toast thay vì để mọi người nói chuyện trong im lặng.
