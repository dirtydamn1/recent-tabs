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

  // 一键打开 Safari 扩展设置（改快捷键）——经 native messaging 走到扩展 handler 真正打开
  const btnOpenPrefs = document.getElementById("btnOpenPrefs");
  btnOpenPrefs.addEventListener("click", async () => {
    try {
      await browser.runtime.sendNativeMessage({ type: "openPrefs" });
      btnOpenPrefs.textContent = "已打开 Safari 设置↑";
      setTimeout(() => { btnOpenPrefs.textContent = "打开 Safari 设置…"; }, 2500);
    } catch (e) {
      btnOpenPrefs.textContent = "打开失败：" + (e && e.message ? e.message : "请手动前往");
      btnOpenPrefs.disabled = true;
    }
  });
})();
