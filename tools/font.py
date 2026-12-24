"""生成网站的标题字体（得意黑）。

用法: python tools/font.py
输出: public/fonts/display.woff2（页面上用到的字，体积小）、display-full.woff2（全字库）、src/fonts.css
页面平时只下载小的那份；以后写了新字没重跑，浏览器会自动去全字库里取，不会缺字，只是多下载 1 MB。
得意黑是 SIL OFL 1.1 授权，「Smiley」和「得意黑」是保留名称，所以裁剪后的版本改名为 HK Display。
"""
import pathlib
import re
import shutil

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "tools/fonts/SmileySans-Oblique.ttf", ROOT / "public/fonts"
OUT.mkdir(parents=True, exist_ok=True)

pages = [ROOT / "index.html", ROOT / "gallery/index.html", *(ROOT / "src").rglob("*.js"), *(ROOT / f"src/{n}.json" for n in ("channels", "captions", "songs"))]
text = "".join(re.sub(r"/\*.*?\*/|(?<![:\"'])//[^\n]*|<!--.*?-->", "", p.read_text(encoding="utf-8"), flags=re.S) for p in pages if p.exists())  # 注释里的字不算
used = {ord(c) for c in text if c.isprintable()} | set(range(0x20, 0x7F))


def make(name, codes):
    font = TTFont(SRC, recalcTimestamp=False)
    opt = subset.Options(flavor="woff2", layout_features=["kern"], name_IDs=["*"], notdef_outline=True)
    s = subset.Subsetter(opt)
    s.populate(unicodes=codes or font.getBestCmap().keys())
    s.subset(font)
    for r in font["name"].names:
        if r.nameID in (1, 3, 4, 6, 16):
            r.string = "HKDisplay" if r.nameID == 6 else "HK Display"
    subset.save_font(font, str(OUT / name), opt)
    print(name, len(font.getBestCmap()), "字", (OUT / name).stat().st_size // 1024, "KB")
    return sorted(font.getBestCmap())


codes, spans = make("display.woff2", used), []
make("display-full.woff2", None)
for c in codes:  # 连着的字合成一段
    if spans and c == spans[-1][1] + 1:
        spans[-1][1] = c
    else:
        spans.append([c, c])
gaps = [[a + 1, b - 1] for (_, a), (b, _) in zip([[0, -1], *spans], [*spans, [0x110000, 0]]) if b - a > 1]
css = lambda r: ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in r)  # noqa: E731
(ROOT / "src/fonts.css").write_text(f'''/* 由 tools/font.py 生成。用到的字在小字库里，遇到别的字才去取全字库；两边的范围不能重叠，否则全字库会被提前下载 */
@font-face {{ font-family: "HK Display"; src: url("/fonts/display.woff2") format("woff2"); font-display: swap; unicode-range: {css(spans)}; }}
@font-face {{ font-family: "HK Display"; src: url("/fonts/display-full.woff2") format("woff2"); font-display: swap; unicode-range: {css(gaps)}; }}
''', encoding="utf-8", newline="\n")
shutil.copy(ROOT / "tools/fonts/OFL.txt", OUT / "OFL.txt")
