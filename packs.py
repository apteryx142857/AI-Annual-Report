"""The portable format contains counters and pseudonymous join keys, not logs."""

import datetime as dt
import gzip
import json
import os
import re
import sys
import tempfile
from pathlib import Path

from archives import PORTABLE, wrap_summary
from scan import display_name, model_name

MAX_BYTES = 128 * 1024 * 1024
FORMAT = "ai-annual-report-v1"
PRODUCTS = ("Codex", "Claude Code", "Cursor", "DeepSeek Harness")


def device_label(label):
    if not isinstance(label, str) or not re.fullmatch(r"[\w-][\w. -]{0,23}", label):
        raise ValueError(
            "设备别名仅允许 1 至 24 个字母、汉字、数字、空格、点、短横线或下划线"
        )
    return label.strip()


def save(path, payload, *, collision="replace"):
    path = Path(path).expanduser()
    if collision != "number" and path.is_symlink():
        raise ValueError("输出文件不能是符号链接")
    path.parent.mkdir(parents=True, exist_ok=True)
    if collision != "replace":
        # Reserve the name at write time, even if two npx runs finish together.
        target, number = path, 1
        while True:
            try:
                fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                if collision != "number":
                    raise ValueError("输出文件已存在，请指定其他路径") from None
                number += 1
                target = path.with_name(f"{path.stem}-{number}{path.suffix}")
                continue
            try:
                with os.fdopen(fd, "wb") as stream:
                    stream.write(payload)
            except BaseException:
                target.unlink(missing_ok=True)
                raise
            return target
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp_path = Path(tmp.name)
        try:
            tmp.write(payload)
            tmp.close()
            os.replace(tmp_path, path)
        finally:
            tmp_path.unlink(missing_ok=True)
    return path


def night_order(stamp):
    """Rank a night from 23:00 to 06:59, preferring a later date on ties."""
    return ((int(stamp[4:6]) + 1) % 24, stamp[6:], stamp[:4])


def _portable_packs(packs, show_names, session_names):
    """Rebuild from the field allowlist even when called outside the CLI."""
    if not packs:
        raise ValueError("精简包为空")
    year, offset = packs[0]["year"], packs[0]["offset"]
    if type(year) is not int or not 1000 <= year <= 9999:
        raise ValueError("精简包年份无效")
    if type(offset) not in (int, float) or not -14 <= offset <= 14:
        raise ValueError("精简包时区无效")
    result, latest = [], {}
    for pack in packs:
        clean = clean_pack(pack, year, offset, show_names, session_names)
        result.append(clean)
        key = clean["device"], clean["product"]
        for row in clean["rows"]:
            if not show_names:
                del row["name"]  # Recreated from the stable workspace digest on read.
            late = row.pop("late", None)
            if late and (key not in latest or night_order(late[0]) > latest[key][0]):
                latest[key] = night_order(late[0]), row, late
    for _, row, late in latest.values():
        row["late"] = late
    return result


def export_file(
    path, packs, *, show_names=False, session_names=False, collision="replace"
):
    path = Path(path)
    if not path.name.endswith(PORTABLE):
        raise ValueError("精简包文件名请使用 " + "、".join(PORTABLE) + " 结尾")
    clean = _portable_packs(packs, show_names, session_names)
    raw = json.dumps(
        {"format": FORMAT, "packs": clean}, ensure_ascii=False, separators=(",", ":")
    ).encode()
    if len(raw) > MAX_BYTES:
        raise ValueError("精简包解压后超过 128 MiB，请拆分来源")
    save(path, wrap_summary(path.name, raw), collision=collision)


def _key(value):
    if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{16,64}", value):
        raise ValueError("精简包缺少有效的匿名标识")
    return value


def _number(value):
    if type(value) is not int or not 0 <= value <= 2**53 - 1:
        raise ValueError("精简包包含无效计数")
    return value


def _stamp(value, year, size):
    if (
        not isinstance(value, str)
        or len(value) != size
        or not value.isascii()
        or not value.isdigit()
    ):
        raise ValueError("精简包日期格式错误")
    part = value.ljust(8, "0")
    dt.datetime(year, *(int(part[i : i + 2]) for i in range(0, 8, 2)), tzinfo=dt.UTC)
    return value


