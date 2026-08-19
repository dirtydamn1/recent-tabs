//
//  AppDelegate.swift
//  Recent Tabs
//
//  Created by dirtydamn on 2026/8/19.
//

import Cocoa
import SafariServices

@main
class AppDelegate: NSObject, NSApplicationDelegate {

    private var statusItem: NSStatusItem?

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMenuBar()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    // MARK: - 菜单栏入口（⇥ 图标）
    private func setupMenuBar() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem = item
        if let btn = item.button {
            btn.image = NSImage(systemSymbolName: "rectangle.2.swap", accessibilityDescription: "Recent Tabs")
            btn.image?.isTemplate = true
        }
        let menu = NSMenu()

        let showList = NSMenuItem(title: "显示最近标签列表", action: #selector(showPopup), keyEquivalent: "")
        showList.target = self
        menu.addItem(showList)

        menu.addItem(.separator())

        let openSafari = NSMenuItem(title: "Safari 扩展设置…", action: #selector(openSafariExtensionPrefs), keyEquivalent: "")
        openSafari.target = self
        menu.addItem(openSafari)

        menu.addItem(.separator())

        let quit = NSMenuItem(title: "退出 Recent Tabs", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(quit)

        item.menu = menu
    }

    /// 打开 Safari 扩展设置页
    @objc private func openSafariExtensionPrefs() {
        SFSafariApplication.showPreferencesForExtension(
            withIdentifier: "com.recenttabs.Extension") { error in
                if let error {
                    NSLog("RecentTabs: open prefs failed: %@", error.localizedDescription)
                }
            }
    }

    /// 提示用户用工具栏 ⇥ 图标呼出列表（真实列表在 Safari 工具栏 popup）
    @objc private func showPopup() {
        NSApp.activate(ignoringOtherApps: true)
        if let win = NSApp.windows.first {
            win.makeKeyAndOrderFront(nil)
        }
    }
}
