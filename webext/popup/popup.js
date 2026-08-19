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

  // 快捷键：动态读取扩展真实生效的按键（不写死）。Safari 支持 commands.getAll() 只读。
  const kbd = document.getElementById("kbdShortcut");
  try {
    const cmds = await browser.commands.getAll();
    const quick = cmds.find((c) => c.name === "quick-switch");
    if (quick && quick.shortcut) {
      kbd.textContent = formatShortcut(quick.shortcut);
    } else {
      kbd.textContent = "未设置";
    }
  } catch (_) {
    kbd.textContent = "—";
  }

  // 一键打开 Safari 扩展设置——经 native messaging 走到扩展 handler 真正打开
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

// "Command+Shift+E" → "⇧⌘E"（macOS 习惯：修饰键按 Shift→Control→Option→Command 顺序）
function formatShortcut(raw) {
  if (!raw) return "未设置";
  const parts = raw.split("+");
  const mods = [];
  const keys = [];
  for (const p of parts) {
    const u = p.trim();
    if (/^Command$/i.test(u)) mods.push("⌘");
    else if (/^(\^|Ctrl)$/i.test(u)) mods.push("⌃");
    else if (/^(Option|Alt)$/i.test(u)) mods.push("⌥");
    else if (/^Shift$/i.test(u)) mods.push("⇧");
    else if (/^MacCtrl$/i.test(u)) mods.push("⌃");
    else keys.push(p);
  }
  return mods.join("") + keys.map((k) => k.toUpperCase()).join("");
}