def _usage_map(values, size, months=False):
    if months:
        if not isinstance(values, list) or len(values) != 12:
            raise ValueError("精简包应包含 12 个月份")
        return [_usage_map(m, size) for m in values]
    clean = {}
    for model, counts in values.items():
        if not model_name(model) or not isinstance(counts, list) or len(counts) != size:
            raise ValueError("模型计数格式错误")
        clean[model] = [_number(n) for n in counts]
    return clean


def _clean_row(row, year, show_names, session_names):
    uid, cwd = _key(row["id"]), _key(row["cwd"])
    name = display_name(row.get("name")) if show_names else ""
    if not name:
        name = "工作区 " + cwd[:5]
    clean = {
        "id": uid,
        "cwd": cwd,
        "name": name[:40],
        "bad": _number(row.get("bad", 0)),
        "msgs": [
            [_stamp(d, year, 6), model_name(m) or "未知", _key(t), _key(k)]
            for d, m, t, k in row["msgs"]
        ],
        "days": {},
    }
    if session_names and (title := display_name(row.get("title"))):
        clean["title"] = title[:80]
    for turn, days in row["days"].items():
        target = clean["days"][_key(turn)] = {}
        for day, counts in days.items():
            a, c, b = map(_number, counts)
            if c > a:
                raise ValueError("缓存读取数大于输入数")
            target[_stamp(day, year, 4)] = [a, c, b]
    if "late" in row:
        stamp, _ = row["late"]
        if (_stamp(stamp, year, 8)[4:6] == "23" or int(stamp[4:6]) < 7) and any(
            stamp[:6] == m[0] for m in clean["msgs"]
        ):
            clean["late"] = [stamp, ""]
    return clean


def clean_pack(pack, year, offset, show_names, session_names=False):
    if (pack["year"], pack["offset"]) != (year, offset):
        raise ValueError(
            "精简包年份或时区不一致，请使用相同的 --year 和 --offset 重新导出或生成"
        )
    tool = pack.get("product", "Codex")
    if tool not in PRODUCTS:
        raise ValueError("无法识别精简包的产品")
    result = {
        "product": tool,
        "year": year,
        "offset": offset,
        "device": device_label(pack["device"]),
        "rows": [_clean_row(r, year, show_names, session_names) for r in pack["rows"]],
    }
    if tool == "DeepSeek Harness":
        # A single user turn can contain steps billed to different models.
        for raw, clean in zip(pack["rows"], result["rows"]):
            labels = raw.get("usageModels", {})
            clean["usageModels"] = {
                key: model_name(labels.get(key)) or "未知" for key in clean["days"]
            }
    if tool == "Claude Code":
        usage = pack["usage"]
        through = usage.get("through", "")
        if through and dt.date.fromisoformat(through).year != year:
            raise ValueError("缓存日期不属于报告年度")
        result["usage"] = {
            "annual": _usage_map(usage["annual"], 4),
            "months": _usage_map(usage["months"], 3, True),
            "through": through,
            "modelCache": _usage_map(usage.get("modelCache", [{}] * 12), 2, True),
        }
    return result


def read_packs(path, year, offset, show_names, session_names=False):
    try:
        with (gzip.open if path.suffix == ".gz" else open)(path, "rb") as f:
            raw = f.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("精简包解压后超过 128 MiB")
        doc = json.loads(raw)
        entries = doc["packs"] if doc.get("format") == FORMAT else [doc]
        if not isinstance(entries, list) or not entries:
            raise ValueError("精简包为空")
        packs = [clean_pack(p, year, offset, show_names, session_names) for p in entries]
        if show_names and any(
            not row.get("name") for pack in entries for row in pack["rows"]
        ):
            print(
                "精简包中有工作区未保留目录名，仍将显示代号。"
                "如需显示目录名，请在源机器重新导出，导出和汇总时均不要使用 --no-show-names。",
                file=sys.stderr,
            )
        return packs
    except (
        KeyError,
        IndexError,
        TypeError,
        AttributeError,
        RecursionError,
        EOFError,
        json.JSONDecodeError,
    ) as exc:
        raise ValueError("精简包损坏或版本不兼容") from exc
