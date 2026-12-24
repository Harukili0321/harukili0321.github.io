"""从缝合像素字体里只留下网站用到的字，生成 public/fonts/pixel.woff2。

改了页面文字之后要重新跑一次: python tools/font.py
字体是 SIL OFL 1.1 授权，「Fusion Pixel」是保留名称，所以裁剪后的版本改名为 HK Pixel。
"""
import pathlib
import shutil

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
PKG = ROOT / "node_modules/@fontsource/fusion-pixel-12px-proportional-sc"
OUT = ROOT / "public/fonts"
OUT.mkdir(parents=True, exist_ok=True)

text = "".join(p.read_text(encoding="utf-8") for p in [ROOT / "index.html", *(ROOT / "src").glob("*.js*")])
chars = {c for c in text if c.isprintable()} | {chr(i) for i in range(0x20, 0x7F)}

font = TTFont(PKG / "files/fusion-pixel-12px-proportional-sc-latin-400-normal.woff2")
opt = subset.Options(flavor="woff2", layout_features=["kern"], name_IDs=["*"], notdef_outline=True)
s = subset.Subsetter(opt)
s.populate(unicodes=[ord(c) for c in chars])
s.subset(font)
for r in font["name"].names:
    if r.nameID in (1, 3, 4, 6, 16):
        r.string = "HKPixel" if r.nameID == 6 else "HK Pixel"
subset.save_font(font, str(OUT / "pixel.woff2"), opt)
shutil.copy(PKG / "LICENSE", OUT / "OFL.txt")
print(len(font.getBestCmap()), "glyphs", (OUT / "pixel.woff2").stat().st_size, "bytes")
