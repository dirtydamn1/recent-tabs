// Recent Tabs overlay —— 列表模式（B）：按住 ⌘E 弹出页面中纵向最近标签列表，松开切换
// 仅当设置「显示最近标签列表」开启时本脚本接管按键；默认模式（A）下完全静默。
// 纯 content script：keydown 开始计时 → 超过阈值弹列表 → ←/↑↓ 选 → keyup 确认切。

(() => {
  if (window.__rtOverlayLoaded) return;
  window.__rtOverlayLoaded = true;

  const HOLD_MS = 260;
  const MAX_SHOW = 15;
  let t0 = 0;
  let holdTimer = null;
  let overlayEl = null;
  let items = [];
  let index = 0;
  let active = false;
  let listMode = false;

  const isCmdE = (e) => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e" && !e.altKey;

  // 读取模式开关；若未启用则完全退出接线
  browser.storage.local.get("rtOptions").then((r) => {
    const o = r.rtOptions || {};
    listMode = !!o.listMode;
  }).catch(() => {});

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
    o.style.display = "flex";
    const box = o.querySelector("#__rt_list");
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
    index = (i + items.length) % items.length;
    const box = overlayEl.querySelector("#__rt_list");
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

  function done(i, clicked) {
    if (!items[i]) return;
    const tid = items[i].id;
    hide();
    browser.runtime.sendMessage({ type: "activate", tabId: tid }).catch(() => {});
  }

  async function loadItems() {
    try {
      const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: MAX_SHOW });
      items = (resp && resp.recents) || [];
    } catch (_) { items = []; }
    if (!items.length) { hide(); return; }
    index = 0;
    show();
  }

  // ---------- 键盘 ----------
  function onKeyDown(e) {
    if (!listMode) return;
    if (isCmdE(e)) {
      if (t0) return;
      t0 = Date.now();
      holdTimer = setTimeout(() => { loadItems(); }, HOLD_MS);
      return;
    }
    if (!active) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { move(1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { move(-1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Escape") { hide(); e.preventDefault(); e.stopPropagation(); }
  }

  function onKeyUp(e) {
    if (!listMode || !isCmdE(e)) return;
    const held = Date.now() - t0;
    t0 = 0;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (active && items.length) {
      // 已弹列表：松开 = 确认当前项
      done(index);
      e.preventDefault(); e.stopPropagation();
    }
    // 未弹列表（快按）：由 background commands 处理 A 模式切换，这里不动作
  }

  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);

  // 点遮罩关闭
  document.addEventListener("mousedown", (e) => {
    if (active && e.target === overlayEl) { hide(); }
  }, true);

  // background 探测：确认 overlay 已注入（B 模式下 background 不再兜底切换）
  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "rt-probe") {
      return Promise.resolve({ injected: !!listMode });
    }
    return undefined;
  });
})();
