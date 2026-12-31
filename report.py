#!/usr/bin/env python3
"""Generate a private, self-contained AI annual report without a server."""

import argparse
import datetime as dt
import os
import sys
from pathlib import Path

import scan
import scan_claude
import scan_cursor
import scan_dsh
from archives import PACKS, open_sources
from build import render
from demo import demo
from packs import clean_pack, device_label, export_file, read_packs

PRODUCTS = {
    "codex": "Codex",
    "claude": "Claude Code",
    "cursor": "Cursor",
    "dsh": scan_dsh.PRODUCT,
}


def options(*, npx=False):
    now = dt.datetime.now().astimezone()
    p = argparse.ArgumentParser(
        prog="ai-annual-report" if npx else None,
        description="本地生成 Codex、Claude Code、Cursor 和 DeepSeek Harness 年报，默认离线。",
        allow_abbrev=False,
    )
    if npx:
        p.add_argument("--lang", choices=["zh"], default="zh", help="生成中文报告")
        p.add_argument(
            "--open",
            action=argparse.BooleanOptionalAction,
            default=False,
            help="生成后在浏览器中打开报告，默认不打开",
        )
    p.add_argument(
        "sources",
        nargs="*",
        type=Path,
        help="精简包、Codex 或 DSH 会话、ZIP、7z、TAR 或 TAR.GZ，可传多个",
    )
    p.add_argument("--year", type=int, help="报告年度，默认选择本地当年")
    p.add_argument(
        "--offset",
        type=float,
        default=now.utcoffset().total_seconds() / 3600,
        help="固定 UTC 偏移（小时），默认本机当前偏移，例如 8 或 -5",
    )
    p.add_argument("--device", default="Local", help="本机别名，不使用主机名")
    p.add_argument(
        "--only", choices=PRODUCTS, help="只统计一种工具"
    )
    p.add_argument("--no-local", action="store_true", help="只读列出的来源，不扫描本机")
    p.add_argument(
        "--codex-home",
        type=Path,
        help="指定 Codex 数据目录，默认 CODEX_HOME 或 ~/.codex",
    )
    p.add_argument(
        "--claude-home",
        type=Path,
        help="指定 Claude Code 数据目录，默认 CLAUDE_CONFIG_DIR 或 ~/.claude",
    )
    p.add_argument(
        "--cursor-home",
        type=Path,
        help="指定 Cursor 用户数据目录（含 globalStorage/state.vscdb），默认系统位置",
    )
    p.add_argument(
        "--dsh-home",
        type=Path,
        help="指定 DeepSeek Harness 数据目录，默认 DSH_HOME 或 ~/.dsh",
    )
    p.add_argument(
        "--show-names",
        "--show-workspace-names",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="报告和导出包默认保留末级目录名，用 --no-show-names 改为工作区代号",
    )
    p.add_argument(
        "--show-session-names",
        action="store_true",
        help="显示明确记录的会话标题，可能含上下文信息",
    )
    p.add_argument("--demo", action="store_true", help="仅用合成数据体验，无需本机会话")
    target = p.add_mutually_exclusive_group()
    target.add_argument(
        "--export",
        type=Path,
        metavar="FILE",
        help="只导出精简包，支持 .pack.json.gz、.zip、.tar.gz 或 .tgz",
    )
    target.add_argument(
        "-o",
        "--output",
        type=Path,
        help="生成路径，默认当前目录，重名自动编号"
        if npx
        else "生成路径，默认 output/report-年份.html",
    )
    p.add_argument(
        "--letter",
        type=Path,
        help="嵌入 Agent 阅读完整会话后写好的单封来信 .txt，默认无来信页",
    )
    p.add_argument(
        "--quotes",
        type=Path,
        metavar="PATH",
        help="配合 --letter 嵌入三句精选原话，UTF-8 .txt，每句一行，最多 48 字",
    )
    args = p.parse_intermixed_args()
    if npx and args.open and args.export:
        p.error("--open 只能用于 HTML 报告")
    if not (-14 <= args.offset <= 14 and (args.offset * 60).is_integer()):
        p.error("请指定有效的 UTC 小时偏移")
    if args.year is None:
        args.year = now.astimezone(dt.timezone(dt.timedelta(hours=args.offset))).year
    if not 1000 <= args.year <= 9999:
        p.error("请指定四位数年份")
    if args.demo and (
        args.sources
        or args.only
        or args.codex_home
        or args.claude_home
        or args.cursor_home
        or args.dsh_home
    ):
        p.error("--demo 只使用内置合成数据，不能组合其他来源")
    if args.no_local and not (args.sources or args.demo):
        p.error("--no-local 需要指定来源")
    if args.quotes:
        if not args.letter or args.demo or args.export:
            p.error("--quotes 只能与个人报告的 --letter 一起使用")
        args.quotes = args.quotes.expanduser()
    if args.letter:
        if args.demo or args.export:
            p.error("--letter 只能用于个人报告，不能用于演示或精简包")
        args.letter = args.letter.expanduser()
    return args


def filtered(packs, only):
    return [
        p
        for p in packs
        if (not only or p["product"] == PRODUCTS[only])
        and any(row["msgs"] for row in p["rows"])
    ]


