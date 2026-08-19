// Recent Tabs — Web Extension 后台 (MV3)
// 职责：RecentTabs 记录（tabs.onActivated）、⌘E 快速切换、popup 数据源、标签激活
// 纯本地：RecentTabs 存 browser.storage.local，无任何网络请求

const STORAGE_KEY = "rtOrder";
const MAX_RECENT = 30;

// ---------- RecentTabs 持久化 ----------
async function loadRecentTabs() {
  const r = await browser.storage.local.get(STORAGE_KEY);
  return Array.isArray(r[STORAGE_KEY]) ? r[STORAGE_KEY] : [];
}
async function saveRecentTabs(order) {
  await browser.storage.local.set({ [STORAGE_KEY]: order });
}

// 记录一次激活（tabId 置顶 + 去重）
async function recordRecent(tabId) {
  const order = await loadRecentTabs();
  const idx = order.indexOf(tabId);
  if (idx !== -1) order.splice(idx, 1);
  order.unshift(tabId);
  if (order.length > MAX_RECENT) order.length = MAX_RECENT;
  await saveRecentTabs(order);
}

async function removeFromRecentTabs(tabId) {
  const order = await loadRecentTabs();
  const idx = order.indexOf(tabId);
  if (idx !== -1) {
    order.splice(idx, 1);
    await saveRecentTabs(order);
  }
}

// ---------- 标签信息 ----------
async function tabInfo(tabId) {
  try {
    const t = await browser.tabs.get(tabId);
    return tabToModel(t);
  } catch (_) {
    return null; // 标签已关闭/不存在
  }
}

function tabToModel(t) {
  return {
    id: t.id,
    windowId: t.windowId,
    title: t.title || "",
    url: t.url || "",
    favIconUrl: t.favIconUrl || "",
    active: t.active || false
  };
}

// ---------- 事件：记录 RecentTabs ----------
browser.tabs.onActivated.addListener((info) => {
  recordRecent(info.tabId).catch(() => {});
});

browser.tabs.onRemoved.addListener((tabId) => {
  removeFromRecentTabs(tabId).catch(() => {});
});

// ---------- 激活标签（跨窗口） ----------
async function activateTab(tabId) {
  const info = await tabInfo(tabId);
  if (!info) return { ok: false, error: "tab gone" };
  try {
    // 激活窗口（若不在当前窗口/非前台），再切标签
    await browser.windows.update(info.windowId, { focused: true });
    await browser.tabs.update(tabId, { active: true });
    await recordRecent(tabId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

// ---------- ⌘E 快速切换（支持连按推进） ----------
// 语义（对齐 TabBack/ReTab）：
//   · 首次按：跳到 RecentTabs 栈中最近的“非当前”标签
//   · 1.5s 内连按：继续沿栈向后推进（更早的标签）
//   · 反向命令：沿反向推进
let lastNav = { stamp: 0, dir: 0, targetId: -1 };

async function aliveTabIds() {
  const order = await loadRecentTabs();
  const alive = [];
  for (const tid of order) {
    const info = await tabInfo(tid);
    if (info) alive.push(tid);
  }
  return alive;
}

async function navigate(dir) {
  let current = null;
  try {
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    current = tab;
  } catch (_) {}

  // 无论本次走没走，先记录当前激活，保证栈顶语义正确
  if (current && current.id != null) await recordRecent(current.id);

  const alive = await aliveTabIds();
  if (!alive.length) return { ok: false, error: "no recent tab" };
  const curPos = alive.indexOf(current && current.id);
  const now = Date.now();

  let pick;
  const isRapid = now - lastNav.stamp < 1500 && lastNav.dir === dir && lastNav.targetId != null;
  if (isRapid) {
    // 连按推进：从上次落点沿 dir 方向再走一格
    const start = alive.indexOf(lastNav.targetId);
    if (start !== -1) {
      let step = dir > 0 ? 1 : -1;
      let pos = start;
      for (let k = 0; k < alive.length; k++) {
        pos = (pos + step + alive.length) % alive.length;
        if (pos !== curPos) { pick = alive[pos]; break; }
      }
    }
  }
  if (pick == null) {
    // 首次 / 新方向：取最近的“非当前”标签（正方向从头找，反方向从尾找）
    for (let i = 0; i < alive.length; i++) {
      const idx = dir > 0 ? i : alive.length - 1 - i;
      if (idx !== curPos) { pick = alive[idx]; break; }
    }
  }
  if (pick == null) return { ok: false, error: "no other tab" };

  const r = await activateTab(pick);
  if (r.ok) lastNav = { stamp: now, dir, targetId: pick };
  return r;
}

const quickSwitch = () => navigate(1);
const reverseSwitch = () => navigate(-1);

// ---------- 命令入口 ----------
// 关键：网页焦点下 content script(overlay.js) 已接管 ⌘E（含快速点按），
// background 若再响应会造成双切换。因此这里先探测当前活动页是否被注入：
// 注入过 → 交给 overlay 处理（不再动作）；未注入（地址栏/Start Page/新标签）→ 兜底快速切换。
browser.commands.onCommand.addListener((command) => {
  if (command === "quick-switch" || command === "reverse-switch") {
    handleCommandWithOverlayProbe(command);
  }
});

async function handleCommandWithOverlayProbe(command) {
  try {
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && tab.id != null) {
      const resp = await browser.tabs.sendMessage(tab.id, { type: "rt-probe" }).catch(() => null);
      // 若页面回包说明 overlay 已接管该按键（它自己会处理快速点按/长按）
      if (resp && resp.injected) return;
    }
  } catch (_) {}
  // 无注入（或探测失败）→ background 兜底
  const fn = command === "reverse-switch" ? reverseSwitch : quickSwitch;
  fn().then((r) => {
    if (!r.ok) console.log("[RT] command skipped:", r.error);
  });
}

// ---------- popup / overlay 数据源与命令 ----------
browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg && msg.type === "get-recents") {
      const order = await loadRecentTabs();
      const limit = (msg.limit || 20);
      const out = [];
      for (const tid of order) {
        if (out.length >= limit) break;
        const info = await tabInfo(tid);
        if (info) out.push(info);
      }
      return { recents: out };
    }
    if (msg && msg.type === "activate") {
      return activateTab(msg.tabId);
    }
    if (msg && msg.type === "quick-switch") {
      // 来自 content script 的快速点按（网页焦点下由 overlay 判定"快按"）
      return quickSwitch();
    }
    return { ok: false, error: "unknown" };
  })().then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true; // 异步响应
});

console.log("[RT] background loaded");
