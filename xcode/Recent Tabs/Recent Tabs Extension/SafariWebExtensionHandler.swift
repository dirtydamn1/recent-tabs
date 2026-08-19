//
//  SafariWebExtensionHandler.swift
//  Recent Tabs Extension
//
//  Created by dirtydamn on 2026/8/19.
//

import SafariServices
import os.log

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem

        let profile: UUID?
        if #available(iOS 17.0, macOS 14.0, *) {
            profile = request?.userInfo?[SFExtensionProfileKey] as? UUID
        } else {
            profile = request?.userInfo?["profile"] as? UUID
        }

        let message: Any?
        if #available(iOS 15.0, macOS 11.0, *) {
            message = request?.userInfo?[SFExtensionMessageKey]
        } else {
            message = request?.userInfo?["message"]
        }

        os_log(.default, "RecentTabs: received native message: %@ (profile: %@)",
               String(describing: message), profile?.uuidString ?? "none")

        // 消息模型字典
        var dict: [String: Any] = [:]
        if let msg = message as? [String: Any] { dict = msg }
        else if let msg = message as? String, let data = msg.data(using: .utf8),
                let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            dict = obj
        }

        let response = NSExtensionItem()

        if let type = dict["type"] as? String, type == "openPrefs" {
            // 打开 Safari → 设置 → 扩展，并选中 Recent Tabs
            SFSafariApplication.showPreferencesForExtension(
                withIdentifier: "com.recenttabs.Extension"
            ) { error in
                os_log(.default, "RecentTabs: showPreferencesForExtension error: %@",
                       error?.localizedDescription ?? "none")
            }
            if #available(iOS 15.0, macOS 11.0, *) {
                response.userInfo = [ SFExtensionMessageKey: [ "ok": true, "opened": true ] ]
            } else {
                response.userInfo = [ "message": [ "ok": true ] ]
            }
        } else {
            // 未知消息：回显（默认行为）
            if #available(iOS 15.0, macOS 11.0, *) {
                response.userInfo = [ SFExtensionMessageKey: [ "echo": message ] ]
            } else {
                response.userInfo = [ "message": [ "echo": message ] ]
            }
        }

        context.completeRequest(returningItems: [ response ], completionHandler: nil)
    }

}
