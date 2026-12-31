"""Build a report from local, privacy-reduced session packs."""

import collections as C
import json
from itertools import groupby
from pathlib import Path

from narrative import read_letter, read_quotes
from packs import PRODUCTS, night_order, save


def group_aliases(rows):
    """Connect re-imported copies by matching a complete set of turn/message pairs.

    First join all file segments of each thread. A renamed cross-device copy is
    only aliased when every pair from one thread exists in the other. Sharing
    a parent or containing the same words isn't enough.
    """
    devices = C.defaultdict(set)
    pairs = C.defaultdict(set)
    for r in rows:
        key = r["id"]
        devices[key].add(r["device"])
        pairs[key].update((t, k) for d, m, t, k in r["msgs"])
    owners = C.defaultdict(list)
    aliases = {}
    for key in sorted(pairs, key=lambda k: (-len(pairs[k]), sorted(devices[k]), k)):
        aliases[key] = key
        group = pairs[key]
        if not group:
            continue
        for earlier in owners[min(group)]:
            if devices[key].isdisjoint(devices[earlier]) and group <= pairs[earlier]:
                aliases[key] = earlier
                break
        else:
            for pair in group:
                owners[pair].append(key)
    return aliases


# Products whose monthly model totals come from per-turn rows. Claude Code
# supplies its own ledger instead.
LEDGERS = {"Codex": "codex", "Cursor": "cursor", "DeepSeek Harness": "dsh"}


def aggregate(packs, model_usage=None, model_cache=None):
    """Keep per-thread usage, plus monthly model totals for each turn-based product.

    ``model_usage`` and ``model_cache`` map each product key to 12 months.
    Cursor records no cache counters, so it never contributes to the cache map.
    """
    if model_usage is not None:
        for name in LEDGERS.values():
            model_usage[name] = [C.Counter() for _ in range(12)]
    if model_cache is not None:
        for name in LEDGERS.values():
            model_cache[name] = [{} for _ in range(12)]
    totals = model_usage is not None or model_cache is not None
    models = {}
    multi = len({p["device"] for p in packs}) > 1
    rows = []
    for p in packs:
        if (p["year"], p["offset"]) != (packs[0]["year"], packs[0]["offset"]):
            raise ValueError("年份或时区不一致")
        product = p.get("product", "Codex")
        if product not in PRODUCTS:
            raise ValueError("无法辨认的会话来源")
        rows.extend(dict(r, device=p["device"], product=product) for r in p["rows"])
    aliases = group_aliases(rows)
    seen = set()
    owners = {}
    best = {}
    merged = {}
    for r in sorted(rows, key=lambda a: (-len(a["msgs"]), a["device"], a["id"])):
        key = aliases[r["id"]]
        if key not in merged:
            merged[key] = dict(
                r,
                msgs=[],
                days=C.defaultdict(lambda: [0, 0, 0]),
                sources=set(),
            )
        out = merged[key]
        out["sources"].add(r["device"])
        if r.get("title") and not out.get("title"):
            out["title"] = r["title"]
        for d, m, t, k in r["msgs"]:
            # Compare every device's model label, even for a repeated message.
            if totals and r["product"] in LEDGERS:
                name = (m or "").strip()
                if (
                    name.lower() in ("", "unknown", "未知")
                    or models.setdefault(t, name) != name
                ):
                    models[t] = "未归属"
            if (t, k) not in seen:
                seen.add((t, k))
                out["msgs"].append([d, m])
                owners.setdefault(t, key)
        # Each turn can occur on several machines. Keep its most complete
        # copy instead of summing snapshots of the same work.
        for t, days in r["days"].items():
            score = sum(i + o for i, c, o in days.values())
            if t not in best or score > best[t][0]:
                best[t] = (score, key, days, r.get("usageModels", {}).get(t))
    for t, (_, key, days, step_model) in best.items():
        out = merged[owners.get(t, key)]
        for d, a in days.items():
            ledger = LEDGERS.get(out["product"])
            if totals and out["msgs"] and ledger:
                # Charge the usage date, not the timestamp of the initial message.
                month = int(d[:2]) - 1
                model = step_model or models.get(t, "未归属")
                if model in ("未知", "unknown"):
                    model = "未归属"
                if model_usage is not None:
                    model_usage[ledger][month][model] += a[0] + a[2]
                if model_cache is not None and ledger != "cursor":
                    counts = model_cache[ledger][month].setdefault(model, [0, 0])
                    counts[0] += a[0]  # Input already includes cached tokens.
                    counts[1] += a[1]
            for i, v in enumerate(a):
                out["days"][d][i] += v

    keep = [r for r in merged.values() if r["msgs"]]
    prefixes = C.Counter(r["id"][:8] for r in keep)
    names = {}
    counter = C.Counter()
    data = []
    for r in keep:
        sources = sorted(r["sources"])
        origin = " + ".join(sources)
        path = (origin, r["cwd"])
        if path not in names:
            name = r["name"] + (f" · {origin}" if multi else "")
            counter[name] += 1
            names[path] = f"{name} · {counter[name]}" if counter[name] > 1 else name
        key = r["id"][:8]
        if prefixes[key] > 1:
            key = r.get("prefix", r["id"][:14])
        title = r.get("title") or "对话 " + key
        data.append(
            [
                key,
                names[path],
                title,
                sorted(r["msgs"]),
                dict(r["days"]),
                [],
                sources,
                *([r["product"]] if r["product"] != "Codex" else []),
            ]
        )
    if not data:
        raise ValueError("所选年份没有可用的用户消息")
    repeated = sum(len(r["msgs"]) for r in rows) - len(seen)
    damaged = sum(r["bad"] for r in rows)
    shared = sum(len(r[6]) > 1 for r in data)
    print(
        f"会话 {len(data)} 消息 {len(seen)} 工作区 {len(names)} "
        f"跳过的损坏行（含副本） {damaged} 合并的重复消息 {repeated} 多来源会话 {shared}"
    )
    return data


