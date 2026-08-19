// popup：纯设置面板（模式开关 + 快捷键 + 一键打开 Safari 扩展设置）
(async function init() {
  const verEl = document.getElementById("ver");
  try {
    const m = browser.runtime.getManifest();
    verEl.textContent = "v" + m.version;
  } catch (_) {}

  // 模式开关
  const listModeInput = document.getElementById("listMode");
  const resp = await browser.runtime.sendMessage({ type: "get-options" }).catch(() => null);
  if (resp && resp.listMode != null) listModeInput.checked = resp.listMode;
  listModeInput.addEventListener("change", () => {
    browser.runtime.sendMessage({ type: "set-options", listMode: listModeInput.checked });
  });

  // 一键打开 Safari 扩展设置（改快捷键）
  const btnOpenPrefs = document.getElementById("btnOpenPrefs");
  btnOpenPrefs.addEventListener("click", async () => {
    try {
      // Safari 26 支持 browser.commands.openShortcutSettings() 时一步直达
      if (typeof browser.commands.openShortcutSettings === "function") {
        await browser.commands.openShortcutSettings();
      } else {
        // 回退：尝试新标签打开 Safari 设置引导（无统一 scheme，提示手动）
        btnOpenPrefs.textContent = "请在 Safari → 设置 → 扩展 修改";
        btnOpenPrefs.disabled = true;
      }
    } catch (_) {
      btnOpenPrefs.textContent = "请在 Safari → 设置 → 扩展 修改";
      btnOpenPrefs.disabled = true;
    }
  });
})();
