# 题炼 1.2.0 逆向工程

对 Android 安装包 `题炼-1.2.0.apk` 的逆向分析存档：反编译源码、提取的前端资源、WebView 壳分析与比对结论。仅供学习、备份与安全审计用途。

## 一、基本信息

| 项目 | 值 |
| --- | --- |
| 应用名称 | 题炼 |
| 包名 | `com.tilian.app` |
| 版本名 / versionCode | 1.2.0 / 3 |
| 入口 Activity | `com.tilian.app.MainActivity` |
| minSdk / targetSdk / compileSdk | 26（Android 8.0）/ 34 / 35 |
| 文件大小 | 977,836 字节（约 955 KB） |
| APK SHA-256 | `bcb2701f945bb58f490c8335b270e91a2c9c8060842f73f875ad861a43819edc` |
| 签名方案 | APK Signature Scheme v2（v1 / v3 未启用），1 个签名者 |
| 签名证书 DN | `CN=Tilian Self Use, OU=Personal, O=Tilian, L=Local, ST=Local, C=CN` |
| 证书 SHA-256 | `b784379c0105961c266928fe41a31eebedd73c0f4b3136195c957b871c22200f` |
| 声明权限 | 无（AndroidManifest.xml 中没有任何 `<uses-permission>`） |
| 主要依赖 | `androidx.webkit:webkit:1.12.1`（唯一直接依赖）；Kotlin stdlib 等（传递依赖） |
| 应用形态 | 单 Activity + 全屏 WebView + 纯静态前端（`assets/www`），WebView 壳里跑的离线 PWA |

APK 组成：73 个 zip 条目，解包后 2,943,152 字节；其中 `classes.dex` 2,650,136 字节、`assets/www` 26 个文件共 258,688 字节、`resources.arsc` 20,356 字节。

## 二、逆向工具与步骤

```bash
# 1. 解包
unzip 题炼-1.2.0.apk -d apk_out

# 2. 清单与基本信息
aapt2 dump badging 题炼-1.2.0.apk
aapt2 dump xmltree --file AndroidManifest.xml 题炼-1.2.0.apk

# 3. DEX 反编译（jadx 1.5.7）
jadx -d jadx_out 题炼-1.2.0.apk

# 4. 签名信息
apksigner verify --print-certs --verbose 题炼-1.2.0.apk
```

- 应用自身代码**无混淆**，jadx 反编译完全可读；`com.tilian.app` 之下只有 `MainActivity` 与 `R` 两个类。
- 反编译过程中有 7 个来自 androidx / kotlin 库类的报错，不影响应用代码。
- `classes.dex` 其余内容均为 androidx.webkit、androidx.core、androidx.lifecycle、androidx.annotation 与 Kotlin 标准库。

## 三、整体架构

APK 里真正属于「题炼」的代码只有两部分：

1. **Java 壳**：`com.tilian.app.MainActivity`（144 行）+ 资源 `R`
2. **前端**：`assets/www` 下的完整静态站点（HTML / CSS / JS，无构建步骤，源码级可读）

启动链路：

```
MainActivity.onCreate()
  → new WebView(this)（纯代码创建，无布局 XML）
  → WebSettings 配置
  → WebViewAssetLoader 把 /assets/ 映射到 APK 的 assets 目录
  → loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
  → 前端 app.js boot()：initStore() 打开 IndexedDB → 按 location.hash 路由渲染
```

使用 `https://appassets.androidplatform.net` 虚拟域名（`WebViewAssetLoader`）：让本地 assets 以 https 安全来源提供给 WebView，IndexedDB / localStorage 才可用，同时避开 `file://` 的限制。这是 Android 官方推荐做法。

## 四、Android 壳（MainActivity）逐项分析

| 位置 | 行为 |
| --- | --- |
| `onCreate` | 状态栏颜色 `#F3F5F9`，`SYSTEM_UI_FLAG_LIGHT_STATUS_BAR`（8192）浅色状态栏；`new WebView(this)` 塞进全屏 FrameLayout，背景色 `#F3F5F9` |
| `WebSettings` | JavaScript 开、DOM Storage 开、Database 开；`allowFileAccess=false`、`allowContentAccess=true`；`mediaPlaybackRequiresUserGesture=true`；禁止缩放（含内置缩放控件）；`setTextZoom(100)` |
| 调试开关 | `WebView.setWebContentsDebuggingEnabled(true)` —— Release 包也开着 WebView 远程调试（详见「安全审计」） |
| `shouldInterceptRequest` | 交给 `WebViewAssetLoader`：`/assets/` 前缀 → `AssetsPathHandler`，直接从 APK 的 assets 读文件 |
| `shouldOverrideUrlLoading` | 同域（`appassets.androidplatform.net`）放行；其它 URL → `Intent.ACTION_VIEW` 交给系统浏览器 |
| `onShowFileChooser` | 打开系统文件选择器 `ACTION_OPEN_DOCUMENT`（`*/*`，允许多选），`onActivityResult(1001)` 回传 `Uri[]` 给网页 `<input type=file>`，用于选 HTML 题库 |
| `onBackPressed` | `webView.canGoBack()` 则 `goBack()`（hash 路由历史），否则走默认退出 |
| `onDestroy` | `webView.destroy()` |
| AndroidManifest | 单 Activity，`exported=true`（MAIN / LAUNCHER）；`configChanges` 含 orientation、screenSize 等（旋转不重建 Activity）；`windowSoftInputMode=adjustResize`；`allowBackup=true` |
| 主题 AppTheme | `Theme.Material.Light.NoActionBar`；windowBackground / statusBarColor / navigationBarColor = `#F3F5F9`，colorAccent = `#2F4F7F`，`windowLightStatusBar=true` |
| 安全边界 | 无任何 `uses-permission`；无 `addJavascriptInterface`（网页无法调用原生 Java 代码）；无网络权限、无第三方 SDK |

