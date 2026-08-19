// popup：最近标签列表 + 设置（模式开关 / 快捷键说明）
(async function init() {
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");
  const settingsEl = document.getElementById("settings");
  const btnSettings = document.getElementById("btnSettings");
  const verEl = document.getElementById("ver");

  try {
    const m = browser.runtime.getManifest();
    verEl.textContent = "v" + m.version;
  } catch (_) {}

  let recents = [];

  async function refreshList() {
    const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: 20 });
    recents = (resp && resp.recents) || [];
    listEl.innerHTML = "";
    emptyEl.classList.toggle("hidden", recents.length > 0);
    if (!recents.length) return;

    let currentId = null;
    try {
      const [t] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
      currentId = t && t.id;
    } catch (_) {}

    recents.forEach((t) => {
      const li = document.createElement("li");
      li.className = "item" + (t.id === currentId ? " current" : "");
      if (t.favIconUrl) {
        const img = document.createElement("img");
        img.className = "favicon";
        img.src = t.favIconUrl;
        img.onerror = () => { img.style.visibility = "hidden"; };
        li.appendChild(img);
      } else {
        const dot = document.createElement("span");
        dot.className = "favicon dot";
        li.appendChild(dot);
      }
      const box = document.createElement("div");
      box.className = "text";
      const titleEl = document.createElement("div");
      titleEl.className = "title";
      titleEl.textContent = t.title || "(无标题)";
      const urlEl = document.createElement("div");
      urlEl.className = "url";
      try { urlEl.textContent = t.url ? new URL(t.url).hostname : ""; } catch (_) { urlEl.textContent = ""; }
      box.appendChild(titleEl);
      box.appendChild(urlEl);
      li.appendChild(box);
      li.addEventListener("click", () => {
        browser.runtime.sendMessage({ type: "activate", tabId: t.id }).then(() => window.close());
      });
      listEl.appendChild(li);
    });
  }

  // ---- 设置视图 ----
  const listModeInput = document.getElementById("listMode");
  async function loadOptions() {
    const resp = await browser.runtime.sendMessage({ type: "get-options" });
    if (resp && resp.listMode != null) listModeInput.checked = resp.listMode;
  }
  listModeInput.addEventListener("change", () => {
    browser.runtime.sendMessage({ type: "set-options", listMode: listModeInput.checked });
  });
  btnSettings.addEventListener("click", () => {
    settingsEl.classList.toggle("hidden");
    if (!settingsEl.classList.contains("hidden")) loadOptions();
  });

  await refreshList();
  await loadOptions();
})();