def device_totals(packs):
    """Count each log before cross-device merging. A shared thread may be partial."""
    threads = C.defaultdict(set)
    messages = C.defaultdict(dict)
    for pack in packs:
        name = pack["device"]
        for row in pack["rows"]:
            if row["msgs"]:
                threads[name].add(row["id"])
            for date, _, turn, item in row["msgs"]:
                messages[name][turn, item] = int(date[:2])
    result = []
    for name in sorted(threads):
        monthly = C.Counter(messages[name].values())
        result.append([name, len(threads[name]), [monthly[i] for i in range(1, 13)]])
    return result


def claude_totals(packs, model_cache=None):
    """Count a repeated export once. The historical cache has no request IDs."""
    if model_cache is not None:
        model_cache[:] = [{} for _ in range(12)]
    ledgers = {}
    seen_messages = set()
    seen_exports = []
    for pack in packs:
        if pack.get("product") != "Claude Code":
            continue
        info = pack["usage"]
        if len(info["months"]) != 12:
            raise ValueError("Claude Code 用量缺少月份")
        ids = {(m[2], m[3]) for row in pack["rows"] for m in row["msgs"]}
        if (ids, info) in seen_exports:
            continue
        seen_exports.append((ids, info))
        if ids & seen_messages:
            raise ValueError(
                "Claude Code 来源存在重叠，无法拆分累计用量。请只保留一份或单独导出 Codex"
            )
        seen_messages.update(ids)
        previous = ledgers.setdefault(pack["device"], info)
        if previous != info:
            raise ValueError("同一设备的 Claude Code 历史汇总有重叠，请只导入一个版本")
    if not ledgers:
        return None
    annual, months = {}, [{} for _ in range(12)]

    def add(target, source, size):
        for name, values in source.items():
            if len(values) != size or any(
                not isinstance(v, int) or v < 0 for v in values
            ):
                raise ValueError("Claude Code 的用量字段不完整")
            counts = target.setdefault(name, [0] * size)
            for i, value in enumerate(values):
                counts[i] += value

    missing = [set() for _ in range(12)]
    for info in ledgers.values():
        add(annual, info["annual"], 4)
        snapshots = info.get("modelCache", [{} for _ in range(12)])
        if len(snapshots) != 12:
            raise ValueError("Claude Code 缓存用量缺少月份")
        through = (info.get("through") or "")[:7]
        for i, source in enumerate(info["months"]):
            add(months[i], source, 3)
            if model_cache is None:
                continue
            # Cache totals cannot be split across dates covered by stats-cache.
            # If one export lacks a denominator, don't present a partial rate.
            snapshot = (
                snapshots[i] if f"{packs[0]['year']}-{i + 1:02}" > through else {}
            )
            missing[i].update(source.keys() - snapshot.keys())
            add(model_cache[i], snapshot, 2)
            for name, (inputs, read) in snapshot.items():
                if name not in source:
                    raise ValueError("Claude Code 缓存缺少对应的月度用量")
                plain, reads, writes = source[name]
                if (
                    read != reads
                    or not reads + writes <= inputs <= plain + reads + writes
                ):
                    raise ValueError("Claude Code 缓存与输入不一致")
    if model_cache is not None:
        for month, excluded in zip(model_cache, missing):
            for name in excluded:
                month.pop(name, None)
    for name in {m for month in months for m in month} | set(annual):
        raw, read, write, output = annual.get(name, [0] * 4)
        measured = [sum(m.get(name, [0] * 3)[i] for m in months) for i in range(3)]
        if measured[0] != raw + output or measured[1] > read or measured[2] > write:
            raise ValueError("Claude Code 月度用量与年度汇总不一致")
    return {
        "annual": annual,
        "months": months,
        "through": max((v.get("through") or "" for v in ledgers.values()), default=""),
    }


