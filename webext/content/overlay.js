// Recent Tabs overlay —— 列表模式（B）：Alt+Tab 式交互
// 按住 ⌘ 连按 E：第一次按 E = 弹出纵向最近列表并高亮前一个；再按 E = 高亮推进；
// 松开 E = 不切换；松开 ⌘ = 切到当前高亮项；Esc = 取消。
// 仅当设置「显示最近标签列表」开启时接管按键；默认模式（A）下完全静默。

(() => {
  if (window.__rtOverlayLoaded) return;
  window.__rtOverlayLoaded = true;

  const MAX_SHOW_FALLBACK = 15;
  let overlayEl = null;
  let items = [];
  let index = 0;
  let active = false;      // 列表是否显示
  let cmdHeld = false;     // ⌘/Ctrl 是否按住
  let eInFlight = false;   // E 当前是否按下中（防 OS 重复触发）
  let pressedE = false;    // 本轮按住 ⌘ 期间是否按过 E（避免"只按⌘松开"误切历史残留）
  let listMode = null;     // null = 未初始化

  // 读取模式开关 + 队列长度；开启才接线
  let mruSize = 8;
  function initMode() {
    browser.storage.local.get("rtOptions").then((r) => {
      const o = r.rtOptions || {};
      listMode = !!o.listMode;
      if (Number.isInteger(o.mruSize)) mruSize = Math.min(10, Math.max(2, o.mruSize));
    }).catch(() => { listMode = false; });
  }
  initMode();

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

  function hide() {
    if (!overlayEl) return;
    overlayEl.style.display = "none";
    active = false;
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
    try {
      const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: mruSize });
      items = (resp && resp.recents) || [];
    } catch (_) { items = []; }
    if (!items.length) { hide(); return; }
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

  function onKeyDown(e) {
    if (listMode !== true) return;
    // 修饰键本身
    if (isModKey(e)) {
      cmdHeld = true;
      return;
    }
    // ⌘ 按住 + E
    if (cmdHeld && isEKey(e) && !eInFlight) {
      eInFlight = true;
      pressedE = true;
      e.preventDefault();
      e.stopPropagation();
      if (!active) {
        loadItems();            // 第一次：弹列表，高亮第 0 项（最近标签）
      } else {
        move(1);                // 之后：推进
      }
      return;
    }
    if (!active) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { move(1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { move(-1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Escape") { hide(); e.preventDefault(); e.stopPropagation(); }
  }

  function onKeyUp(e) {
    if (listMode !== true) return;
    if (isEKey(e) && cmdHeld) {
      eInFlight = false;        // 松开 E：不切换，只是复位（允许再按 E 推进）
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (isModKey(e)) {
      const wasCmd = cmdHeld;
      cmdHeld = false;
      eInFlight = false;
      // 松开 ⌘ = 确认切换：本轮确按过 E 才动作（默认切第0项=最近）。
      // 从未按过 E（单纯按了一下 ⌘）则只复位，不误切历史。
      if (wasCmd && pressedE && items.length) {
        done(index);
        e.preventDefault();
        e.stopPropagation();
      }
      pressedE = false;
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
      // 若尚未读完 storage，按开启处理（宁可走 overlay 逻辑避免双切）
      return Promise.resolve({ injected: listMode !== false });
    }
    return undefined;
  });
})();
