# Tài liệu tham khảo Fly.io

Câu chuyện đầy đủ đằng sau `deploy/fly.sh`. Phiên bản ngắn gọn nằm trong [README](../README.md#deploy-to-flyio).

Bạn cần có **flyctl mới nhất, đã đăng nhập** (`fly auth login`; [cài đặt nó](https://fly.io/docs/flyctl/install/) bằng `brew install flyctl` hoặc `curl -L https://fly.io/install.sh | sh`, và cập nhật bản cũ bằng `fly version upgrade`), cùng với `ssh`, `curl`, Node.js và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/fly.sh up --claude-token "$(claude setup-token)"
```

Sau đó:

```bash
deploy/fly.sh open      # tunnel to the office and open it in your browser
deploy/fly.sh update    # build this checkout again and redeploy it
deploy/fly.sh destroy   # delete the app, its volume and everything on it (asks first)
```

Những gì `up` thực hiện, trong vài phút ở lần đầu tiên:

1. Tạo một cặp khóa SSH (được lưu tại `~/.config/agent-office/fly/<name>/`).
2. Tạo một ứng dụng Fly đặt tên theo văn phòng với hậu tố ngẫu nhiên, như `agent-office-3f9a1c` (tên ứng dụng là duy nhất trên toàn bộ Fly.io; tự chọn tên với `--app`). Thuộc nhiều hơn một tổ chức Fly? Chọn một tổ chức bằng `--org <slug>`.
3. Thêm một **volume 50 GB tại `/data`** (`--disk` cho kích thước khác) ở vùng Fly gần bạn nhất (`--region` cho vùng khác; `fly platform regions` liệt kê các vùng đó). Mọi thứ văn phòng lưu giữ đều nằm trên đó (xem bên dưới).
4. Cấp cho ứng dụng một **địa chỉ IPv4 riêng**, với SSH trên một cổng ngẫu nhiên, dạng như `137.66.12.34:31337`. Đó là lối vào duy nhất. Ứng dụng không có dịch vụ HTTP, nên không có gì phản hồi tại `<app>.fly.dev`, và bản thân văn phòng không bao giờ nằm trên internet. Địa chỉ này là riêng vì các địa chỉ IPv4 dùng chung của Fly chỉ truyền tải HTTP và TLS.
5. Build bản checkout này bằng [`deploy/container/Dockerfile`](../deploy/container/Dockerfile) trên remote builder của Fly: cùng image như trên [Railway](railway.md), với Node 22, git, GitHub CLI, các công cụ build và sshd. **Claude Code** được cài đặt vào volume trong lần đầu văn phòng khởi động, vì vậy nó tiếp tục tự cập nhật. Nó chạy trên một máy, loại `shared-cpu-4x` với 8 GB (`--vm-size` và `--memory` để thay đổi). Fly không bao giờ dừng máy vì nhàn rỗi, và chính sách khởi động lại là *always*, nên khi bị sập nó sẽ tự khởi động lại ngay lập tức.
6. Đăng nhập GitHub CLI bằng `gh auth token` cục bộ của bạn (được lưu trên volume), và cung cấp tên cùng email của bạn cho git.
7. Mở một đường hầm SSH và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên hiển thị mật khẩu văn phòng một lần. Hãy ghi lại.** Sau đó văn phòng chỉ lưu lại mã băm (hash) của mật khẩu đó.

Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong máy của nó, và mọi người truy cập thông qua đường hầm. `localhost` được tính là một origin bảo mật, nên tính năng thoại và chia sẻ màn hình hoạt động mà không cần quản lý chứng chỉ. Khóa của bạn đăng nhập dưới tên `agentoffice`, người dùng chạy văn phòng (`deploy/fly.sh ssh` mở shell của người dùng đó). Nếu sshd của văn phòng có bị ngưng, `fly ssh console -a <app>` vẫn cho bạn một root shell thông qua SSH riêng của Fly, vốn giữ cổng 22 trong máy (sshd của văn phòng lắng nghe trên cổng 2222 ở đó, và cổng công khai của ứng dụng dẫn tới nó). Văn phòng khởi đầu không có tầng nào: hãy đi thang máy và chọn một trong các repository mà GitHub token của bạn có thể thấy.

**Những gì được giữ lại sau khi khởi động lại.** Một lần khởi động lại, triển khai lại hoặc thay đổi kích thước sẽ khởi động lại máy từ một bản sao mới của image; volume vẫn giữ nguyên. Trên đó gồm:

| Trên volume | Nội dung lưu giữ |
| --- | --- |
| `/data/home/agent-office` | Dữ liệu riêng của văn phòng: mã băm mật khẩu, tài khoản và lời mời, các tầng, trò chuyện, thiết lập, điểm arcade, thông tin đăng nhập Claude và GitHub riêng của từng tài khoản |
| `/data/home/workspace` | Các dự án, được clone dưới dạng `<owner>/<repo>`, cùng các worktree của các worker |
| `/data/home/.local`, `.claude`, `.claude.json` | Bản thân Claude Code, thông tin đăng nhập của nó và các phiên mà worker tiếp tục |
| `/data/home/.config/gh`, `.gitconfig` | Thông tin đăng nhập của GitHub CLI cùng tên và email của git |
| `/data/ssh` | Khóa máy chủ SSH, để ssh vẫn tin cậy văn phòng sau khi triển khai lại |
| `/data/team` | Khóa SSH của đồng đội, từ **👥 Invite teammates** |

`/data/home` là thư mục home của `agentoffice`, nên bất kỳ thứ gì khác mà worker lưu trong `~` cũng nằm trên volume. Phần còn lại của máy (mã nguồn của văn phòng trong `/opt/agent-office`, bất kỳ thứ gì được cài đặt trên toàn hệ thống) đều lấy mới từ image mỗi lần. Việc khởi động lại hoặc triển khai lại sẽ dừng các worker đang chạy; chúng sẽ quay lại bàn làm việc khi văn phòng khởi động lại. Fly cũng chụp snapshot cho volume mỗi ngày và giữ năm ngày snapshot gần nhất (`fly volumes snapshots list -a <app> <volume-id>`; `fly volumes list -a <app>` hiển thị ID).

**Mời nhóm của bạn.** Đồng đội không cần tài khoản Fly hay repo này, chỉ cần `ssh`. Trong văn phòng, nhấp vào **👥 Invite teammates** trong menu **☰** và nhập tên người dùng GitHub của họ, hoặc chạy `deploy/fly.sh invite octocat`. Dù bằng cách nào họ cũng nhận được một lệnh, dạng như:

```
ssh -L 4600:localhost:4600 ssh://office@137.66.12.34:31337
```

Họ giữ lệnh đó chạy, mở http://localhost:4600 và đăng nhập. Khóa của họ đăng nhập dưới tài khoản người dùng `office`, tài khoản này **chỉ** có thể chuyển tiếp tới cổng của văn phòng: không shell, không cổng nào khác, không `-R`. Địa chỉ chấp nhận kết nối từ mọi IP, nhưng sshd chỉ chấp nhận khóa của bạn và các khóa được mời, và không bao giờ chấp nhận mật khẩu. Các đường hầm **🌐 Services** tới máy chủ web của worker cũng hoạt động tương tự (`deploy/fly.sh service 5173` cho bạn), và [`agent-office tunnel`](tunnel.md) tự động mở tất cả các đường hầm đó trên máy tính của bạn.

```bash
deploy/fly.sh open                    # tunnel + open the office in your browser
deploy/fly.sh service 5173            # open a worker's web server from the 🌐 Services board
deploy/fly.sh invite <gh-user>        # let a teammate tunnel in (or: invite <name> <key.pub>)
deploy/fly.sh uninvite <name>         # remove their keys and drop open tunnels
deploy/fly.sh team                    # who's invited
deploy/fly.sh status                  # machine, SSH address, volume use, office up?, team
deploy/fly.sh update                  # build this checkout again and redeploy it
deploy/fly.sh restart                 # restart the machine without rebuilding
deploy/fly.sh resize performance-2x   # another machine size (memory: resize <size> 16gb)
deploy/fly.sh pause                   # stop the machine, and paying for its CPU and memory
deploy/fly.sh resume                  # start it again and open it
deploy/fly.sh reset-password          # new password, shown once; signs everyone out
deploy/fly.sh ssh | logs              # a shell in the machine / follow the office's logs
```

**Cập nhật.** Pull phiên bản agent-office mới nhất vào bản clone của bạn và chạy `deploy/fly.sh update`. **⬆️ Upgrade the office** trong menu **☰** dành cho các máy chủ được thiết lập bằng `deploy/provision.sh`: mã nguồn của máy Fly lấy từ image của nó.

**Kích thước máy.** Một máy `shared-cpu-4x` với 8 GB là quá đủ cho vài worker. Tuy nhiên, CPU dùng chung được thiết kế cho các đợt tải đột biến, và Fly sẽ làm chậm máy nếu nó duy trì bận rộn quá lâu. Nếu các worker build và chạy test cả ngày, hãy chuyển sang CPU chuyên dụng: `deploy/fly.sh resize performance-2x` (bộ nhớ giữ nguyên, trừ khi bạn thêm vào: `resize performance-4x 16gb`). `fly platform vm-sizes` liệt kê các kích thước. Volume cũng có thể mở rộng thêm, không bao giờ thu nhỏ được: `fly volumes extend -a <app> <volume-id> -s 100`.

**Tạm dừng.** `deploy/fly.sh pause` dừng máy, và các worker cũng dừng theo. Khi đó Fly chỉ tính phí volume, địa chỉ IP và một ít dung lượng lưu trữ cho máy đang dừng. Không gì khởi động lại nó ngoài `deploy/fly.sh resume`, lệnh này cũng mở luôn văn phòng.

**Đăng nhập Claude.** Truyền `--claude-token "$(claude setup-token)"` (gói đăng ký Claude của bạn) hoặc `--anthropic-api-key <key>`; một trong hai sẽ trở thành secret trên ứng dụng. Hoặc không truyền cái nào, và chạy `/login` trong terminal của worker đầu tiên: thông tin đăng nhập đó được lưu trên volume.

**GitHub.** Theo mặc định, `gh auth token` cục bộ của bạn sẽ đăng nhập GitHub CLI trong văn phòng. Bất kỳ ai có thể sử dụng văn phòng đều có thể dùng token đó, vì vậy hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` nếu quyền đó quá rộng. Codex và OpenCode không có sẵn trong image: hãy thêm chúng vào `deploy/container/Dockerfile` nếu bạn sử dụng.

**Các thiết lập khác.** Văn phòng đọc cùng các biến môi trường như ở bất kỳ đâu khác ([cấu hình](configuration.md)). Đặt chúng dưới dạng secret trên ứng dụng: `fly secrets set -a <app> AGENT_OFFICE_CITY="Portland, Oregon"`. Việc đó sẽ khởi động lại máy. Đừng chỉnh sửa `fly.toml` trong `~/.config/agent-office/fly/<name>/`, vì `deploy/fly.sh` ghi đè lại nó trước mỗi lần triển khai.

**Chi phí.** Fly tính phí máy theo từng giây trong lúc chạy, cộng thêm volume, địa chỉ IPv4 riêng và các snapshot của volume. Không có gì tự động tạm dừng: `deploy/fly.sh pause` dừng phần chi phí của máy, và `deploy/fly.sh destroy` dừng toàn bộ. Việc hủy sẽ xóa ứng dụng cùng với máy, volume và địa chỉ của nó, cùng mọi thứ trên đó.

**Bất kỳ máy chủ Docker nào khác.** Xem [ghi chú về Railway](railway.md): image là giống nhau.
