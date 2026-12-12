# 73ML 存档修改器 · 源码说明

> 本软件仅供学习交流使用，请勿用于商业用途。

## 一、这是什么

一个 Android 端的《73ML 大师联赛》存档（`.imlsave`）查看 / 修改工具。
主体是一个 WebView 壳 + 一整套前端逻辑，原生层负责文件选择、网络、更新、日志。

- 包名：`com.ml73.saveeditor`
- 存档格式：`73ml-save`（schema 6，gzip 或明文 JSON 均可）
- 最低支持：Android 8；开发测试机 Android 17 / SDK 37

## 二、目录结构

```
java/com/ml73/saveeditor/
    ApkUpdater.java       更新检查 / 下载 / 安装、网络请求、设备码、系统打开链接与分享
    DiagLog.java          错误日志（/sdcard/Download/DSH-Go/73ml-log.txt）
    CrashLog.java         未捕获异常落盘
    DragHelper.java       悬浮按钮拖动 + 位置记忆
    ApkProvider.java      FileProvider（安装 APK 用）

smali/                    手写/改造过的 smali（其余为反编译产物）
    MainActivity$Bridge.smali      JS ↔ 原生桥梁（所有 @JavascriptInterface 方法）
    MainActivity$3.smali           WebViewClient：页面拦截、URL 策略
    OnlineActivity.smali           在线版独立窗口（自带 WebView + 文件选择）
    OnlineActivity$C.smali         其 WebViewClient（加载日志、非 http 协议转系统）
    OnlineActivity$Chrome.smali    其 WebChromeClient（onShowFileChooser / console）
    OpenRunner.smali               把 loadUrl 切回 UI 线程
    AndroidManifest.xml            两个 Activity 的注册

assets/
    ml73-v141.js          前端「修复层」：存档逻辑增强 + 全部新 UI 模块
    index.html            页面本身（构建时把 ml73-v141.js 内联进去）

tools/
    build_apk.py          一键打包（apktool → d8 → zipalign → apksigner）
    build_assets.py       生成 dist/assets（把 JS 注入页面、打补丁）
    check_smali_refs.py   构建期静态检查（方法存在性 / 签名 / 寄存器越界 / range 跨界）
    fuzz.js               随机坏档模糊测试
    real-saves.js         真实存档回归
    combo_test.js         缺陷组合测试（两两 / 三连）
    publish_github.py     发版（APK 提交 + Release + 清单）
    publish_page.py       发「页面补丁」（轻量更新）
    repair_save.py        命令行存档修复
    repair_cli.sh         上面那个的交互包装
    selftest.sh           自测总入口
    zipalign.py           纯 Python 对齐工具

server/
    server.js             零依赖 Node 授权/统计服务
    worker.js             Cloudflare Workers 版（同接口）
```

## 三、存档结构（读代码前先看这个）

`.imlsave` 解压（或直接读）后是一份 JSON：

```jsonc
{
  "schema": 6,
  "summary": { "team": 100, "season": 1, "round": 4, ... },
  "tables": {
    "gameplayers": { "cols": [...], "rows": [ [id, serial, "<player json>", source, acquired_at], ... ] },
    "squads":      { "rows": [ [0, "<json: squad_data.player_list>"] ] },
    "iml_player_ratings": { "cols": [...], "rows": [...] },
    "iml_rating_rounds":  { ... },
    "iml_match_telemetry":{ ... },
    ...
  },
  "meta": {
    "iml_world_v1": "{\"players\":{\"<personId>\":{\"name\":\"…\",\"card\":<gameplayerId>}}}",
    "iml_world_lg_113": "…",
    "iml_ca": …, "iml_growth_v1": …, "iml_finance_v1": …, "iml_initial_rosters_v1": …, "iml_cpu_versions_v1": …
  }
}
```

要点：

- **球员名**：球员行里经常没有 `name`，真名在 `meta.iml_world*` 的 `players[personId].name`，通过 `card`（= gameplayer id）对应；中文名优先。
- **阵容**：`tables.squads.rows[0][1]` 里 `squad_data.player_list` 是 `[{gameplayer_id:{id,serial}, uniform_number}]`。
- **名册映射**：`iml_initial_rosters_v1.versions[team]` 与 `iml_cpu_versions_v1[team]`，决定「签入」能否成功。
- **青训**：`iml_youth_v1` 里 `persons`（候选池 id）、`seasons.N.drawn`（已出货）、`salt`（本季随机种子）。

