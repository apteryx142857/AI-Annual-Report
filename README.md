# AI Token Annual Report

把 Codex、Claude Code 和 Cursor 的一年做成一份可离线打开的中文交互报告。沿着太空航线，看看哪些月份最忙、常去哪几个工作区、Token 花在哪些模型上。还可以打开数据总览查找单段对话，或在最后一页保存海报。

[下载互动 Demo](docs/demo.html?raw=true) · [Agent 写作指令](docs/AGENT_PROMPT.md) · [数据与隐私说明](PRIVACY.md)

![模拟数据生成的年度飞行日志封面](docs/demo.webp)

在 2026 年的 Demo 里，一位声音地图创作者用五台设备做了 30 个项目，活跃 350 天，共用掉约 569 亿 Token。点开「来信」，听听一碗面和一座城的故事。

Demo 使用 GPT、Claude 和 Gemini 的真实模型名称。设备、项目、专长、对话和来信均为虚构，所有用量和占比都来自固定随机种子的模拟器，不读取本机记录。下载 HTML 后用浏览器打开，支持左右键、触摸翻页和自动播放，配乐及开场点火音效可分别开关。

## 一条命令生成自己的报告

下载并解压仓库，进入根目录。在 Python 3.11 或更高版本中运行以下命令。

```sh
python3 report.py
```

打开 `output/report-年份.html`。默认统计本机当年的三种工具，八页报告全程离线，不消耗模型 Token。不会生成来信。已内置模板和素材，生成与浏览都无需启动服务器。若历史含 `.jsonl.zst`，推荐 Python 3.14 或更新版本。较旧的 Python 需先运行 `python3 -m pip install -r requirements.txt` 安装解压依赖。

**报告和导出的精简包默认保留工作区的末级目录名**，会话标题默认用代号。目录名可能透露项目或客户信息。需要隐藏时加 `--no-show-names`。目录名缺失或被隐私规则过滤时，工作区仍显示代号。

| 想做什么 | 命令 |
| --- | --- |
| 先看模拟效果，不扫描本机 | `python3 report.py --demo` |
| 指定年份和固定 UTC 偏移 | `python3 report.py --year 2025 --offset 8` |
| 只看一种工具 | `python3 report.py --only codex`、`--only claude` 或 `--only cursor` |
| 使用自定义数据目录 | `python3 report.py --codex-home ./codex-data --claude-home ./claude-data --cursor-home ./cursor-user` |
| 隐藏工作区目录名 | `python3 report.py --no-show-names -o output/private.html` |
| 仅显示已有会话标题 | `python3 report.py --no-show-names --show-session-names` |
| 同时显示目录名和已有标题 | `python3 report.py --show-session-names` |
| 查看全部参数 | `python3 report.py --help` |

演示输出为 `output/demo-年份.html`。同一路径的旧报告会被替换，需要保留时请指定新的 `-o` 路径。

## 多台设备合并

在源机器的仓库里**挑一条**运行。建议使用中性的设备别名。只传输命令生成的一个文件即可。若不希望目录名随文件传出，请在导出时加 `--no-show-names`。

```sh
# 导出所有支持的工具
python3 report.py --year 2025 --offset 8 --device Laptop --export laptop.tar.gz

# 或只导出 Codex
python3 report.py --year 2025 --offset 8 --device Laptop --only codex --export codex.zip

# 或只导出 Claude Code
python3 report.py --year 2025 --offset 8 --device Laptop --only claude --export claude.pack.json.gz

# 或只导出 Cursor
python3 report.py --year 2025 --offset 8 --device Laptop --only cursor --export cursor.pack.json.gz
```

在汇总机器上，把复制来的文件路径放在命令后。路径中有空格时请加引号。

```sh
# 本机记录加上笔记本的精简包
python3 report.py --year 2025 --offset 8 --device Desktop ./laptop.tar.gz

# 只合并指定文件，不扫描汇总机
python3 report.py --year 2025 --offset 8 --no-local ./laptop.tar.gz ./workstation.zip
```

以下两份报告使用同一份带目录名的精简包，均以代号显示会话标题。最后一条命令还需要一封已写好的信。

```sh
# 源机器
python3 report.py --year 2025 --offset 8 --device Laptop --export named.zip

# 汇总机器，合并本机和 Laptop
python3 report.py --year 2025 --offset 8 named.zip -o output/script.html
python3 report.py --year 2025 --offset 8 named.zip --letter output/letter.txt -o output/with-letter.html
```

