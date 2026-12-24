"""把「拼图离线版.html」拆成按需加载的网页目录。

离线版把图片、影片和对局录像都塞在一个 HTML 里（约 69 MB），访客要整份下完才能玩。
本脚本把它们还原成独立文件，并把页面里的两个读取入口改成按路径加载。离线版本身不会被改动。

用法: python tools/split_puzzle.py <离线版.html> <输出目录>
"""
import base64
import json
import pathlib
import re
import sys

PART = re.compile(r'<script type="([^"]+)" data-file="([^"]+)" data-type="([^"]+)">(.*?)</script>\n?', re.S)
SAFE_PATH = re.compile(r"[a-z0-9][a-z0-9_-]*/[a-z0-9][a-z0-9_-]*\.(webp|json|mp4)")

# 离线版的读取代码：从页面里的 <script data-file> 取文本再转回文件
LOADER_START = "// ---- this page is one file: pictures, films and games lie in it as text"
LOADER_END = "function address(path) {"
LOADER_NEW = """// ---- pictures, films and games lie next to this page as files of their own, loaded when first needed
const opened = new Map(); // path -> a promise of the file's address

async function openFile(path) {
  if (path.startsWith("/_blob/")) return URL.createObjectURL(await shelf.file(path.slice(7)));
  return new URL(path, document.baseURI).href;
}

"""
JSON_OLD = "new Promise(done => done(JSON.parse(partOf(path).textContent)))"
JSON_NEW = 'fetch(path).then(r => { if (!r.ok) throw new Error(path + ": " + r.status); return r.json(); })'


def replace_once(text: str, old: str, new: str) -> str:
    if text.count(old) != 1:
        raise SystemExit(f"离线版的代码变了，找不到唯一的替换点: {old[:60]!r} x{text.count(old)}")
    return text.replace(old, new)


def main(src: str, out_dir: str) -> None:
    html = pathlib.Path(src).read_text(encoding="utf-8")
    out = pathlib.Path(out_dir)
    sizes: dict[str, int] = {}

    def unpack(m: re.Match) -> str:
        kind, path, _, body = m.groups()
        if not SAFE_PATH.fullmatch(path):
            raise SystemExit(f"意外的文件路径: {path!r}")
        if kind == "application/json":
            data = json.dumps(json.loads(body), separators=(",", ":"), ensure_ascii=False).encode()
        else:
            data = base64.b64decode(body, validate=True)
        target = out / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        sizes[path] = len(data)
        return ""

    page = PART.sub(unpack, html)
    start, end = page.index(LOADER_START), page.index(LOADER_END)
    page = page[:start] + LOADER_NEW + page[end:]
    page = replace_once(page, JSON_OLD, JSON_NEW)
    for leftover in ("partOf(", "bytesOf(", "wholeFileRead", "data-file="):
        if leftover in page:
            raise SystemExit(f"还有旧的读取代码没换掉: {leftover}")

    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page, encoding="utf-8", newline="\n")

    total = sum(sizes.values())
    print(f"原文件 {pathlib.Path(src).stat().st_size / 1e6:.1f} MB")
    print(f"index.html {(out / 'index.html').stat().st_size / 1e3:.0f} KB，另有 {len(sizes)} 个素材共 {total / 1e6:.1f} MB")
    for folder in sorted({p.split('/')[0] for p in sizes}):
        group = [n for p, n in sizes.items() if p.startswith(folder + "/")]
        print(f"  {folder:7} {len(group):4} 个  {sum(group) / 1e6:6.1f} MB  最大 {max(group) / 1e6:.2f} MB")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # 控制台默认编码不一定能打印中文
    main(*sys.argv[1:3])
