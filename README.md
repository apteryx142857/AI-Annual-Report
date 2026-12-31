# AI Token Annual Report

把你和 **Codex、Claude Code、Cursor、DeepSeek Harness（DSH）** 的一年做成一份中文年度飞行日志。一条命令生成独立 HTML，电脑和手机都能离线打开。多台设备的记录也可以合并。

[下载互动 Demo](docs/demo.html?raw=true) · [交给 Agent 生成](docs/AGENT_PROMPT.md) · [npx 快速开始](#npx-快速开始) · [直接用 Python](#一条命令生成自己的报告) · [多台设备合并](#多台设备合并) · [写信 Prompt](docs/AGENT_PROMPT.md#让-gpt-或-claude-写一封年终信) · [数据与隐私](PRIVACY.md)

**统计和浏览都可离线完成，无需调用 AI。** 想收到一封年终信，可以另行授权 GPT 或 Claude 阅读选中的原始对话。只有取材和写信会消耗模型 Token。

## npx 快速开始

准备好 Node.js 20+（含 npx）和 Python 3.11+，在想保存报告的目录里运行以下命令。

```sh
npx --yes https://github.com/apteryx142857/AI-Annual-Report/releases/download/v1.0.0/ai-annual-report-1.0.0.tgz --lang zh --no-open
```

默认生成中文报告，不自动打开浏览器，`--lang zh` 和 `--no-open` 都可省略。想生成后直接查看，把 `--no-open` 换成 `--open`。只想体验模拟数据，在命令末尾加 `--demo`，不会扫描本机记录。

- **输出位置**　终端会打印绝对路径。默认在当前目录生成 `ai-annual-report-年份.html`，演示版为 `ai-annual-report-demo-年份.html`。重名时自动在扩展名前加 `-2`、`-3` 等。用 `-o`、`--output` 或 `--export` 指定的文件已存在时，npx 版会拒绝覆盖。
- **运行环境**　npx 首次运行或刷新缓存时从 GitHub 下载程序。发布包没有运行时 npm 依赖，不会自动安装 Python 或其依赖。含 Zstandard 压缩记录时推荐 Python 3.14+。使用 Python 3.11–3.13 读取这类记录，请先运行 `python3 -m pip install "zstandard>=0.22"`。
- **更多用法**　npx 支持下文 `python3 report.py` 的全部选项，把选项和文件路径接在上面的命令后即可。`--letter` 和 `--quotes` 只嵌入已有文件。授权 Agent 读取原始会话取材时，请用[仓库版写信工具](docs/AGENT_PROMPT.md)。

## 年度报告预览

发消息最多的月份，也用掉了最多的 Token 吗？在 2026 年的 Demo 里，一位声音地图创作者在 5 台设备上活跃了 350 天。11 月发了 2,498 条消息，全年最多，Token 用量却在 10 月达到峰值。

**以下长图和互动 Demo 均为模拟数据。** 示例展示 Codex、Claude Code 和 Cursor 三种工具。GPT、Claude 和 Gemini 使用真实模型名称，设备、工作区、对话和来信均为虚构。所有用量和占比都由固定随机种子生成。

<details>
<summary><strong>展开电脑端长图</strong> · 1280 × 8000</summary>

[查看原图](docs/demo-desktop.webp)

![电脑端模拟年报，从点火升空到年度海报入口，含信封和展开的信纸](docs/demo-desktop.webp)

</details>

<details>
<summary><strong>展开手机端长图</strong> · 390 × 8440</summary>

[查看原图](docs/demo-mobile.webp)

![手机端模拟年报，依次展示封面、六个统计章节、岁末来信和抵达页](docs/demo-mobile.webp)

</details>

用浏览器打开下载的 HTML 文件。若链接直接显示源码，可在 GitHub 的 [Demo 文件页](docs/demo.html) 点击 **Download raw file** 保存。按左右键、滑动屏幕或开启自动播放即可翻页。配乐和开场点火音效可以分别开关。

### Demo 点火升空后的八站

| 章节 | 可以看到什么 |
| --- | --- |
| 01 星群 · 相遇的日子 | 每颗星代表一天，消息越多，星星越大。金色标出同时用过几款工具的日子。还能看到全年对话数、消息数和最长连续活跃天数。 |
| 02 时钟 · 一天的节奏 | 点选小时柱，看看一天里哪个时段最忙。夜间记录会告诉你，熬得最晚的那次是几点、在哪个工作区、用了哪款工具。 |
| 03 航迹 · 十二个月 | 按月查看消息数、活跃天数和最忙的一天。下方的全年热力图把每天的节奏排成一面砖墙。 |
| 04 空间站 · 常去的工作区 | 每栋楼对应一个工作区，活跃天数越多，楼就越高。点选常去的工作区，可以查看相关对话的统计。 |
| 05 光谱 · 全年用量 | 按月或按工具查看 Token 总量、输入输出和缓存读取。模型占比可以在 Token 和消息数之间切换，也能查看各模型的缓存命中率。 |
| 06 卫星 · 设备日志 | 切换设备，比较各自的对话数、消息数和每月趋势，或查看多台设备合并后的记录。 |
| 07 来信 · 岁末（可选） | 点开信封，文字在信纸上逐行浮现。AI 会回顾一起做过的项目，写下它眼中你的变化和对新一年的期待。 |
| 08 抵达 · 下一站，想去哪儿？ | 把全年 Token 总量、消息数、模型数和活跃天数保存为一张年度海报。 |

随时打开「数据总览」，可以按工具、月份和工作区筛选，在对话榜里找出哪段对话用掉了最多的 Token。

## 一条命令生成自己的报告

直接使用 Python 无需安装 Node.js。下载并解压仓库，在终端进入 `report.py` 所在目录。使用 Python 3.11 或更高版本运行以下命令。

```sh
python3 report.py
```

用浏览器打开 `output/report-年份.html`。默认统计本机当年有记录的工具，生成 **8 页**，包括封面、六个统计章节和抵达页。只加来信是 **9 页**。若写信 Agent 还核实了三句获准引用的用户原话，可在来信前加入独立的「年度原话」页，共 **10 页**。模板和素材已内置，无需启动服务器。

如果历史含 `.jsonl.zst`、`.jsonl.zstd` 或 DSH SQLite 中的压缩记录，推荐 Python 3.14 或更新版本。较旧的 Python 请先运行 `python3 -m pip install -r requirements.txt` 安装解压依赖。

> **分享前请留意隐私。** 报告和精简包默认保留工作区末级目录名，会话标题默认用代号。需要隐藏目录名时，请在生成或导出时加 `--no-show-names`。个人 HTML 内嵌了详细统计，也会保存你导入的整封信和原话。公开展示建议使用模拟 Demo。详见[数据与隐私说明](PRIVACY.md)。

| 想做什么 | 命令 |
| --- | --- |
| 先看模拟效果，不扫描本机 | `python3 report.py --demo` |
| 指定年份和固定 UTC 偏移 | `python3 report.py --year 2026 --offset 8` |
| 只看一种工具 | `python3 report.py --only codex`、`--only claude`、`--only cursor` 或 `--only dsh` |
| 使用自定义数据目录 | `python3 report.py --codex-home ./codex-data --claude-home ./claude-data --cursor-home ./cursor-user --dsh-home ./dsh-data` |
| 隐藏工作区目录名 | `python3 report.py --no-show-names -o output/private.html` |
| 仅显示已有会话标题 | `python3 report.py --no-show-names --show-session-names` |
| 同时显示目录名和已有标题 | `python3 report.py --show-session-names` |
| 查看全部参数 | `python3 report.py --help` |

直接运行 `python3 report.py --demo` 时，演示输出为 `output/demo-年份.html`。Python 版会替换同一路径的旧报告，需要保留时请指定新的 `-o` 路径。

## 多台设备合并

交给 Agent 操作时，直接提供已授权的 SSH 连接方式，或者手动复制子设备打包的文件。见[两种用法和可复制的 Prompt](docs/AGENT_PROMPT.md)。

在每台源设备上导出一个精简包，只把这个文件复制到汇总设备。包里有统计和去重所需的标识，不含消息正文、代码或附件。压缩后的大小取决于记录量，文件未经加密，请只在可信设备间传递。

**第一步，在源设备上任选一条命令。** 以下示例统计 2026 年，统一使用 UTC+8。建议使用中性的设备别名。若不希望目录名随文件传出，请在导出时加 `--no-show-names`。

```sh
# 导出所有支持的工具
python3 report.py --year 2026 --offset 8 --device Laptop --export laptop.tar.gz

# 或只导出 Codex
python3 report.py --year 2026 --offset 8 --device Laptop --only codex --export codex.zip

# 或只导出 Claude Code
python3 report.py --year 2026 --offset 8 --device Laptop --only claude --export claude.pack.json.gz

# 或只导出 Cursor
python3 report.py --year 2026 --offset 8 --device Laptop --only cursor --export cursor.pack.json.gz

# 或只导出 DeepSeek Harness，隐藏工作区目录名
python3 report.py --year 2026 --offset 8 --device Laptop --only dsh --no-show-names --export dsh.tar.gz
```

**第二步，在汇总设备上生成报告。** 把复制来的一个或多个文件路径放在命令后。路径中有空格时请加引号。

```sh
# 本机记录加上笔记本的精简包
python3 report.py --year 2026 --offset 8 --device Desktop ./laptop.tar.gz

# 只合并指定文件，不扫描汇总机
python3 report.py --year 2026 --offset 8 --no-local ./laptop.tar.gz ./workstation.zip
```

<details>
<summary>支持的格式、跨设备去重和名称选项</summary>

- 各台机器请使用相同的 `--year` 和 `--offset`。默认使用本机当前 UTC 偏移，全年固定，不自动换算夏令时。
- 导出支持 `.pack.json.gz`、`.zip`、`.tar.gz`、`.tgz` 和未压缩的 `.pack.json`。ZIP 与 TAR 中只含一份 `summary.pack.json`。不需要复制整个配置目录、凭证或原始对话。每台机器都用同一版脚本，避免格式差异。
- 已有的 Codex rollout、DSH JSONL 日志、包含这些日志的目录或含日志、精简包的 `.zip`、`.7z`、`.tar`、`.tar.gz`、`.tgz` 都能作为路径传入。一个原始会话压缩包视作一台设备。7z 只支持读取，需要系统能找到 libarchive。Claude Code、Cursor 和 DSH SQLite 请在源机器上先导出精简包。
- 每台设备使用一份最新导出。重复的 Codex 回合和 DSH 调用按用量较完整的一份统计，Claude Code 相同导出计一次，检测到无法拆分的部分重叠会停止合并。设备分项保留各自的活动，合并值已去重。
- 汇总时加 `--no-show-names`，可统一隐藏本机和导入包的目录名，不会修改原包。旧参数 `--show-names` 和 `--show-workspace-names` 仍可用。仅凭未保留目录名的精简包无法还原名称，需要从原始记录重新导出或使用已有的含目录名的精简包。
- 如需保留已有会话标题，导出和汇总都加 `--show-session-names`。

</details>

## 统计和写信分开选择

| 模式 | 读取范围 | 能看到什么 |
| --- | --- | --- |
| 纯脚本（默认） | 本机记录或导入包里的时间、工具、工作区、模型与用量等字段 | 8 页报告、数据总览、对话榜和海报，无需调用模型 |
| AI 辅助写信（可选） | 另行授权 Agent 阅读选中的 Codex、Claude Code 或 DSH 原始会话中当年的用户与助手交流 | 在相同统计基础上增加一页可展开的年终信，还可在信前展示「年度原话」 |

默认从 `~/.codex`、`~/.claude`、Cursor 的用户数据目录和 `~/.dsh/sessions` 读取记录，也可指定其他路径。解析时，脚本可能在内存中解码包含正文的整条记录，但统计不分析消息正文，默认报告和精简包也不保存正文。

目录名和会话标题的开关彼此独立，两种模式都适用。目录名缺失或被隐私规则过滤时会显示代号。开启会话标题后可能显示原文片段，没有标题的会话仍使用代号。

### 加入一封岁末来信

把[写信 Prompt](docs/AGENT_PROMPT.md) 交给可以访问本机的 GPT 或 Claude，指定年份、设备和允许读取的原始记录。Agent 会选取不同阶段、不同工作区的对话，逐段读完，再从自己的视角写一封信。精简包无法还原对话正文，多台设备的原始材料需要分别授权。

使用云端模型时，服务商会收到提供给模型的内容。取材和写作的 Token 开销取决于所选对话和模型。检查成稿并保存为 `output/letter.txt` 后，运行以下命令。`--letter` 只负责嵌入成稿，不会再次调用模型。

```sh
python3 report.py --letter output/letter.txt -o output/with-letter.html
```

如需给多设备报告加信，请沿用同一组精简包和统计参数。例如，给上面合并了笔记本记录的报告加信，可以运行以下命令。

```sh
python3 report.py --year 2026 --offset 8 --device Desktop ./laptop.tar.gz --letter output/letter.txt -o output/with-letter.html
```

打开报告后在「来信」一章点击信封。信纸展开，文字逐行浮现。可以点「显示全文」或滚动阅读。

### 在来信前加入「年度原话」

如果你愿意展示自己说过的话，请写信 Agent 从授权的对话中逐字核实三句不同的原话，单独保存为 `output/quotes.txt`。使用 UTF-8 纯文本，每行一句，每句最多 48 个字符。无法核实三句时，省略 `--quotes`，保留信件原文。

```sh
python3 report.py --letter output/letter.txt --quotes output/quotes.txt -o output/with-quotes.html
```

`--quotes` 必须和 `--letter` 同用，不能与 `--demo` 或 `--export` 同用。脚本只导入指定文件，不会自动从对话中摘录句子。内置 Demo 仍为 9 页。

## DeepSeek Harness 的数据来源

`python3 report.py` 自动包括本机 DSH。只想看 DSH，或需要读取另一份本地数据时，可以运行以下命令。

```sh
python3 report.py --only dsh
python3 report.py --only dsh --dsh-home ./dsh-data
```

默认读取 `$DSH_HOME/sessions`，未设置时读取 `~/.dsh/sessions`。`--dsh-home` 可指定含 `sessions` 的目录或会话目录本身。无需启动 dsh、配置 API Key 或调用模型。

- 支持 [DSH 的会话日志](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/session/session-persistence-jsonl/README.zh.md)（v0 至 v4，含 Zstandard 压缩）和 `sessions/.segments/sessions.sqlite`（数据库版本 2、3，含冷归档）。同一目录保留多代日志时读取最高版本，已迁移的同一会话优先读取 SQLite。
- 消息只计用户主动输入，跳过子代理会话和分支复制的历史。统计范围为当年有用户消息的会话，跨年后只剩回复的会话不会单独列出。
- 「光谱」中可选 **DSH** 单独查看。按[官方用量字段](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/llm/token-meter/src/usage-projection.ts)统计各次回复的普通输入、缓存读取、缓存写入和输出。推理已含在输出中。同一轮切换模型时，按各次调用的模型和时间归入相应月份。
- 写信读取器默认不访问 DSH。需要时请在 Prompt 中明确授权 DSH，并在列索引、读取正文时都加 `--only dsh`。详细说明见[写信 Prompt](docs/AGENT_PROMPT.md)。

## Cursor 的数据来源

Cursor 的对话和 Agent 记录保存在用户目录下的 SQLite 数据库 `globalStorage/state.vscdb`。默认位置为 macOS 的 `~/Library/Application Support/Cursor/User`、Windows 的 `%APPDATA%\Cursor\User` 和 Linux 的 `~/.config/Cursor/User`，也可用 `--cursor-home` 指定该目录或直接指定 `state.vscdb`。脚本以只读方式打开数据库，Cursor 正在运行导致无法读取时，会先复制到临时目录再读取，结束后删除副本。

- 用户消息取自类型为用户的对话气泡，统计使用时间、模型、用量计数和结构标记。子代理、并行多模型（Best-of-N）的副本和模拟消息不计。
- 模型优先取消息上记录的模型，`auto`、`default` 等路由模式不视为模型，归入「未归属」。工作区取自对话记录的目录或 `workspaceStorage/*/workspace.json`。
- Cursor 只记录输入与输出 Token，没有缓存读写，因此不参与缓存命中率。较新版本的 Cursor 不再在本地保存用量，此时只统计消息、活跃日、模型与工作区，「光谱」页的 Cursor 标签会直接显示消息数。

## 如何读图

- 年度与月度默认合计所有有记录的工具，可在「光谱」页分开查看。全年 Token 含输入、缓存读取、缓存写入及输出，各项只计一次。Codex 的输入字段已含缓存读取。
- **缓存命中率 = 缓存读取 Token ÷ 参与统计的输入 Token**。分母包含缓存读写，不含输出。Cursor 没有缓存记录，其输入不计入分母。按 Token 数加权，无法计算时显示「—」。
- Claude Code 的历史统计有时只有全年缓存，逐日只提供普通输入和输出。这部分缓存只进入年汇总，月图不做推算。页面会提示差额，悬停或点选模型可查看覆盖情况。
- 统计取决于本地保留的日志。脚本根据事件标记过滤自动任务、子代理和重复事件。缺少标记的自动消息可能计入统计，Claude Code 无共同标识的延迟消息也可能造成偏差。缺少日志、工具版本差异和不可用的跨年缓存都会影响覆盖范围。用量不代表费用。

## 开发与复现

使用仓库中的 Python 脚本生成报告无需 Node.js。修改前端后可用 Node.js 20 及以上版本执行以下命令。

```sh
npm ci
npm run build
python3 -B -m unittest discover -s tests
python3 report.py --demo --year 2026 --offset 0
```

`template.html` 只含程序与素材，预留数据占位符。最后一条命令生成与仓库演示相同来源的独立 HTML。请只用纯模拟模式制作公开示例，勿提交个人报告、来信、原话、上下文和精简包。

场景采用 [Three.js](https://github.com/mrdoob/three.js) 渲染，MIT 许可说明已嵌入模板。地球、云层、夜景及月面贴图取自 [Three.js 行星示例资源](https://github.com/mrdoob/three.js/tree/r180/examples/textures/planets)。配乐与开场音效由 Sound 生成。电脑端和手机端长图均截自模拟 Demo。