- 各台机器请使用相同的 `--year` 和 `--offset`。默认使用本机当前 UTC 偏移，全年固定，不自动换算夏令时。
- 导出支持 `.pack.json.gz`、`.zip`、`.tar.gz`、`.tgz` 和未压缩的 `.pack.json`。ZIP 与 TAR 中只含一份 `summary.pack.json`。不需要复制整个配置目录、凭证或原始对话。每台机器都用同一版脚本，避免格式差异。
- 已有的 Codex 会话目录、单个 rollout 文件或含 rollout、精简包的 `.zip`、`.7z`、`.tar`、`.tar.gz`、`.tgz` 也能直接作为路径传入。一个原始会话压缩包视作一台设备。7z 只支持读取，需要系统能找到 libarchive。Claude Code 和 Cursor 请在源机器上先导出精简包。
- 每台设备使用一份最新导出。重复的 Codex 回合按用量较完整的一份统计，Claude Code 相同导出计一次，检测到无法拆分的部分重叠会停止合并。设备分项保留各自的活动，合并值已去重。
- 汇总时加 `--no-show-names`，可统一隐藏本机和导入包的目录名，不会修改原包。旧参数 `--show-names` 和 `--show-workspace-names` 仍可用。仅凭未保留目录名的精简包无法还原名称，需要从原始记录重新导出或使用已有的含目录名的精简包。
- 如需保留已有会话标题，导出和汇总都加 `--show-session-names`。即使隐藏名称，精简包仍含行为统计，请仅在可信设备间传递。

## 统计和写信分开选择

| 模式 | 读取范围 | 能看到什么 |
| --- | --- | --- |
| 纯脚本，默认开启 | 事件元数据、日期、模型与用量计数 | 八个章节、数据总览、对话榜和海报 |
| 完整上下文与 LLM，按需使用 | 另由用户授权的 Agent 读完选中会话的用户与助手交流 | 增加一封可展开的年终信，原有统计保持不变 |

工作区名和会话标题的开关彼此独立，含信版和无信版都适用。只有明确选择写信的用户才需要让 Agent 读取上下文。标题可能包含业务信息，从原始会话提取时请谨慎开启。缺少显式标题的会话仍显示代号。

要写信，请将 [完整 Prompt](docs/AGENT_PROMPT.md) 交给可访问本机的 GPT 或 Claude。模型会在授权范围内选取不同阶段、不同工作区的对话，逐段读完。信里按时间顺序串起长期项目与日常小事，回顾这一年做选择时的变化，也写下对来年的祝愿。只在模型处理原始会话并写作时消耗 Token。检查成稿后执行以下命令。

```sh
python3 report.py --letter output/letter.txt -o output/with-letter.html
```

打开报告后在「来信」一章点击信封。信纸展开，文字逐行浮现。可以点「显示全文」或滚动阅读。没有原始对话就无法据实写信，精简包只供统计。来自不同设备的原始材料需要分别授权。

![模拟演示中展开的信纸](docs/letter.webp)

## Cursor 的数据来源

Cursor 的对话和 Agent 记录保存在用户目录下的 SQLite 数据库 `globalStorage/state.vscdb`。默认位置为 macOS 的 `~/Library/Application Support/Cursor/User`、Windows 的 `%APPDATA%\Cursor\User` 和 Linux 的 `~/.config/Cursor/User`，也可用 `--cursor-home` 指定该目录或直接指定 `state.vscdb`。脚本以只读方式打开数据库，Cursor 正在运行导致无法读取时，会先复制到临时目录再读取，结束后删除副本。

- 用户消息取自类型为用户的对话气泡，只读取时间、模型、用量计数和结构标记，不读取正文。子代理、并行多模型（Best-of-N）的副本和模拟消息不计。
- 模型优先取消息上记录的模型，`auto`、`default` 等路由模式不视为模型，归入「未归属」。工作区取自对话记录的目录或 `workspaceStorage/*/workspace.json`。
- Cursor 只记录输入与输出 Token，没有缓存读写，因此不参与缓存命中率。较新版本的 Cursor 不再在本地保存用量，此时只统计消息、活跃日、模型与工作区，「光谱」页的 Cursor 标签会直接显示消息数。

## 如何读图

- 年度与月度默认合计所有有记录的工具，可在「光谱」页分开查看。全年 Token 含输入、缓存读取、缓存写入及输出，各项只计一次。Codex 的输入字段已含缓存读取。
- **缓存命中率 = 缓存读取 Token ÷ 总输入 Token**。分母包含缓存读写，不含输出。按 Token 数加权。有些旧记录缺少分母，此时显示缺失。
- Claude Code 的历史统计有时只有全年缓存，逐日只提供普通输入和输出。这部分缓存只进入年汇总，月图不做推算。页面会提示差额，悬停或点选模型可查看覆盖情况。
- 统计取决于本地保留的日志。脚本根据事件标记过滤自动任务、子代理和重复事件。缺少标记的自动消息可能计入统计，Claude Code 无共同标识的延迟消息也可能造成偏差。缺少日志、工具版本差异和不可用的跨年缓存都会影响覆盖范围。用量不代表费用。

## 开发与复现

日常使用无需 Node.js。修改前端后可用 Node.js 20 及以上版本执行以下命令。

```sh
npm ci
npm run build
python3 -B -m unittest discover -s tests
python3 report.py --demo --year 2026 --offset 0
```

`template.html` 只含程序与素材，预留数据占位符。最后一条命令生成与仓库演示相同来源的独立 HTML。请只用纯模拟模式制作公开示例，勿提交个人报告、来信、上下文和精简包。

场景采用 [Three.js](https://github.com/mrdoob/three.js) 渲染，MIT 许可说明已嵌入模板。地球、云层、夜景及月面贴图取自 [Three.js 行星示例资源](https://github.com/mrdoob/three.js/tree/r180/examples/textures/planets)。配乐与开场音效由 Sound 生成。示例封面来自合成数据演示。
