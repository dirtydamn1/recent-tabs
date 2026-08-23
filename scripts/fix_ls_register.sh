#!/bin/bash
# =====================================================
# 清理 Recent Tabs 的 LaunchServices 脏注册
# 作用：注销所有 com.recenttabs 相关注册（/Applications、
#       回收站里的旧版本、DMG 挂载卷、/tmp staging），
#       只保留 /Applications/Recent Tabs.app 一条正确注册。
# 不删除任何文件 —— 仅操作 LS 注册表 + 卸载残留 DMG 卷。
# 用法：审阅后执行 bash scripts/fix_ls_register.sh
# =====================================================
set -euo pipefail

LSREG=$(find /System/Library -name lsregister -type f 2>/dev/null | head -1)
[ -n "$LSREG" ] || { echo "✗ 找不到 lsregister"; exit 1; }

echo "== 第 1 步：注销所有 Recent Tabs 注册（15 条候选，含回收站/卷/临时目录） =="
for p in \
  "/Applications/Recent Tabs.app" \
  "/Applications/Recent Tabs.app/Contents/PlugIns/Recent Tabs Extension.appex" \
  "/Users/dirtydamn/.Trash/Recent Tabs.app" \
  "/Users/dirtydamn/.Trash/Recent Tabs 02.02.59.app" \
  "/Volumes/Recent Tabs/Recent Tabs.app" \
  "/Volumes/Recent Tabs 1/Recent Tabs.app" \
  "/Volumes/Recent Tabs 2/Recent Tabs.app" \
  "/private/tmp/rt_dmg_build/Recent Tabs.app" ; do
  if [ -e "$p" ]; then
    "$LSREG" -u "$p" >/dev/null 2>&1 && echo "  注销: $p ✓"
  else
    echo "  跳过(路径不存在): $p"
  fi
done

echo
echo "== 第 2 步：只对 /Applications 的正确副本重新注册 =="
"$LSREG" -f "/Applications/Recent Tabs.app" && echo "  重注册: /Applications/Recent Tabs.app ✓"
"$LSREG" -f "/Applications/Recent Tabs.app/Contents/PlugIns/Recent Tabs Extension.appex" 2>/dev/null; echo "  (appex 随主 app 注册)"

echo
echo "== 第 3 步：卸载残留的 DMG 挂载卷（若还在挂载） =="
for vol in "Recent Tabs" "Recent Tabs 1" "Recent Tabs 2"; do
  if [ -d "/Volumes/$vol" ]; then
    hdiutil detach "/Volumes/$vol" >/dev/null 2>&1 && echo "  卸载卷: /Volumes/$vol ✓" || echo "  卸载失败(可能已卸载,忽略): $vol"
  else
    echo "  无该卷: $vol"
  fi
done

echo
echo "== 第 4 步：验证 —— 剩余注册应只有 /Applications 两条 =="
"$LSREG" -dump 2>/dev/null | grep -iE "recent ?tabs|com\.recenttabs" | grep -E "path:|identifier:" | sort -u

echo
echo "✅ 完成。重启 Safari 后应能正常显示扩展图标。"
