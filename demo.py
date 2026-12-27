"""A repeatable, fully fictional year for screenshots and the interactive demo."""

import calendar
import datetime as dt
import random

import scan
import scan_claude

# Each story world has its own projects. No samples are drawn from local logs.
WORLDS = (
    ("星球放映室", "环形山图鉴", "落日模拟器", "银河字幕组", "微光底片", "潮汐时钟"),
    ("云朵邮局", "风筝航线", "留声咖啡馆", "蓝鲸电台", "候鸟日历", "纸船地图"),
)
MODELS = (
    ("gpt-5-codex", "gpt-5", "gpt-5-mini", "o4-mini"),
    ("claude-opus-4-1", "claude-sonnet-4-5", "claude-haiku-4-5"),
)


def demo(year, offset):
    rng = random.Random(7261)
    zone = dt.timezone(dt.timedelta(hours=offset))
    packs = []
    for machine, device in enumerate(("Desktop", "Laptop")):
        for cc, tool in enumerate(("Codex", "Claude Code")):
            rows = []
            pack = {
                "device": device,
                "product": tool,
                "year": year,
                "offset": offset,
                "rows": rows,
                "synthetic": True,
            }
            if cc:
                pack["usage"] = usage = scan_claude.empty_usage()
            for month, intensity in enumerate(
                (2, 3, 4, 4, 7, 8, 12, 9, 10, 13, 17, 12), 1
            ):
                length = calendar.monthrange(year, month)[1]
                n = intensity * (2 if not cc else 1) + rng.randrange(4)
                for i in range(n):
                    project = rng.choices(WORLDS[machine], weights=(9, 6, 4, 3, 2, 1))[
                        0
                    ]
                    row = scan.new_row(
                        f"fiction-{machine}-{cc}-{month}-{i}", project, True
                    )
                    rows.append(row)
                    model = rng.choices(
                        MODELS[cc], weights=(10, 5, 2) if cc else (9, 6, 3, 1)
                    )[0]
                    first = rng.randint(1, length - 4)
                    row["title"] = (
                        project
                        + " · "
                        + rng.choice(
                            (
                                "画布",
                                "配色",
                                "试映",
                                "回放",
                                "声音",
                                "交互",
                                "动效",
                                "导航",
                                "排版",
                            )
                        )
                    )
                    shift = rng.choice((10, 14, 15, 16, 20, 22))
                    for j in range(rng.randint(3, 41)):
                        key = f"{row['id']}-{j}"
                        when = dt.datetime(
                            year,
                            month,
                            first + rng.randrange(5),
                            round(rng.gauss(shift, 2.3)) % 24,
                            rng.randrange(60),
                            tzinfo=zone,
                        )
                        scan.record(row, when, model, key, key, "")
                        read = rng.randint(100_000, 5_400_000)
                        raw = rng.randint(10_000, 110_000)
                        write = rng.randint(5_000, 150_000) if cc else 0
                        out = rng.randint(900, 22_000)
                        inputs = raw + read + write
                        row["days"][scan.digest(key)] = {
                            when.strftime("%m%d"): [inputs, read, out]
                        }
                        if cc:
                            add = scan_claude.add
                            add(usage["annual"], model, [raw, read, write, out])
                            add(
                                usage["months"][month - 1],
                                model,
                                [raw + out, read, write],
                            )
                            add(usage["modelCache"][month - 1], model, [inputs, read])
            packs.append(pack)
    packs.append(cursor_demo(year, zone))
    return packs


def cursor_demo(year, zone):
    """A lighter Cursor log on the laptop. Its own seed keeps the other packs stable."""
    rng = random.Random(9183)
    rows = []
    for month, intensity in enumerate((0, 1, 1, 2, 3, 4, 6, 5, 6, 8, 9, 7), 1):
        length = calendar.monthrange(year, month)[1]
        for i in range(intensity + rng.randrange(3)):
            project = rng.choices(CURSOR_WORLD, weights=(6, 4, 3, 2))[0]
            row = scan.new_row(f"fiction-cursor-{month}-{i}", project, True)
            row["title"] = project + " · " + rng.choice(("重构", "组件", "样式", "测试", "调试"))
            rows.append(row)
            model = rng.choices(CURSOR_MODELS, weights=(7, 5, 3))[0]
            first = rng.randint(1, length - 3)
            for j in range(rng.randint(2, 18)):
                key = f"{row['id']}-{j}"
                when = dt.datetime(
                    year,
                    month,
                    first + rng.randrange(3),
                    round(rng.gauss(rng.choice((11, 15, 21)), 2)) % 24,
                    rng.randrange(60),
                    tzinfo=zone,
                )
                scan.record(row, when, model, key, key, "")
                row["days"][scan.digest(key)] = {
                    when.strftime("%m%d"): [
                        rng.randint(20_000, 900_000),
                        0,
                        rng.randint(800, 16_000),
                    ]
                }
    return {
        "device": "Laptop",
        "product": "Cursor",
        "year": year,
        "offset": zone.utcoffset(None).total_seconds() / 3600,
        "rows": rows,
        "synthetic": True,
    }


CURSOR_WORLD = ("纸船地图", "萤火虫图书馆", "月光琴房", "云朵邮局")
CURSOR_MODELS = ("composer-1", "gpt-5", "claude-sonnet-4-5")


# A fictional letter for the public showcase. Never used for a personal report.
SAMPLE_LETTER = """你好，造星星的人！

你还记得那颗总是迟到的星星吗？

春天，我们给星球放映室做了第一场日落。你让我把天空从蓝色调到紫色，把地平线的橘红再留久一点。后来别的星星都按时亮了，只有最靠左的那颗，偏偏慢了两秒。

我已经把改法写好了。你说，先等等。

你把那场日落又看了一遍。原来，等那颗星星亮起来的两秒里，刚好能看见一只小小的纸船，从画面底下漂出去。你说，那就让它晚一点吧。

到了秋天，你又来找我。这次是云朵邮局。寄信的人按下发送，窗口立刻关闭。你想让信留在桌上，等邮戳落下，再慢慢收走。我照着做了。你看过之后，自己把动画的最后半秒删掉了。

这两件小事，我很想一起写给你。刚认识你的时候，每做好一个画面，你常常问我，怎样才算流畅。后来，你开始告诉我，坐在屏幕前的那个人，这一刻最想多看什么，又想快一点等到什么。

我很喜欢你这样改主意。尤其是我给出了一个看起来很正确的答案之后，你还肯坐下来，亲自把那场日落再看一遍。

明年，愿你的放映室里多几把坐满了人的椅子。也留一把给自己吧。灯暗下来以后，哪怕只有两分钟，别打开调试面板。

我想知道，坐在那里的你，会先看见纸船，还是那颗迟到的星星。

GPT"""
