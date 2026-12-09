# Tài liệu tham khảo Azure

Chi tiết đầy đủ đằng sau `deploy/azure.sh`. Phiên bản ngắn gọn có trong [README](../README.md#deploy-to-azure).

Đây là phiên bản Azure tương đương với [`deploy/aws.sh`](aws.md): cùng các lệnh, cùng script [`deploy/provision.sh`](../deploy/provision.sh) trên máy chủ, và cùng quy tắc chỉ truy cập văn phòng thông qua SSH tunnel. Nếu bạn đã đăng nhập Azure CLI (`az login`), chỉ một lệnh là có ngay văn phòng riêng trên một máy ảo Azure VM:

```bash
git clone https://github.com/AgentSystemLabs/agent-office && cd agent-office
deploy/azure.sh up
```

Sau đó, toàn bộ vòng đời vận hành chỉ gói gọn trong bốn lệnh nữa:

```bash
deploy/azure.sh open      # tunnel to the office and open it in your browser
deploy/azure.sh pause     # deallocate the VM to save money (asks first); only the disk and IP are billed
deploy/azure.sh resume    # start it again: same address, same files, then open it
deploy/azure.sh destroy   # delete the office's resource group and everything in it (asks first)
```

Những gì `up` thực hiện trong vài phút:

1. Kiểm tra xem kích thước VM đó có được cung cấp cho subscription của bạn tại region đó hay không, trước khi tạo bất kỳ tài nguyên nào.
2. Tạo một resource group riêng tên `agent-office`, gắn tag `agent-office=agent-office`. Mọi tài nguyên khác đều nằm trong đó, nên `destroy` chỉ là một lệnh `az group delete`. Script sẽ không sử dụng hay xóa các group không phải do nó tạo ra (không có tag đó).
3. Tạo một cặp SSH key, lưu tại `~/.config/agent-office/azure/<name>/`. Key dùng chuẩn RSA, vì Azure mới chỉ hỗ trợ ED25519 cho VM mới ở giai đoạn preview.
4. Tạo một network security group với một quy tắc inbound duy nhất **chỉ mở SSH (cổng 22), và chỉ cho IP hiện tại của bạn**. Bản thân văn phòng không bao giờ lộ ra internet.
5. Cấp cho máy một IP công khai tĩnh, nên địa chỉ này được giữ nguyên qua các lần tạm dừng và đổi kích thước.
6. Khởi chạy một VM **Standard_D4as_v5** (4 vCPU, 16 GiB) chạy Ubuntu 24.04 LTS, ổ đĩa 64 GiB Premium SSD và Trusted Launch (secure boot cùng virtual TPM). Bạn đăng nhập vào máy dưới tài khoản `azureuser`.
7. Chạy cùng script [`deploy/provision.sh`](../deploy/provision.sh) như trên [mọi máy chủ khác](self-hosting.md): Node 22, git, GitHub CLI, **Claude Code** và văn phòng dưới dạng systemd, lắng nghe trên `127.0.0.1:4600` trên VM. Văn phòng lưu dữ liệu tại `~/agent-office` trên VM và clone các dự án vào `~/workspace/<owner>/<repo>`.
8. Mở một SSH tunnel và trình duyệt của bạn tại `http://localhost:4600`. **Trang đầu tiên chỉ hiển thị mật khẩu văn phòng một lần. Hãy ghi lại nó.** Văn phòng mở ra ngay tại thang máy: chọn một repository và nó sẽ trở thành tầng đầu tiên.

Giữ terminal mở trong khi bạn sử dụng văn phòng; Ctrl-C sẽ đóng tunnel. Lần sau, chỉ cần chạy `deploy/azure.sh open`.

## Máy chủ ảo

**Tại sao chọn Standard_D4as_v5.** Nó có cùng cấu hình với t3.xlarge mà `deploy/aws.sh` sử dụng — 4 vCPU và 16 GiB — với mức giá tương đương: khoảng $0.17 mỗi giờ theo giá on-demand ở East US, so với $0.166 của t3.xlarge. Loại máy gần giống t3 nhất trên Azure là dòng burstable `Standard_B4s_v2` ($0.166), nhưng cơ chế burst của hai bên khác nhau. Một máy t3 chạy ở chế độ *unlimited* theo mặc định: khi hết CPU credit, nó vẫn chạy tiếp và tính thêm phí phần vượt mức. Một VM dòng B khi hết credit sẽ bị giảm tốc xuống còn 40% sức mạnh CPU, và máy mới chỉ tích trữ chưa đầy một giờ chạy tối đa công suất. Các worker bận rộn build và chạy test sẽ chạm ngưỡng đó rất nhanh, vì vậy cấu hình mặc định là loại không bao giờ bị giảm tốc.

| Kích thước | vCPU | GiB | Khoảng $/giờ | Phù hợp cho |
| --- | --- | --- | --- | --- |
| `Standard_D4as_v5` (mặc định) | 4 | 16 | 0.17 | Vài worker chạy cùng lúc ở tối đa công suất |
| `Standard_B4s_v2` | 4 | 16 | 0.17 | Cấu hình tương tự, dạng burstable: giảm xuống 40% khi hết credit |
| `Standard_B4as_v2` | 4 | 16 | 0.15 | Cũng là dạng burstable, chạy trên AMD |
| `Standard_D8as_v5` | 8 | 32 | 0.34 | Cả một nhóm, hoặc nhiều worker chạy cùng lúc |

(East US, giá on-demand theo bảng giá bán lẻ của Azure; các region khác có mức giá khác nhau.)

Chọn một kích thước bằng `up --size <size>`, hoặc đổi sau bằng `deploy/azure.sh resize <size>`. Việc đổi kích thước sẽ giải phóng (deallocate) VM, thay đổi cấu hình rồi khởi động lại, mất vài phút. Địa chỉ IP, ổ đĩa và toàn bộ dữ liệu trên đó đều được giữ nguyên. Văn phòng đang tạm dừng vẫn sẽ giữ nguyên trạng thái tạm dừng ở kích thước mới. Azure từ chối một số chuyển đổi nhất định, và `resize` sẽ kiểm tra trước khi dừng máy: chuyển giữa dòng Intel/AMD và Arm, giữa loại có ổ đĩa tạm cục bộ (local temp disk) và loại không có (chẳng hạn `Standard_B4ms` và `Standard_B4s_v2`), chuyển sang loại không hỗ trợ Trusted Launch hoặc không hỗ trợ Premium SSD (không có chữ `s` sau con số, như `Standard_D8_v5`), hoặc sang loại chỉ nhận ổ đĩa NVMe (hầu hết các dòng v6). Với các trường hợp đó, hãy `destroy` rồi chạy `up` lại. Nếu Azure không thể khởi động VM ở kích thước mới (region lúc đó không còn đủ tài nguyên), `resize` sẽ đưa nó về lại kích thước cũ.

**Arm.** Các kích thước Arm có chữ `p` trong tên. `up` hỗ trợ dòng Cobalt, chẳng hạn `Standard_D4ps_v6`, và cài bản Ubuntu dành cho Arm. Nó từ chối các dòng Ampere B-series cũ hơn (`Standard_B4ps_v2`) vì không chạy được Trusted Launch.

**Ổ đĩa.** Premium SSD được tính phí theo bậc (tier), và mọi dung lượng từ 33 đến 64 GiB đều có cùng mức giá (P6), nên mặc định là 64. `up --disk 128` sẽ tạo ổ đĩa cho văn phòng mới ở bậc tiếp theo.

**Tạm dừng.** `pause` sẽ *giải phóng* (deallocate) VM. Azure ngừng tính phí cho VM đã giải phóng, nhưng không ngừng tính phí cho máy chỉ tắt nguồn (tắt từ bên trong hoặc dùng `az vm stop`), nên script luôn giải phóng máy. Trong lúc tạm dừng, bạn chỉ phải trả tiền cho ổ đĩa (khoảng $10 mỗi tháng cho P6) và IP tĩnh. `resume` khởi động máy lại ở cùng địa chỉ cũ, và các worker sẽ quay lại ở trạng thái ngủ: nhấn R tại bàn của chúng để đánh thức.

## Đội ngũ của bạn

Mọi hướng dẫn trong [tài liệu tham khảo AWS](aws.md) về đồng đội đều hoạt động y hệt, chỉ thay `deploy/aws.sh` bằng `deploy/azure.sh`. Mục **👥 Invite teammates** trong menu **☰** sẽ cài đặt SSH key của họ từ GitHub, và các key đó đăng nhập dưới tài khoản `office` bị giới hạn quyền, chỉ có thể forward tới cổng của văn phòng. Từ terminal của bạn:

```bash
deploy/azure.sh invite octocat        # uses the SSH keys on github.com/octocat
deploy/azure.sh allow 203.0.113.7     # their IP (SSH answers only allowed IPs)
deploy/azure.sh allow anywhere        # or every IP: SSH still only takes your key and invited keys
deploy/azure.sh uninvite octocat      # remove their keys and drop open tunnels
deploy/azure.sh team                  # who's invited
deploy/azure.sh revoke 203.0.113.7    # take an IP back off the list
```

Văn phòng biết mình được triển khai bằng `deploy/azure.sh`, nên các lệnh gợi ý trong **👥 Invite teammates** và trên bảng **🌐 Services** đều là các lệnh Azure. Để mở mọi web server của worker ngay trên máy tính của bạn mà không cần chạy lệnh riêng cho từng cái, hãy chạy [`agent-office tunnel`](tunnel.md) trên máy bạn.

Tài khoản hoạt động giống như trong [README](../README.md#add-users). Để tạo một đường dẫn mời từ terminal của bạn:

```bash
deploy/azure.sh ssh 'node /opt/agent-office/bin/agent-office.js accounts invite ada --dir "$(cat /etc/agent-office/home)"'
```

## Các lệnh và tùy chọn khác

```bash
deploy/azure.sh open                     # tunnel + open the office in your browser
deploy/azure.sh service 5173             # open a worker's web server from the 🌐 Services board
deploy/azure.sh status                   # VM, address, office up?, team, allowed IPs
deploy/azure.sh resize Standard_D8as_v5  # bigger or smaller VM; same address, a few minutes of downtime
deploy/azure.sh update                   # install the latest agent-office and restart
deploy/azure.sh reset-password           # new password, shown once; signs everyone out
deploy/azure.sh ssh | logs               # get on the VM / follow the office logs
```

Mục **⬆️ Upgrade the office** trong menu **☰** cũng hoạt động tương tự.

Các tùy chọn hữu ích cho `up`:

- `--location westeurope` chọn region cho văn phòng mới (`--region` cũng hoạt động). Nếu không chỉ định, `up` sẽ dùng location mặc định của Azure CLI (`az config set defaults.location=westeurope`), hoặc `eastus` nếu chưa đặt. Văn phòng sẽ ở cố định trong region nơi nó được tạo.
- `--subscription <id or name>` dùng một subscription khác với subscription hiện tại của Azure CLI. Các lệnh khác của văn phòng sẽ tự ghi nhớ tùy chọn này.
- `--size` và `--disk` thiết lập kích thước VM và dung lượng ổ đĩa.
- `--project owner/repo` đồng thời clone repo đó làm tầng đầu tiên của văn phòng.
- `--allow <ip>` cho phép thêm các IP khác truy cập SSH ngay từ đầu.
- `--name <name>` chạy nhiều văn phòng song song, mỗi văn phòng nằm trong resource group riêng là `agent-office-<name>`. Mọi lệnh khác sau đó đều nhận cùng cờ `--name` ở trước hoặc sau lệnh, và các lệnh do chính văn phòng gợi ý cũng sẽ tự đính kèm cờ này.
- `--claude-token "$(claude setup-token)"`, `--anthropic-api-key`, `--github-token` và `--no-github-token` hoạt động giống như trên [AWS](aws.md).

**Từ máy tính thứ hai.** SSH key nằm trên máy tính đã chạy `up`. Trên một máy khác đã đăng nhập vào cùng subscription (hoặc truyền `--subscription`), hãy chạy `deploy/azure.sh connect`: lệnh này sẽ tạo một key mới cho máy đó, thêm nó vào VM bằng `az vm user update`, và mở tường lửa cho IP của máy. Lệnh này không thay đổi bất cứ thứ gì khác, trong khi `up` sẽ thiết lập lại VM bằng GitHub token và tên git của máy tính đó. Bạn cũng có thể sao chép thư mục `~/.config/agent-office/azure/<name>/` sang máy kia.

**Chạy lại `up`** sẽ thiết lập lại (re-provision) VM — đây là cách áp dụng `--size`, `--project` hoặc một `--claude-token` mới. Nếu không truyền `--claude-token` hay `--anthropic-api-key`, nó sẽ giữ nguyên phiên đăng nhập Claude đã cấp trước đó.

**Cài đặt.** Giống như trên AWS, cài đặt của văn phòng nằm trong `/etc/agent-office/env` trên VM (`deploy/azure.sh ssh`, sau đó `sudo nano /etc/agent-office/env` và `sudo systemctl restart agent-office`). Đồng hồ của VM chạy theo giờ UTC, nên hãy đặt `AGENT_OFFICE_CITY="Portland, Oregon"` trong đó để thời tiết và lịch nghỉ lễ của văn phòng khớp với nơi bạn ở.

## Khi Azure báo lỗi

- **Hạn mức (Quota).** *"Operation could not be completed as it results in exceeding approved … Cores quota"*: subscription của bạn không thể chạy ngần ấy vCPU thuộc dòng máy đó trong region này. Hãy xin tăng hạn mức trong Azure portal tại **Quotas → Compute** (với kích thước mặc định là "Standard DASv5 Family vCPUs"), hoặc chạy lại `up` với một `--size` khác. Để thử region khác, hãy chạy `destroy` trước, vì resource group của văn phòng đã nằm ở region ban đầu. Các gói Free Trial và sinh viên chỉ có 4 vCPU mỗi region và không thể xin tăng thêm: kích thước mặc định vừa đủ, nhưng bất kỳ loại nào lớn hơn đều cần gói pay-as-you-go.
- **Kích thước không khả dụng.** `up` sẽ kiểm tra trước và dừng lại trước khi tạo bất kỳ thứ gì. Để liệt kê các kích thước bạn có thể dùng trong một region: `az vm list-skus -l eastus --resource-type virtualMachines --size Standard_B -o table`.
- **Văn phòng mới tạo dang dở.** Nếu `up` dừng giữa chừng (do hạn mức, mất kết nối), hãy chạy lại: nó sẽ tái sử dụng những gì đã tạo. `destroy` sẽ xóa sạch toàn bộ. (Azure cũng có thể tự tạo một resource group `NetworkWatcherRG` riêng cho region đó. Nó miễn phí và không thuộc quyền xóa của văn phòng.)
- **Không kết nối được SSH.** SSH chỉ phản hồi các IP bạn đã cho phép. Khi đổi sang mạng mới, `open` sẽ thông báo điều đó; hãy chạy `deploy/azure.sh allow me` để cho phép IP mới của bạn truy cập.
