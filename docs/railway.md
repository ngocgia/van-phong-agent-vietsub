# Tài liệu tham khảo Railway

Câu chuyện đầy đủ đằng sau `deploy/railway.sh`. Phiên bản ngắn gọn nằm trong [README](../README.md#deploy-to-railway).

Bạn cần có **Railway CLI 5 trở lên, đã đăng nhập** (`railway login`; cập nhật phiên bản cũ hơn bằng `railway upgrade` hoặc `brew upgrade railway`), cùng với `ssh`, `curl`, Node.js và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/railway.sh up --claude-token "$(claude setup-token)"
```

Sau đó:

```bash
deploy/railway.sh open      # tunnel to the office and open it in your browser
deploy/railway.sh update    # build this checkout again and redeploy it
deploy/railway.sh destroy   # delete the project, its volume and everything on it (asks first)
```

Những gì `up` thực hiện, trong khoảng năm phút ở lần đầu tiên:

1. Tạo một cặp khóa SSH (được lưu tại `~/.config/agent-office/railway/<name>/`).
2. Tạo một dự án Railway đặt tên theo văn phòng, với một dịch vụ duy nhất là `office`. Thuộc nhiều hơn một Railway workspace? Chọn một workspace bằng `--workspace <name>`.
3. Thêm một **volume tại `/data`**. Mọi thứ văn phòng lưu giữ đều nằm trên đó (xem bên dưới).
4. Thêm một **TCP proxy** phía trước cổng 22 của container, dạng như `zephyr.proxy.rlwy.net:17738`. Đó là lối vào duy nhất: dịch vụ không bao giờ có tên miền HTTP, nên bản thân văn phòng không bao giờ nằm trên internet.
5. Build bản checkout này bằng [`deploy/container/Dockerfile`](../deploy/container/Dockerfile): Node 22, git, GitHub CLI, các công cụ build và sshd. **Claude Code** được cài đặt vào volume trong lần đầu văn phòng khởi động, vì vậy nó tiếp tục tự cập nhật. Chính sách khởi động lại là *Always*, nên khi bị sập nó sẽ tự khởi động lại ngay lập tức.
6. Đăng nhập GitHub CLI bằng `gh auth token` cục bộ của bạn (được lưu trên volume), và cung cấp tên cùng email của bạn cho git.
7. Mở một đường hầm SSH và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên hiển thị mật khẩu văn phòng một lần. Hãy ghi lại.** Sau đó văn phòng chỉ lưu lại mã băm (hash) của mật khẩu đó.

Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container của nó, và mọi người truy cập thông qua đường hầm. `localhost` được tính là một origin bảo mật, nên tính năng thoại và chia sẻ màn hình hoạt động mà không cần quản lý chứng chỉ. Khóa của bạn đăng nhập dưới tên `agentoffice`, người dùng chạy văn phòng (`deploy/railway.sh ssh` mở shell của người dùng đó). Văn phòng khởi đầu không có tầng nào: hãy đi thang máy và chọn một trong các repository mà GitHub token của bạn có thể thấy.

**Những gì được giữ lại sau khi khởi động lại.** Railway thay thế container sau mỗi lần khởi động lại và triển khai lại; volume vẫn giữ nguyên. Trên đó gồm:

| Trên volume | Nội dung lưu giữ |
| --- | --- |
| `/data/home/agent-office` | Dữ liệu riêng của văn phòng: mã băm mật khẩu, tài khoản và lời mời, các tầng, trò chuyện, thiết lập, điểm arcade, thông tin đăng nhập Claude và GitHub riêng của từng tài khoản |
| `/data/home/workspace` | Các dự án, được clone dưới dạng `<owner>/<repo>`, cùng các worktree của các worker |
| `/data/home/.local`, `.claude`, `.claude.json` | Bản thân Claude Code, thông tin đăng nhập của nó và các phiên mà worker tiếp tục |
| `/data/home/.config/gh`, `.gitconfig` | Thông tin đăng nhập của GitHub CLI cùng tên và email của git |
| `/data/ssh` | Khóa máy chủ SSH, để ssh vẫn tin cậy văn phòng sau khi triển khai lại |
| `/data/team` | Khóa SSH của đồng đội, từ **👥 Invite teammates** |

`/data/home` là thư mục home của `agentoffice`, nên bất kỳ thứ gì khác mà worker lưu trong `~` cũng nằm trên volume. Phần còn lại của container (mã nguồn của văn phòng trong `/opt/agent-office`, bất kỳ thứ gì được cài đặt trên toàn hệ thống) đều lấy mới từ image mỗi lần. Việc khởi động lại hoặc triển khai lại sẽ dừng các worker đang chạy; chúng sẽ quay lại bàn làm việc khi văn phòng khởi động lại.

**Mời nhóm của bạn.** Đồng đội không cần tài khoản Railway hay repo này, chỉ cần `ssh`. Trong văn phòng, nhấp vào **👥 Invite teammates** trong menu **☰** và nhập tên người dùng GitHub của họ, hoặc chạy `deploy/railway.sh invite octocat`. Dù bằng cách nào họ cũng nhận được một lệnh, dạng như:

```
ssh -L 4600:localhost:4600 ssh://office@zephyr.proxy.rlwy.net:17738
```

Họ giữ lệnh đó chạy, mở http://localhost:4600 và đăng nhập. Khóa của họ đăng nhập dưới tài khoản người dùng `office`, tài khoản này **chỉ** có thể chuyển tiếp tới cổng của văn phòng: không shell, không cổng nào khác, không `-R`. TCP proxy của Railway chấp nhận kết nối từ mọi IP, nhưng sshd chỉ chấp nhận khóa của bạn và các khóa được mời, và không bao giờ chấp nhận mật khẩu. Các đường hầm **🌐 Services** tới máy chủ web của worker cũng hoạt động tương tự (`deploy/railway.sh service 5173` cho bạn), và [`agent-office tunnel`](tunnel.md) tự động mở tất cả các đường hầm đó trên máy tính của bạn.

```bash
deploy/railway.sh open                 # tunnel + open the office in your browser
deploy/railway.sh service 5173         # open a worker's web server from the 🌐 Services board
deploy/railway.sh invite <gh-user>     # let a teammate tunnel in (or: invite <name> <key.pub>)
deploy/railway.sh uninvite <name>      # remove their keys and drop open tunnels
deploy/railway.sh team                 # who's invited
deploy/railway.sh status               # deployment, SSH address, volume use, office up?, team
deploy/railway.sh update               # build this checkout again and redeploy it
deploy/railway.sh restart              # restart the container without rebuilding
deploy/railway.sh reset-password       # new password, shown once; signs everyone out
deploy/railway.sh ssh | logs           # a shell in the container / follow the office's logs
```

**Cập nhật.** Pull phiên bản agent-office mới nhất vào bản clone của bạn và chạy `deploy/railway.sh update`. **⬆️ Upgrade the office** trong menu **☰** dành cho các máy chủ được thiết lập bằng `deploy/provision.sh`: mã nguồn của container lấy từ image của nó.

**Đăng nhập Claude.** Truyền `--claude-token "$(claude setup-token)"` (gói đăng ký Claude của bạn) hoặc `--anthropic-api-key <key>`; một trong hai sẽ trở thành biến trên dịch vụ. Hoặc không truyền cái nào, và chạy `/login` trong terminal của worker đầu tiên: thông tin đăng nhập đó được lưu trên volume.

**GitHub.** Theo mặc định, `gh auth token` cục bộ của bạn sẽ đăng nhập GitHub CLI trong văn phòng. Bất kỳ ai có thể sử dụng văn phòng đều có thể dùng token đó, vì vậy hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` nếu quyền đó quá rộng. Codex và OpenCode không có sẵn trong image: hãy thêm chúng vào `deploy/container/Dockerfile` nếu bạn sử dụng.

**Các thiết lập khác.** Văn phòng đọc cùng các biến môi trường như ở bất kỳ đâu khác ([cấu hình](configuration.md)). Đặt chúng trên dịch vụ từ `~/.config/agent-office/railway/<name>/`, thư mục đã được liên kết sẵn với dịch vụ: `cd ~/.config/agent-office/railway/agent-office && railway variable set AGENT_OFFICE_CITY="Portland, Oregon"`. Việc đặt một biến sẽ triển khai lại văn phòng.

**Chi phí.** Railway tính phí CPU và bộ nhớ của container trong khi nó chạy, cộng với volume. Không có gì tự động tạm dừng: `deploy/railway.sh destroy` là cách để ngừng trả phí. Lệnh này xóa dự án cùng với volume và mọi thứ trên đó; văn phòng dừng ngay lập tức, và Railway xóa hoàn toàn dự án sau vài ngày.

**Bất kỳ máy chủ Docker nào khác.** Image không dành riêng cho Railway: [`deploy/fly.sh`](fly.md) chạy nó trên Fly.io, [`deploy/dokploy.sh`](dokploy.md) trên Dokploy và [`deploy/coolify.sh`](coolify.md) trên Coolify. Build image từ thư mục gốc của repository bằng `docker build -f deploy/container/Dockerfile .`, mount một volume vào `/data`, mở công khai cổng 22, và đặt `AGENT_OFFICE_ADMIN_KEYS` (khóa công khai của bạn), `AGENT_OFFICE_CLAIM_TOKEN` (chuỗi ngẫu nhiên bất kỳ: mở `/claim?t=<it>` qua đường hầm) và `AGENT_OFFICE_PUBLIC_HOST` (`host:port` mà đồng đội SSH tới).
