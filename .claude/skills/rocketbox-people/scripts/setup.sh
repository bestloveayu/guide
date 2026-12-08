#!/usr/bin/env bash
# 建立 Rocketbox 轉檔工作區：稀疏複製角色庫、安裝 three r160、建立 symlink、啟動本機伺服器
# 用法：bash setup.sh <工作區> "<角色路徑...>"   例：bash setup.sh ~/rbwork "Adults/Female_Adult_01 Professions/Pilot_Male_02"
set -euo pipefail
WORK=${1:?工作區路徑}; LIST=${2:-}
HERE=$(cd "$(dirname "$0")" && pwd)
RB=${RB:-$HOME/microsoft-rocketbox}
PORT=${PORT:-3020}
mkdir -p "$WORK"/{tex,out,anims}
if [ ! -d "$RB/.git" ]; then
  # 整個庫有好幾 GB：只抓需要的角色（blobless + sparse）
  git clone --filter=blob:none --no-checkout --depth 1 https://github.com/microsoft/Microsoft-Rocketbox.git "$RB"
  git -C "$RB" sparse-checkout init --no-cone
  git -C "$RB" sparse-checkout set /LICENSE.md
  git -C "$RB" checkout
fi
for n in $LIST; do
  git -C "$RB" sparse-checkout add "/Assets/Avatars/$n/Export/$(basename "$n").fbx" "/Assets/Avatars/$n/Textures/*_color.tga" "/Assets/Avatars/$n/Textures/*_normal.tga"
done
if [ ! -d "$WORK/node_modules/three" ]; then (cd "$WORK" && npm init -y >/dev/null && npm install three@0.160.0 >/dev/null); fi
ln -sfn "$WORK/node_modules/three" "$WORK/three"
ln -sfn "$RB/Assets/Avatars" "$WORK/fbx"
cp "$HERE/conv.html" "$HERE/view.html" "$WORK/"
if ! curl -s -o /dev/null "http://localhost:$PORT/conv.html"; then
  setsid nohup python3 -m http.server "$PORT" --directory "$WORK" >"$WORK/server.log" 2>&1 </dev/null &
  disown || true
  sleep 1
fi
echo "工作區：$WORK  伺服器：http://localhost:$PORT/  角色庫：$RB"
