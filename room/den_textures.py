"""暗室（den.py）用的贴图：墙上地上那些拍立得、刻满墙的正字、门上的抓痕。

用法: python room/den_textures.py 偷拍照片的文件夹          输出到 room/.build/den/
文件夹里是 snapsA.png、snapsB.png：每张三列两行，格子之间是白缝。切出来的十二张网页也要用（public/blackout/snap/）
"""
import math
import pathlib
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / ".build" / "den"
PUB = HERE.parent / "public" / "blackout" / "snap"


def spans(on, least):
    """一串真假里，连着为真、至少 least 长的几段。"""
    out, a = [], None
    for i, v in enumerate([*on, False]):
        if v and a is None:
            a = i
        if not v and a is not None:
            if i - a >= least:
                out.append((a, i))
            a = None
    return out


def cells(path):
    """按白缝切成六格，边上再让掉几个像素。"""
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(int)
    ink = (a < 236).any(-1)
    out = []
    for y0, y1 in spans(ink.mean(1) > 0.35, 200):
        for x0, x1 in spans(ink[y0:y1].mean(0) > 0.35, 200):
            out.append(im.crop((x0 + 6, y0 + 6, x1 - 6, y1 - 6)))
    assert len(out) == 6, (path, len(out))
    return out


def polaroid(im, seed, turn=0):
    """白边的拍立得，底边留得宽一点，写着看不清的一行字。"""
    r = random.Random(seed)
    w = 360
    s = min(im.size)
    x, y = (im.width - s) * r.random(), (im.height - s) * r.random()
    im = im.crop((round(x), round(y), round(x + s), round(y + s))).resize((w, w), Image.LANCZOS)
    im = ImageEnhance.Brightness(im).enhance(r.uniform(1.0, 1.35))
    p = Image.new("RGB", (w + 44, w + 96), (236, 231, 224))
    p.paste(im, (22, 22))
    d = ImageDraw.Draw(p)
    px, py = 60 + r.random() * 30, w + 60
    pts = [(px + i * 5, py + 7 * math.sin(i * 1.7 + r.random()) * r.uniform(0.4, 1)) for i in range(r.randrange(22, 44))]
    d.line(pts, fill=(70, 50, 90), width=3)
    return p


def tally(w, h, seed, cols, rows, done):
    """一墙的正字，一天一画，白粉笔写的。done 是一共几画。"""
    r = random.Random(seed)
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    cw, ch = w / cols, h / rows
    n = 0
    for j in range(rows):
        for i in range(cols):
            s = min(cw, ch) * 0.70
            x, y = cw * (i + 0.5) - s / 2 + r.uniform(-3, 3), ch * (j + 0.5) - s / 2 + r.uniform(-3, 3)
            for a, b, c, e in ((0, 0.04, 1, 0.02), (0.52, 0.04, 0.52, 0.96), (0.52, 0.48, 0.92, 0.46), (0.18, 0.46, 0.18, 0.96), (-0.04, 0.97, 1.05, 0.95)):
                if n >= done:
                    break
                n += 1
                k = r.uniform(150, 235)
                for _ in range(3):
                    q = lambda: r.uniform(-1.6, 1.6)  # noqa: E731
                    d.line((x + a * s + q(), y + b * s + q(), x + c * s + q(), y + e * s + q()), fill=round(k * r.uniform(0.6, 1)), width=max(2, round(s * 0.055)))
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(0.9))).astype(np.float32)
    a *= np.random.default_rng(seed).uniform(0.55, 1.0, a.shape)    # 粉笔的颗粒
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = (232, 226, 238)
    out[..., 3] = a.clip(0, 255)
    return Image.fromarray(out)


def scratches(w, h, seed, groups):
    """抓痕：四道一组，中间深两头尖。"""
    r = random.Random(seed)
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for _ in range(groups):
        x, y, a, L = r.uniform(0.15, 0.85) * w, r.uniform(0.1, 0.6) * h, r.uniform(1.2, 1.9), r.uniform(0.25, 0.5) * h
        for k in range(4):
            ox, oy, m = x + k * w * 0.045, y + abs(k - 1.5) * h * 0.02, r.uniform(0.75, 1.1)
            for t in range(60):
                u = t / 59
                p, q = ox + math.cos(a) * L * m * u + 5 * math.sin(u * 3 + k), oy + math.sin(a) * L * m * u
                e = 0.4 + 3.6 * math.sin(math.pi * u) ** 0.7
                d.ellipse((p - e, q - e, p + e, q + e), fill=230)
    out = np.zeros((h, w, 4), np.uint8)
    out[..., :3] = (196, 184, 202)
    out[..., 3] = np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)))
    return Image.fromarray(out)


if __name__ == "__main__":
    src = pathlib.Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    PUB.mkdir(parents=True, exist_ok=True)
    snaps = cells(src / "snapsA.png") + cells(src / "snapsB.png")
    for i, im in enumerate(snaps):
        im.save(OUT / f"snap{i:02}.png")
        s = min(im.size)
        im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2)).resize((460, 460), Image.LANCZOS).save(PUB / f"{i:02}.webp", quality=80, method=6)
    r = random.Random(5)
    for k in range(40):
        im = snaps[k % 12]
        if k >= 12:   # 同一卷里的另一张：换个裁法，翻一面，冲得深浅不一样
            s = min(im.size) * r.uniform(0.62, 0.86)
            x, y = r.uniform(0, im.width - s), r.uniform(0, im.height - s)
            im = im.crop((round(x), round(y), round(x + s), round(y + s)))
            if r.random() < 0.5:
                im = im.transpose(Image.FLIP_LEFT_RIGHT)
            im = ImageEnhance.Color(im).enhance(r.uniform(0.35, 1.1))
        polaroid(im, k).save(OUT / f"pola{k:02}.png")
    tally(1500, 900, 3, 10, 6, 289).save(OUT / "tally0.png")
    tally(760, 1300, 4, 5, 9, 214).save(OUT / "tally1.png")
    tally(760, 1300, 6, 5, 9, 203).save(OUT / "tally2.png")
    scratches(760, 1200, 9, 5).save(OUT / "scratch.png")
    print("照片", len(snaps), "拍立得 40", "网页用", sum(f.stat().st_size for f in PUB.glob("*.webp")) // 1024, "KB")
