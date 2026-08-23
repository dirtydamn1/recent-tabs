# Recent Tabs — Safari 最近标签切换器

> 键盘驱动的 Safari 标签页 MRU（Most Recently Used，最近使用）切换扩展。
> 在网页内按住快捷键弹出最近标签列表，或快速按下在两个最近标签间往返——像操作系统的 Alt+Tab。

## 特性

- **⌘E 快捷切换**：快速按下 ⌘E，立即在「最近两个标签」间往返切换
- **列表模式**（可选）：按住 ⌘E 弹出纵向最近标签列表，支持连按 E 推进、方向键选择、松开 ⌘E 确认切换
- **标签页组感知**：列表只显示当前窗口/标签页组内的标签，切换标签组互不污染
- **极简设置**：工具栏扩展图标弹出设置面板——列表模式开关 + 队列长度（2~10，默认 8）
- **纯本地**：无任何网络请求，无数据收集；MRU 存于 `browser.storage.local`
- **原生上架形态**：Web Extension 打包为沙盒容器 App，可直接走 App Store

## 使用

### 快速上手

1. 安装 `Recent Tabs.app` 后打开一次（注册到 Safari）
2. Safari → 设置 → 扩展 → 启用「Recent Tabs Extension」
3. 默认快捷键 **⌘E**

### 两种模式

| 模式 | 行为 |
|---|---|
| **默认模式**（列表模式关闭） | 按一下 ⌘E 立即切到最近的非当前标签；再按切回（两个标签间往返） |
| **列表模式**（设置开启） | 按住 ⌘E 弹出纵向列表（高亮停在第二项=最近的非当前）→ 连按 E 推进高亮 / ↑↓ 挪 → 松开 ⌘E 切到高亮项；Esc 取消 |

### 设置面板（点工具栏 ⇥ 图标）

- **快捷键**：显示当前生效快捷键（只读，Safari 固定）
- **模式**：开启「显示最近标签列表」进入列表模式（开启后出现「数量」滑块）
- **数量**：最近标签队列长度，横向滑块 2~10，默认 8；修改会清空当前队列并提示重新记录
- **打开 Safari 设置…**：跳转到 Safari 扩展设置页

## 支持的浏览器与系统

**Safari（Web Extension MV3）**。代码基于浏览器标准 API，理论上可迁移 Chrome/Firefox，但快捷键系统差异需另行适配。

**macOS 系统兼容性**：
- **开发构建环境**：macOS 26（Tahoe）+ Xcode 26
- **运行支持**：macOS 11（Big Sur）及以上——Safari Web Extension 机制自 Big Sur 起可用，代码中已做 `#available` 分版本适配（最老分支 macOS 11）
- **声明的最低系统版本**：App target 为 macOS 10.14（Mojave，声明宽松），实际功能边界以 macOS 11 为准
- **上架提示**：App Store 提交时"最低系统版本"以工程 `MACOSX_DEPLOYMENT_TARGET` 为准，如需收窄支持范围（如仅 13+）可调整两处 pbxproj

## 已知限制（平台边界）

- **无缩略图**：Web Extension 没有获取其它标签页截图的 API（`safari` 的缩略图能力属 App Extension 私有），列表仅显示 favicon + 标题。favicon 缺失时回退站点 `/favicon.ico`。
- **地址栏 / 起始页 / 浏览器内置页**：不注入 overlay，列表模式退化为 background 直接切换。

## 项目结构

```
RecentTabs/
├── webext/                          # 扩展源代码（唯一编辑点，单一事实来源）
│   ├── manifest.json                # 扩展配置：版本、权限、快捷键、action
│   ├── background.js                # 后台：MRU 记录、⌘E 切换、popup 数据源
│   ├── content/
│   │   └── overlay.js               # 页面内脚本：列表模式 Alt+Tab 交互
│   ├── popup/                       # 工具栏设置面板（HTML/CSS/JS）
│   │   ├── popup.html
│   │   ├── popup.js
│   │   └── popup.css
│   └── icons/                       # 扩展图标
├── xcode/
│   └── Recent Tabs/                 # Xcode 容器 App 工程（打包/上架形态）
│       ├── Recent Tabs.xcodeproj    # 工程文件，直接引用 webext 源目录
│       ├── Recent Tabs/             # 容器 App（纯宿主后台，承载扩展 + 主程序资源）
│       └── Recent Tabs Extension/   # 扩展 target（SafariWebExtensionHandler 桥接）
└── build/                           # 构建产物（gitignore，构建后即清）
```

