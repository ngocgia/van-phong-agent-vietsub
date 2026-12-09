> [!WARNING]
> **Đang trong quá trình phát triển.** Agent Office được xây dựng cho quy trình làm việc của một người — của tôi — và nó thay đổi rất nhanh theo tiến độ phát triển.
> Hãy chuẩn bị cho các thay đổi không tương thích giữa các phiên bản: phím tắt di chuyển, giao diện được vẽ lại, tính năng thêm vào hoặc bỏ đi
> mà không báo trước. Nếu nó gần với thứ bạn cần, hãy fork hoặc clone về và tùy chỉnh theo ý bạn.

<div align="center">

*"Hễ làm việc gì, hãy hết lòng mà làm, như làm cho Chúa, chớ không phải làm cho người ta."* — Cô-lô-se 3:23

# 🏢 Agent Office

**Một văn phòng 3D nơi đội ngũ của bạn làm việc cùng các coding agent.**

Đặt các worker **Claude Code**, **Codex**, **OpenCode**, **Grok**, **Muse**, **DeepSeek Harness** và **Cursor** ngồi vào bàn làm việc, theo dõi terminal của từng worker trên chiếc laptop trước mặt chúng,
và cùng nhảy vào bất kỳ terminal nào. Mỗi GitHub repo là một tầng của tòa nhà.

