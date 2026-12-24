"""画窗外城市要用的贴图：四种楼宇立面（反照率 + 发光）和霓虹招牌。

用法: python room/city_textures.py          输出到 room/.build/city/
"""
import pathlib
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
FONTS = HERE / ".build" / "fonts"
OUT = HERE / ".build" / "city"
OUT.mkdir(parents=True, exist_ok=True)

WARM = [(255, 186, 104), (255, 206, 140), (255, 164, 82), (255, 222, 176)]
COOL = [(196, 226, 255), (170, 214, 255), (214, 238, 255)]
ODD = [(120, 255, 232), (255, 96, 128), (120, 170, 255), (190, 255, 150)]


def smooth_noise(h, w, cells, seed):
    """可平铺的平滑噪声，0..1。"""
    rng = np.random.default_rng(seed)
    g = rng.random((cells, max(2, round(cells * w / h))))
    g = np.pad(g, ((0, 2), (0, 2)), mode="wrap")
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w + 2 * w // (g.shape[1] - 2), h + 2 * h // (g.shape[0] - 2)), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32)[:h, :w] / 255


def grime(img, seed, strength=0.5):
    a = np.asarray(img, dtype=np.float32) / 255
    h, w = a.shape[:2]
    n = 0.55 * smooth_noise(h, w, 9, seed) + 0.45 * smooth_noise(h, w, 40, seed + 1)
    streak = np.asarray(Image.fromarray((np.random.default_rng(seed + 2).random((6, w)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), dtype=np.float32) / 255
    k = 1 - strength * (0.6 * n + 0.4 * streak)
    return Image.fromarray((np.clip(a * k[..., None], 0, 1) * 255).astype(np.uint8))


def lit_color(r):
    t = r.random()
    c = r.choice(WARM) if t < 0.66 else r.choice(COOL) if t < 0.95 else r.choice(ODD)
    k = r.uniform(0.12, 1.0) ** 2.0
    return tuple(int(v * k) for v in c)


def window(d_alb, d_emi, x, y, w, h, r, lit):
    d_alb.rectangle((x, y, x + w, y + h), fill=(12, 15, 20))
    if not lit:
        return
    c = lit_color(r)
    d_emi.rectangle((x, y, x + w, y + h), fill=c)
    for i in range(h):  # 顶灯照下来，越靠下越暗
        k = 1 - 0.55 * i / h
        d_emi.line((x, y + i, x + w, y + i), fill=tuple(int(v * k) for v in c))
    if r.random() < 0.5:  # 拉了一半的窗帘
        cw = int(w * r.uniform(0.2, 0.55))
        cx = x if r.random() < 0.5 else x + w - cw
        d_emi.rectangle((cx, y, cx + cw, y + h), fill=tuple(int(v * 0.42) for v in c))
    if r.random() < 0.6:  # 屋里的家具和人影
        fw, fh = int(w * r.uniform(0.12, 0.4)), int(h * r.uniform(0.25, 0.6))
        fx = x + int((w - fw) * r.random())
        d_emi.rectangle((fx, y + h - fh, fx + fw, y + h), fill=(4, 4, 6))


def hive():
    """密集住宅：小窗、空调外机、阳台、晾衣杆。32 m x 60 m。"""
    r = random.Random(11)
    W, H, U, F = 1024, 1920, 128, 96
    alb, emi = Image.new("RGB", (W, H), (74, 76, 78)), Image.new("RGB", (W, H))
    a, e = ImageDraw.Draw(alb), ImageDraw.Draw(emi)
    for fy in range(H // F):
        y = fy * F
        a.rectangle((0, y + F - 9, W, y + F), fill=(104, 104, 102))
        for ux in range(W // U):
            x = ux * U
            a.rectangle((x, y, x + 5, y + F), fill=(54, 56, 60))
            lit = r.random() < 0.33
            ww = r.choice((58, 66, 74))
            window(a, e, x + 14, y + 20, ww, 50, r, lit)
            a.rectangle((x + 14 + ww // 2 - 1, y + 20, x + 14 + ww // 2 + 1, y + 70), fill=(88, 90, 92))
            e.rectangle((x + 14 + ww // 2 - 1, y + 20, x + 14 + ww // 2 + 1, y + 70), fill=(0, 0, 0))
            ax = x + 20 + ww + 4
            if r.random() < 0.8:
                a.rectangle((ax, y + 48, ax + 26, y + 68), fill=(148, 148, 142))
                a.ellipse((ax + 5, y + 50, ax + 21, y + 66), fill=(40, 42, 46))
                a.line((ax + 13, y + 68, ax + 13, y + F), fill=(40, 40, 40), width=2)
            else:
                window(a, e, ax, y + 30, 18, 26, r, r.random() < 0.4)
            if r.random() < 0.55:
                a.rectangle((x + 8, y + 72, x + 18 + ww, y + 88), fill=(62, 66, 70))
                for k in range(x + 10, x + 18 + ww, 6):
                    a.line((k, y + 72, k, y + 87), fill=(112, 114, 116))
                for k in range(r.randint(0, 4)):
                    cx = x + 14 + k * 15
                    a.rectangle((cx, y + 60, cx + 10, y + 78), fill=r.choice([(150, 60, 62), (70, 120, 140), (170, 164, 150), (60, 70, 110)]))
    for px in (4, 380, 772):
        a.rectangle((px, 0, px + 7, H), fill=(92, 78, 66))
    return grime(alb, 3, 0.75), emi


def office():
    """写字楼：连续横窗，整段整段地亮。32 m x 63 m。"""
    r = random.Random(23)
    W, H, F, B = 1024, 2016, 112, 32
    alb, emi = Image.new("RGB", (W, H), (46, 52, 60)), Image.new("RGB", (W, H))
    a, e = ImageDraw.Draw(alb), ImageDraw.Draw(emi)
    for fy in range(H // F):
        y = fy * F
        a.rectangle((0, y + 26, W, y + F - 14), fill=(14, 19, 26))
        a.rectangle((0, y, W, y + 6), fill=(74, 80, 88))
        i, n = 0, W // B
        while i < n:
            run = r.randint(2, 9)
            if r.random() < 0.40:
                c = r.choice(COOL + COOL + WARM[:2] + [(150, 235, 240)])
                k = r.uniform(0.18, 0.75)
                for j in range(i, min(n, i + run)):
                    x = j * B
                    for t in range(F - 40):
                        f = k * (1 - 0.6 * t / (F - 40))
                        e.line((x + 2, y + 26 + t, x + B - 3, y + 26 + t), fill=tuple(int(v * f) for v in c))
                    e.rectangle((x + 8, y + 29, x + B - 10, y + 32), fill=tuple(min(255, int(v * k * 1.6)) for v in c))
                    if r.random() < 0.55:
                        fh = r.randint(8, 34)
                        e.rectangle((x + r.randint(2, 10), y + F - 14 - fh, x + r.randint(16, 28), y + F - 15), fill=(3, 5, 8))
            i += run
        for x in range(0, W, B):
            a.rectangle((x - 1, y + 26, x + 2, y + F - 14), fill=(66, 74, 84))
    return grime(alb, 7, 0.45), emi


def mega():
    """巨构：大块面板、零星小窗、竖向灯带。32 m x 60 m。"""
    r = random.Random(37)
    W, H = 1024, 1920
    alb, emi = Image.new("RGB", (W, H), (40, 43, 50)), Image.new("RGB", (W, H))
    a, e = ImageDraw.Draw(alb), ImageDraw.Draw(emi)
    for y in range(0, H, 160):
        x = 0
        while x < W:
            w = r.choice((128, 192, 256))
            k = r.randint(-9, 9)
            a.rectangle((x + 3, y + 3, x + w - 3, y + 157), fill=(42 + k, 46 + k, 54 + k))
            if r.random() < 0.3:
                for t in range(6):
                    a.rectangle((x + 20, y + 30 + t * 16, x + w - 20, y + 36 + t * 16), fill=(18, 20, 24))
            x += w
    for y in range(20, H, 40):
        for x in range(12, W, 24):
            if r.random() < 0.085:
                c = lit_color(r)
                e.rectangle((x, y, x + 10, y + 6), fill=tuple(min(255, int(v * 1.2)) for v in c))
    f = ImageFont.truetype(str(FONTS / "Michroma.ttf"), 150)
    a.text((590, 640), "K07", font=f, fill=(96, 100, 108))
    for x, c in ((256, (60, 220, 235)), (768, (255, 52, 50))):
        e.rectangle((x - 3, 0, x + 3, H), fill=c)
    return grime(alb, 13, 0.5), emi


def fins():
    """玻璃塔：竖向肋条，整列亮灯。32 m x 60 m。"""
    r = random.Random(41)
    W, H, B, F = 1024, 1920, 32, 120
    alb, emi = Image.new("RGB", (W, H), (20, 27, 36)), Image.new("RGB", (W, H))
    a, e = ImageDraw.Draw(alb), ImageDraw.Draw(emi)
    col = [r.uniform(0, 1) ** 2.2 for _ in range(W // B)]
    for i, base in enumerate(col):
        for fy in range(H // F):
            k = base * r.uniform(0.2, 1) * (r.random() < 0.72)
            if k > 0.06:
                c = r.choice([(120, 220, 235), (170, 214, 255), (255, 214, 160)])
                for t in range(F - 14):
                    f = k * (0.9 - 0.5 * t / F)
                    e.line((i * B + 5, fy * F + 8 + t, i * B + B - 6, fy * F + 8 + t), fill=tuple(int(v * f) for v in c))
        a.rectangle((i * B - 2, 0, i * B + 3, H), fill=(82, 92, 104))
    for fy in range(H // F):
        a.rectangle((0, fy * F, W, fy * F + 5), fill=(44, 52, 62))
    return grime(alb, 19, 0.3), emi


for name, make in (("hive", hive), ("office", office), ("mega", mega), ("fins", fins)):
    alb, emi = make()
    alb.save(OUT / f"{name}_albedo.png")
    emi.filter(ImageFilter.GaussianBlur(0.7)).save(OUT / f"{name}_emit.png")

# ---- 招牌
RED, CYAN, AMBER, PINK, WHITE, GREEN = (255, 40, 34), (40, 232, 240), (255, 168, 48), (255, 60, 132), (235, 244, 255), (90, 255, 150)
F = {k: str(FONTS / f"{k}.ttf") for k in ("HuangYou", "KuaiLe", "MaShan", "XiaoWei", "Michroma")}
F["Bold"] = "C:/Windows/Fonts/HarmonyOS_Sans_SC_Bold.ttf"
if not pathlib.Path(F["Bold"]).exists():
    F["Bold"] = F["HuangYou"]

SIGNS = {
    # 名称: (文字, 字体, 颜色, 竖排, 样式)
    "chunshu": ("春树", "MaShan", PINK, True, "plain"),
    "fengqi": ("风起", "HuangYou", RED, True, "box"),
    "yunyong": ("云涌", "HuangYou", CYAN, True, "box"),
    "tvfix": ("修电视", "KuaiLe", AMBER, True, "box"),
    "noodle": ("面", "MaShan", RED, True, "round"),
    "pharmacy": ("药", "Bold", GREEN, True, "round"),
    "pawn": ("当", "XiaoWei", AMBER, True, "round"),
    "hotel": ("夜宿", "XiaoWei", PINK, True, "frame"),
    "arcade": ("游戏厅", "HuangYou", CYAN, True, "frame"),
    "puzzle": ("拼图", "HuangYou", WHITE, True, "invert"),
    "open24": ("24H", "Michroma", CYAN, False, "frame"),
    "harukili": ("HARUKILI", "Michroma", WHITE, False, "plain"),
    "bar": ("酒", "MaShan", AMBER, True, "plain"),
    "net": ("网络维修", "Bold", CYAN, True, "box"),
}


def sign(text, font, color, vertical, style):
    size, pad = 220, 46
    f = ImageFont.truetype(F[font], size)
    boxes = [f.getbbox(c) for c in text]
    if vertical:
        w, h = size + 2 * pad, int(size * 1.08) * len(text) + 2 * pad
    else:
        b = f.getbbox(text)
        w, h = b[2] - b[0] + 2 * pad, size + 2 * pad - 40
    im = Image.new("RGB", (w, h), (5, 5, 7))
    d = ImageDraw.Draw(im)
    dim = tuple(int(v * 0.12) for v in color)
    ink = color
    if style == "box":
        d.rectangle((0, 0, w, h), fill=dim)
        d.rectangle((10, 10, w - 11, h - 11), outline=color, width=9)
    elif style == "frame":
        d.rectangle((12, 12, w - 13, h - 13), outline=color, width=7)
        d.rectangle((28, 28, w - 29, h - 29), outline=tuple(int(v * 0.55) for v in color), width=5)
    elif style == "round":
        d.ellipse((8, (h - w) // 2 + 8, w - 9, (h + w) // 2 - 9), fill=dim, outline=color, width=11)
    elif style == "invert":
        d.rectangle((0, 0, w, h), fill=color)
        ink = (8, 8, 12)
    if vertical:
        for i, c in enumerate(text):
            b = boxes[i]
            cy = pad + int(size * 1.08) * i + size * 0.54
            d.text((w / 2 - (b[0] + b[2]) / 2, cy - (b[1] + b[3]) / 2), c, font=f, fill=ink)
    else:
        b = f.getbbox(text)
        d.text((pad - b[0], h / 2 - (b[1] + b[3]) / 2), text, font=f, fill=ink)
    return im


for name, spec in SIGNS.items():
    sign(*spec).save(OUT / f"sign_{name}.png")

sheet = Image.new("RGB", (2100, 1000), (40, 40, 40))
x = 0
for name in ("hive", "office", "mega", "fins"):
    a = Image.open(OUT / f"{name}_albedo.png").resize((260, 490))
    e = Image.open(OUT / f"{name}_emit.png").resize((260, 490))
    sheet.paste(a, (x, 0)); sheet.paste(e, (x, 500)); x += 264
y = 0
for name in SIGNS:
    s = Image.open(OUT / f"sign_{name}.png")
    k = 300 / max(s.size)
    s = s.resize((int(s.width * k), int(s.height * k)))
    if x + s.width > 2100:
        x, y = 1056, y + 320
    sheet.paste(s, (x, y)); x += s.width + 10
sheet.save(OUT / "_sheet.jpg", quality=88)
print("ok", len(SIGNS), "signs")