> **关键约定**：`webext/` 是扩展功能代码（background/overlay/popup）的唯一编辑点，Xcode 工程引用该源目录，构建自动取最新。**主程序资源不在 webext/**——`xcode/Recent Tabs/Recent Tabs/` 下的 `AppDelegate.swift`、`Main.html`、`Script.js`、`Resources/` 是容器 App 自身的内容（如主程序窗口文案），需要时直接改那里，两者都会随构建一起打包。

## 工作原理

```
用户按 ⌘E（或按住）
  ↓
Safari 触发 browser.commands（background 进程）
  ├─ 默认模式 → toggleSwitch()：取 MRU 栈最近的非当前标签 → 激活
  └─ 列表模式 → 注入/唤醒 overlay → 页面内弹列表（Alt+Tab 手感）
        └─ 松开 ⌘E → 激活高亮标签

MRU 记录：tabs.onActivated / onCreated 时把 tabId 置顶队列，
          上限=用户设置（默认 8）
窗口过滤：get-recents / toggleSwitch 只返回/切换当前窗口（标签组）内标签
```

## 开发 / 构建 / 部署

环境：macOS 26、Xcode 26.6

```bash
# 1. 修改代码（只改 webext/）
# 2. 版本升级：每次部署必须升小版本（第三段），同步两处：
#    - webext/manifest.json 的 version
#    - xcode/Recent Tabs.xcodeproj 的 MARKETING_VERSION / CURRENT_PROJECT_VERSION

# 3. 构建，构建后得到直接能跑的.app，./build/DerivedData/Build/Products/Release/Recent Tabs.app
export PATH="/Applications/Xcode.app/Contents/Developer/usr/bin:$PATH"
cd xcode/Recent\ Tabs
xcodebuild \
  -project "Recent Tabs.xcodeproj" \
  -scheme "Recent Tabs" \
  -configuration Release \
  -derivedDataPath ../../build/DerivedData \
  DEVELOPMENT_TEAM=你的TeamID \
  CODE_SIGN_IDENTITY="Apple Development" \
  build

# 4. 打包 DMG（对外分发）：推荐直接用一键脚本（构建→打包→注销注册→清产物）
bash scripts/build_dmg.sh
#    或手动：
#    WORK=/tmp/rt_dmg_build; mkdir -p "$WORK"
#    cp -R "./build/DerivedData/Build/Products/Release/Recent Tabs.app" "$WORK/"
#    ln -s /Applications "$WORK/Applications"
#    hdiutil create -volname "Recent Tabs" -srcfolder "$WORK" -ov -format UDZO ~/Downloads/RecentTabs-<版本>.dmg

# 5. 分发：不部署到本机 /Applications —— 用户自行双击 DMG 拖入 Applications
#    ⚠️ 构建产物用后即清（删除 build/DerivedData 并注销其 LS 注册），
#       否则 xcodebuild 自动注册 build 路径，Safari 会出现幽灵扩展/重复图标
#    lsregister 路径可用: find /System/Library -name lsregister -type f | head -1
```

> ⚠️ 每次部署**必须升小版本号**（如 1.3.6 → 1.3.7），否则 Safari 缓存旧版本不刷新。

## 版本历史

- **v1.3.19** — 主程序窗口文案彻底中文化（修复 Script.js 运行时用英文覆盖 Main.html 的问题）；default_icon 明确工具栏图标尺寸
- **v1.3.16-18** — 图标多次迭代（Exchange-2 几何交换符号）；工具栏图标改为纯黑透明线稿（模板风格，自动适配深浅色）
- **v1.3.10-15** — 去除状态栏入口（主程序退居纯宿主）；列表层级置顶（dialog.showModal Top Layer）；空标签页兜底切换；窗口（标签页组）过滤
- **v1.3.6-9** — 窗口（标签页组）过滤：列表/切换只作用于当前窗口；dialog 显隐与居中修正
- **v1.3.x** — 列表模式 Alt+Tab 交互、动态注入、MRU 队列长度设置、新开标签补记
- **v1.2.x** — 双模式重构（背景切换 / 列表 overlay）、popup 纯设置面板、native messaging 打开 Safari 设置

## License

未定（私有项目 / 待上架）。如开源，作者署名 `dirtydamn`。
