# Tài liệu tham khảo Coolify

Câu chuyện đầy đủ đằng sau `deploy/coolify.sh`. Phiên bản ngắn gọn nằm trong [README](../README.md#deploy-to-coolify).

Bạn cần có một **máy chủ [Coolify](https://coolify.io) v4** đã bật API, một **API token** cho nó, cùng với `ssh`, `curl`, `git`, Node.js và một bản clone của repo này:

- **Bật API Access.** Trên Coolify tự lưu trữ (self-hosted), quản trị viên bật tính năng này trong **Settings → Configuration → Advanced → API Access**. Cho đến lúc đó mọi lệnh gọi đều nhận `403 API is disabled`.
- **Một token có quyền đọc, ghi và triển khai.** Tạo nó trong **Keys & Tokens → API tokens**, thuộc team mà văn phòng sẽ thuộc về, với tư cách admin hoặc owner của team đó: Coolify chỉ cấp quyền đọc cho token của member.
- **Một cổng trống trên máy chủ** cho SSH của văn phòng: 2222 trừ khi bạn chọn cổng khác với `--ssh-port`.
- **HEAD đã được push lên một repository công khai.** Coolify build từ git, không bao giờ từ các tệp cục bộ của bạn (xem bên dưới).

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
export COOLIFY_API_TOKEN=<your token>
deploy/coolify.sh up --url https://coolify.example.com --claude-token "$(claude setup-token)"
```

Nếu bỏ qua `COOLIFY_API_TOKEN`, `up` sẽ hỏi token thay thế. Sau đó:

```bash
deploy/coolify.sh open      # tunnel to the office and open it in your browser
deploy/coolify.sh update    # build this checkout's HEAD (pushed) and redeploy it
deploy/coolify.sh destroy   # delete the office, its volume and everything on it (asks first)
```

Trên Windows, chạy nó từ Git Bash hoặc WSL, giống như các script triển khai khác.

**Coolify build các commit đã push, từ các repository công khai.** Coolify không thể nhận bản tải lên trực tiếp: nó clone một repository mà không đăng nhập, và checkout một commit. Vì vậy `up` và `update` ghim văn phòng vào HEAD của bản checkout này, trong repository mà nhánh của bạn push tới (upstream của nó), hoặc trong `--repo` (một URL, hoặc tên một remote) và `--branch`. Trước khi đụng tới Coolify, chúng hỏi repository đó về nhánh theo đúng cách Coolify sẽ làm, không dùng thông tin xác thực, và dừng lại kèm lệnh `git push` cần chạy khi repository không công khai, nhánh không có ở đó, hoặc HEAD không nằm trên nhánh đó. Các thay đổi chưa commit của bạn không nằm trong bản build; script sẽ thông báo rõ điều đó. Một remote dạng `git@github.com:` sẽ được clone qua `https://`. Để triển khai các thay đổi của riêng bạn, hãy push chúng lên một fork công khai và truyền `--repo https://github.com/<you>/agent-office --branch <branch>` (mỗi lần chạy, hoặc đặt nó làm upstream cho nhánh của bạn).

Những gì `up` thực hiện, trong khoảng năm phút ở lần đầu tiên:

1. Tạo một cặp khóa SSH. Nó được lưu tại `~/.config/agent-office/coolify/<name>/`, cùng với địa chỉ Coolify và API token của bạn (chỉ bạn có quyền đọc), nên các lệnh sau không cần nhập lại cả hai. Token được lưu dưới dạng header mà curl đọc từ tệp, nên nó không bao giờ xuất hiện trong `ps`.
2. Tạo một dự án Coolify đặt tên theo văn phòng, với một ứng dụng, `office`, trong môi trường `production` của nó: một repository công khai được build bằng build pack Dockerfile. Nó chạy trên máy chủ của chính Coolify, hoặc với `--server <name>` trên một máy chủ khác của Coolify (khi Coolify có nhiều hơn một máy chủ, bạn phải chọn).
3. Thêm một **bộ nhớ bền vững tại `/data`**: một Docker volume được Coolify đặt tên theo ứng dụng, dạng như `x1y2z3…-data`. Mọi thứ văn phòng lưu giữ đều nằm trên đó (xem bên dưới).
4. Mở công khai SSH của container trên **cổng 2222 của máy chủ** (ánh xạ cổng `2222:22`; chọn cổng khác với `--ssh-port`). Đó là lối vào duy nhất: ứng dụng không có tên miền (`up` tắt tên miền do Coolify tạo, và gỡ bỏ mọi tên miền được thêm sau đó), nên proxy của Coolify không bao giờ định tuyến tới nó, và bản thân văn phòng không bao giờ nằm trên internet.
5. Đặt các biến môi trường riêng của văn phòng ở chế độ **chỉ runtime**, không bao giờ là biến build, thứ mà Coolify truyền vào quá trình build dưới dạng tham số. Nó cũng thêm `PORT` và `HOST` với cả runtime và build time đều tắt: chúng không dẫn tới đâu, nhưng giúp ngăn Coolify cấp cho container `PORT=22` và `HOST=0.0.0.0` của riêng nó, điều mà dev server của các worker sẽ nhận nhầm.
6. Ghim ứng dụng vào commit của HEAD và để Coolify triển khai nó: Coolify clone repository, build [`deploy/container/Dockerfile`](../deploy/container/Dockerfile) (Node 22, git, GitHub CLI, các công cụ build và sshd) và khởi động container. Health check của nó chạy `curl -fs http://127.0.0.1:4600/api/health` bên trong container, nhờ đó Coolify hiển thị văn phòng đã lên hay chưa. **Claude Code** được cài đặt vào volume trong lần đầu văn phòng khởi động, vì vậy nó tiếp tục tự cập nhật.
7. Đăng nhập GitHub CLI bằng `gh auth token` cục bộ của bạn (được lưu trên volume), và cung cấp tên cùng email của bạn cho git.
8. Mở một đường hầm SSH và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên hiển thị mật khẩu văn phòng một lần. Hãy ghi lại.** Sau đó văn phòng chỉ lưu lại mã băm của mật khẩu đó.

Chạy lại `up` bất cứ lúc nào: nó tái sử dụng dự án, ứng dụng và volume, và đặt lại các thiết lập của ứng dụng về như trên.

Văn phòng lắng nghe trên `127.0.0.1:4600` bên trong container của nó, và mọi người truy cập thông qua đường hầm. `localhost` được tính là một origin bảo mật, nên tính năng thoại và chia sẻ màn hình hoạt động mà không cần quản lý chứng chỉ. Khóa của bạn đăng nhập dưới tên `agentoffice`, người dùng chạy văn phòng (`deploy/coolify.sh ssh` mở shell của người dùng đó). Văn phòng khởi đầu không có tầng nào: hãy đi thang máy và chọn một trong các repository mà GitHub token của bạn có thể thấy.

**Địa chỉ SSH.** Bạn và đồng đội SSH vào IP của máy chủ theo cách Coolify nhận diện nó. Coolify nhận diện máy chủ của chính nó là `host.docker.internal`, nên đối với máy chủ đó script sử dụng địa chỉ Coolify của bạn từ `--url` để thay thế. Nếu đó không phải là địa chỉ cần dùng (Coolify đứng sau Cloudflare, dùng tên DNS, hoặc máy chủ nằm sau NAT), hãy truyền `--ssh-host <host>` cho `up`. Docker mở các cổng đã công khai vượt qua `ufw`, nhưng tường lửa phía trước máy chủ (của Hetzner, AWS security group, hoặc DigitalOcean) phải cho phép TCP trên cổng SSH. Đừng chọn cổng mà dịch vụ khác đang giữ: 22 là SSH riêng của máy chủ, 80, 443 và 8080 là proxy của Coolify, và trên chính máy chủ Coolify thì 8000, 6001 và 6002 là của bản thân Coolify.

**Những gì được giữ lại sau khi khởi động lại.** Coolify thay thế container trong mỗi lần khởi động lại và triển khai; volume vẫn giữ nguyên. Trên đó gồm:

| Trên volume | Nội dung lưu giữ |
| --- | --- |
| `/data/home/agent-office` | Dữ liệu riêng của văn phòng: mã băm mật khẩu, tài khoản và lời mời, các tầng, trò chuyện, thiết lập, điểm arcade, thông tin đăng nhập Claude và GitHub riêng của từng tài khoản |
| `/data/home/workspace` | Các dự án, được clone dưới dạng `<owner>/<repo>`, cùng các worktree của các worker |
| `/data/home/.local`, `.claude`, `.claude.json` | Bản thân Claude Code, thông tin đăng nhập của nó và các phiên mà worker tiếp tục |
| `/data/home/.config/gh`, `.gitconfig` | Thông tin đăng nhập của GitHub CLI cùng tên và email của git |
| `/data/ssh` | Khóa máy chủ SSH, để ssh vẫn tin cậy văn phòng sau khi triển khai lại |
| `/data/team` | Khóa SSH của đồng đội, từ **👥 Invite teammates** |

`/data/home` là thư mục home của `agentoffice`, nên bất kỳ thứ gì khác mà worker lưu trong `~` cũng nằm trên volume. Phần còn lại của container (mã nguồn của văn phòng trong `/opt/agent-office`, bất kỳ thứ gì được cài đặt trên toàn hệ thống) đều lấy mới từ image mỗi lần. Việc khởi động lại hoặc triển khai sẽ dừng các worker đang chạy; chúng sẽ quay lại bàn làm việc khi văn phòng khởi động lại. Vì một cổng của máy chủ được mở công khai, Coolify dừng container cũ trước khi khởi động container mới (nó bỏ qua cập nhật cuốn chiếu - rolling update), nên không bao giờ có hai văn phòng dùng chung một volume.

**Mời nhóm của bạn.** Đồng đội không cần tài khoản Coolify hay repo này, chỉ cần `ssh`. Trong văn phòng, nhấp vào **👥 Invite teammates** trong menu **☰** và nhập tên người dùng GitHub của họ, hoặc chạy `deploy/coolify.sh invite octocat`. Dù bằng cách nào họ cũng nhận được một lệnh, dạng như:

```
ssh -L 4600:localhost:4600 ssh://office@203.0.113.7:2222
```

Họ giữ lệnh đó chạy, mở http://localhost:4600 và đăng nhập. Khóa của họ đăng nhập dưới tài khoản người dùng `office`, tài khoản này **chỉ** có thể chuyển tiếp tới cổng của văn phòng: không shell, không cổng nào khác, không `-R`. Cổng SSH chấp nhận kết nối từ mọi IP, nhưng sshd chỉ chấp nhận khóa của bạn và các khóa được mời, và không bao giờ chấp nhận mật khẩu. Các đường hầm **🌐 Services** tới máy chủ web của worker cũng hoạt động tương tự (`deploy/coolify.sh service 5173` cho bạn).

```bash
deploy/coolify.sh open                 # tunnel + open the office in your browser
deploy/coolify.sh service 5173         # open a worker's web server from the 🌐 Services board
deploy/coolify.sh invite <gh-user>     # let a teammate tunnel in (or: invite <name> <key.pub>)
deploy/coolify.sh uninvite <name>      # remove their keys and drop open tunnels
deploy/coolify.sh team                 # who's invited
deploy/coolify.sh status               # its page in Coolify, last deployment, SSH address, office up?, team
deploy/coolify.sh update               # build this checkout's HEAD (pushed) and redeploy it
deploy/coolify.sh restart              # a new container from the same image, without rebuilding
deploy/coolify.sh reset-password       # new password, shown once; signs everyone out
deploy/coolify.sh ssh | logs           # a shell in the container / follow the office's logs
```

**Cập nhật.** Pull phiên bản agent-office mới nhất vào bản clone của bạn (hoặc commit các thay đổi của riêng bạn), push, và chạy `deploy/coolify.sh update`. Lệnh này ghim ứng dụng vào HEAD mới, và Coolify build nó (hoặc, khi đã có sẵn image của commit đó, chỉ khởi động lại nó). **⬆️ Upgrade the office** trong menu **☰** dành cho các máy chủ được thiết lập bằng `deploy/provision.sh`: mã nguồn của container lấy từ image của nó. Tự động triển khai khi push đã được tắt, vì script ghim commit cụ thể. Các nút **Redeploy** và **Restart** của riêng Coolify cũng hoạt động cho commit đã được ghim đó.

**Đăng nhập Claude.** Truyền `--claude-token "$(claude setup-token)"` (gói đăng ký Claude của bạn) hoặc `--anthropic-api-key <key>`; một trong hai sẽ trở thành biến môi trường runtime của ứng dụng. Hoặc không truyền cái nào, và chạy `/login` trong terminal của worker đầu tiên: thông tin đăng nhập đó được lưu trên volume.

**GitHub.** Theo mặc định, `gh auth token` cục bộ của bạn sẽ đăng nhập GitHub CLI trong văn phòng: nó đi qua SSH, không bao giờ đi vào biến môi trường. Bất kỳ ai có thể sử dụng văn phòng đều có thể dùng token đó, vì vậy hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` nếu quyền đó quá rộng. Codex và OpenCode không có sẵn trong image: hãy thêm chúng vào `deploy/container/Dockerfile` nếu bạn sử dụng.

**Các thiết lập khác.** Văn phòng đọc cùng các biến môi trường như ở bất kỳ đâu khác ([cấu hình](configuration.md)). Thêm chúng trên tab **Environment Variables** của ứng dụng trong Coolify, như `AGENT_OFFICE_CITY=Portland, Oregon`, tắt **Build Variable** đối với mọi thứ bí mật, rồi chạy `deploy/coolify.sh restart`. `up` chỉ đặt các biến của riêng nó ở đó và giữ nguyên phần còn lại.

**Nhiều văn phòng.** `--name <name>` (từ 3 ký tự trở lên) cấp cho mỗi văn phòng một dự án, ứng dụng, volume và thư mục trạng thái riêng; cũng hãy cấp cho mỗi cái một `--ssh-port` riêng.

**Khắc phục sự cố.**

- **`403`: API đã bị tắt.** Quản trị viên bật API Access trong **Settings → Configuration → Advanced**. Nếu Coolify báo chỉ cho phép một số địa chỉ IP nhất định truy cập, hãy thêm IP của bạn vào đó nữa.
- **`403`: Missing required permissions** (hoặc các quyền vượt quá vai trò của bạn). Token cần quyền đọc, ghi và triển khai, từ một admin hoặc owner của team. Hãy tạo một token mới và chạy lại lệnh với `COOLIFY_API_TOKEN=<token>`: token được truyền theo cách đó sẽ thay thế token đã lưu trước đó.
- **`401`: Coolify từ chối API token.** Token đã bị thu hồi, hoặc thuộc về một Coolify khác. Script sẽ quên nó đi, nên lần chạy tiếp theo sẽ hỏi lại (hoặc nhận `COOLIFY_API_TOKEN`).
- **HEAD không nằm trên nhánh, hoặc không thể đọc repository mà không đăng nhập.** Hãy push HEAD (thông báo sẽ nêu chính xác lệnh `git push`), hoặc truyền `--repo` và `--branch` cho một repository công khai có chứa nó.
- **Coolify có nhiều hơn một máy chủ.** Chọn một máy chủ bằng `--server <name>` (`deploy/coolify.sh status` hiển thị văn phòng đang nằm trên máy chủ nào).
- **Build thất bại.** Script in ra một liên kết dẫn tới nhật ký triển khai trong Coolify. (Bản thân nó không thể tự đọc nhật ký build: việc đó đòi hỏi một token có quyền đọc dữ liệu nhạy cảm, thứ mà script không cần cho mục đích khác.)
- **Văn phòng không khởi động được.** Chạy `deploy/coolify.sh logs`. Nếu nó đang chạy, hãy kiểm tra xem cổng SSH có trống trên máy chủ và được mở trong mọi tường lửa phía trước hay không, và rằng `--ssh-host` là địa chỉ của máy chủ.

**Chi phí.** Văn phòng chạy trên máy chủ Coolify của bạn, bên cạnh những dịch vụ khác đang có ở đó. Hãy chừa tài nguyên cho các worker: 4 vCPU và 8 đến 16 GB bộ nhớ là thoải mái. `deploy/coolify.sh destroy` xóa ứng dụng cùng với volume của nó, và đợi cho đến khi Coolify xóa xong; sau đó Coolify dừng và gỡ bỏ container, volume và các tệp của ứng dụng trên máy chủ ở chế độ nền, rồi dọn dẹp các image chưa dùng. Cuối cùng nó xóa dự án, nếu không còn gì khác trong đó.
