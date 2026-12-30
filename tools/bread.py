"""小游戏“面包夹”（public/works/bread/）的图：从图库抠好的图里裁出来，缩到 480。

用法: pip install numpy scipy pillow 以后，python tools/bread.py
换人、加人：在 WHO 里照着写一行，再到 public/works/bread/index.html 的 WHO 里登记。
手和面包是从“被面包夹住”那张图里分出来的两层（top、low），和 cat.webp、fish.webp 里夹住的位置对得上，飞到位再换图就接得上。
"""
import pathlib

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOLO, OUT, SIZE = ROOT / "public/holo", ROOT / "public/works/bread", 480
# 名字: (public/holo/ 里的文件名开头, 裁哪一块：左、上、边长，都是原图宽的几成)
WHO = {
    "fish-yes": ("12222747", 0, 0, 1), "dragon-yes": ("2901117d", 0, 0, 1),
    "cat-hi": ("cat-selfie", 0, 0, 1), "dragon-hi": ("dragon-selfie", 0, 0, 1), "claude-hi": ("e216bcf4", 0, .05, 1), "fish-hi": ("08774ced", 0, 0, 1),
    "fish-no": ("68fae38f", 0, 0, 1), "cat-no": ("ab2abc91", 0, 0, 1), "cat-stop": ("13b1137e", 0, 0, 1),
    "cat": ("cat-bread", 0, 0, 1), "fish": ("f49405c1", 0, 0, 1),
}


def find(name):
    return Image.open(next(HOLO.glob(name + "*.webp"))).convert("RGBA")


def save(im, name):
    p = OUT / f"{name}.webp"
    im.resize((SIZE, SIZE), Image.LANCZOS).save(p, "WEBP", quality=84, method=6)
    return p.stat().st_size


def lift(im, seeds):
    """从几个点开始，把描边围起来的面都认出来，再重新描一圈边"""
    a = np.asarray(im).astype(int)
    dark = (a[..., :3].max(2) < 105) | (a[..., 3] < 128)      # 描边是深色的；里面的棕色细线不算
    lab, _ = nd.label(~dark)
    keep = np.isin(lab, [lab[y, x] for x, y in seeds if lab[y, x]])
    pad = np.pad(keep, 40, mode="edge")
    pad = nd.binary_fill_holes(nd.binary_closing(pad, iterations=9))
    pad = nd.gaussian_filter(pad.astype(float), 7) > .5        # 头发压在面包上留下的小缺口抹平
    far = nd.distance_transform_edt(~pad)[40:-40, 40:-40]
    ink = np.clip(far / 2, 0, 1)[..., None]                   # 往外描一圈 9 像素的边，和原画一样粗
    rgb = a[..., :3] * (1 - ink) + np.array([42, 26, 44]) * ink
    alpha = np.clip(10 - far, 0, 1) * 255
    out = Image.fromarray(np.dstack([rgb, alpha]).astype("uint8"))
    return out


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for name, (src, x, y, w) in WHO.items():
        im = find(src)
        n = im.width
        total += save(im.crop([round(v * n) for v in (x, y, x + w, y + w)]), name)
    cat, k = find("cat-bread"), 1254 / 940      # 下面的点是在 940 宽的图上量的
    for name, seeds in {"top": [(630, 110), (600, 210), (820, 310), (850, 200), (720, 227), (800, 150)], "low": [(280, 780), (320, 690), (470, 810), (250, 800), (400, 860), (277, 783)]}.items():
        total += save(lift(cat, [(round(x * k), round(y * k)) for x, y in seeds]), name)
    print(total // 1024, "KB")
