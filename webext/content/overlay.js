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
  let emptyMode = false;   // 队列为空：弹空态而非真列表
  let active = false;      // 浮层是否显示（含空态）
  let cmdHeld = false;     // ⌘/Ctrl 是否按住（仅用于松开 ⌘ 判定；触发用 e.metaKey）
  let pressedE = false;    // 本轮按住 ⌘ 期间是否按过 E
  let listMode = false;    // 模式开关（用 storage.onChanged 实时同步，不用异步读）

  // ---------- 模式：启动读一次 + storage.onChanged 实时同步 ----------
  async function refreshMode() {
    try {
      const r = await browser.storage.local.get("rtOptions");
      const o = r.rtOptions || {};
      listMode = !!o.listMode;
      if (emptyMode && !listMode) hide();
    } catch (_) { listMode = false; }
  }
  refreshMode();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.rtOptions) refreshMode();
  });

  // ---------- 渲染（纵向列表） ----------
  // 用 <dialog>.showModal() —— 浏览器原生 Top Layer，任何网页元素（含弹窗/dialog/popover）都压不过它。
  // 关键：dialog 绝不设 display（显隐完全由 showModal()/close() 原生控制，默认 display:none，close 后必隐藏）。
  // 居中：dialog 内部一个全屏 flex wrapper 负责（align-items/justify-content center）。
  function ensureOverlay() {
    if (overlayEl) return overlayEl;
    const o = document.createElement("dialog");
    o.id = "__rt_overlay";
    // 不设 display：显隐完全交 showModal()/close() 原生控制（close 后必隐藏，无残留）。
    // 军师修复：显式钉死 dialog 为「透明全屏容器」——Safari 的 UA 默认样式会给 dialog
    // 注入 width:fit-content / 边框 / 背景 / margin 等，不覆盖时 dialog 会被拉成「一个框」，
    // 列表 box 随之偏到角上。这里用 100vw/100vh + margin:0 强制全屏透明，由内部 flex 决定内容位置。
    o.style.cssText = [
      "position:fixed;left:0;top:0;width:100vw;height:100vh;",
      "margin:0;padding:0;border:0;background:transparent;",
      "max-width:none;max-height:none;overflow:visible;"
    ].join("");
    const wrap = document.createElement("div");
    wrap.style.cssText = [
      "width:100%;height:100%;",
      "display:flex;align-items:center;justify-content:center;"
    ].join("");
    const box = document.createElement("div");
    box.id = "__rt_list";
    box.style.cssText = [
      "background:rgba(248,248,250,0.98);border:1px solid rgba(0,0,0,0.08);",
      "border-radius:14px;padding:8px;box-shadow:0 18px 50px rgba(0,0,0,0.35);",
      "width:min(72vw,420px);max-width:none;max-height:70vh;overflow-y:auto;",
      "font-family:-apple-system,'PingFang SC','Helvetica Neue',sans-serif;"
    ].join("");
    wrap.appendChild(box);
    o.appendChild(wrap);
    document.documentElement.appendChild(o);
    // 遮罩背景用 ::backdrop（dialog 的 Top-Layer 背景层），半透明模糊 + 点击关闭
    const style = document.createElement("style");
    style.textContent = "#__rt_overlay::backdrop { background: rgba(20,20,24,0.35); backdrop-filter: blur(2px); }";
    o.appendChild(style);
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
    const favBase = (tab.favIconUrl || "").trim();
    let fallbackSrc = "";
    try {
      if (tab.url) fallbackSrc = new URL(tab.url).origin + "/favicon.ico";
    } catch (_) {}
    ico.style.cssText = "width:18px;height:18px;flex-shrink:0;";
    if (favBase) {
      ico.src = favBase;
      ico.onerror = () => {
        if (fallbackSrc) { ico.src = fallbackSrc; ico.onerror = () => { ico.style.visibility = "hidden"; }; }
        else ico.style.visibility = "hidden";
      };
    } else if (fallbackSrc) {
      ico.src = fallbackSrc;
      ico.onerror = () => { ico.style.visibility = "hidden"; };
    } else {
      ico.style.cssText += "border-radius:4px;background:#c7c7d1;";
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
    emptyMode = false;
    if (!o.open) o.showModal();   // Top Layer 弹出
    box.innerHTML = "";
    items.forEach((t, i) => box.appendChild(rowFor(t, i)));
    setIndex(index);
    active = true;
  }

  function showEmpty() {
    const o = ensureOverlay();
    if (!o || !o.querySelector("#__rt_list")) return;
    const box = o.querySelector("#__rt_list");
    if (!o.open) o.showModal();   // Top Layer 弹出
    emptyMode = true;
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
    if (overlayEl.open) overlayEl.close();   // 退出 Top Layer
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

  function move(dir) { if (active && !emptyMode) setIndex(index + dir); }

  function done(i) {
    if (!items[i]) return;
    const tid = items[i].id;
    hide();
    browser.runtime.sendMessage({ type: "activate", tabId: tid }).catch(() => {});
  }

  async function loadItems() {
    try {
      const r = await browser.storage.local.get("rtOptions");
      const o = r.rtOptions || {};
      const mruSize = Number.isInteger(o.mruSize) ? Math.min(10, Math.max(2, o.mruSize)) : 8;
      const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: mruSize });
      items = (resp && resp.recents) || [];
    } catch (_) { items = []; }
    if (!items.length) { showEmpty(); return; }
    // 列表首位 = 当前页（MRU 置顶）；默认高亮第 2 项 = 最近的非当前目标
    index = (items.length > 1) ? 1 : 0;
    show();
  }

  // ---------- Alt+Tab 状态机（纯同步，用 e.metaKey 直接判定） ----------
  // 按住 ⌘ 时按 E：第一次弹列表高亮第 0 项，之后每次再按 E 推进一格
  // 松开 E：不切换；松开 ⌘：切到当前高亮项
  function metaHeld(e) { return e.metaKey || e.ctrlKey; }
  function isModKey(e) { return e.key === "Meta" || e.key === "Control"; }
  function isEKey(e) { return (e.key || "").toLowerCase() === "e" && !e.altKey; }

  function onKeyDown(e) {
    if (!listMode) return;                 // 列表模式未开：静默（交给 commands 兜底）
    if (isModKey(e)) { cmdHeld = true; return; }   // 按住 ⌘/Ctrl 本身
    // ⌘ 按住 + 按 E（连续点击都用 metaKey 判定，不依赖 cmdHeld 时序）
    if (metaHeld(e) && isEKey(e) && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      if (!active) {
        pressedE = true;
        loadItems();                        // 第一次：弹列表高亮第 0 项
      } else if (!emptyMode) {
        pressedE = true;
        move(1);                            // 之后每次独立按 E：推进高亮
      }
      return;
    }
    if (!active) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { move(1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { move(-1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Escape") { hide(); e.preventDefault(); e.stopPropagation(); }
  }

  function onKeyUp(e) {
    if (!listMode) return;
    if (isModKey(e)) {
      cmdHeld = false;
      // 松开 ⌘ = 确认切换：若列表已显示（active）就直接切当前高亮（含 rt-open 动态注入场景：
      // 该场景按住 ⌘ 期间脚本才注入，pressedE 可能没记录，但也应确认）。
      if (active && !emptyMode && items.length) {
        done(index);
        e.preventDefault();
        e.stopPropagation();
      }
      pressedE = false;
      if (emptyMode) hide();               // 空态松开 ⌘ 直接收提示
      return;
    }
    // 松开 E：不切换（只阻止页面默认行为，避免干扰）
    if (isEKey(e) && metaHeld(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);

  // 点遮罩关闭
  document.addEventListener("mousedown", (e) => {
    if (active && e.target === overlayEl) hide();
  }, true);

  // dialog 的 Esc(取消) 事件：阻止其自带行为，统一走我们的 hide（避免双处理）
  document.addEventListener("cancel", (e) => {
    if (e.target === overlayEl) { e.preventDefault(); hide(); }
  }, true);

  // background 探测 / 通知：rt-probe=是否接管；rt-open=background 刚动态注入，请弹列表
  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "rt-probe") {
      return Promise.resolve({ injected: listMode });
    }
    if (msg && msg.type === "rt-open" && listMode) {
      loadItems();   // background 注入后立即打开列表（此时键盘尚未接管，直接弹）
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });
})();
