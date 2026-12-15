#!/usr/bin/env bash
# 安装 / 卸载 zcode-usage-widget 的 launchd 开机自启（macOS）
#
# 用法：
#   ./install_launchd.sh              # 安装并启动 LaunchAgent
#   ./install_launchd.sh --uninstall  # 停止并移除 LaunchAgent
#
# 安装后：
#   - 登录时自动启动 inject_widget.js（RunAtLoad）
#   - 进程退出/崩溃自动拉起（KeepAlive）
#   - inject_widget.js 会按需自动拉起 usage_dashboard.py --serve（127.0.0.1:8765）
#   - 日志写到 ~/Library/Logs/zcode-usage-widget.log

set -euo pipefail

LABEL="com.minxuan.zcode-usage-widget"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/zcode-usage-widget.log"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${1:-}" == "--uninstall" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || launchctl unload -w "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "已卸载：$LABEL"
  exit 0
fi

# 解析 node：优先 Homebrew 固定路径（不随 nvm 版本切换失效），再退回当前 shell 的 node
NODE_BIN=""
for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
  if [[ -x "$candidate" ]]; then
    NODE_BIN="$candidate"
    break
  fi
done
if [[ -z "$NODE_BIN" ]]; then
  NODE_BIN="$(command -v node || true)"
fi
if [[ -z "$NODE_BIN" ]]; then
  echo "未找到 node，请先安装 Node >= 22（需要内置 fetch / WebSocket）" >&2
  exit 1
fi

mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"

# 停掉手动启动的旧进程，避免重复注入
pkill -f "$SCRIPT_DIR/inject_widget.js" 2>/dev/null || true
pkill -f "$SCRIPT_DIR/usage_dashboard.py" 2>/dev/null || true

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$SCRIPT_DIR/inject_widget.js</string>
  </array>
  <key>WorkingDirectory</key><string>$SCRIPT_DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST_EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "已安装并启动：$LABEL"
echo "  plist: $PLIST"
echo "  日志:  $LOG"
echo "  停止:  ./install_launchd.sh --uninstall"
