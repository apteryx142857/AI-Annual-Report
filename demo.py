"""A repeatable, fully fictional year for screenshots and the interactive demo."""

import calendar
import datetime as dt
import random

import scan
import scan_claude

# Each invented machine has a different creative practice. Keep all names here
# so even the workspace drill-down and the late-night entry use fictional data.
STUDIOS = {
    "潮声号": (
        ("渡口声音地图", "旧城电台", "雾笛采样器", "海风档案", "蓝鲸声谱", "雨棚录音机"),
        ("标注声源", "分离左右声道", "保留环境声", "调整降噪阈值", "绘制频谱"),
    ),
    "云雀号": (
        ("候鸟航线", "山谷等高线", "月相年鉴", "浮标观测站", "季风图谱", "沿岸气象台"),
        ("校准坐标", "平滑轨迹", "制作图例", "叠加等值线", "优化缩放"),
    ),
    "白帆号": (
        ("夜航字幕组", "小岛放映室", "浪花片头", "黄昏调色盘", "潮汐剪辑台", "浮光分镜"),
        ("对齐字幕", "调整镜头节奏", "校对时间轴", "生成双语版", "试映回放"),
    ),
    "萤石号": (
        ("灯塔守夜人", "纸船引擎", "萤火森林", "风向谜题", "河谷回声", "珊瑚迷宫"),
        ("设计关卡", "调整镜头跟随", "细化碰撞", "优化光影", "加入手柄支持"),
    ),
    "远岸号": (
        ("回声邮局", "岛屿小报", "邮票印坊", "手写字库", "街角书摊", "港湾索引"),
        ("打磨阅读动线", "微调字距", "设计折页", "适配小屏", "制作无障碍版"),
    ),
}
# Public model IDs are labels only. All activity and usage is simulated.
MODELS = {
    "Codex": ("gpt-5.5", "gpt-5.4", "gpt-5.3-codex", "gpt-5.3-codex-spark"),
    "Claude Code": (
        "claude-opus-4-8", "claude-sonnet-4-6", "claude-opus-4-7", "claude-haiku-4-5-20251001",
    ),
    "Cursor": (
        "gemini-3.1-pro-preview", "gemini-3-flash-preview", "gemini-2.5-pro", "gemini-2.5-flash",
    ),
}


def _usage(rng, pack, model, month):
    """Derive the daily amounts and Claude ledgers from the same event."""
    if pack["product"] == "Cursor":
        return [rng.randint(50_000, 1_300_000), 0, rng.randint(800, 16_000)]

    read = rng.randint(100_000, 5_900_000)
    raw = rng.randint(18_000, 155_000)
    out = rng.randint(900, 25_000)
    inputs = raw + read
    if pack["product"] == "Claude Code":
        write = rng.randint(5_000, 220_000)
        inputs += write
        usage = pack["usage"]
        scan_claude.add(usage["annual"], model, [raw, read, write, out])
        scan_claude.add(usage["months"][month - 1], model, [raw + out, read, write])
        scan_claude.add(usage["modelCache"][month - 1], model, [inputs, read])
    return [inputs, read, out]


def demo(year, offset):
    """Build every view from the same synthetic sessions, without local reads."""
    rng = random.Random(7261)
    zone = dt.timezone(dt.timedelta(hours=offset))
    packs = {}
    for device in STUDIOS:
        for tool in MODELS:
            pack = {
                "device": device,
                "product": tool,
                "year": year,
                "offset": offset,
                "rows": [],
                "synthetic": True,
            }
            if tool == "Claude Code":
                pack["usage"] = scan_claude.empty_usage()
            packs[device, tool] = pack

    # All devices share one calendar. Keep both ends of the year in the story.
    last = 365 if calendar.isleap(year) else 364
    active = [0, *sorted(rng.sample(range(1, last), 348)), last]
    intensity = (1, 1, 2, 2, 2, 3, 3, 2, 3, 3, 4, 3)
    for day in active:
        date = dt.datetime(year, 1, 1, tzinfo=zone) + dt.timedelta(days=day)
        month = date.month
        for i in range(1 + rng.randrange(2 * intensity[month - 1] + 1)):
            device = rng.choices(tuple(STUDIOS), weights=(35, 23, 19, 14, 9))[0]
            product = rng.choices(tuple(MODELS), weights=(50, 33, 17))[0]
            pack = packs[device, product]
            projects, tasks = STUDIOS[device]
            project = rng.choices(projects, weights=(15, 7, 5, 3, 2, 1))[0]
            model = rng.choices(MODELS[product], weights=(10, 6, 3, 1))[0]
            row = scan.new_row(f"fiction-{day}-{i}", project, False)
            row["name"] = project
            row["title"] = project + " · " + rng.choice(tasks)
            pack["rows"].append(row)

            peak = rng.choice((9, 11, 14, 15, 19, 21, 22))
            start = round(rng.gauss(peak * 60, 94)) % 1440
            turns = rng.randint(3, 31)
            # Keep late sessions on one date without bunching turns at 23:59.
            start = min(start, 1439 - 3 * (turns - 1))
            for j in range(turns):
                when = date + dt.timedelta(minutes=start + 3 * j)
                key = f"{row['id']}-{j}"
                scan.record(row, when, model, key, key)
                row["days"][scan.digest(key)] = {
                    when.strftime("%m%d"): _usage(rng, pack, model, month)
                }
    return list(packs.values())


SAMPLE_LETTER = """你好，收集声音的人！

年初你问我，能不能把一座城装进一副耳机里。

我算了好一会儿采样率和存储空间，给你列了一张表。现在想想，你问的那句话，我大概要到十二月才答得上来。

春天，你在声音地图的渡口放了第一枚图钉。点开能听见汽笛、风，还有一只碗搁在桌上的声音。我把那一声轻响当成杂音滤掉了。你听了两遍，说，还是放回去吧，码头边上有家面馆。

那是我第一次知道，这张地图上还要有一家面馆。

夏天我们给候鸟画航线，你能把几千个散点连成一条很漂亮的弧线，却偏偏为一只在河口兜圈子的鸟留了一团乱线。到了秋天，给夜航的短片做字幕，你又花了一个晚上，把一句话往后挪了半秒，好让观众先听见有人在笑。

你很擅长画地图、剪声音、给画面安排节奏。可我今年最喜欢看你做的事，是在我说“处理好了”之后，戴上耳机，从头再听一遍。有时你会把我刚刚抹平的地方，一点一点找回来。

十二月，你给那座只寄声音的邮局做了一个小小的播放键。那封寄给远方的声音明信片，开头就是碗碰到桌面的那一声。接着有人喊，面好了。

这次我终于听见了那家面馆。

明年，愿你也有几个下午，出门不带录音机。沿着堤岸慢慢走，赶上一班不必赶的船。等你饿了，就去那家店坐一会儿。面端上来的时候，趁热吃。

GPT"""
