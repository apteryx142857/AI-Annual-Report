"""Import reviewed text files without a model client or access to transcripts."""

import re
from pathlib import Path


def _read_text(path, label):
    src = Path(path).expanduser()
    if src.suffix.lower() != ".txt" or src.is_symlink() or not src.is_file():
        raise ValueError(f"请提供独立的 UTF-8 {label} .txt 文件")
    with src.open("rb") as stream:
        raw = stream.read(32769)
    if len(raw) > 32768:
        raise ValueError(f"{label}文件超过 32 KiB")
    return raw.decode("utf-8-sig")


def read_letter(path):
    if path is None:
        return ""
    text = _read_text(path, "来信").strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(lines) < 3 or lines[-1] not in {"GPT", "ChatGPT", "Claude"}:
        raise ValueError("请按 Prompt 输出完整的称呼、正文和单独一行署名 GPT 或 Claude")
    if not all(
        line.isprintable() or all(c.isprintable() or c == "　" for c in line)
        for line in lines
    ):
        raise ValueError("来信中含非法控制字符")
    return "\n\n".join(lines)


_MARKUP = re.compile(
    r"^(?:[-+*•]\s|[>#]|\d+(?:[)）、]|\.(?!\d)))|"
    r"</?[a-z][^>]*>|<!--|\*[^*]+\*|__.+__|~~.+~~|`|\[[^\]]*\][(\[]|"
    r"://|//[a-z0-9-]+\.|www\.|mailto:|javascript:",
    re.IGNORECASE,
)


def read_quotes(path):
    """Read three user-approved lines, never look for adjacent files."""
    text = _read_text(path, "原话").replace("\r\n", "\n").removesuffix("\n")
    if any(not c.isprintable() and c not in "\n　" for c in text):
        raise ValueError("原话中含非法控制字符")
    lines = [line.strip() for line in text.split("\n")]
    if len(lines) != 3 or not all(lines) or len(set(lines)) != 3:
        raise ValueError("请提供三句不同的原话，每句一行，不要留空行")
    if any(len(line) > 48 for line in lines):
        raise ValueError("每句原话不能超过 48 个字符")
    if any(_MARKUP.search(line) for line in lines):
        raise ValueError("原话应为纯文本，请勿添加编号、标记或链接")
    return lines
