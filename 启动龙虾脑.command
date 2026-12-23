#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "需要先安装 Node.js 20 或更高版本。"; read -k1; exit 1
fi
if ! node -e 'require.resolve("playwright");require.resolve("qrcode-terminal/vendor/QRCode")' >/dev/null 2>&1; then
  echo "请先在当前项目目录执行 npm ci，然后重新启动。"
  read -k1
  exit 1
fi
port=${PORT:-4178}
url="http://127.0.0.1:$port/mac"
if /usr/bin/curl -fsS --max-time 2 "$url" 2>/dev/null | /usr/bin/grep -q '龙虾脑 · Mac 工作台'; then
  open "$url"
  exit 0
fi
( for i in {1..20}; do
    sleep 0.4
    if /usr/bin/curl -fsS --max-time 2 "$url" 2>/dev/null | /usr/bin/grep -q '龙虾脑 · Mac 工作台'; then
      open "$url"; break
    fi
  done ) &
exec node server.cjs