[![Release](https://img.shields.io/github/v/release/AgentSystemLabs/agent-office?style=flat-square&color=e8c547&label=release)](https://github.com/AgentSystemLabs/agent-office/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/AgentSystemLabs/agent-office/release.yml?style=flat-square&label=build)](https://github.com/AgentSystemLabs/agent-office/actions)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey?style=flat-square)](#run-locally)
[![Built with TypeScript](https://img.shields.io/badge/built%20with-TypeScript-3178c6?style=flat-square)](https://www.typescriptlang.org)

[**Chạy cục bộ**](#run-locally) · [**Triển khai lên AWS**](#deploy-to-aws-ec2) · [**Azure**](#deploy-to-azure) · [**Railway**](#deploy-to-railway) · [**Fly.io**](#deploy-to-flyio) · [**Dokploy**](#deploy-to-dokploy) · [**Coolify**](#deploy-to-coolify) · [**Mọi máy chủ**](#deploy-to-any-ubuntu-or-debian-server) · [**Thêm người dùng**](#add-users) · [**Điều khiển**](#controls) · [**Tính năng**](docs/features.md) · [**Cách hoạt động**](docs/how-it-works.md)

```sh
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/install.sh | bash
```

</div>

---

## Giới thiệu

- **Mỗi dự án một tầng.** Đi thang máy, chọn một GitHub repo của bạn, văn phòng sẽ clone nó về (hiển thị tiến độ theo thời gian thực) và mở một tầng riêng cho dự án đó. Mọi worker, bảng công việc và hàng đợi trên tầng đó đều hoạt động trong bản checkout ấy.
- **Worker ngồi tại bàn.** Đi tới một bàn trống, nhấn **E**, rồi chọn Claude Code, Codex, OpenCode, Grok, Muse, DeepSeek Harness, Pi hoặc Cursor cùng model và mức reasoning effort tương ứng. Terminal trực tiếp của agent hiện ngay trên laptop, và ai cũng có thể mở ra để gõ lệnh.
- **Nói thay vì gõ.** Giữ **Ctrl+Space** (hoặc nút **🎤**) trong terminal của worker hay ô nhập prompt và nói điều bạn muốn: lời nói sẽ được chuyển thành văn bản để bạn gửi đi. Trình duyệt của bạn trực tiếp lắng nghe nên không cần cài thêm gì cả.
- **Không thể bỏ lỡ ai đang cần bạn.** Khi một worker dừng lại để hỏi bạn điều gì đó, nó sẽ bật đèn báo đỏ trên bàn, hiện thông báo trên màn hình cho biết ai đang hỏi và hỏi gì, đồng thời phát chuông báo. Worker nào làm xong sẽ nhảy lên xuống và kêu ting. Nhấn **N** để đi thẳng tới worker đang chờ.
- **Dùng được cả trên điện thoại.** `/lite` là phiên bản 2D của văn phòng: hiển thị mọi worker và việc chúng đang chờ, terminal kèm các phím mà bàn phím điện thoại thiếu, cùng các bảng công việc. Văn phòng 3D sẽ tự động gợi ý chế độ này trên điện thoại hoặc máy tính cấu hình yếu.
- **GitHub ngay trên tường.** Các issue và pull request được treo trên bảng ghim. Giao một issue cho worker, xếp hàng đợi tác vụ, cấp cho worker git worktree riêng và mở PR chỉ với một phím (nếu worktree bị xóa ngoài văn phòng, worker sẽ chờ tại bàn cho đến khi bạn tạo lại). Một tác vụ có thể trải dài trên nhiều dự án: worker sẽ nhận một worktree cho mỗi dự án và tạo các PR có liên kết chéo với nhau.
- **Agent quản lý agent.** Mọi worker đều có thể liệt kê, thuê, nhắn tin và cho các worker khác nghỉ việc thông qua `agent-office` MCP server (Claude Code, Codex, OpenCode) hoặc lệnh `office-workers`. Hãy yêu cầu một worker "cho tất cả những ai đã merge PR về nhà" và nó sẽ làm ngay, xóa cả worktree lẫn branch trừ khi vẫn còn thay đổi chưa push. Worker tự mở pull request (`gh pr create`) sẽ hiển thị PR đó ngay tại bàn mình, còn nếu văn phòng bị sót thì có thể báo lại cho nó bằng lệnh (`office-workers pr`).
- **Làm việc cùng nhau.** Thoại, chat, chia sẻ màn hình trên TV ở phòng chờ và bảng trắng dùng chung.

- **Các bản đồ khác.** Biến cả tòa nhà thành một lâu đài: ngồi trên ngai vàng bằng kiếm sắt trong khi các worker xếp hàng trước mặt bạn khi làm xong, cử worker mới đi qua Hand of the King, và nhìn bộ râu của chúng dài ra, bạc dần theo thời gian cày cuốc. Cho một worker về nhà và Kingsguard sẽ chạy từ ngục tối lên, áp giải nó xuống cầu thang và tống vào xà lim, nơi nó đói lả, chết dần và rã thành bộ xương. Hoặc biến thành trạm vũ trụ trên quỹ đạo với Trái Đất xoay bên ngoài cửa sổ: bạn điều hành từ ghế thuyền trưởng trên cầu chỉ huy, và worker bị cho nghỉ việc sẽ bị dẫn tới buồng khóa khí rồi thổi bay ra ngoài không gian, trôi dạt ngang qua cửa sổ quan sát cùng những người đi trước. Hoặc tự tạo bản đồ của riêng bạn với cách tiễn worker riêng bằng JSON ([docs/maps.md](docs/maps.md)).

Còn rất nhiều thứ khác (quán bar trên sân thượng, chú chó văn phòng, khu máy chơi game, siêu xe trong gara để lái vòng quanh cung đường tuyệt đẹp qua trang trại, rừng thông, núi non và bãi biển): xem thêm tại [docs/features.md](docs/features.md).

## Yêu cầu

Trên máy chạy văn phòng:

- **Node.js 20+**
- Ít nhất một agent CLI đã đăng nhập dưới tài khoản người dùng chạy văn phòng: **Claude Code** (`claude`), **Codex** (`codex`), **OpenCode** (`opencode`), **Grok** (`grok`), **Muse** (`muse`), **DeepSeek Harness** (`dsh`), **Pi** (`pi`, 0.87.1+) hoặc **Cursor** CLI (`cursor-agent`). Khi dùng [tài khoản người dùng](#add-users), mỗi người có thể tự đăng nhập tài khoản Claude của riêng mình ngay từ trong văn phòng.
- **git**, và **GitHub CLI** (`gh auth login`) để clone repo và dùng bảng issue/PR

## Chạy cục bộ

Cài đặt bản phát hành mới nhất và khởi động văn phòng:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/install.sh | bash
```

Trên Windows, trong PowerShell:

```powershell
irm https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/install.ps1 | iex
```

Lệnh này sẽ đưa `agent-office` vào PATH của bạn, nên lần sau chỉ cần chạy `agent-office`. Chạy lại dòng cài đặt trên để cập nhật. Các tùy chọn của trình cài đặt (chỉ định phiên bản cụ thể, cài đặt không khởi chạy) được liệt kê ở đầu file [`install.sh`](install.sh) và [`install.ps1`](install.ps1).

Lần đầu tiên khởi chạy, nó sẽ hướng dẫn bạn thiết lập từng bước ngay trong terminal:

1. **Nơi clone các dự án của bạn.** Nó gợi ý một thư mục code bạn đã có (`~/Workspace`, `~/code`…), nếu không sẽ dùng `~/agent-office`. Mỗi dự án được đặt trong `<folder>/<owner>/<repo>`.
2. **GitHub.** Nếu GitHub CLI chưa đăng nhập, nó sẽ đề nghị chạy `gh auth login` giúp bạn.
3. **Dự án đầu tiên của bạn.** Chọn một repo của bạn theo số thứ tự, hoặc nhập `owner/name`, văn phòng sẽ clone repo đó làm tầng đầu tiên.

Nhấn Enter để bỏ qua một bước: thang máy trong văn phòng cũng sẽ hỏi dự án đầu tiên của bạn. Sau đó văn phòng mở ra trên trình duyệt, **đã đăng nhập sẵn**, bằng một đường dẫn chỉ dùng một lần. Terminal cũng in ra mật khẩu văn phòng để đăng nhập từ trình duyệt khác (mật khẩu được lưu trong `~/agent-office/.agent-office/config.json`).

Đi tới một bàn trống, nhấn **E** và thuê một worker.

Các tùy chọn phổ biến:

```bash
agent-office ~/code/my-project              # use a project you already have as the first floor
agent-office --password 'correct horse'     # choose the password
agent-office --port 4700
agent-office --agent pi                     # default agent: claude, codex, opencode, grok, muse, dsh, pi or cursor-agent
agent-office --no-open                      # print the sign-in link instead of opening a browser
agent-office setup                          # the first-start walkthrough again (office stopped)
```

Mọi tùy chọn đều có trong [docs/configuration.md](docs/configuration.md). Cách chọn model và provider cho từng worker nằm ở [docs/agents.md](docs/agents.md).

Để chạy từ bản clone thay thế:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
npm install          # also builds the client and server
npm install -g .     # puts `agent-office` on your PATH
agent-office
```

> Chỉ máy tính của bạn mới truy cập được văn phòng: nó lắng nghe trên `127.0.0.1`. `--host 0.0.0.0` cho phép mạng nội bộ truy cập, nhưng qua http thuần nên thoại và chia sẻ màn hình sẽ không hoạt động. Để chia sẻ văn phòng với cả nhóm, hãy đặt nó lên máy chủ: [AWS](#deploy-to-aws-ec2), [Azure](#deploy-to-azure), [Railway](#deploy-to-railway), [Fly.io](#deploy-to-flyio), [Dokploy](#deploy-to-dokploy), [Coolify](#deploy-to-coolify) hoặc [bất kỳ máy chủ Ubuntu hay Debian nào](#deploy-to-any-ubuntu-or-debian-server).

## Triển khai lên AWS (EC2)

Chỉ một script, chỉ dùng AWS CLI. Bạn cần **AWS CLI đã đăng nhập** (`aws configure` hoặc `aws sso login`), `ssh`, `curl` và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/aws.sh up --project your-org/your-repo --claude-token "$(claude setup-token)"
```

Trong khoảng hai phút, `up` sẽ:

1. Khởi tạo một instance Ubuntu 24.04 **t3.xlarge** (4 vCPU, 16 GiB) với ổ đĩa 50 GiB và một Elastic IP cố định.
2. Tạo một security group **chỉ mở SSH, chỉ cho IP của bạn**. Văn phòng lắng nghe trên `127.0.0.1:4600` trên máy chủ và không bao giờ lộ ra internet. Mọi người truy cập thông qua SSH tunnel, nên không cần quản lý chứng chỉ, còn thoại và chia sẻ màn hình vẫn hoạt động.
3. Chạy [`deploy/provision.sh`](deploy/provision.sh) trên đó: cài đặt Node 22, git, GitHub CLI, Claude Code và văn phòng dưới dạng systemd, giúp tự khởi động lại sau khi gặp sự cố hoặc reboot và các worker vẫn chạy xuyên suốt quá trình khởi động lại.
4. Mở một tunnel và trình duyệt của bạn tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

`--project` là tùy chọn: nó clone repo đó làm tầng đầu tiên. Bỏ qua nó nếu bạn muốn chọn dự án trong thang máy.

**Đăng nhập các agent.** `--claude-token` dùng gói đăng ký Claude của bạn; `--anthropic-api-key <key>` dùng API key thay thế. Bỏ trống cả hai và chạy `/login` trong terminal của worker đầu tiên. Codex và OpenCode không được script này cài sẵn: hãy chạy `deploy/aws.sh ssh` và tự cài đặt chúng.

**GitHub.** `gh auth token` cục bộ của bạn được sao chép lên máy chủ để văn phòng có thể clone các repo private, hiển thị bảng công việc và push PR. Ai trong văn phòng cũng dùng được token này, nên hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` để giới hạn quyền.

**Trên Tailscale, không cần tunnel.** Nếu đội của bạn dùng [Tailscale](https://tailscale.com), hãy thêm `--tailscale`:

```bash
deploy/aws.sh up --tailscale --project your-org/your-repo --claude-token "$(claude setup-token)"
```

Máy chủ sẽ tham gia vào tailnet của bạn, và Tailscale Serve đưa văn phòng lên `https://agent-office.<your-tailnet>.ts.net` với chứng chỉ thật. Bất kỳ ai trong tailnet chỉ cần mở đường dẫn đó: không cần giữ terminal chạy nền, không cần SSH key, không cần cấp phép IP, và thoại lẫn chia sẻ màn hình đều hoạt động. `up` sẽ mở trang Tailscale để thêm máy (hoặc truyền `--tailscale-auth-key tskey-auth-…`) và, trong lần đầu, mở trang bật HTTPS cho tailnet của bạn. SSH vẫn chỉ mở riêng cho IP của bạn để dùng với chính `deploy/aws.sh`. Xem thêm tại [docs/aws.md](docs/aws.md#tailscale).

Sử dụng hàng ngày:

```bash
deploy/aws.sh open                # tunnel + open the office (Ctrl-C closes the tunnel)
deploy/aws.sh status              # machine, address, is the office up, who's invited
deploy/aws.sh logs                # follow the office's logs
deploy/aws.sh ssh                 # a shell on the machine
deploy/aws.sh update              # install the latest agent-office and restart
deploy/aws.sh resize t3.2xlarge   # bigger or smaller machine, same address
deploy/aws.sh pause               # stop the machine; only the disk and IP are billed
deploy/aws.sh resume              # start it again and open it
deploy/aws.sh destroy             # delete everything it created (asks first)
```

Bạn cũng có thể nâng cấp ngay từ bên trong văn phòng: **☰ → ⬆️ Upgrade the office**. Các flag khác (`--region`, `--instance-type`, `--disk`, `--name` cho nhiều văn phòng) có trong `deploy/aws.sh help`, và chi tiết nằm ở [docs/aws.md](docs/aws.md).

**Dev server của worker ngay trên máy tính của bạn.** Văn phòng chạy trên máy chủ, nên `npm run dev` của worker cũng lắng nghe ở đó. Hãy chạy lệnh này trên máy tính của bạn và giữ nó chạy, mọi web server mà worker khởi chạy sẽ tự động mở trên cùng cổng ở máy bạn (`http://localhost:5173` chính là của worker), và tự đóng khi worker dừng nó:

```bash
agent-office tunnel                       # while `deploy/aws.sh open` (or a teammate's ssh command) is running
agent-office tunnel office@203.0.113.7    # or by itself: it opens the tunnel to the office too
```

Cách này hoạt động với mọi hình thức chạy văn phòng trên máy chủ và cần có lệnh `agent-office` trên máy tính của bạn: [docs/tunnel.md](docs/tunnel.md).

## Triển khai lên Azure

Tương tự trên một máy ảo Azure VM, chỉ dùng Azure CLI. Bạn cần **Azure CLI đã đăng nhập** (`az login`), `ssh`, `curl` và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/azure.sh up --project your-org/your-repo --claude-token "$(claude setup-token)"
```

`up` đặt mọi thứ vào một resource group riêng tên `agent-office`, và khởi tạo một máy ảo **Standard_D4as_v5** (4 vCPU và 16 GiB, tương đương t3.xlarge trên AWS với mức giá xấp xỉ) chạy Ubuntu 24.04, 64 GiB Premium SSD và một IP tĩnh. Tường lửa của nó **chỉ mở SSH, chỉ cho IP của bạn**. Sau đó nó chạy cùng script [`deploy/provision.sh`](deploy/provision.sh) và mở văn phòng qua SSH tunnel tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

Mọi lệnh từ script AWS đều hoạt động y hệt, chỉ thay bằng `deploy/azure.sh`: `open`, `status`, `logs`, `ssh`, `update`, `invite`, `allow`, `service`, `resize Standard_D8as_v5`, `pause` (giải phóng máy ảo nên chỉ tính phí ổ đĩa và IP), `resume` và `destroy` (xóa resource group). Có thêm lệnh `connect` cho phép máy tính thứ hai quản lý văn phòng. `--location` chọn region (mặc định: location mặc định của `az`, nếu không có thì là `eastus`), `--subscription` chọn subscription và `--size` chọn kích thước VM. Chi tiết xem tại [docs/azure.md](docs/azure.md).

## Triển khai lên Railway

Không cần tự trông coi máy chủ: chỉ một script, dùng Railway CLI. Bạn cần **Railway CLI 5 trở lên đã đăng nhập** (`railway login`), `ssh`, `curl`, Node.js và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/railway.sh up --claude-token "$(claude setup-token)"
```

Trong khoảng năm phút, `up` sẽ:

1. Tạo một dự án Railway với một service, build từ bản checkout này bằng [`deploy/container/Dockerfile`](deploy/container/Dockerfile): Node 22, git, GitHub CLI và sshd, còn Claude Code được cài đặt ở lần khởi động đầu tiên.
2. Gắn một **volume trên `/data`** cho mọi dữ liệu văn phòng lưu giữ: mật khẩu, tài khoản, các tầng và cài đặt, các dự án, phiên đăng nhập của Claude và GitHub, SSH key của đồng đội và SSH host key. Khởi động lại và triển khai lại chỉ thay thế container, không bao giờ mất volume.
3. Đặt **TCP proxy** của Railway phía trước cổng SSH của container, và không mở gì khác. Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container và không có URL công khai: mọi người đều truy cập qua SSH tunnel như trên AWS.
4. Mở một tunnel và trình duyệt của bạn tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

Các agent và GitHub đăng nhập giống như trên AWS: `--claude-token`, `--anthropic-api-key`, `--github-token` hoặc `--no-github-token`.

```bash
deploy/railway.sh open              # tunnel + open the office (Ctrl-C closes the tunnel)
deploy/railway.sh status            # deployment, SSH address, volume, is the office up, who's invited
deploy/railway.sh invite octocat    # let a teammate tunnel in with their GitHub SSH keys
deploy/railway.sh logs              # follow the office's logs (ssh: a shell in the container)
deploy/railway.sh update            # build this checkout again and redeploy it
deploy/railway.sh destroy           # delete the project and its volume (asks first)
```

Chi tiết và những gì được lưu trên volume có trong [docs/railway.md](docs/railway.md).

## Triển khai lên Fly.io

Cùng container đó trên một máy [Fly.io](https://fly.io), dùng flyctl. Bạn cần **flyctl đã đăng nhập** (`fly auth login`), `ssh`, `curl`, Node.js và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/fly.sh up --claude-token "$(claude setup-token)"
```

Trong vài phút, `up` sẽ:

1. Tạo một Fly app với một máy `shared-cpu-4x` RAM 8 GB tại region gần bạn nhất, build từ bản checkout này bằng cùng [`deploy/container/Dockerfile`](deploy/container/Dockerfile) như trên Railway.
2. Gắn một **volume trên `/data`** cho mọi dữ liệu văn phòng lưu giữ, nên khởi động lại, triển khai lại hay đổi kích thước máy đều không làm mất dữ liệu.
3. Cấp cho app một **địa chỉ IPv4 riêng** với SSH ở một cổng ngẫu nhiên, và không mở gì khác. Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong máy và không có URL công khai: mọi người đều truy cập qua SSH tunnel như trên AWS.
4. Mở một tunnel và trình duyệt của bạn tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

Các agent và GitHub đăng nhập giống như trên AWS: `--claude-token`, `--anthropic-api-key`, `--github-token` hoặc `--no-github-token`.

```bash
deploy/fly.sh open                    # tunnel + open the office (Ctrl-C closes the tunnel)
deploy/fly.sh status                  # machine, SSH address, volume, is the office up, who's invited
deploy/fly.sh invite octocat          # let a teammate tunnel in with their GitHub SSH keys
deploy/fly.sh logs                    # follow the office's logs (ssh: a shell in the machine)
deploy/fly.sh update                  # build this checkout again and redeploy it
deploy/fly.sh resize performance-2x   # another machine size, same address and volume
deploy/fly.sh pause                   # stop the machine (resume starts it again)
deploy/fly.sh destroy                 # delete the app and its volume (asks first)
```

`--region`, `--org`, `--vm-size`, `--memory`, `--disk` và `--name` (cho nhiều văn phòng) có trong `deploy/fly.sh help`. Chi tiết và những gì được lưu trên volume có trong [docs/fly.md](docs/fly.md).

## Triển khai lên Dokploy

Đã có sẵn máy chủ [Dokploy](https://dokploy.com)? Chỉ một script là đưa được văn phòng lên đó thông qua API của Dokploy. Bạn cần một **API key** (Dokploy: **Settings → Profile → API/CLI Keys**, tắt giới hạn tốc độ), `ssh`, `curl`, `git`, Node.js và một bản clone của repo này:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
export DOKPLOY_API_KEY=<your key>
deploy/dokploy.sh up --url https://dokploy.example.com --claude-token "$(claude setup-token)"
```

Trong khoảng năm phút, `up` sẽ:

1. Tạo một dự án Dokploy với một ứng dụng, và tải bản checkout này lên để Dokploy build bằng [`deploy/container/Dockerfile`](deploy/container/Dockerfile), cùng image như trên Railway.
2. Gắn một **Docker volume trên `/data`** cho mọi dữ liệu văn phòng lưu giữ. Triển khai lại hay khởi động lại chỉ thay thế container, không bao giờ mất volume.
3. Mở SSH của container trên **cổng 2222 của máy chủ** (`--ssh-port` để chọn cổng khác), và không mở gì khác: không tên miền, và văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container. Mọi người đều truy cập qua SSH tunnel như trên AWS. Tường lửa phía trước máy chủ phải cho phép cổng đó đi qua.
4. Mở một tunnel và trình duyệt của bạn tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

Các agent và GitHub đăng nhập giống như trên AWS: `--claude-token`, `--anthropic-api-key`, `--github-token` hoặc `--no-github-token`. `--server <name>` chạy văn phòng trên một trong các máy chủ từ xa của Dokploy.

```bash
deploy/dokploy.sh open              # tunnel + open the office (Ctrl-C closes the tunnel)
deploy/dokploy.sh status            # its page in Dokploy, last deployment, SSH address, who's invited
deploy/dokploy.sh invite octocat    # let a teammate tunnel in with their GitHub SSH keys
deploy/dokploy.sh logs              # follow the office's logs (ssh: a shell in the container)
deploy/dokploy.sh update            # upload this checkout again, build it and redeploy it
deploy/dokploy.sh destroy           # delete the application and its volume (asks first)
```

Chi tiết và những gì được lưu trên volume có trong [docs/dokploy.md](docs/dokploy.md).

## Triển khai lên Coolify

Đã có sẵn máy chủ [Coolify](https://coolify.io)? Chỉ một script là đưa được văn phòng lên đó thông qua API của Coolify. Bạn cần bật **API Access** (Coolify: **Settings → Configuration → Advanced**), một **API token** có quyền read, write và deploy (**Keys & Tokens → API tokens**), `ssh`, `curl`, `git`, Node.js và một bản clone của repo này. Coolify build từ git nên commit bạn triển khai phải được push lên một repository công khai: mặc định là nhánh upstream của bạn.

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
export COOLIFY_API_TOKEN=<your token>
deploy/coolify.sh up --url https://coolify.example.com --claude-token "$(claude setup-token)"
```

Trong khoảng năm phút, `up` sẽ:

1. Kiểm tra xem HEAD của bản checkout này đã nằm trên nhánh upstream chưa (hoặc trên `--repo` và `--branch`), và chỉ cho bạn cần push gì nếu chưa.
2. Tạo một dự án Coolify với một ứng dụng, và yêu cầu Coolify build commit đó bằng [`deploy/container/Dockerfile`](deploy/container/Dockerfile), cùng image như trên Railway.
3. Gắn một **Docker volume trên `/data`** cho mọi dữ liệu văn phòng lưu giữ. Triển khai lại hay khởi động lại chỉ thay thế container, không bao giờ mất volume.
4. Mở SSH của container trên **cổng 2222 của máy chủ** (`--ssh-port` để chọn cổng khác), và không mở gì khác: không tên miền, và văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container. Mọi người đều truy cập qua SSH tunnel như trên AWS. Tường lửa phía trước máy chủ phải cho phép cổng đó đi qua.
5. Mở một tunnel và trình duyệt của bạn tại http://localhost:4600. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.**

Các agent và GitHub đăng nhập giống như trên AWS: `--claude-token`, `--anthropic-api-key`, `--github-token` hoặc `--no-github-token`. `--server <name>` chọn một trong các máy chủ của Coolify khi có nhiều hơn một máy chủ.

```bash
deploy/coolify.sh open              # tunnel + open the office (Ctrl-C closes the tunnel)
deploy/coolify.sh status            # its page in Coolify, last deployment, SSH address, who's invited
deploy/coolify.sh invite octocat    # let a teammate tunnel in with their GitHub SSH keys
deploy/coolify.sh logs              # follow the office's logs (ssh: a shell in the container)
deploy/coolify.sh update            # build this checkout's HEAD (pushed) and redeploy it
deploy/coolify.sh destroy           # delete the application and its volume (asks first)
```

Chi tiết, những gì được lưu trên volume và cách xử lý sự cố có trong [docs/coolify.md](docs/coolify.md).

## Triển khai lên mọi máy chủ Ubuntu hoặc Debian

Dùng cloud khác hay máy tính của chính bạn? Chạy một dòng lệnh trên máy chủ đó với quyền root hoặc người dùng có sudo:

```bash
curl -fsSL https://raw.githubusercontent.com/AgentSystemLabs/agent-office/main/deploy/provision.sh | bash
```

Lệnh này cài đặt Node 22, git, GitHub CLI, Claude Code và văn phòng dưới dạng systemd service. Nếu chạy bằng quyền root, nó sẽ tạo người dùng `agentoffice` để chạy văn phòng, nên các worker không bao giờ chạy bằng root. Văn phòng chỉ lắng nghe trên `127.0.0.1:4600`, và script kết thúc bằng cách in ra lệnh SSH tunnel cùng đường dẫn chỉ hiển thị mật khẩu văn phòng một lần. Chạy lại chính dòng lệnh đó để cập nhật.

Để dùng HTTPS trên tên miền riêng, hãy trỏ bản ghi DNS về máy chủ và thêm `bash -s -- --domain office.example.com`: nó sẽ thiết lập Caddy và tự động lấy chứng chỉ. Còn nếu muốn đưa văn phòng vào mạng Tailscale thay thế, hãy thêm `bash -s -- --tailscale`. Chi tiết và cách tự thiết lập phía sau Caddy hoặc nginx nằm trong [docs/self-hosting.md](docs/self-hosting.md).

## Thêm người dùng

Mỗi người đều có tài khoản riêng, nên tên của họ sẽ hiển thị trên nhân vật, trong chat và trên mọi terminal họ gõ vào.

**1. Trên máy chủ, hãy cho phép họ truy cập trước.** Với văn phòng dùng [Tailscale](docs/aws.md#tailscale), mọi người trong tailnet của bạn đã có thể mở sẵn. Với người chưa ở trong tailnet, hãy chia sẻ máy đó cho họ từ trang Machines của Tailscale: mục **☰ → 👥 Invite teammates** có hướng dẫn cách làm. Rồi chuyển thẳng sang bước 2.

Nếu không, văn phòng chỉ truy cập được qua SSH tunnel, nên đồng đội cần đưa SSH key của họ lên máy chủ. Trong văn phòng, mở **☰ → 👥 Invite teammates** và nhập tên người dùng GitHub của họ. Trên AWS, Railway, Fly.io, Dokploy hoặc Coolify bạn cũng có thể thực hiện từ terminal:

```bash
deploy/aws.sh invite octocat        # installs the keys from github.com/octocat.keys
deploy/aws.sh allow 203.0.113.7     # their IP ("allow anywhere" opens SSH to every IP)
deploy/railway.sh invite octocat    # on Railway, SSH answers every IP already
deploy/fly.sh invite octocat        # and on Fly.io
deploy/dokploy.sh invite octocat    # and on Dokploy
deploy/coolify.sh invite octocat    # and on Coolify
```

Lệnh sẽ in ra câu lệnh để bạn gửi cho họ. Họ chỉ cần chạy giữ nguyên lệnh đó rồi mở http://localhost:4600:

```
ssh -L 4600:localhost:4600 office@<your-office-ip>
```

(Trên Railway và Fly.io địa chỉ sẽ đi kèm cổng riêng, như `ssh://office@zephyr.proxy.rlwy.net:17738`. Trên Dokploy và Coolify đó là cổng SSH của máy chủ dành cho văn phòng: `ssh://office@203.0.113.7:2222`.)

Key của họ đăng nhập dưới tài khoản `office` bị giới hạn quyền, chỉ có thể forward tới cổng của văn phòng: không mở được shell, không vào được cổng khác. Bạn đang chạy văn phòng trên máy cá nhân, hay trên tên miền riêng qua HTTPS? Hãy bỏ qua bước này.

Đồng đội đã cài lệnh `agent-office` trên máy có thể chạy `agent-office tunnel office@<your-office-ip>` thay cho dòng `ssh`: nó mở cùng một tunnel, đồng thời mọi web server mà worker khởi chạy cũng tự mở trên máy tính của họ ([docs/tunnel.md](docs/tunnel.md)).

**2. Tạo tài khoản cho họ.** Mở **☰ → 🔑 Accounts** và tạo một đường dẫn mời. Đặt tên (hoặc để họ tự chọn) và đặt vai trò là *Member* hoặc *Admin*. Đường dẫn có hiệu lực một lần trong 7 ngày, và họ sẽ tự đặt mật khẩu cho mình. Hãy tạo một tài khoản cho chính bạn nữa với quyền admin.

Cách tương tự cũng chạy được từ terminal trên máy chủ văn phòng, ngay cả khi văn phòng đang chạy:

```bash
agent-office accounts                      # accounts and open invites
agent-office accounts invite ada --admin   # prints a single-use /join#… link
agent-office accounts role ada member
agent-office accounts revoke ada           # signed out within seconds
```

Trên máy EC2, chạy lệnh thông qua `deploy/aws.sh ssh` (trên Azure dùng `deploy/azure.sh ssh`):

```bash
deploy/aws.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada --dir "$(cat /etc/agent-office/home)"'
deploy/railway.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada'   # on Railway
deploy/fly.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada'       # on Fly.io
deploy/dokploy.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada'   # on Dokploy
deploy/coolify.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada'   # on Coolify
```

**Tài khoản Claude và GitHub riêng.** Khi bật tài khoản người dùng, worker của ai sẽ chạy trên gói Claude của chính người đó, và văn phòng cũng thao tác trên GitHub dưới danh nghĩa họ: bình luận, merge, gắn nhãn, push và pull request đều hiện dưới tên họ. Lần đầu tiên ai đó vào văn phòng, mục **🔐 Your sign-ins** sẽ mở ra (cũng có trong menu **☰**). *Sign in with Claude* đưa họ tới trang đăng nhập Claude và nhận lại mã hiển thị. *Sign in with GitHub* hiển thị mã dùng một lần cho github.com/login/device. Họ cũng có thể dán token từ `claude setup-token` hoặc GitHub token vào thay thế. Một shell 🐚 mở tại bàn làm việc sẽ chạy dưới danh nghĩa của họ, nên gõ `claude auth login` và `gh auth login` ở đó cũng có tác dụng. Admin có thể chọn dùng tài khoản đăng nhập sẵn trên máy chủ văn phòng. Thông tin đăng nhập của mỗi tài khoản được lưu trong `.agent-office/homes/<account>/`, và thu hồi tài khoản sẽ xóa chúng đi. Các bảng công việc được đọc bằng `gh` của chính máy chủ, nên tài khoản đó cần có quyền đọc các repo. Nếu chỉ chạy cho một mình bạn và không dùng tài khoản người dùng thì những điều này không áp dụng.

**3. Tắt mật khẩu dùng chung.** Trước khi tắt, bất kỳ ai biết mật khẩu văn phòng đều có thể vào với quyền admin. Khi mọi người đã có tài khoản, hãy tắt nó trong **🔑 Accounts** (khi đang đăng nhập bằng tài khoản admin của bạn), hoặc chạy `agent-office accounts password off`.

**Xóa quyền truy cập của ai đó.** Thu hồi tài khoản của họ trong **🔑 Accounts** (hoặc `agent-office accounts revoke <name>`), và trên máy chủ hãy xóa thêm họ trong **👥 Invite teammates** (trên AWS dùng `deploy/aws.sh uninvite <name>`; trên Railway dùng `deploy/railway.sh uninvite <name>`; trên Fly.io dùng `deploy/fly.sh uninvite <name>`; trên Dokploy dùng `deploy/dokploy.sh uninvite <name>`; trên Coolify dùng `deploy/coolify.sh uninvite <name>`) để thu hồi SSH key và ngắt các tunnel đang mở (các đồng đội khác chỉ cần kết nối lại). Nếu mật khẩu dùng chung vẫn đang bật, hãy đổi nó bằng `deploy/aws.sh reset-password` (hoặc `deploy/railway.sh reset-password`, `deploy/fly.sh reset-password`, `deploy/dokploy.sh reset-password` hoặc `deploy/coolify.sh reset-password`).

## Điều khiển

| Phím | Hành động |
| --- | --- |
| W A S D | Đi bộ (giữ Shift để chạy) |
| Space | Nhảy |
| Kéo / cuộn chuột | Xoay / thu phóng camera |
| E | Tương tác: thuê worker, mở terminal, xem bảng công việc, ngồi xuống, đi thang máy |
| P | Giao tác vụ cho worker mới, hoặc cho worker tại bàn này |
| C | Xem thay đổi của worker: diff, commit, mở PR |
| N | Đi tới worker tiếp theo đang chờ bạn |
| X | Cho worker về nhà |
| L | Treo biển tên lên bàn làm việc ("Vận hành", "Dọn dẹp code") |
| T / Enter | Chat |
| V | Tham gia thoại; sau đó giữ V để nói |
| M | Tắt / bật mic khi thoại |
| Ctrl + Space | Đọc chính tả vào terminal hoặc ô prompt: giữ phím và nói (hoặc giữ **🎤**) |
| Tab | Menu ☰: mọi cửa sổ |
| Esc | Đóng mọi cửa sổ. Trong terminal, **Hide**, **✕** và Esc chỉ ẩn terminal; worker vẫn tiếp tục chạy |
| Ctrl + [ | Gửi Esc vào terminal để đóng menu như `/skills` của Claude hoặc ngắt Claude (hoặc **⎋ Esc** trên thanh tiêu đề) |

Danh sách đầy đủ có trong [docs/controls.md](docs/controls.md).

## Phát triển

```bash
npm install
npm run dev          # Vite with hot reload on :5173, the server on :4600 (password: dev)
npm run typecheck
npm test
```

Chỉnh sửa ở phía server sẽ khởi động lại server chứ không ảnh hưởng tới các worker. Sau khi sửa `ptyhost.ts`, hãy tăng `PTY_PROTOCOL` trong `ptys.ts` để lần chạy server tiếp theo thay thế PTY host cũ.

[docs/code-layout.md](docs/code-layout.md) giải thích nơi đặt mã nguồn và vị trí thêm từng phần của tính năng mới.

Các quy tắc dành cho coding agent làm việc trên repository này nằm trong [`AGENTS.md`](AGENTS.md), tệp mà Codex, OpenCode và hầu hết các agent CLI khác đều đọc. `CLAUDE.md` chỉ import tệp đó cho Claude Code, vì vậy các quy tắc mới cần được thêm vào `AGENTS.md`.

Mọi thay đổi của ứng dụng được đưa lên `main` đều được xuất bản thành bản phát hành GitHub nhờ [`.github/workflows/release.yml`](.github/workflows/release.yml), và `install.sh` sẽ cài đặt phiên bản mới nhất. Tăng phiên bản trong `package.json` để bắt đầu một bản minor mới.

## Xem thêm

- [Tính năng](docs/features.md): mọi thứ trong văn phòng, từng phòng một
- [Các agent](docs/agents.md): Claude Code, Codex và OpenCode, các model và mức effort, cùng các prompt của văn phòng
- [Cấu hình](docs/configuration.md): mọi tùy chọn dòng lệnh và nơi văn phòng lưu dữ liệu
- [Bản đồ](docs/maps.md): lâu đài, trạm vũ trụ và cách tự tạo bản đồ của riêng bạn
- [Server của worker trên máy tính của bạn](docs/tunnel.md): `agent-office tunnel`, tự động mở mọi web server của worker trên máy tính của bạn
- [Tham khảo AWS](docs/aws.md): Tailscale, service tunnel, nâng cấp và mọi thứ `deploy/aws.sh` thực hiện
- [Tham khảo Railway](docs/railway.md): những gì `deploy/railway.sh` thiết lập và dữ liệu volume lưu giữ
- [Tham khảo Fly.io](docs/fly.md): những gì `deploy/fly.sh` thiết lập, kích thước máy, tạm dừng và dữ liệu volume lưu giữ
- [Tham khảo Dokploy](docs/dokploy.md): những gì `deploy/dokploy.sh` thiết lập trên Dokploy của bạn và dữ liệu volume lưu giữ
- [Tham khảo Coolify](docs/coolify.md): những gì `deploy/coolify.sh` thiết lập trên Coolify của bạn, build các commit đã push và dữ liệu volume lưu giữ
- [Máy chủ của riêng bạn](docs/self-hosting.md): thiết lập bằng một dòng lệnh cho mọi máy chủ Ubuntu hoặc Debian, hoặc tự cấu hình phía sau Caddy hay nginx
- [Tham khảo Azure](docs/azure.md): chọn kích thước VM, tạm dừng và mọi thứ `deploy/azure.sh` thực hiện
- [Cách hoạt động](docs/how-it-works.md): kiến trúc hệ thống và các lưu ý bảo mật
- [Cấu trúc mã nguồn](docs/code-layout.md): nơi đặt mã nguồn, cách thêm tính năng hoặc agent provider, và giới hạn kích thước file

## Giấy phép

[MIT](LICENSE)
