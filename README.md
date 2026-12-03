# AVHelper · MoviePilot v3 AV 资源助手

<div align="center">

番号发现、PT 广场、订阅、选种洗版与入库联动的一体化插件

[![MoviePilot](https://img.shields.io/badge/MoviePilot-v3.x-4c6ef5?style=flat-square)](https://github.com/jxxghp/MoviePilot)
[![Plugin Version](https://img.shields.io/badge/plugin-1.1.3-7048e8?style=flat-square)](package.v3.json)
[![Release](https://img.shields.io/github/v/release/ssmengyan/MoviePilot-Plugins-AV?style=flat-square&label=release)](https://github.com/ssmengyan/MoviePilot-Plugins-AV/releases)
[![License](https://img.shields.io/badge/license-GPL--3.0-3da639?style=flat-square)](LICENSE)

</div>

> [!IMPORTANT]
> **版本路线：`v1.0.0` 起已移除内置刮削**
> 自 **`v1.0.0`**（含内部迭代 `0.10.x`–`0.11.x`）起，AVHelper 专注「发现、PT 广场、订阅、选种洗版、下载台账与入库联动」，**内置刮削、LLM 翻译与演员头像同步子系统已整体下线**，推荐由 **Emby + [MetaTube](https://github.com/metatube-community/metatube-server)** 负责自动刮削；插件在库页与详情抽屉提供「一键重刷 Emby 元数据」，发现页与详情页仍保留纯内存的演员中文名映射。
>
> **仍需要「插件内置刮削 + LLM 翻译 + 演员库」？** 请使用最终封存版（不再维护）：
> - 封存 Release：[`v0.9.7.6`（含内置刮削的最终封存版）](https://github.com/ssmengyan/MoviePilot-Plugins-AV/releases/tag/v0.9.7.6)
> - 只读封存分支：[`legacy/0.9.7.6-scrape`](https://github.com/ssmengyan/MoviePilot-Plugins-AV/tree/legacy/0.9.7.6-scrape)
>
> **数据无损兼容**：旧版 SQLite 数据表完整保留，从 `0.9.x` 升级到 `1.0.0`、或从新版回退到 `0.9.7.6`，都不会丢失订阅、台账与历史记录。

## 这是什么

一个 **MoviePilot v3 插件**（插件 ID `AVHelper`），把 JAV 资源的「发现 → 订阅 → 选种 → 下载 → 入库」串成一条链，全部在一个 Vue 联邦界面里完成（设置台与数据台各 7 栏）。

| 环节 | 由谁负责 |
| --- | --- |
| 发现、榜单与详情 | [javdb-cli](https://github.com/FlanChanXwO/javdb-cli)（插件自动下载二进制，支持设置台内嵌账号密码登录与登录态自检） |
| PT 广场、订阅、选种、洗版、台账、演员中文名展示 | **AVHelper 插件**（自管 SQLite + Vue 联邦 7 栏界面 + 纯内存 `mapping_actor.xml`） |
| 站点检索与下载执行 | MoviePilot 原生链（复用已配置站点与下载器） + 可选外部 BT / Torznab 源 |
| 元数据刮削与播放 | Emby / Jellyfin + MetaTube（支持自定义媒体库筛选与一键重刷元数据） |

插件**不修改 MoviePilot 核心代码**，内置限流保护（订阅检查每天 ≤ 6 次、站点间随机间隔），不会把站点打到风控。

## 功能

- **发现榜单 & 搜索**：日 / 周 / 月 × 有码 / 无码 / FC2 榜单，番号与关键词检索；毛玻璃详情抽屉支持**一键直达站点搜索**与**三态右缘停靠侧签**（展开 / 收起暂存 / 关闭，跨栏对照不迷路）；预览长图灯箱支持以光标为中心的滚轮缩放、拖拽平移、双击与「适应宽」；磁力列表可筛选、复制、排序。
- **PT 广场瀑布流**：指定 PT 站点成人区的最新种子按番号聚合成瀑布流卡片，支持有码 / 无码、AI 破解（`-LTX` / `-LXT`）、中字、4K、免费促销与库状态多维筛选；同番号多条种子在选种弹层内逐条直接下单，并支持本次投递临时覆盖下载器、保存目录与分类。
- **订阅与自动追新**：按番号或按演员订阅，自定义命中规则（含「AI 破解优先」、下载器/目录/分类与多源优先级开关），内置限流防风控。
- **选种、外部 BT/Torznab 源与洗版**：PT / 外部 BT（支持标准 Torznab XML 与通用 JSON 接口，支持按源开关、连通性测试及「仅兜底 / 同时搜索」「PT 优先于 BT」策略）候选种子统一打分表，多行并发下单；库内版本画像读取 Emby / Jellyfin 真实分辨率与 LTX / 中字特征并提示升级；已入库番号洗版可选「合并保留多版本」或「下完删旧文件」（四重路径安全校验，只删旧视频与同名 `.nfo`，不碰下载器种子）。
- **下载进度与历史台账**：实时队列、取消后换资源或彻底放弃；下载历史持久化，文件删了仍认账。
- **影片记忆与防重下**：下载过、在 Emby / Jellyfin 出现过的番号永久记住（含已删、已标不收藏）；榜单 / 搜索 / 演员作品史 / PT 广场 / 候选表在未入库时标出「⊘ 不收藏 / ✔ 曾下载 / ↺ 曾入库 / ✔ 已看过」，手动下单前二次确认，订阅自动下单前查重拦截；「下载历史」新增「全部记忆足迹」视图，可搜索、按状态筛选与一键标记。
- **我的演员 & 已入库卡片墙**：演员简体中文名全链路回显、自定义备注、Emby / Jellyfin 双协议支持与自定义媒体库勾选、一键重刷元数据、切换栏目自动记住滚动位置。
- **通知系统**：站内通知抽屉 + 推送到 MoviePilot 已配置的通知渠道（可按分类与 CRON 定制）。

## 安装

**前置条件**：`MoviePilot ≥ 3.1.0`；已配置下载器（qBittorrent / Transmission 等）；Emby 或 Jellyfin 可选但强烈推荐，并搭配 [MetaTube](https://github.com/metatube-community/metatube-server) 负责刮削。

**方式 A：插件市场（推荐）**

在 MoviePilot「设置 → 插件」的第三方插件仓库里追加：

```text
https://github.com/ssmengyan/MoviePilot-Plugins-AV
```

保存后刷新插件市场，搜索 **「AV 资源助手」** 安装并启用，之后有新版本在插件管理页直接点击更新即可。

**方式 B：本地插件仓库**

把 `package.v3.json` 与 `plugins.v3/avhelper/` 放到本地插件仓库目录，并在 MoviePilot 的 `PLUGIN_LOCAL_REPO_PATHS` 里指向它。如需带内置刮削的封存版，请从 [`v0.9.7.6` Release](https://github.com/ssmengyan/MoviePilot-Plugins-AV/releases/tag/v0.9.7.6) 下载压缩包后按同样方式放置。

## 配置

安装后进入插件 →「打开设置」，七栏里通常只需要动前几栏：

1. **常规**：内地网络请填 HTTP 代理（榜单拉不出来基本都是代理没配）；JavDB 登录态可在同栏直接填账号密码一键登录（支持自动重登）；其余路径项可留空。
2. **下载规则**：确认默认规则（分辨率、中字、做种数下限、下载器、保存目录与分类，以及外部 BT 策略）。
3. **搜索站点**：勾选参与搜种的 PT 站点，可按需添加外部 BT / Torznab 源并测试连通性；「PT 广场」需要再指定成人区所在的站点。
4. **媒体库与通知**：选择 Emby 或 Jellyfin（支持自动识别），填写地址与密钥并点击「读取媒体库」勾选目标库；选择通知渠道与推送分类。
5. **洗版与 AI 破解**：按需打开「AI 破解（LTX）优先」与洗版策略。

> [!TIP]
> **JavDB 自 2026-11 起对 App API 的榜单 / 搜索 / 详情 / 演员接口要求登录**。现在可以直接在插件「设置 → 常规 → JavDB 登录态」中填写账号密码一键登录（也支持在容器内运行 `javdb auth login`），请确保 `~/.javdb-cli/` 目录已持久化为持久卷；未登录时相关接口会返回 `JWTVerificationError: Invalid Signature`。插件内置登录态自检与失效提醒，不会在失效后反复无效重试。

## 许可与免责声明

- 本项目以 **GPL-3.0** 发布（完整条款见 [LICENSE](LICENSE)），可自由学习、使用、修改与再分发；分发修改版时请保留署名并以相同许可开源。
- 内置的演员 / 标签映射表取自社区项目 [sqzw-x/amane](https://github.com/sqzw-x/amane)（GPL-3.0），出处见 [NOTICE.md](plugins.v3/avhelper/resources/NOTICE.md)。
- 本项目仅供学习、研究与技术交流，不包含、不提供、不托管任何影音内容；请遵守所在地区的法律法规及你所使用的每一个站点的服务条款，后果自负。仅面向达到法定成年年龄的使用者。

## 致谢

[MoviePilot](https://github.com/jxxghp/MoviePilot) · [javdb-cli](https://github.com/FlanChanXwO/javdb-cli) · [amane](https://github.com/sqzw-x/amane)（映射表数据） · [MetaTube](https://github.com/metatube-community/metatube-server)（刮削）
