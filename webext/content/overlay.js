// Recent Tabs overlay —— 列表模式（B）：Alt+Tab 式交互
// 按住 ⌘ 连按 E：第一次按 E = 弹出纵向最近列表并高亮前一个；再按 E = 高亮推进；
// 松开 E = 不切换；松开 ⌘ = 切到当前高亮项；Esc = 取消。
// 仅当设置「显示最近标签列表」开启时接管按键；默认模式（A）下完全静默。
// 空队列（从未切过标签）时弹「暂无最近标签」空态，不弹空白列表。

(() => {
  if (window.__rtOverlayLoaded) return;
  window.__rtOverlayLoaded = true;

  let overlayEl = null;
  let items = [];
  let index = 0;
  let emptyMode = false;   // 列表模式但队列为空：弹空态而非真列表
  let active = false;      // 浮层是否显示（含空态）
  let cmdHeld = false;     // ⌘/Ctrl 是否按住
  let pressedE = false;    // 本轮按住 ⌘ 期间是否按过 E
  let listMode = null;     // null = 未初始化

  // 读取模式开关 + 队列长度（每次按键前实时重读，避免缓存导致改了设置不生效）
  async function currentMode() {
    try {
      const r = await browser.storage.local.get("rtOptions");
      const o = r.rtOptions || {};
      return {
        listMode: !!o.listMode,
        mruSize: Number.isInteger(o.mruSize) ? Math.min(10, Math.max(2, o.mruSize)) : 8
      };
    } catch (_) {
      return { listMode: false, mruSize: 8 };
    }
  }

  // ---------- 渲染（纵向列表） ----------
  function ensureOverlay() {
    if (overlayEl) return overlayEl;
    const o = document.createElement("div");
    o.id = "__rt_overlay";
    o.style.cssText = [
      "position:fixed;inset:0;z-index:2147483647;",
      "display:none;align-items:center;justify-content:center;",
      "background:rgba(20,20,24,0.35);backdrop-filter:blur(2px);",
      "font-family:-apple-system,'PingFang SC','Helvetica Neue',sans-serif;"
    ].join("");
    const box = document.createElement("div");
    box.id = "__rt_list";
    box.style.cssText = [
      "background:rgba(248,248,250,0.98);border:1px solid rgba(0,0,0,0.08);",
      "border-radius:14px;padding:8px;box-shadow:0 18px 50px rgba(0,0,0,0.35);",
      "width:min(72vw,420px);max-height:70vh;overflow-y:auto;"
    ].join("");
    o.appendChild(box);
    document.documentElement.appendChild(o);
    overlayEl = o;
    return o;
  }

  function rowFor(tab, i) {
    const r = document.createElement("div");
    r.dataset.i = i;
    r.style.cssText = [
      "display:flex;align-items:center;gap:10px;padding:8px 10px;",
      "border-radius:8px;cursor:pointer;font-size:13px;",
      "color:#1d1d1f;white-space:nowrap;overflow:hidden;"
    ].join("");
    const ico = document.createElement("img");
    if (tab.favIconUrl) {
      ico.src = tab.favIconUrl;
      ico.style.cssText = "width:18px;height:18px;flex-shrink:0;";
      ico.onerror = () => { ico.style.visibility = "hidden"; };
    } else {
      ico.style.cssText = "width:18px;height:18px;flex-shrink:0;border-radius:4px;background:#c7c7d1;";
    }
    const span = document.createElement("span");
    span.textContent = tab.title || "(空标签)";
    span.style.cssText = "overflow:hidden;text-overflow:ellipsis;";
    r.appendChild(ico);
    r.appendChild(span);
    r.addEventListener("click", () => done(i, true));
    return r;
  }

  function show() {
    const o = ensureOverlay();
    if (!o || !o.querySelector("#__rt_list")) return;
    const box = o.querySelector("#__rt_list");
    o.style.display = "flex";
    box.innerHTML = "";
    items.forEach((t, i) => box.appendChild(rowFor(t, i)));
    setIndex(index);
    active = true;
  }

  function showEmpty() {
    const o = ensureOverlay();
    if (!o || !o.querySelector("#__rt_list")) return;
    const box = o.querySelector("#__rt_list");
    emptyMode = true;
    o.style.display = "flex";
    box.innerHTML = "";
    const tip = document.createElement("div");
    tip.textContent = "暂无最近标签 — 请先在多个标签页间切换后重试";
    tip.style.cssText = [
      "padding:24px 22px;font-size:13px;color:#6e6e73;",
      "text-align:center;white-space:nowrap;"
    ].join("");
    box.appendChild(tip);
    active = true;
  }

  function hide() {
    if (!overlayEl) return;
    overlayEl.style.display = "none";
    active = false;
    emptyMode = false;
  }

  function setIndex(i) {
    if (!overlayEl) return;
    const box = overlayEl.querySelector("#__rt_list");
    if (!box || !box.children.length) return;
    index = (i + items.length) % items.length;
    Array.from(box.children).forEach((r, k) => {
      if (k === index) {
        r.style.background = "#dcebff";
        r.style.outline = "1px solid #007aff";
      } else {
        r.style.background = "transparent";
        r.style.outline = "none";
      }
    });
    const el = box.children[index];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }

  function move(dir) { if (active) setIndex(index + dir); }

  function done(i) {
    if (!items[i]) return;
    const tid = items[i].id;
    hide();
    browser.runtime.sendMessage({ type: "activate", tabId: tid }).catch(() => {});
  }

  async function loadItems() {
    // 用实时队列长度获取最近标签
    const { mruSize } = await currentMode();
    try {
      const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: mruSize });
      items = (resp && resp.recents) || [];
    } catch (_) { items = []; }
    if (!items.length) { showEmpty(); return; }
    emptyMode = false;
    index = 0;
    show();
  }

  // ---------- Alt+Tab 状态机 ----------
  // 按住 ⌘：Meta keydown 打标记（不弹列表）
  // 按住 ⌘ 时按 E：第一次弹列表高亮第 0 项，之后每次再按 E 推进一格
  // 松开 E：只复位 E 标记
  // 松开 ⌘：切到当前高亮项（确认）
  function isModKey(e) { return e.key === "Meta" || e.key === "Control"; }
  function isEKey(e) { return e.key.toLowerCase() === "e" && !e.altKey; }

  // 进入候选区：实时读模式决定是否接管（列表模式开启才 work）
  let pending = false;
  async function ensureModeReady() {
    if (pending) return;
    pending = true;
    try { listMode = (await currentMode()).listMode; }
    finally { pending = false; }
  }

  async function onKeyDown(e) {
    // 先实时刷新模式开关状态（改设置后无需刷新网页；首次按键等它返回）
    await ensureModeReady();
    if (listMode !== true) return;
    // 修饰键本身（按住 ⌘/Ctrl）
    if (isModKey(e)) {
      cmdHeld = true;
      return;
    }
    // ⌘ 按住 + E：用 e.repeat 排除系统长按自动重复；每次独立按 E 都是"新一轮按下"
    if (cmdHeld && isEKey(e) && !e.repeat) {
      pressedE = true;
      e.preventDefault();
      e.stopPropagation();
      if (!active || emptyMode) {
        if (emptyMode) hide();
        loadItems();          // 第一次（或空态后再按）：弹列表高亮第 0 项
      } else {
        move(1);              // 之后每次独立按 E：推进高亮
      }
      return;
    }
    if (!active || emptyMode) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { move(1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { move(-1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Escape") { hide(); e.preventDefault(); e.stopPropagation(); }
  }

  function onKeyUp(e) {
    if (listMode !== true) return;
    // 松开 E：什么都不做（不切、不复位 eInFlight——已删除，靠 repeat 判断）
    if (isEKey(e) && cmdHeld) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (isModKey(e)) {
      const wasCmd = cmdHeld;
      cmdHeld = false;
      // 松开 ⌘ = 确认切换：本轮确按过 E 且列表非空态才动作（默认切第0项=最近）。
      if (wasCmd && pressedE && active && !emptyMode && items.length) {
        done(index);
        e.preventDefault();
        e.stopPropagation();
      }
      pressedE = false;
      if (emptyMode) hide();  // 空态松开 ⌘ 直接收掉提示
    }
  }

  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);

  // 点遮罩关闭
  document.addEventListener("mousedown", (e) => {
    if (active && e.target === overlayEl) hide();
  }, true);

  // background 探测：确认 overlay 已注入（B 模式下 background 不再兜底切换）
  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "rt-probe") {
      // 实时读模式：列表模式开启 → overlay 接管；否则 → background 兜底切换
      return currentMode().then((m) => ({ injected: m.listMode }));
    }
    return undefined;
  });
})();