def night_story(packs):
    candidates = [
        (row["late"][0], row["name"], pack["product"])
        for pack in packs
        for row in pack["rows"]
        if row.get("late")
    ]
    if not candidates:
        return None
    stamp, directory, product = max(candidates, key=lambda r: night_order(r[0]))
    return {
        "day": stamp[:4],
        "time": stamp[4:6] + ":" + stamp[6:],
        "directory": directory,
        "product": product,
    }


def render(packs, output, *, letter=None, quotes=None, collision="replace"):
    selected = None
    if quotes is not None:
        if (
            letter is None
            or any(p.get("synthetic") for p in packs)
            or Path(output).suffix.lower() not in (".html", ".htm")
        ):
            raise ValueError("--quotes 只能与个人报告的 --letter 一起使用")
        letter, quotes = Path(letter).expanduser(), Path(quotes).expanduser()
        if letter.samefile(quotes):
            raise ValueError("来信和原话必须使用两个不同文件")
        target = Path(output).expanduser()
        if target.exists() and (target.samefile(letter) or target.samefile(quotes)):
            raise ValueError("输出文件不能覆盖来信或原话")
        selected = read_quotes(quotes)
    text = read_letter(letter)
    if packs[0].get("synthetic"):
        from demo import SAMPLE_LETTER

        text = SAMPLE_LETTER
    template_file = Path(__file__).with_name("template.html")
    if not template_file.exists():
        raise ValueError("缺少 template.html，请先运行 npm ci 和 npm run build")
    template = template_file.read_text(encoding="utf-8")
    if (
        template.count("__DATA__") != 1
        or "modelCache, night, report]" not in template
        or (selected is not None and "report.quotes" not in template)
    ):
        raise ValueError("模板与程序不匹配，请运行 npm run build")
    models, cache = {}, {"claude": []}
    claude = claude_totals(packs, cache["claude"])
    data = aggregate(packs, models, cache)
    options = {
        "year": packs[0]["year"],
        "offset": packs[0]["offset"],
        "demo": bool(packs[0].get("synthetic")),
        "letter": text,
    }
    if selected is not None:
        options["quotes"] = selected
    # Adjacent identical hour/model pairs are stored as one run.
    for row in data:
        row[3] = [[*pair, len(list(run))] for pair, run in groupby(row[3])]
    payload = [
        data,
        device_totals(packs),
        models,
        claude,
        cache,
        night_story(packs),
        options,
    ]
    encoded = json.dumps(
        payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).replace("<", "\\u003c")
    return save(
        output, template.replace("__DATA__", encoded).encode(), collision=collision
    )