## 四、前端架构（assets/ml73-v141.js）

全部逻辑在一个立即执行函数里，通过「包装页面原有函数」实现增强，不重写页面本体。

| 模块 | 作用 |
|---|---|
| 异步网络 `mlNet` | 所有 JS→原生网络调用都走 `netAsync`，后台线程 + `__ml73Net` 回调，避免堵 UI |
| `sanitizeDoc` | 载入时净化坏档：null 球员行、半截阵容 JSON、缺 player_list、meta 类型错 |
| `squadPlayers` | 容错版阵容读取；名字兜底（存档名 → 世界库中文名 → 备注名） |
| 存档修复 | CA/PA 越界、跨赛季残留统计、名册映射重建、预算浮点、号码重复 |
| 错误日志 | 收集 `window.onerror` / promise / console.error，写原生日志文件 |
| 主题 | 右上角深色/浅色切换，`body.ml73-light`，记忆上次选择 |
| 动态壁纸 | IndexedDB 存 Blob（GIF/WebP/视频），铺满全屏，可清除 |
| 在线版入口 | 调原生 `openInApp` 打开独立窗口 |

## 五、原生桥梁（MainActivity$Bridge）

| 方法 | 说明 |
|---|---|
| `netAsync(String spec)` | 参数是一个 JSON 字符串 `{id,method,url,token,body,hName,hValue}`；后台线程请求，完成后 `window.__ml73Net(id, text)` |
| `openInApp(url)` | http(s) → 打开 `OnlineActivity`；其它协议 → 交系统 |
| `openExternal(url)` | 任意协议交给系统（mailto/tel/https），失败写日志 |
| `shareMail(to,subject,body)` | 分享面板，收件人填进 `EXTRA_EMAIL` |
| `shareText(title,text)` | 纯文本分享 |
| `installPage(html)` / `pageVersion()` / `setPageVersion()` | 页面补丁（轻量更新） |
| `logDiag(tag,msg)` / `readDiag()` / `clearDiag()` / `diagPath()` | 错误日志 |
| `getAppInfo()` / `getVersionCode()` / `getDeviceCode()` | 版本与设备码 |
| `copyText(s)` | 剪贴板 |

## 六、构建

```bash
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-arm64
cd apkwork
ML73_VC=100 ML73_VN=22.6 ML73_OUT=out.apk python3 tools/build_apk.py
```

流程：

1. `build_assets.py`：把 `assets/ml73-v141.js` 注入 `index.html`，生成 `dist/assets`
2. `javac`（JDK 17 + `android-all.jar`）编译 `java/` → class
3. `d8` 转 `classes2.dex`
4. `apktool b --use-aapt2` 打包 smali + 资源
5. `check_smali_refs.py`：静态检查（方法存在 / 签名匹配 / 寄存器越界 / range 跨界）
6. `zipalign.py` 对齐、`apksigner` 签名（v1+v2+v3）

## 七、测试

```bash
node tools/fuzz.js 200            # 随机坏档
node tools/real-saves.js saves/   # 真实存档
node tools/combo_test.js          # 两两组合（630 例）
node tools/combo_test.js --triple # 三连组合（1800+ 例）
bash tools/selftest.sh --quick    # 全部跑一遍
```

判定标准：构造坏档 → 载入 → 渲染 → 体检 → 修复 → 导出 → 再解析，任何一步抛错或往返不一致即为失败。

## 八、两条更新通道

1. **完整更新**：GitHub Release（`update.json` 指向 APK），装包
2. **页面补丁**：`page/version.json` + `page/index.html`，按 commit 固定 URL
   ```bash
   python3 tools/publish_page.py --ver 22.7 --note "说明"
   ```
   客户端启动 6 小时内只查一次，有新版就下载写入 `cache/web/index.html` 并重载。

## 九、许可

仅供学习交流，禁止商用。二次分发请保留本说明与声明。
