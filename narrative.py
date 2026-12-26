"""Import one reviewed letter. No model client and no access to transcripts here."""

from pathlib import Path


def read_letter(path):
    if path is None:
        return ""
    src = Path(path).expanduser()
    if src.suffix.lower() != ".txt" or src.is_symlink() or not src.is_file():
        raise ValueError("请提供独立的 UTF-8 来信 .txt 文件")
    with src.open("rb") as stream:
        raw = stream.read(32769)
    if len(raw) > 32768:
        raise ValueError("来信文件超过 32 KiB")
    text = raw.decode("utf-8-sig").strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(lines) < 3 or lines[-1] not in {"GPT", "ChatGPT", "Claude"}:
        raise ValueError("请按 Prompt 输出完整的称呼、正文和单独一行署名 GPT 或 Claude")
    if not all(
        line.isprintable() or all(c.isprintable() or c == "　" for c in line)
        for line in lines
    ):
        raise ValueError("来信中含非法控制字符")
    return "\n\n".join(lines)