def inputs(args):
    year, offset, names = args.year, args.offset, args.show_names
    if args.demo:
        sample = demo(year, offset)
        if names:
            return sample
        # Synthetic titles also contain the workspace name.
        return [
            dict(
                clean_pack(p, year, offset, names, args.show_session_names),
                synthetic=True,
            )
            for p in sample
        ]
    local = device_label(args.device)
    packs = []
    if not args.no_local:
        if args.only in (None, "codex"):
            home = args.codex_home or Path(os.environ.get("CODEX_HOME") or "~/.codex")
            packs.append(
                scan.collect(
                    home.expanduser(),
                    local,
                    year,
                    offset,
                    names,
                    args.show_session_names,
                )
            )
        if args.only in (None, "claude"):
            home = args.claude_home or Path(
                os.environ.get("CLAUDE_CONFIG_DIR") or "~/.claude"
            )
            packs.append(
                scan_claude.collect(
                    home.expanduser(),
                    local,
                    year,
                    offset,
                    names,
                    args.show_session_names,
                )
            )
        if args.only in (None, "cursor"):
            home = args.cursor_home or scan_cursor.default_home()
            packs.append(
                scan_cursor.collect(
                    home.expanduser(),
                    local,
                    year,
                    offset,
                    names,
                    args.show_session_names,
                )
            )
        if args.only in (None, "dsh"):
            home = args.dsh_home or scan_dsh.default_home()
            packs.append(
                scan_dsh.collect(
                    home.expanduser(), local, year, offset, names, args.show_session_names
                )
            )
    packs = filtered(packs, args.only)
    used = {pack["device"] for pack in packs}
    for index, path in enumerate(args.sources, 1):
        imported = []
        with open_sources(path) as roots:
            for root in roots:
                if root.is_file() and root.name.endswith(PACKS):
                    imported.extend(
                        read_packs(root, year, offset, names, args.show_session_names)
                    )
                    continue
                directory = root.is_dir()
                if args.only in (None, "dsh") and (directory or scan_dsh.LOG.fullmatch(root.name)):
                    imported.append(
                        scan_dsh.collect(
                            root, f"Import-{index}", year, offset, names, args.show_session_names
                        )
                    )
                if args.only in (None, "codex") and (directory or root.name.startswith("rollout-")):
                    imported.append(
                        scan.collect(
                            root,
                            f"Import-{index}",
                            year,
                            offset,
                            names,
                            args.show_session_names,
                        )
                    )
        imported = filtered(imported, args.only)
        if not imported:
            raise ValueError(
                f"第 {index} 个外部来源没有匹配的用户消息，请检查年份、工具和文件结构"
            )
        # Keep the products from the same exported device together. Do not
        # infer a device name from the local path or archive filename.
        assigned = {}
        for p in imported:
            original = p["device"]
            if original not in assigned:
                alias = original
                number = 2
                while alias in used:
                    suffix = f"-{number}"
                    alias = original[: 24 - len(suffix)] + suffix
                    number += 1
                assigned[original] = alias
                used.add(alias)
            p["device"] = assigned[original]
            packs.append(p)
    if not packs:
        raise ValueError(
            "该年度没有可用消息。请检查数据目录和 --year，或使用 --demo 体验"
        )
    return [clean_pack(p, year, offset, names, args.show_session_names) for p in packs]


def destination(args, *, npx=False):
    output = args.export or args.output
    if npx:
        prefix = "ai-annual-report-demo" if args.demo else "ai-annual-report"
        output = (output or Path(f"{prefix}-{args.year}.html")).expanduser().absolute()
        if (args.export or args.output) and output.exists():
            raise ValueError("输出文件已存在，请指定其他路径")
    else:
        prefix = "demo" if args.demo else "report"
        output = (output or Path(f"output/{prefix}-{args.year}.html")).expanduser()
    resolved = output.resolve()
    root = Path(__file__).resolve().parent
    protected = [
        root / name
        for name in (
            "template.html",
            "source/layout.html",
            "docs/demo.html",
            "package.json",
            "package-lock.json",
        )
    ]
    protected.extend(s.expanduser() for s in args.sources)
    if args.letter:
        protected.append(args.letter)
    if args.quotes:
        protected.append(args.quotes)
    if any(
        resolved == path.resolve()
        or (output.exists() and path.exists() and output.samefile(path))
        for path in protected
    ):
        raise ValueError("输出文件不能覆盖输入、模板、示例或项目配置")
    if not args.export and output.suffix.lower() not in (".html", ".htm"):
        raise ValueError("请指定独立的 .html 文件")
    return output


def main(*, npx=False):
    args = options(npx=npx)
    try:
        output = destination(args, npx=npx)
        collision = "replace"
        if npx:
            collision = "error" if args.export or args.output else "number"
            if not args.demo:
                print(f"正在汇总 {args.year} 年的使用记录…", flush=True)
        packs = inputs(args)
        if args.export:
            export_file(
                output,
                packs,
                show_names=args.show_names,
                session_names=args.show_session_names,
                collision=collision,
            )
            print("已导出精简包", output)
        else:
            output = render(
                packs, output, letter=args.letter, quotes=args.quotes, collision=collision
            )
            print("已生成离线年报", output)
            if npx and args.open:
                import webbrowser

                try:
                    opened = webbrowser.open(output.as_uri())
                except (OSError, webbrowser.Error):
                    opened = False
                if not opened:
                    print("无法自动打开，请用浏览器打开上面的文件。", file=sys.stderr)
    except (ValueError, OSError, RuntimeError, EOFError) as exc:
        print("生成失败，" + str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(npx=os.environ.get("AI_ANNUAL_REPORT_NPX") == "1"))
