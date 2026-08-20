//
//  AppDelegate.swift
//  Recent Tabs
//
//  Created by dirtydamn on 2026/8/19.
//

import Cocoa

@main
class AppDelegate: NSObject, NSApplicationDelegate {

    func applicationDidFinishLaunching(_ notification: Notification) {
        // 无状态栏、无窗口 —— 主程序仅作为 Safari 扩展的宿主容器驻留后台。
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }
}
