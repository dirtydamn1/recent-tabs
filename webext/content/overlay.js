// RecentTabs overlay —— 按住 ⌘E 浮出横向选择器（Windows Alt-Tab 式）
// 只注入网页焦点下可用的页面；地址栏/Start Page 等由 background 命令兜底。

(() => {
  if (window.__rtOverlayLoaded) return;
  window.__rtOverlayLoaded = true;

  const HOLD_MS = 280;          // 按住超过该时长视为"选择器模式"
  let t0 = 0;
  let holdTimer = null;
  let overlayEl = null;
  let items = [];
  let index = 0;
  let active = false;

  const isModE = (e) => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "e" && !e.altKey;

  // ---------- 渲染 ----------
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
    const strip = document.createElement("div");
    strip.id = "__rt_strip";
    strip.style.cssText = [
      "display:flex;gap:10px;align-items:stretch;",
      "background:rgba(240,240,244,0.96);border:1px solid rgba(0,0,0,0.08);",
      "border-radius:16px;padding:14px;box-shadow:0 18px 50px rgba(0,0,0,0.35);",
      "max-width:min(86vw,1100px);overflow-x:auto;"
    ].join("");
    o.appendChild(strip);
    document.documentElement.appendChild(o);
    overlayEl = o;
    return o;
  }

  function cardFor(tab, i) {
    const c = document.createElement("div");
    c.dataset.i = i;
    c.style.cssText = [
      "flex:0 0 128px;width:128px;height:108px;cursor:pointer;",
      "border-radius:10px;border:2px solid transparent;",
      "background:#fff;overflow:hidden;position:relative;",
      "display:flex;flex-direction:column;"
    ].join("");
    // 图区：favicon 大卡（无页面截图，走 favicon）或缩略图占位
    const imgArea = document.createElement("div");
    imgArea.style.cssText = "flex:1;display:flex;align-items:center;justify-content:center;background:#f4f4f7;";
    const img = document.createElement("img");
    if (tab.favIconUrl) {
      img.src = tab.favIconUrl;
      img.style.cssText = "width:36px;height:36px;";
    } else {
      img.src = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
      img.style.display = "none";
    }
    imgArea.appendChild(img);
    c.appendChild(imgArea);
    const title = document.createElement("div");
    title.textContent = tab.title || "(空标签)";
    title.style.cssText = "padding:6px 8px;font-size:11px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#1d1d1f;";
    c.appendChild(title);
    c.addEventListener("click", () => { done(i, true); });
    return c;
  }

  function show() {
    const o = ensureOverlay();
    o.style.display = "flex";
    const strip = o.querySelector("#__rt_strip");
    strip.innerHTML = "";
    items.forEach((t, i) => strip.appendChild(cardFor(t, i)));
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
    const strip = overlayEl.querySelector("#__rt_strip");
    Array.from(strip.children).forEach((c, k) => {
      if (k === index) {
        c.style.borderColor = "#007aff";
        c.style.transform = "scale(1.06)";
      } else {
        c.style.borderColor = "transparent";
        c.style.transform = "scale(1)";
      }
    });
    const el = strip.children[index];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function move(dir) { if (active) setIndex(index + dir); }

  function done(i, clicked) {
    if (!items[i]) return;
    const tid = items[i].id;
    hide();
    browser.runtime.sendMessage({ type: "activate", tabId: tid }).catch(() => {});
  }

  function quickSwitchFallback() {
    browser.runtime.sendMessage({ type: "quick-switch" }).catch(() => {});
  }

  async function loadItems() {
    try {
      const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: 12 });
      items = (resp && resp.recents) || [];
    } catch (_) { items = []; }
    if (!items.length) { hide(); return; }
    index = 0;
    show();
  }

  // ---------- 键盘 ----------
  document.addEventListener("keydown", (e) => {
    if (isModE(e)) {
      if (t0) return; // 已在 hold 计时
      t0 = Date.now();
      holdTimer = setTimeout(() => { loadItems(); }, HOLD_MS);
      return;
    }
    if (!active) return;
    if (e.key === "ArrowRight") { move(1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "ArrowLeft") { move(-1); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "Escape") { hide(); e.preventDefault(); e.stopPropagation(); }
  }, true);

  document.addEventListener("keyup", (e) => {
    if (!isModE(e)) return;
    const held = Date.now() - t0;
    t0 = 0;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (active) {
      // 松开 = 确认当前项
      done(index);
    } else if (held < HOLD_MS) {
      // 快速点按 = 直接切最近标签（与 background 命令保持一致）
      quickSwitchFallback();
    }
    e.preventDefault(); e.stopPropagation();
  }, true);

  // 点遮罩关闭
  document.addEventListener("mousedown", (e) => {
    if (active && e.target === overlayEl) { hide(); }
  }, true);

  // background 探测：确认 overlay 已注入（此时由它接管按键，background 不动作）
  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "rt-probe") return Promise.resolve({ injected: true });
    return undefined;
  });
})();
