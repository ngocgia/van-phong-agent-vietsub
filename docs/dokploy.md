# Tài liệu tham khảo Dokploy

Câu chuyện đầy đủ đằng sau `deploy/dokploy.sh`. Phiên bản ngắn gọn nằm trong [README](../README.md#deploy-to-dokploy).

Bạn cần có một **máy chủ [Dokploy](https://dokploy.com)** và một **API key** cho nó, cùng với `ssh`, `curl`, `git`, Node.js và một bản clone của repo này. Tạo khóa trong Dokploy tại **Settings → Profile → API/CLI Keys**, và tắt giới hạn tốc độ (rate limiting) của khóa: script sẽ kiểm tra tiến trình build vài giây một lần.

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
export DOKPLOY_API_KEY=<your key>
deploy/dokploy.sh up --url https://dokploy.example.com --claude-token "$(claude setup-token)"
```

Sau đó:

```bash
deploy/dokploy.sh open      # tunnel to the office and open it in your browser
deploy/dokploy.sh update    # upload this checkout again, build it and redeploy it
deploy/dokploy.sh destroy   # delete the office, its volume and everything on it (asks first)
```

Những gì `up` thực hiện, trong khoảng năm phút ở lần đầu tiên:

1. Tạo một cặp khóa SSH. Nó được lưu tại `~/.config/agent-office/dokploy/<name>/`, cùng địa chỉ Dokploy và API key của bạn (chỉ bạn mới đọc được), nên các lệnh sau này không cần cả hai.
2. Tạo một dự án Dokploy đặt tên theo văn phòng, với một ứng dụng duy nhất là `office`. Nó chạy trên chính máy chủ của Dokploy, hoặc trên một trong các máy chủ từ xa của nó bằng `--server <name>` (trên Dokploy Cloud, bạn bắt buộc phải chỉ định một máy chủ).
3. Mount một **Docker volume tại `/data`**. Mọi thứ văn phòng lưu giữ đều nằm trên đó (xem bên dưới).
4. Mở công khai SSH của container trên **cổng 2222 của máy chủ** (chọn cổng khác bằng `--ssh-port`). Đó là lối vào duy nhất: ứng dụng không có tên miền, nên Traefik không bao giờ định tuyến tới nó, và bản thân văn phòng không bao giờ nằm trên internet.
5. Nén zip bản checkout này và tải lên, sau đó Dokploy build nó bằng [`deploy/container/Dockerfile`](../deploy/container/Dockerfile): Node 22, git, GitHub CLI, các công cụ build và sshd. Tệp zip chứa những gì `git add -A` sẽ thấy: bao gồm các thay đổi chưa commit và các tệp mới của bạn, bỏ qua mọi thứ `.gitignore` loại trừ, và không có tệp `.env` hay khóa nào. **Claude Code** được cài đặt vào volume trong lần đầu văn phòng khởi động, vì vậy nó tiếp tục tự cập nhật. Docker Swarm sẽ khởi động lại container nếu nó bị sập.
6. Đăng nhập GitHub CLI bằng `gh auth token` cục bộ của bạn (được lưu trên volume), và cung cấp tên cùng email của bạn cho git.
7. Mở một đường hầm SSH và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên hiển thị mật khẩu văn phòng một lần. Hãy ghi lại.** Sau đó văn phòng chỉ lưu lại mã băm (hash) của mật khẩu đó.

Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container của nó, và mọi người truy cập thông qua đường hầm. `localhost` được tính là một origin bảo mật, nên tính năng thoại và chia sẻ màn hình hoạt động mà không cần quản lý chứng chỉ. Khóa của bạn đăng nhập dưới tên `agentoffice`, người dùng chạy văn phòng (`deploy/dokploy.sh ssh` mở shell của người dùng đó). Văn phòng khởi đầu không có tầng nào: hãy đi thang máy và chọn một trong các repository mà GitHub token của bạn có thể thấy.

**Địa chỉ SSH.** Bạn và đồng đội SSH tới IP máy chủ mà Dokploy biết: IP của máy chủ từ xa, hoặc với chính máy chủ của Dokploy là địa chỉ trong **Settings → Web Server**. Nếu đó không phải địa chỉ cần dùng (ví dụ tên miền DNS, hoặc máy chủ nằm sau NAT), hãy truyền `--ssh-host <host>` cho `up`. Docker mở các cổng công khai vượt qua `ufw`, nhưng tường lửa phía trước máy chủ (của Hetzner, security group của AWS, của DigitalOcean) phải cho phép TCP trên cổng SSH. Đừng chọn cổng 22: đó là cổng SSH riêng của máy chủ.

**Những gì được giữ lại sau khi khởi động lại.** Dokploy thay thế container sau mỗi lần khởi động lại và triển khai; volume vẫn giữ nguyên. Nó được đặt tên theo ứng dụng, dạng như `agent-office-x1y2z3-data`. Trên đó gồm:

| Trên volume | Nội dung lưu giữ |
| --- | --- |
| `/data/home/agent-office` | Dữ liệu riêng của văn phòng: mã băm mật khẩu, tài khoản và lời mời, các tầng, trò chuyện, thiết lập, điểm arcade, thông tin đăng nhập Claude và GitHub riêng của từng tài khoản |
| `/data/home/workspace` | Các dự án, được clone dưới dạng `<owner>/<repo>`, cùng các worktree của các worker |
| `/data/home/.local`, `.claude`, `.claude.json` | Bản thân Claude Code, thông tin đăng nhập của nó và các phiên mà worker tiếp tục |
| `/data/home/.config/gh`, `.gitconfig` | Thông tin đăng nhập của GitHub CLI cùng tên và email của git |
| `/data/ssh` | Khóa máy chủ SSH, để ssh vẫn tin cậy văn phòng sau khi triển khai lại |
| `/data/team` | Khóa SSH của đồng đội, từ **👥 Invite teammates** |

`/data/home` là thư mục home của `agentoffice`, nên bất kỳ thứ gì khác mà worker lưu trong `~` cũng nằm trên volume. Phần còn lại của container (mã nguồn của văn phòng trong `/opt/agent-office`, bất kỳ thứ gì được cài đặt trên toàn hệ thống) đều lấy mới từ image mỗi lần. Việc khởi động lại hoặc triển khai sẽ dừng các worker đang chạy; chúng sẽ quay lại bàn làm việc khi văn phòng khởi động lại. Dokploy thường khởi động container mới trước khi dừng container cũ; `up` chuyển văn phòng sang chế độ dừng trước (stop-first), để hai văn phòng không bao giờ dùng chung volume.

**Mời nhóm của bạn.** Đồng đội không cần tài khoản Dokploy hay repo này, chỉ cần `ssh`. Trong văn phòng, nhấp vào **👥 Invite teammates** trong menu **☰** và nhập tên người dùng GitHub của họ, hoặc chạy `deploy/dokploy.sh invite octocat`. Dù bằng cách nào họ cũng nhận được một lệnh, dạng như:

```
ssh -L 4600:localhost:4600 ssh://office@203.0.113.7:2222
```

Họ giữ lệnh đó chạy, mở http://localhost:4600 và đăng nhập. Khóa của họ đăng nhập dưới tài khoản người dùng `office`, tài khoản này **chỉ** có thể chuyển tiếp tới cổng của văn phòng: không shell, không cổng nào khác, không `-R`. Cổng SSH chấp nhận kết nối từ mọi IP, nhưng sshd chỉ chấp nhận khóa của bạn và các khóa được mời, và không bao giờ chấp nhận mật khẩu. Các đường hầm **🌐 Services** tới máy chủ web của worker cũng hoạt động tương tự (`deploy/dokploy.sh service 5173` cho bạn), và [`agent-office tunnel`](tunnel.md) tự động mở tất cả các đường hầm đó trên máy tính của bạn.

```bash
deploy/dokploy.sh open                 # tunnel + open the office in your browser
deploy/dokploy.sh service 5173         # open a worker's web server from the 🌐 Services board
deploy/dokploy.sh invite <gh-user>     # let a teammate tunnel in (or: invite <name> <key.pub>)
deploy/dokploy.sh uninvite <name>      # remove their keys and drop open tunnels
deploy/dokploy.sh team                 # who's invited
deploy/dokploy.sh status               # its page in Dokploy, last deployment, SSH address, office up?, team
deploy/dokploy.sh update               # upload this checkout again, build it and redeploy it
deploy/dokploy.sh restart              # restart the container without rebuilding
deploy/dokploy.sh reset-password       # new password, shown once; signs everyone out
deploy/dokploy.sh ssh | logs           # a shell in the container / follow the office's logs
```

**Cập nhật.** Pull phiên bản agent-office mới nhất vào bản clone của bạn và chạy `deploy/dokploy.sh update`. **⬆️ Upgrade the office** trong menu **☰** dành cho các máy chủ được thiết lập bằng `deploy/provision.sh`: mã nguồn của container lấy từ image của nó. Nếu quá trình build thất bại, log của nó nằm ở tab **Deployments** của ứng dụng trong Dokploy (`status` in ra liên kết).

**Đăng nhập Claude.** Truyền `--claude-token "$(claude setup-token)"` (gói đăng ký Claude của bạn) hoặc `--anthropic-api-key <key>`; một trong hai sẽ trở thành biến môi trường của ứng dụng. Hoặc không truyền cái nào, và chạy `/login` trong terminal của worker đầu tiên: thông tin đăng nhập đó được lưu trên volume.

**GitHub.** Theo mặc định, `gh auth token` cục bộ của bạn sẽ đăng nhập GitHub CLI trong văn phòng. Bất kỳ ai có thể sử dụng văn phòng đều có thể dùng token đó, vì vậy hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` nếu quyền đó quá rộng. Codex và OpenCode không có sẵn trong image: hãy thêm chúng vào `deploy/container/Dockerfile` nếu bạn sử dụng.

**Các thiết lập khác.** Văn phòng đọc cùng các biến môi trường như ở bất kỳ đâu khác ([cấu hình](configuration.md)). Thêm chúng trong tab **Environment** của ứng dụng trên Dokploy, chẳng hạn `AGENT_OFFICE_CITY=Portland, Oregon`, rồi chạy `deploy/dokploy.sh restart`. `up` chỉ đặt các biến riêng của nó tại đó và giữ nguyên phần còn lại.

**Nhiều văn phòng.** `--name <name>` cấp cho mỗi văn phòng một dự án, ứng dụng, volume và thư mục trạng thái riêng; cũng hãy cấp cho mỗi văn phòng một `--ssh-port` riêng.

**Chi phí.** Văn phòng chạy trên máy chủ Dokploy của bạn, bên cạnh mọi thứ khác đang có ở đó. Hãy dành đủ tài nguyên cho các worker: 4 vCPU và 8 đến 16 GB bộ nhớ là mức thoải mái. `deploy/dokploy.sh destroy` xóa ứng dụng, rồi đến volume của nó, rồi đến dự án nếu không còn gì khác bên trong. Image mà Dokploy đã build vẫn nằm trong Docker cho đến lần dọn dẹp tiếp theo. Các phiên bản Dokploy cũ hơn không thể xóa volume qua API của chúng; khi đó script sẽ in ra lệnh `docker volume rm` để bạn chạy trên máy chủ.
