"""小游戏“合成大肥鱼”（public/works/fatfish/）的图：四张头像从图库抠好的图里裁，背景是虚掉的窗外夜景。

用法: pip install pillow 以后，python tools/fatfish.py
换头像、挪位置：改 WHO。头像只裁成方的，圆边和底色由网页画。
"""
import pathlib

from PIL import Image, ImageEnhance, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOLO, OUT = ROOT / "public/holo", ROOT / "public/works/fatfish"
# 名字: (public/holo/ 里的文件名开头, 圆心在哪儿：左、上，圆的半径，都是原图宽的几成；存成多大)
WHO = {
    "claude": ("e216bcf4", .515, .500, .425, 420),
    "dragon": ("dragon-selfie", .515, .485, .455, 480),
    "cat": ("cat-selfie", .530, .490, .455, 540),
    "fish": ("3445e7fd", .600, .400, .370, 720),
}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for name, (src, x, y, r, size) in WHO.items():
        im = Image.open(next(HOLO.glob(src + "*.webp"))).convert("RGBA")
        n = im.width
        p = OUT / f"{name}.webp"
        im.crop([round(v * n) for v in (x - r, y - r, x + r, y + r)]).resize((size, size), Image.LANCZOS).save(p, "WEBP", quality=84, method=6)
        total += p.stat().st_size
    city = Image.open(ROOT / "public/room/city.webp").convert("RGB")
    city = city.crop((0, 0, city.width, round(city.width * .8))).resize((800, 640), Image.LANCZOS).filter(ImageFilter.GaussianBlur(5))
    city = ImageEnhance.Color(ImageEnhance.Brightness(city).enhance(1.7)).enhance(1.35)
    p = OUT / "city.webp"
    city.save(p, "WEBP", quality=70, method=6)
    print((total + p.stat().st_size) // 1024, "KB")