## 五、前端（`web/` = APK 的 `assets/www`）分析

### 5.1 文件构成（26 个文件）

- `index.html`、`manifest.webmanifest`、`sw.js`
- `assets/css/app.css`（30 KB，全部样式）
- `assets/icons/icon.svg`、`maskable.svg`
- `assets/js/`：`app.js`、`util.js`、`db.js`、`store.js`、`parser.js`、`search.js`、`importer.js`、`card.js`、`ui.js`
- `assets/js/views/`：`home.js`、`banks.js`、`bank.js`、`detail.js`、`search.js`、`wrong.js`、`notes.js`、`practice.js`、`exam.js`
- `sample/template.html`（规范 v1 模板）、`sample/sample-bank.html`（示例题库）

### 5.2 hash 路由（`app.js`）

| hash | 页面模块 |
| --- | --- |
| `#/home` | `views/home.js` 首页 |
| `#/banks` | `views/banks.js` 题库列表 |
| `#/bank/:id` | `views/bank.js` 题库详情 |
| `#/q/:id` | `views/detail.js` 题目详情 |
| `#/search` | `views/search.js` 搜索 |
| `#/wrong` | `views/wrong.js` 错题本 |
| `#/notes` | `views/notes.js` 笔记 |
| `#/practice` | `views/practice.js` 练习（顺序 / 题型 / 错题重做） |
| `#/exam/setup` → `#/exam/run` → `#/exam/result` | `views/exam.js` 模拟考试（设置 / 答题 / 成绩） |

底部 5 个 Tab：首页、题库、搜索、错题本、笔记。页面模块均以 `mount(el, ctx)` 导出并返回清理函数。

### 5.3 模块职责

| 文件 | 职责 |
| --- | --- |
| `app.js` | 入口：initStore、路由分发、Tab 栏、`data-back` 返回、全局错误处理；壳内（`appassets.androidplatform.net` 域名）不注册 Service Worker |
| `db.js` | IndexedDB 极简 Promise 封装（库名 `tilian`，版本 1） |
| `store.js` | 全局 `state`（banks / questions / wrong / notes / meta / 搜索索引）、导入与删除、错题、笔记、作答记录、考试记录、localStorage 会话 |
| `parser.js` | HTML 题库解析（约 36 KB，全项目最大）：规范 v1 适配器 + 启发式兜底 + 白名单清洗 `sanitizeHtml` |
| `search.js` | 中文 bigram 分词 + 倒排索引 + 短语校验 + 高亮（纯逻辑，可在 Node 单测） |
| `importer.js` | 选文件 / 载入示例 → 解析 → 预览确认 → 写库 |
| `card.js` | 题目卡渲染与判分（练习 / 详情 / 考试 / 复盘共用）：`judgeAnswer(q, selected)` |
| `ui.js` | 图标、Toast、弹窗、确认框、格式说明 |
| `util.js` | 转义、归一化、FNV-1a 哈希（同包去重）、时间格式化、题型常量 |
| `views/*.js` | 9 个页面 |

题型（`TYPE_LABEL`）：`single` 单选、`multiple` 多选、`judge` 判断、`fill` 填空、`short` 简答、`term` 名词解释；简答 / 名词解释为主观题，不自判分（自评）。

### 5.4 数据模型（IndexedDB `tilian` v1）

| object store | keyPath | 索引 | 内容 |
| --- | --- | --- | --- |
| `banks` | `id` | — | 题库（名称、时间、章节、题型统计等） |
| `questions` | `id` | `bankId`、`type` | 题目（bankId、seq、type、chapter、stemText、options、answer、analysis…） |
| `wrong` | `questionId` | — | 错题记录（错误次数、最近错误时间、掌握状态） |
| `notes` | `id` | `questionId` | 题目笔记 + 独立笔记 |
| `attempts` | `id` | — | 作答记录 |
| `exams` | `id` | — | 模拟考试记录 |
| `meta` | `k` | — | 键值元数据 |

localStorage 键：

- `tilian-practice-session` —— 进行中的练习会话（断点续答）
- `tilian-exam-session` —— 进行中的考试会话（倒计时按时间戳）

