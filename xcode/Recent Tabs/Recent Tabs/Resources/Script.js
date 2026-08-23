function show(enabled, useSettingsInsteadOfPreferences) {
    if (useSettingsInsteadOfPreferences) {
        document.getElementsByClassName('state-on')[0].innerText = "Recent Tabs 扩展当前已启用。你可以在 Safari 的「扩展」偏好设置中关闭它。";
        document.getElementsByClassName('state-off')[0].innerText = "Recent Tabs 扩展当前未启用。你可以在 Safari 的「扩展」偏好设置中开启它。";
        document.getElementsByClassName('state-unknown')[0].innerText = "可在 Safari 的「扩展」偏好设置中启用 Recent Tabs 扩展。";
        document.getElementsByClassName('open-preferences')[0].innerText = "退出并打开 Safari 扩展偏好设置…";
    }

    if (typeof enabled === "boolean") {
        document.body.classList.toggle(`state-on`, enabled);
        document.body.classList.toggle(`state-off`, !enabled);
    } else {
        document.body.classList.remove(`state-on`);
        document.body.classList.remove(`state-off`);
    }
}

function openPreferences() {
    webkit.messageHandlers.controller.postMessage("open-preferences");
}

document.querySelector("button.open-preferences").addEventListener("click", openPreferences);
