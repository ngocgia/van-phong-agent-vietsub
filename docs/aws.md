# Tài liệu tham khảo AWS

Toàn bộ chi tiết đằng sau `deploy/aws.sh`. Phiên bản rút gọn nằm trong [README](../README.md#deploy-to-aws-ec2).

Nếu bạn đã đăng nhập AWS CLI, chỉ cần một lệnh là có ngay văn phòng riêng trên EC2. Không cần Terraform:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/aws.sh up
```

Sau đó, toàn bộ vòng đời chỉ gồm bốn lệnh nữa:

```bash
deploy/aws.sh open      # tunnel to the office and open it in your browser
deploy/aws.sh pause     # stop the machine to save money (asks first); only the disk and IP are billed
deploy/aws.sh resume    # start it again: same address, same files, then open it
deploy/aws.sh destroy   # delete the machine, disk, IP, security group and key pair (asks first)
```

Đang dùng Tailscale? `up --tailscale` đưa văn phòng lên tailnet của bạn thay vì đi qua đường hầm SSH: xem [Tailscale](#tailscale).

Những gì `up` thực hiện, trong khoảng 2 phút:

1. Tạo một cặp SSH key (lưu trong `~/.config/agent-office/aws/<name>/`).
2. Tạo một security group **chỉ mở SSH (cổng 22), và chỉ cho IP hiện tại của bạn**. Bản thân văn phòng không bao giờ lộ ra internet.
3. Cấp cho máy một địa chỉ Elastic IP cố định và khởi chạy một instance Ubuntu 24.04 **t3.xlarge** (4 vCPU, 16 GiB) với ổ đĩa 50 GiB.
4. Chạy cùng script [`deploy/provision.sh`](../deploy/provision.sh) như trên [bất kỳ máy chủ nào](self-hosting.md): cài đặt Node 22, git, GitHub CLI và **Claude Code**, clone phiên bản agent-office mới nhất từ GitHub và chạy `npm i`. Văn phòng lưu dữ liệu trong `~/agent-office` trên máy và clone các dự án vào `~/workspace/<owner>/<repo>`.
5. Chạy văn phòng dưới systemd với `Restart=always` để tự khởi động lại sau sự cố hoặc khi reboot, và `KillMode=process` để việc khởi động lại vẫn giữ các worker tiếp tục chạy. Văn phòng lắng nghe trên `127.0.0.1:4600` trên máy, nên cách duy nhất để truy cập là qua đường hầm SSH.
6. Mở đường hầm SSH và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên hiển thị mật khẩu văn phòng đúng một lần. Hãy ghi lại.** Sau đó máy chủ chỉ lưu mã băm (hash), nên không ai có thể hiển thị lại mật khẩu đó nữa.
7. Văn phòng mở ra ở thang máy khi chưa có tầng nào. Nó liệt kê mọi repository mà GitHub token của bạn có thể thấy: chọn một cái và nó sẽ trở thành tầng đầu tiên.

Mọi thứ đều đi qua SSH nên không có cảnh báo chứng chỉ, và `localhost` được tính là nguồn an toàn (secure origin): thoại và chia sẻ màn hình hoạt động ngay. Giữ terminal mở trong khi bạn dùng văn phòng; Ctrl-C sẽ đóng đường hầm. Lần sau, hãy chạy `deploy/aws.sh open`. Nếu cổng 4600 trên máy bạn đang bị chiếm, lệnh sẽ tự chọn cổng trống tiếp theo.

**Mời đội ngũ của bạn.** Đồng đội không cần quyền truy cập AWS hay repo này, chỉ cần `ssh`. Trong văn phòng, nhấn **👥 Invite teammates** trong menu **☰** và nhập tên người dùng GitHub của họ. Thao tác này sẽ cài đặt các SSH key từ `github.com/<username>.keys`. Sau đó bảng điều khiển sẽ đưa cho bạn một lệnh để gửi họ, cho macOS, Linux hoặc Windows. Lệnh đó mở đường hầm và ngay khi kết nối xong sẽ mở văn phòng trong trình duyệt của họ:

```
ssh -o ExitOnForwardFailure=yes -o PermitLocalCommand=yes -o LocalCommand="open http://localhost:4600" -L 4600:localhost:4600 office@<your-office-ip>
```

**Copy invite message** sao chép câu lệnh kèm dấu vân tay (fingerprint) của máy chủ để đối chiếu trong lần kết nối đầu tiên. Bảng này cũng liệt kê những người đã được mời và cho phép gỡ họ ra. Bạn cũng có thể làm tương tự từ terminal:

```bash
deploy/aws.sh invite octocat        # uses the SSH keys on github.com/octocat
deploy/aws.sh allow 203.0.113.7     # their IP (SSH answers only allowed IPs)
```

Họ để lệnh đó chạy và đăng nhập bằng mật khẩu văn phòng. Key của họ đăng nhập dưới một người dùng `office` riêng biệt **chỉ** có thể forward tới cổng của văn phòng. Nó không có shell, không mở được cổng khác, không dùng được `-R` và không hỗ trợ agent forwarding. Vì vậy ngay cả khi key của đồng đội bị lộ, kẻ xấu vẫn không thể vượt qua mật khẩu văn phòng.

**Xem lại những gì worker xây dựng.** Mọi máy chủ web mà worker chạy đều được liệt kê trên bảng **🌐 Services**. Nhấn vào một dòng sẽ sao chép một lệnh như thế này:

```
ssh -N -o ExitOnForwardFailure=yes -o PermitLocalCommand=yes -o LocalCommand="open http://localhost:5173" -L 5173:localhost:4600 office@<your-office-ip>
```

Lệnh này mở http://localhost:5173 trên máy tính của họ. Đường hầm kết thúc tại chính cổng của văn phòng, và văn phòng chuyển tiếp nó tới máy chủ của worker trên cổng 5173. Nhờ đó vẫn dùng được các key đã mời, không phải mở thêm gì mới trên máy chủ, và mọi trang vẫn yêu cầu mật khẩu văn phòng (những ai đã đăng nhập văn phòng rồi thì không phải nhập lại). Giữ mở một terminal cho mỗi dịch vụ trong khi bạn xem. Bạn tự thiết lập văn phòng? Hãy chạy `deploy/aws.sh service 5173` thay thế.

**Hoặc tự động mở tất cả.** Chạy `agent-office tunnel` trên máy tính của bạn sẽ tự mở mọi máy chủ của worker ngay khi nó khởi chạy, trên đúng cổng đó, và tự đóng khi worker dừng máy chủ: không cần chạy lệnh riêng cho từng máy chủ.

```bash
agent-office tunnel office@<your-office-ip>   # the tunnel to the office too, and its servers as they come and go
agent-office tunnel                           # or, while deploy/aws.sh open is running, just the servers
```

Nó đi qua chính cổng của văn phòng giống các lệnh trên, nên các key đã mời là đủ. Máy tính đó cần có lệnh `agent-office`: xem [Máy chủ của worker trên chính máy tính của bạn](tunnel.md).

Nếu việc liên tục cập nhật IP của đồng đội gây phiền toái, `deploy/aws.sh allow anywhere` sẽ mở SSH cho mọi địa chỉ IP. Đây là một đánh đổi hợp lý: SSH chỉ chấp nhận key của bạn và các key đã được mời, còn văn phòng vẫn nằm sau đường hầm.

```bash
deploy/aws.sh open                 # tunnel + open the office in your browser
deploy/aws.sh service 5173         # open a worker's web server from the 🌐 Services board
agent-office tunnel                # or every worker's server, by itself, while `open` is running (docs/tunnel.md)
deploy/aws.sh invite <gh-user>     # let a teammate tunnel in (or: invite <name> <key.pub>)
deploy/aws.sh uninvite <name>      # remove their keys and drop open tunnels
deploy/aws.sh team                 # who's invited
deploy/aws.sh allow 203.0.113.7    # let an IP reach SSH (CIDR ok; "me", "anywhere")
deploy/aws.sh revoke 203.0.113.7   # …and take it back
deploy/aws.sh status               # instance, address, office up?, team, allowed IPs
deploy/aws.sh resize t3.2xlarge    # bigger or smaller machine; same address, ~1-2 min of downtime
deploy/aws.sh update               # install the latest agent-office and restart
deploy/aws.sh reset-password       # new password, shown once; signs everyone out
deploy/aws.sh ssh | logs           # get on the box / follow the office logs
```

**Nâng cấp ngay từ văn phòng.** Mục **⬆️ Upgrade the office** trong menu **☰** kiểm tra GitHub để tìm các commit mới trên nhánh mà văn phòng được cài đặt từ đó. Khi có bản mới, một nút **⬆️ Update** màu cam xuất hiện trên thanh trên cùng và liệt kê các commit đó. **Upgrade now** sẽ build phiên bản mới song song bên cạnh phiên bản đang chạy. Trong lúc đó văn phòng vẫn hoạt động bình thường và mọi người thấy một banner thông báo. Nếu build thất bại thì không có gì thay đổi. Khi build thành công, văn phòng sẽ chuyển sang bản mới và khởi động lại, và mọi người thấy hộp thoại *"🛠️ Upgrading the office"*. Vài giây sau trang của họ tự tải lại với phiên bản mới. Các worker vẫn tiếp tục làm việc xuyên suốt quá trình này: terminal của chúng chạy trong tiến trình riêng, và phiên bản mới sẽ tự kết nối lại. (Văn phòng được thiết lập trước tính năng này sẽ giữ chúng tiếp tục chạy từ lần nâng cấp kế tiếp trở đi; lần nâng cấp đầu tiên sẽ khôi phục chúng bằng *continue*.)

Văn phòng được tạo trước khi có đường hầm SSH phục vụ HTTPS trên cổng 443 với chứng chỉ tự ký. Hãy chạy `deploy/aws.sh up` một lần để chuyển đổi: cổng 443 sẽ đóng lại và văn phòng chuyển vào sau đường hầm. Các văn phòng được tạo trước khi có **👥 Invite teammates** và **⬆️ Upgrade the office** cũng cần chạy `deploy/aws.sh up` một lần để các mục đó xuất hiện trong menu **☰**. Chỉ chạy `update` là chưa đủ, vì `up` cài đặt trình hỗ trợ key và bật tự nâng cấp trong systemd unit.

Các tùy chọn hữu ích cho `up`:

- `--project owner/repo` đồng thời clone repo đó làm tầng đầu tiên của văn phòng. Nếu không có tùy chọn này, bạn chọn dự án trong thang máy. (Trước đây, văn phòng được khởi chạy trong GitHub origin của thư mục bạn chạy `up`, thường là chính agent-office. Văn phòng thiết lập theo cách đó vẫn giữ dữ liệu trong bản checkout đó sau khi chạy `up`, và bạn có thể bỏ agent-office khỏi tòa nhà ngay trong thang máy.)
- `--instance-type`, `--disk` và `--region` thiết lập cấu hình máy, dung lượng ổ đĩa và khu vực (region).
- `--allow <ip>` cho phép thêm các IP truy cập SSH ngay từ đầu.
- `--name <name>` chạy nhiều văn phòng song song với nhau.

**Đăng nhập Claude.** Các worker chạy Claude Code trên máy, nên cần đăng nhập tại đó. Bạn có thể làm theo một trong hai cách:

- Truyền `--claude-token "$(claude setup-token)"` để dùng gói đăng ký Claude của bạn, hoặc `--anthropic-api-key <key>`.
- Không làm gì cả, và worker đầu tiên sẽ báo *"Claude isn't signed in — type /login"*. Mở terminal của nó và chạy `/login`.

Đó là phiên đăng nhập chung của văn phòng, được các worker sử dụng khi bạn vào bằng mật khẩu văn phòng. Khi đồng đội đã có [tài khoản](../README.md#add-users), mỗi người sẽ đăng nhập Claude của riêng mình trong **☰ → 🔐 Your sign-ins**, và worker của họ sẽ chạy bằng gói dịch vụ của chính họ. Quản trị viên có thể chọn dùng phiên đăng nhập chung của văn phòng ngay tại đó.

**GitHub.** Mặc định, `gh auth token` cục bộ của bạn được dùng để đăng nhập GitHub CLI trên máy. Văn phòng dùng token này để liệt kê và clone các repo của bạn cũng như đọc bảng issue và PR, nên nó cần quyền truy cập vào chúng. Khi đăng nhập bằng mật khẩu văn phòng, việc bình luận, merge, push và mở PR cũng dùng token này. Những người có tài khoản sẽ thực hiện các thao tác đó dưới danh nghĩa của chính họ, bằng tài khoản GitHub mà họ đăng nhập trong **🔐 Your sign-ins**. Mọi worker đều chạy dưới cùng một người dùng trên máy, nên bất kỳ ai sử dụng được văn phòng đều có thể lấy token đó: hãy truyền `--github-token <fine-grained token>` hoặc `--no-github-token` nếu bạn thấy quyền như vậy là quá rộng.

## Tailscale

Nếu đội ngũ của bạn dùng [Tailscale](https://tailscale.com), văn phòng có thể chạy trên tailnet của bạn thay vì đi qua đường hầm SSH:

```bash
deploy/aws.sh up --tailscale
```

Ngoài mọi bước ở trên, `up` sẽ thực hiện thêm:

1. Cài đặt Tailscale trên máy và thêm máy vào tailnet của bạn với tên `agent-office` (`agent-office-<name>` khi dùng `--name`). Nếu không có key, lệnh sẽ mở trang của Tailscale để thêm máy và chờ tối đa 15 phút. Để bỏ qua bước đó, hãy tạo auth key trên trang [Keys](https://login.tailscale.com/admin/settings/keys) trong bảng điều khiển quản trị của Tailscale rồi truyền `--tailscale-auth-key tskey-auth-…` (hoặc đặt biến `TS_AUTHKEY`). Key được gửi lên máy qua một tệp và bị xóa ngay sau khi sử dụng, nên không bao giờ lộ ra trong `ps`.
2. Phục vụ văn phòng tại `https://agent-office.<your-tailnet>.ts.net` bằng [Tailscale Serve](https://tailscale.com/kb/1312/serve). Serve yêu cầu bật MagicDNS và HTTPS Certificates cho tailnet. Lần đầu tiên, `up` sẽ mở trang để bật chúng rồi tiếp tục. Tailscale lấy chứng chỉ từ Let's Encrypt nên trình duyệt sẽ tin cậy, và thoại cùng chia sẻ màn hình hoạt động bình thường. Việc bật HTTPS sẽ công khai tên máy của bạn trên nhật ký certificate transparency công cộng, nên đừng đặt tên máy mà bạn không muốn người khác thấy.
3. Khởi chạy văn phòng với `--trust-proxy`, giống như khi chạy sau Caddy. Serve cho biết mỗi người truy cập đến qua https và từ địa chỉ tailnet nào, nên cookie được gắn cờ `Secure` và giới hạn đăng nhập được tính riêng cho từng người.

Không có cổng mới nào được mở trong security group: Tailscale chỉ tạo kết nối đi ra, và tự chuyển sang máy chủ chuyển tiếp (relay) khi không kết nối trực tiếp được. SSH vẫn mở cho IP của bạn để phục vụ chính `deploy/aws.sh`.

Bất kỳ ai trên tailnet của bạn đều có thể mở đường dẫn. Không cần giữ mở terminal, cũng không cần thêm SSH key hay IP. Với người không ở trong tailnet của bạn, hãy [chia sẻ máy](https://tailscale.com/kb/1084/sharing) từ trang [Machines](https://login.tailscale.com/admin/machines) (**⋯ → Share…**). Họ chấp nhận trong Tailscale của riêng họ và chỉ truy cập được duy nhất máy này, không truy cập được gì khác của bạn. Hoặc [mời họ](https://login.tailscale.com/admin/users) vào tailnet của bạn. Cả **☰ → 👥 Invite teammates** trong văn phòng lẫn `deploy/aws.sh invite` không kèm tên người dùng đều hướng dẫn cách làm và cung cấp tin nhắn mời để gửi. Mọi người vẫn phải đăng nhập vào chính văn phòng, bằng mật khẩu hoặc tài khoản từ **🔑 Accounts**.

**Máy chủ của worker.** Mỗi máy chủ trên bảng **🌐 Services** có đường dẫn riêng trên tailnet, `https://agent-office.<your-tailnet>.ts.net:5173`, thay cho lệnh mở đường hầm. Khi một worker khởi chạy máy chủ, văn phòng yêu cầu Serve mở cổng đó thông qua `/usr/local/bin/agent-office-serve`, một trình hỗ trợ nhỏ chạy bằng quyền root chỉ có duy nhất chức năng trỏ một cổng về văn phòng. Sau đó văn phòng kiểm tra xem người truy cập đã đăng nhập chưa rồi chuyển tiếp tới máy chủ của worker, giống hệt đường hầm dịch vụ. Khi máy chủ dừng, cổng sẽ đóng lại. `deploy/aws.sh service 5173` cũng mở đường dẫn đó.

**Các lệnh còn lại** đều nhận biết tailnet:

- `open` mở đường dẫn tailnet khi máy tính này kết nối được tới đó, nếu không sẽ cảnh báo và quay về dùng đường hầm SSH. `resume` và `reset-password` cũng hoạt động tương tự.
- `status` hiển thị đường dẫn.
- `destroy` đăng xuất máy khỏi tailnet của bạn trước khi xóa nó. Nếu máy vẫn còn trong danh sách trên trang Machines, hãy xóa nó tại đó.

**Hết hạn key (Key expiry).** Tailscale làm hết hạn key của máy sau 180 ngày, và khi đó văn phòng sẽ bị ngắt khỏi tailnet của bạn. Trên trang Machines, chọn máy đó rồi nhấn **⋯ → Disable key expiry**. Dùng auth key có gắn tag cũng tránh được điều này, vì các máy có gắn tag không bị hết hạn (tag phải có trong `tagOwners` thuộc policy của bạn).

**Chuyển một văn phòng có sẵn sang Tailscale.** Chạy `deploy/aws.sh up --tailscale` trên văn phòng đó. Các lần chạy `up` sau này vẫn giữ nó trên tailnet, kể cả khi không kèm cờ đó. Những người bạn đã mời bằng SSH key vẫn có thể mở đường hầm vào cho đến khi bạn xóa họ trong **👥 Invite teammates**.

**Những gì tailnet của bạn có thể truy cập.** Security group không áp dụng cho lưu lượng đi qua Tailscale. Bất kỳ ai được [access controls](https://tailscale.com/kb/1018/acls) của bạn cho phép kết nối tới máy đều có thể truy cập bất kỳ cổng nào đang lắng nghe trên mọi giao diện mạng của máy đó. Điều này bao gồm cả `vite --host` của worker hoặc cơ sở dữ liệu mà nó khởi chạy, chứ không chỉ riêng văn phòng. Policy mặc định cho phép mọi người trên tailnet truy cập mọi máy. Hãy siết chặt hơn nếu bạn không muốn như vậy. Những người được bạn chia sẻ máy chỉ có thể truy cập duy nhất máy đó.

Cách tương tự cũng hoạt động trên bất kỳ máy chủ Ubuntu hoặc Debian nào với [`deploy/provision.sh --tailscale`](self-hosting.md).
