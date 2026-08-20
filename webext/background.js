// Recent Tabs — Web Extension 后台 (MV3)
// 职责：MRU 记录（tabs.onActivated）、⌘E 切换、popup 数据源、标签激活
// 双模式：
//   A. 默认（设置「显示最近标签列表」关）：⌘E 只在最近两个标签间来回切
//   B. 列表模式（设置开）：⌘E 由 content script overlay 接管（弹出纵向列表，松开切换）
// 纯本地：MRU 存 browser.storage.local，无任何网络请求

const STORAGE_KEY = "rtOrder";
const OPTIONS_KEY = "rtOptions";

// ---------- 选项 ----------
const DEFAULT_MRU_SIZE = 8;

async function loadOptions() {
  const r = await browser.storage.local.get(OPTIONS_KEY);
  const o = r[OPTIONS_KEY] || {};
  const mruSize = Number.isInteger(o.mruSize) ? o.mruSize : DEFAULT_MRU_SIZE;
  return {
    listMode: !!o.listMode,
    mruSize: Math.min(10, Math.max(2, mruSize))   // 硬夹到 [2,10]
  };
}

// ---------- MRU 持久化 ----------
async function loadRecentTabs() {
  const r = await browser.storage.local.get(STORAGE_KEY);
  return Array.isArray(r[STORAGE_KEY]) ? r[STORAGE_KEY] : [];
}
async function saveRecentTabs(order) {
  await browser.storage.local.set({ [STORAGE_KEY]: order });
}

