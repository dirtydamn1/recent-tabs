// popup：拉取最近标签列表展示，点击激活
(async function init() {
  const listEl = document.getElementById("list");
  const emptyEl = document.getElementById("empty");
  const resp = await browser.runtime.sendMessage({ type: "get-recents", limit: 20 });

  const recents = (resp && resp.recents) || [];
  if (!recents.length) {
    emptyEl.classList.remove("hidden");
    return;
  }

  // 当前激活标签 id（用于高亮）
  let currentId = null;
  try {
    const [t] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    currentId = t && t.id;
  } catch (_) {}

  recents.forEach((t) => {
    const li = document.createElement("li");
    li.className = "item" + (t.id === currentId ? " current" : "");

    // favicon（无则用占位圆点）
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
      browser.runtime.sendMessage({ type: "activate", tabId: t.id }).then(() => {
        window.close();
      });
    });
    listEl.appendChild(li);
  });
})();
