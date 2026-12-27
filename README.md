<div align="center">

# AVHelper · AV 资源助手

在 MoviePilot v3 中按演员或番号找片，比较各站版本，查找字幕，跟踪订阅、下载和入库进度。

[安装](#安装) · [第一次使用](#第一次使用) · [常用操作](#常用操作) · [更新记录](https://github.com/ssmengyan/MoviePilot-Plugins-AV/releases)

![AVHelper 发现榜单，左侧为分组导航，右侧展开连接检查并显示月榜](assets/readme-home.png)

<sub>截图来自 AVHelper v1.2.1 · 封面、番号、演员名和个人数据已在截图中遮盖。</sub>

</div>

## 安装

需要 **MoviePilot v3（3.1.0 或更高版本）**。在「设置 → 插件」中，将以下地址添加到第三方插件仓库。

```text
https://github.com/ssmengyan/MoviePilot-Plugins-AV
```

保存后刷新插件市场，搜索 **AV 资源助手**，安装并启用。后续可在插件管理页直接更新。

<details>
<summary>使用本地插件仓库安装</summary>

将 `package.v3.json` 和完整的 `plugins.v3/avhelper/` 目录放在本地仓库中。将 MoviePilot 的 `PLUGIN_LOCAL_REPO_PATHS` 指向包含 `package.v3.json` 的仓库根目录。

</details>

## 第一次使用

打开 **发现榜单 → 连接检查**。榜单加载失败时，这个面板会自动展开。**只想看榜单，可以先跳过下载和媒体库设置。**

| 检查项 | 如何设置 |
| --- | --- |
| 看榜单 | 如需登录，进入「打开设置 → 常规 → 登录 JavDB」，选择「官网验证码」。登录后点击「检测登录态」，再回到榜单重试。 |
| 选种下载 | 在 MoviePilot 中启用站点和下载器。回到插件，点击「站点设置 → 选择站点」，再到「下载规则」确认下载器、保存目录和分类，保存修改。 |
| 入库核对 | 点击「媒体库设置」，填写 Emby 或 Jellyfin 的地址和 API 密钥。**先保存，再点击「读取媒体库」**，勾选目标库后再次保存。 |

手机上，点搜索框下方的栏目名称即可切换页面，右侧是「打开设置」。

## 常用操作

- **逛榜单和新发布**　「发现榜单」可切换日榜、周榜和月榜，勾选「隐藏已看/在库」可跳过已有记录的影片。在「PT 广场」可按站点浏览最新发布。
- **按演员找片**　在「站点搜索 → 海报搜索」选择一个站点，输入演员全名、部分姓名或关键词。相同番号的版本会合并到一张海报，可按有码、无码、AI 破解、中字、4K、免费促销和入库状态筛选。
- **跨站比较版本**　已知番号时，在「站点搜索 → 单片选种」比较各站的版本、大小和做种数。
- **订阅新片**　在影片详情订阅番号，或在演员页订阅新片。进入「订阅」修改单条规则时，可用历史候选对比修改前后的匹配结果。
- **核对下载和入库**　在「任务」处理待确认的候选，在「下载」查看进度和历史。「已入库的番号」显示媒体库中的影片，「下载历史 → 全部记忆足迹」保留看过、曾入库和不收藏的记录。

### 字幕搜索

在「字幕搜索」输入番号或关键词，也可以从影片详情进入。结果按影片和来源分组，选择所需语言即可下载。

在「设置 → 字幕」选择偏好语言和字幕站点。默认启用 SubtitleCat。MoviePilot 中具备字幕搜索能力或可通过通用 PT 字幕页搜索的站点可直接选择，沿用 MoviePilot 中的站点配置。

SubtitleCat 每批检查 8 条来源。没有找到符合偏好语言的可下载字幕时，会自动检查下一批，单次搜索最多自动检查 24 条。列表还有未检查的来源时，可以点「继续检查」，每次接着查 8 条。

自定义源需提供公网 HTTPS JSON 接口，搜索地址使用 `{number}` 传入番号或关键词。默认读取顶层数组和每项的 `title`、`language`、`downloadUrl`。接口结构有差异时，可在添加源时设置字段路径，例如 `data.items`。下载地址须与搜索接口同域，可填写相对地址。

## 反馈与许可

[提交问题](https://github.com/ssmengyan/MoviePilot-Plugins-AV/issues) · [Telegram 讨论组](https://t.me/+viOEqkMVc4w3Yjg1)

反馈时请附上 MoviePilot 和插件版本、复现步骤。分享截图或日志前，请遮盖账号、密钥、站点地址和个人记录。

本插件仅面向成年人，不提供或托管影音内容。请遵守当地法律法规和所用站点的服务条款。

项目采用 [GPL-3.0](LICENSE) 许可。感谢 [MoviePilot](https://github.com/jxxghp/MoviePilot) 和 [javdb-cli](https://github.com/FlanChanXwO/javdb-cli)。演员映射数据来自 [amane](https://github.com/sqzw-x/amane)，详见[第三方数据声明](plugins.v3/avhelper/resources/NOTICE.md)。
