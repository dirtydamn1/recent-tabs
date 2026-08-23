#!/bin/bash
# =====================================================
# Recent Tabs 一键构建 + DMG 打包（方案C：纯分发，零系统污染）
# 流程: 构建 → 打包DMG → 注销build产物LS注册 → 删除build产物
# 效果: 产出干净的 DMG，Safari/LaunchServices 永不见 build 产物（防幽灵扩展）
# 用法: bash scripts/build_dmg.sh
# =====================================================
set -euo pipefail

export PATH="/Applications/Xcode.app/Contents/Developer/usr/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LSREG=$(find /System/Library -name lsregister -type f 2>/dev/null | head -1)
VERSION=$(python3 -c "import json;print(json.load(open('$ROOT/webext/manifest.json'))['version'])")
XCODE_DIR="$ROOT/xcode/Recent Tabs"
BUILD_DIR="$ROOT/build"

echo "═══ Recent Tabs v$VERSION 构建 + 打包 ═══"

echo
echo "== 1/4 构建（Release） =="
cd "$XCODE_DIR"
xcodebuild \
  -project "Recent Tabs.xcodeproj" \
  -scheme "Recent Tabs" \
  -configuration Release \
  -derivedDataPath ../../build/DerivedData \
  DEVELOPMENT_TEAM=XVCD24UZF4 \
  CODE_SIGN_IDENTITY="Apple Development" \
  build 2>&1 | grep -E "BUILD SUCCEEDED|BUILD FAILED|error:" | tail -3

APP="$BUILD_DIR/DerivedData/Build/Products/Release/Recent Tabs.app"
[ -d "$APP" ] || { echo "✗ 构建产物不存在"; exit 1; }

echo
echo "== 2/4 打包 DMG（拖拽安装式） =="
WORK=$(mktemp -d /tmp/rt_dmg.XXXXXX)
cp -R "$APP" "$WORK/"
ln -s /Applications "$WORK/Applications"
FINAL="$HOME/Downloads/RecentTabs-$VERSION.dmg"
rm -f "$FINAL"
hdiutil create -volname "Recent Tabs" -srcfolder "$WORK" -ov -format UDZO "$FINAL" >/dev/null 2>&1
echo "DMG 完整性: $(hdiutil verify "$FINAL" 2>&1 | tail -1)"

echo
echo "== 3/4 注销 build 产物 LS 注册（防幽灵扩展） =="
"$LSREG" -u "$APP" 2>/dev/null && echo "  注销 app 注册 ✓" || echo "  无 app 注册"
"$LSREG" -u "$APP/Contents/PlugIns/Recent Tabs Extension.appex" 2>/dev/null && echo "  注销 appex 注册 ✓" || echo "  无 appex 注册"

echo
echo "== 4/4 删除 build 产物（build/ 已 gitignore，安全） =="
rm -rf "$BUILD_DIR/DerivedData" "$WORK"
echo "  已清理 DerivedData 与临时目录"

echo
echo "═══ ✅ 完成: $FINAL ($(du -h "$FINAL" | cut -f1)) ═══"
echo "下一步: 双击 DMG → 拖 Recent Tabs 到 Applications → 打开并启用扩展"