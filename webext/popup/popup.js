// popup：纯设置面板（快捷键 / 模式开关 / 最近标签数量滑块）
(async function init() {
  const verEl = document.getElementById("ver");
  try {
    const m = browser.runtime.getManifest();
    verEl.textContent = "v" + m.version;
  } catch (_) {}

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

  // 选项读取（一次性拿到 listMode + mruSize）
  const listModeInput = document.getElementById("listMode");
  const mruSizeRow = document.getElementById("mruSizeRow");
  const mruSize = document.getElementById("mruSize");
  const mruSizeVal = document.getElementById("mruSizeVal");

  const resp = await browser.runtime.sendMessage({ type: "get-options" }).catch(() => null);
  // background get-options 直接返回 {listMode, mruSize}
  const opts = resp || {};
  const listMode = !!opts.listMode;
  const mruSizeValNum = (Number.isInteger(opts.mruSize) ? opts.mruSize : 8);

  listModeInput.checked = listMode;
  mruSize.value = mruSizeValNum;
  mruSizeVal.textContent = mruSizeValNum;
  // 滑块只在列表模式开启时显示
  mruSizeRow.classList.toggle("hidden", !listMode);

  // 配置变更 → 清空 MRU + 提示（作为 popup 内新增一行，撑高 popup；消失后恢复）
  function showConfigToast(msgText) {
    let t = document.getElementById("rtToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "rtToast";
      // 文档流内显示（非 fixed）：会撑高 popup；颜色醒目但不挡其他内容
      t.style.cssText = [
        "background:#007aff;color:#fff;font-size:12px;padding:9px 14px;",
        "text-align:center;line-height:1.4;display:none;"
      ].join("");
      document.body.appendChild(t);
    }
    t.textContent = msgText;
    t.style.display = "block";   // 占据文档流 → popup 变高
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.style.display = "none"; }, 4600);  // 延长 2s
  }

  async function clearRecentsWithToast() {
    const r = await browser.runtime.sendMessage({ type: "clear-recents" }).catch(() => null);
    if (r && r.ok) {
      showConfigToast("已清空最近标签列表，将在标签切换后重新记录");
    }
  }

  // 模式开关：切换 + 联动滑块显隐 + 清空 MRU
  listModeInput.addEventListener("change", () => {
    const on = listModeInput.checked;
    mruSizeRow.classList.toggle("hidden", !on);
    browser.runtime.sendMessage({ type: "set-options", listMode: on });
    clearRecentsWithToast();
  });

  // 滑块：实时改队列长度；松手（change）时清空 MRU
  mruSize.addEventListener("input", () => {
    const v = parseInt(mruSize.value, 10) || 8;
    mruSizeVal.textContent = v;
    browser.runtime.sendMessage({ type: "set-options", mruSize: v });
  });
  mruSize.addEventListener("change", () => {   // 松手才触发：避免拖拽过程反复清空
    clearRecentsWithToast();
  });

  // 诊断：点击版本号展开/收起日志（切标签页组后看集合变化）
  const diagBox = document.getElementById("diagBox");
  const diagPre = document.getElementById("diagPre");
  const btnCopyDiag = document.getElementById("btnCopyDiag");
  verEl.style.cursor = "pointer";
  verEl.title = "点击查看/复制诊断日志";
  verEl.addEventListener("click", async () => {
    const hidden = diagBox.classList.toggle("hidden");
    if (!hidden) {
      const r = await browser.runtime.sendMessage({ type: "get-diag" }).catch(() => null);
      const diag = (r && r.diag) || [];
      // 倒序（新的在前），格式紧凑
      diagPre.textContent = diag.slice(-40).reverse().map((d) => {
        const tm = new Date(d.t).toLocaleTimeString("zh-CN", { hour12: false });
        return `[${tm}] ${d.type} ${JSON.stringify(d.data)}`;
      }).join("\n") || "(暂无)";
    }
  });
  btnCopyDiag.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(diagPre.textContent || "");
      btnCopyDiag.textContent = "已复制✓";
      setTimeout(() => { btnCopyDiag.textContent = "复制"; }, 1500);
    } catch (_) {
      btnCopyDiag.textContent = "复制失败";
    }
  });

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
