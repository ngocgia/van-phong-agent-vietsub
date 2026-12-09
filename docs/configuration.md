# Cấu hình

Quay lại [README](../README.md).

## Nơi văn phòng lưu trữ dữ liệu

Văn phòng lưu dữ liệu của mình tại `~/agent-office` (dùng `--home` hoặc `AGENT_OFFICE_HOME` để chuyển sang chỗ khác) và clone các dự án ngay bên cạnh đó, theo dạng `~/agent-office/<owner>/<repo>`. Để clone chúng sang nơi khác, chẳng hạn `~/Workspace`, quản trị viên chọn **Workspace folder** trong ⚙️ Settings → **🏢 Building** (hoặc khởi chạy với `--projects` hay `AGENT_OFFICE_PROJECTS`). Các tầng bạn đã có vẫn giữ nguyên vị trí, và một bản checkout của cùng repository đã có sẵn trong thư mục mới sẽ được dùng nguyên trạng. Bản đồ của tòa nhà nằm ở `~/agent-office/.agent-office/map.json`, còn các bản đồ tự tạo của bạn đặt trong `~/agent-office/.agent-office/maps/` (xem [Bản đồ](maps.md)). Danh sách tầng là `~/agent-office/.agent-office/floors.json`, và thông tin đăng nhập Claude cùng GitHub riêng của từng tài khoản nằm trong `~/agent-office/.agent-office/homes/<account>/` (thu hồi tài khoản sẽ xóa chúng). Mỗi tầng lưu các worker, hàng đợi, tranh ảnh và worktree trong thư mục `.agent-office/` của chính bản checkout đó.

Đã có sẵn một bản checkout? Cứ chọn repository của nó bình thường: một bản checkout đã nằm đúng chỗ mà thư mục workspace sẽ clone vào thì sẽ được dùng nguyên trạng. Bạn vẫn có thể khởi chạy văn phòng ngay trong một dự án bằng `agent-office ~/code/my-project`: dự án đó sẽ trở thành một tầng, và văn phòng lưu dữ liệu trong `~/code/my-project/.agent-office` giống như trước khi có tính năng nhiều tầng. Một văn phòng từng chạy trong dự án nào thì sẽ tiếp tục chạy ở đó khi bạn chạy lại `agent-office` tại đấy. Quản trị viên có thể gỡ dự án đó khỏi tòa nhà trong thang máy như bất kỳ tầng nào khác.

## Dòng lệnh

```
agent-office [dir] [options]

      --home <dir>        Where the office keeps its data without a [dir] (default ~/agent-office)
      --projects <dir>    Where new floors are cloned, as <dir>/<owner>/<repo> (default ~/agent-office;
                          also settable from ⚙️ Settings)
  -p, --port <n>          Port (default 4600, env PORT)
  -H, --host <addr>       Bind address (default 127.0.0.1; 0.0.0.0 lets your network in)
      --password <pw>     Office password (env AGENT_OFFICE_PASSWORD)
      --no-open           Don't open the office in your browser when it starts
      --agent <cmd>       Default agent command (default "claude")
      --agent-args <str>  Extra args for the configured agent, e.g. "--model opus"
      --dsh-profile <n>   DeepSeek Harness profile over ACP (default "acp")
      --tls-cert <file>   Serve HTTPS with this cert…
      --tls-key <file>    …and key
      --self-signed       Serve HTTPS with a generated self-signed cert
      --trust-proxy       Trust X-Forwarded-* (behind Caddy/nginx)
      --turn <url>        Add a TURN server for voice, e.g. turn:user:pass@host:3478
                          (env AGENT_OFFICE_TURN, several separated by spaces)
      --budget <usd>      Daily tracked Claude Code budget (OpenCode/Codex/Grok/Muse/DSH excluded)
      --budget-pause      ...and nobody can hire a new worker until the next day
      --max-workers <n>   Run at most n workers at once, across every floor (env AGENT_OFFICE_MAX_WORKERS)
      --webhook <url>     Post to this Slack / Discord webhook when a worker needs input or finishes
      --city <name>       Put the office in a real city: its sun and live weather (open-meteo.com)
      --weather <kind>    Pin the weather: clear, cloudy, rain, storm, snow or fog
      --real-time-sky     Start the sky on the real clock, not a day an hour (env AGENT_OFFICE_SKY_CLOCK=real; ⚙️ Settings can switch it)

agent-office setup [--projects <dir>] [--project <owner/repo>]... [--home <dir>]

  The first-start walkthrough again: the workspace folder, GitHub sign-in and
  repositories to clone as floors. With --projects / --project it asks nothing.
  Run it while the office is stopped.

agent-office prune [dir] [-n|--dry-run] [-f|--force]

  Removes leftover worker worktrees under .agent-office/worktrees/ and their
  office/* branches, in one floor's checkout (dir). Anything with uncommitted changes or unpushed commits is
  kept unless --force is given. A worker across several projects has worktrees of them in its
  own floor's workspace: prune each project to clear those out.

agent-office accounts [list | invite [name] [--admin] | revoke <name> | role <name> admin|member | password on|off] [-d <dir>]

  Invite, list and revoke people's own accounts, and switch the shared password
  off or on. Works while the office runs.

agent-office tunnel [office@address | url] [--port <n>] [--office-port <n>] [--name <name>] [--password <pw>] [--no-open] [--insecure] [-- <ssh options>]

  On your own computer, for an office that runs somewhere else: every web server
  a worker starts there opens on the same port here, by itself, and closes when
  the worker stops it. Given an SSH address it opens the tunnel to the office too.
  See docs/tunnel.md.
```