### 5.5 关键逻辑

- **导入**：`<input type=file>` 多选 `.html` → FileReader → DOMParser → `parseBankHtml()`：优先「规范 v1」（`section.quiz-pack` / `article.quiz-item` / `data-type` / `data-answer` 等）；识别「按题型合并」的期末题库格式（第一部分 题目 / 第二部分 参考答案与解析）；再兜底手写 HTML（`1. 题干` / `A. 选项` / `答案：A`）；同文件内按 FNV-1a 哈希去重，缺陷题跳过并给出原因。
- **清洗 `sanitizeHtml`**：白名单标签（b/strong/i/em/u/s/sup/sub/br/p/div/span/ul/ol/li/table/thead/tbody/tr/td/th/code/pre/blockquote/mark/hr/img），丢弃 script/style/iframe/object/embed/form 等；所有属性剔除，`<img>` 仅允许 `data:image/`。
- **搜索**：中文 bigram 切分 + 倒排求交 + 短语校验；`highlight()` 输出 `<mark>` 高亮；命中选项时标出「选项 B」。
- **考试**：随机组卷、倒计时（按时间戳，切后台不丢）、答题卡、标记、交卷判分、成绩报告与逐题回顾。
- **Service Worker**：网页版（PWA）注册 `sw.js` 做离线缓存（`VERSION = 'tilian-v3'`，预缓存 `CORE` 列表）；APK 壳内跳过（资源本就在本地）。

## 六、安全与隐私审计（读代码结论）

- **零权限**：manifest 中没有任何 `uses-permission` —— 不联网、不读存储、不读设备信息；数据只在 WebView 本地的 IndexedDB + localStorage。
- **无 JSBridge**：没有 `addJavascriptInterface`，网页无法调用原生 Java 代码。
- **无第三方 SDK**：除 `androidx.webkit`（WebViewAssetLoader）外无统计 / 广告 / 推送依赖。
- **文件读取**：仅通过系统文件选择器（SAF，`ACTION_OPEN_DOCUMENT`），不申请存储权限。
- **外部链接**：非 `appassets.androidplatform.net` 的 URL 交给系统浏览器（`ACTION_VIEW`），不在 WebView 内打开。
- **`allowFileAccess=false`**：无法通过 `file://` 读本地文件。
- **注意点**：
  - Release 包开启了 `WebView.setWebContentsDebuggingEnabled(true)` —— 打开 USB 调试时可用 `chrome://inspect` 接管调试 WebView；分发场景建议关闭。
  - `android:allowBackup="true"` —— 系统备份可包含应用数据。
  - 前端对导入的 HTML 做了白名单清洗（`sanitizeHtml`），屏蔽 script / iframe / 事件属性 / 外链图片；仍建议只导入可信来源的题库文件。

## 七、与源码仓库的一致性比对

- 与 `A666721/tilian` 仓库 main 分支的 Web 资源（`index.html`、`manifest.webmanifest`、`sw.js`、`assets/`、`sample/`）逐文件 diff：**0 差异**。
- 与仓库 Release（`apk-latest`）的 `tilian.apk` 解包后逐文件一致（zip 条目 CRC 全同）、同一签名证书；整包 SHA-256 不同仅为 APK 签名块差异（约 988 字节），非内容差异。
- `MainActivity` 反编译代码（去除注释与格式差异后）与源码仓库 `android/app/src/main/java/com/tilian/app/MainActivity.java` 逻辑一致。

## 八、目录结构

```
tilian-reverse/
├── README.md                          本报告
├── apk/
│   └── SHA256SUMS.txt                 原 APK 哈希与获取说明（二进制未入库）
├── decompiled/
│   ├── AndroidManifest.xml            jadx 解码后的清单
│   ├── java/com/tilian/app/
│   │   ├── MainActivity.java          WebView 壳源码（jadx 反编译）
│   │   └── R.java                     资源 ID 表
│   └── res/                           应用自身资源（图标、配色、主题、字符串）
│       ├── drawable/ic_launcher_background.xml
│       ├── drawable/ic_launcher_foreground.xml
│       ├── mipmap-anydpi/ic_launcher.xml
│       └── values/{colors,strings,styles}.xml
└── web/                               APK assets/www 原样提取（前端完整源码）
    ├── index.html
    ├── manifest.webmanifest
    ├── sw.js
    ├── assets/{css,icons,js}
    └── sample/{template,sample-bank}.html
```

## 九、复现

```bash
unzip 题炼-1.2.0.apk -d apk_out
jadx -d jadx_out 题炼-1.2.0.apk
# 应用自身代码：jadx_out/sources/com/tilian/app/MainActivity.java
# 前端源码：apk_out/assets/www/（即本仓库 web/）
```

安装到设备：`adb install -r 题炼-1.2.0.apk`

## 声明

本仓库为个人学习用途的逆向工程存档；「题炼」App 的原始源码见 <https://github.com/A666721/tilian>。