// 记录一次激活（tabId 置顶 + 去重），上限 = 用户设置的 mruSize（默认 8，范围 2-10）
async function recordRecent(tabId) {
  const order = await loadRecentTabs();
  const idx = order.indexOf(tabId);
  if (idx !== -1) order.splice(idx, 1);
  order.unshift(tabId);
  const { mruSize } = await loadOptions();
  if (order.length > mruSize) order.length = mruSize;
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
    return tabToModel(await browser.tabs.get(tabId));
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

// ---------- 事件：记录 MRU ----------
browser.tabs.onActivated.addListener((info) => {
  // 纯 MRU 记录。方案2：不做"切组检测清空"（有并发读写竞态），改为读取时按窗口过滤。
  recordRecent(info.tabId).catch(() => {});
  console.log("[RT-DIAG] activated", info.tabId);
});

browser.tabs.onCreated.addListener((tab) => {
  // 【问题2-方案A】新开标签也记入 MRU（Safari 新标签页可能不触发 onActivated，需 onCreated 补记）
  if (tab && tab.id != null) recordRecent(tab.id).catch(() => {});
  console.log("[RT-DIAG] created", tab ? tab.id : "?");
});

browser.tabs.onRemoved.addListener((tabId) => {
  removeFromRecentTabs(tabId).catch(() => {});
});

// 诊断日志缓冲（最近 200 条），存 storage，供排查/你查看
const DIAG_KEY = "_rtDiag";
async function appendDiag(type, data) {
  try {
    const r = await browser.storage.local.get(DIAG_KEY);
    const arr = Array.isArray(r[DIAG_KEY]) ? r[DIAG_KEY] : [];
    arr.push({ t: Date.now(), type, data });
    if (arr.length > 200) arr.splice(0, arr.length - 200);
    await browser.storage.local.set({ [DIAG_KEY]: arr });
  } catch (_) {}
}

// ---------- 激活标签（跨窗口） ----------
async function activateTab(tabId) {
  const info = await tabInfo(tabId);
  if (!info) return { ok: false, error: "tab gone" };
  try {
    await browser.windows.update(info.windowId, { focused: true });
    await browser.tabs.update(tabId, { active: true });
    await recordRecent(tabId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

// ---------- 默认模式（A）：最近两个标签来回切 ----------
// 语义：每次触发 = 切到 MRU 栈中最近的“非当前”标签。
// 因为 recordRecent 会把刚切的标签置顶，所以两次按压自然在最近两个间往返。
// 【方案2】只切换当前窗口/标签组内的标签，避免跳到别的窗口/组。
async function toggleSwitch() {
  let current = null;
  try {
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    current = tab;
  } catch (_) {}

  if (current && current.id != null) await recordRecent(current.id);

  const order = await loadRecentTabs();
  for (const tid of order) {
    if (current && tid === current.id) continue;
    const info = await tabInfo(tid);
    if (!info) continue;
    // 仅切当前窗口的标签（用 tab 的 windowId 校验）；非当前窗口/组的标签跳过
    if (current && current.windowId != null && info.windowId !== current.windowId) continue;
    return activateTab(tid);
  }
  return { ok: false, error: "no recent tab" };
}

// ---------- 命令入口 ----------
// B 模式：网页焦点由 overlay 接管（按压/松开都在 content script）；
//        background 的 onCommand 只对“未注入 overlay”的场景兜底切最近标签。
// A 模式：直接 toggleSwitch。
browser.commands.onCommand.addListener((command) => {
  if (command !== "quick-switch") return;
  handleCommand();
});

async function handleCommand() {
  const opts = await loadOptions();
  if (!opts.listMode) {
    toggleSwitch().then((r) => {
      if (!r.ok) console.log("[RT] toggle skipped:", r.error);
    });
    return;
  }
  // 列表模式：优先确保当前页有 overlay 可弹列表
  try {
    const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && tab.id != null) {
      // 1) 已注入 → overlay 接管（background 不动作）
      const resp = await browser.tabs.sendMessage(tab.id, { type: "rt-probe" }).catch(() => null);
      if (resp && resp.injected) return;
      // 2) 未注入 → 用 scripting 动态注入 overlay.js（无需刷新），再通知它弹列表
      try {
        await injectOverlayOnto(tab.id);
        // rt-open 必须确实送达才算 overlay 接管；失败（如空标签页/内置页注入假成功）→ 落兜底
        const opened = await browser.tabs.sendMessage(tab.id, { type: "rt-open" }).catch(() => null);
        if (opened && opened.ok) return;
      } catch (_) { /* 注入失败 → 走兜底 */ }
    }
  } catch (_) {}
  // 地址栏/Start Page 等无法注入场景 → 兜底切最近
  toggleSwitch().then((r) => {
    if (!r.ok) console.log("[RT] fallback toggle skipped:", r.error);
  });
}

async function injectOverlayOnto(tabId) {
  // 幂等：先检查是否已注入（executeScript 前 probe 一次，避免重复注入双弹）
  const probe = await browser.tabs.sendMessage(tabId, { type: "rt-probe" }).catch(() => null);
  if (probe && probe.injected) return;
  await browser.scripting.executeScript({
    target: { tabId },
    files: ["content/overlay.js"]
  });
}

// ---------- popup 数据源与命令 ----------
browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg && msg.type === "get-recents") {
      const order = await loadRecentTabs();
      const limit = (msg.limit || 20);
      // 【方案2】只返回当前窗口/标签组的标签——旧组/其它窗口的标签物理上不显示。
      // MRU 记录时不过滤，读取时过滤，彻底绕开"切组检测清空"的竞态与时序。
      let currentIds = null;
      try {
        const tabs = await browser.tabs.query({ currentWindow: true });
        currentIds = new Set(tabs.map((t) => t.id));
      } catch (_) {}
      const out = [];
      for (const tid of order) {
        if (out.length >= limit) break;
        if (currentIds && !currentIds.has(tid)) continue;  // 非当前窗口/组的标签跳过
        const info = await tabInfo(tid);
        if (info) out.push(info);
      }
      return { recents: out };
    }
    if (msg && msg.type === "activate") {
      return activateTab(msg.tabId);
    }
    if (msg && msg.type === "toggle-switch") {
      return toggleSwitch();
    }
    if (msg && msg.type === "get-options") {
      return loadOptions();
    }
    if (msg && msg.type === "get-diag") {
      const r = await browser.storage.local.get(DIAG_KEY);
      return { diag: Array.isArray(r[DIAG_KEY]) ? r[DIAG_KEY] : [] };
    }
    if (msg && msg.type === "clear-recents") {
      // 配置变更后清空 MRU：返回清除前是否非空（供 popup 决定是否提示"已重新记录"）
      const order = await loadRecentTabs();
      await saveRecentTabs([]);
      return { ok: true, hadRecents: order.length > 0 };
    }
    if (msg && msg.type === "set-options") {
      // 增量合并：只更新传入的字段，保留其它已存选项
      const pre = (await browser.storage.local.get(OPTIONS_KEY))[OPTIONS_KEY] || {};
      const patch = {};
      if (typeof msg.listMode === "boolean") patch.listMode = msg.listMode;
      const sz = Number(msg.mruSize);
      if (Number.isInteger(sz)) patch.mruSize = Math.min(10, Math.max(2, sz));
      const next = Object.assign({}, pre, patch);
      await browser.storage.local.set({ [OPTIONS_KEY]: next });
      return { ok: true, options: await loadOptions() };
    }
    return { ok: false, error: "unknown" };
  })().then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
  return true; // 异步响应
});

console.log("[RT] background loaded");
