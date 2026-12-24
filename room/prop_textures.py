"""房间里小物件的贴图：贴纸、卡带标签、面碗、机架铭牌。

用法: python room/prop_textures.py          输出到 room/.build/props/
"""
import math
import pathlib
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
FONTS = HERE / ".build" / "fonts"
OUT = HERE / ".build" / "props"
OUT.mkdir(parents=True, exist_ok=True)
COVERS = HERE.parent / "public" / "works" / "puzzle" / "covers"

RED, INK, PAPER, TEAL, AMBER = (214, 44, 32), (18, 20, 24), (232, 226, 210), (28, 150, 158), (238, 168, 40)


def font(name, size):
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), size)


def text(d, xy, s, f, fill, anchor="mm"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)


def worn(im, seed, amount=0.5):
    """边角磨损：在透明通道上啃掉一点。"""
    r = random.Random(seed)
    w, h = im.size
    m = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(m)
    for _ in range(int(60 * amount)):
        side = r.randrange(4)
        x, y = (r.randrange(w), 0 if side == 0 else h) if side < 2 else (0 if side == 2 else w, r.randrange(h))
        s = r.uniform(0.004, 0.022) * max(w, h)
        d.ellipse((x - s, y - s, x + s, y + s), fill=0)
    for _ in range(int(26 * amount)):
        x, y = r.randrange(w), r.randrange(h)
        a, l = r.uniform(0, math.tau), r.uniform(0.02, 0.10) * w
        d.line((x, y, x + math.cos(a) * l, y + math.sin(a) * l), fill=90, width=2)
    im.putalpha(ImageChops.multiply(im.getchannel("A"), m.filter(ImageFilter.GaussianBlur(0.8))))
    return im


def piece_path(cx, cy, s, n=26):
    """一块拼图的轮廓：上、右有凸榫，左、下有凹口。"""
    pts = []
    def side(ax, ay, bx, by, knob):
        ux, uy = (bx - ax), (by - ay)
        nx, ny = uy, -ux
        prof = [(0, 0), (0.34, 0), (0.40, 0.03), (0.38, 0.10), (0.33, 0.17), (0.36, 0.25), (0.44, 0.29), (0.5, 0.30), (0.56, 0.29), (0.64, 0.25), (0.67, 0.17), (0.62, 0.10), (0.60, 0.03), (0.66, 0), (1, 0)]
        for t, k in prof[:-1]:
            pts.append((ax + ux * t + nx * k * knob, ay + uy * t + ny * k * knob))
    a = s / 2
    side(cx - a, cy - a, cx + a, cy - a, 1)
    side(cx + a, cy - a, cx + a, cy + a, 1)
    side(cx + a, cy + a, cx - a, cy + a, -1)
    side(cx - a, cy + a, cx - a, cy - a, -1)
    return pts


# 圆贴纸
S = 640
im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.ellipse((8, 8, S - 8, S - 8), fill=(*PAPER, 255))
d.ellipse((30, 30, S - 30, S - 30), fill=(*RED, 255))
text(d, (S / 2, S / 2 - 26), "春树", font("MaShan", 250), PAPER)
text(d, (S / 2, S - 142), "ELECTRIC", font("Michroma", 44), PAPER)
worn(im, 1, 0.8).save(OUT / "sticker_round.png")

# 高压警示
im = Image.new("RGBA", (760, 330), (*AMBER, 255))
d = ImageDraw.Draw(im)
for x in range(-60, 800, 72):
    d.polygon([(x, 0), (x + 36, 0), (x + 6, 40), (x - 30, 40)], fill=INK)
    d.polygon([(x, 290), (x + 36, 290), (x + 6, 330), (x - 30, 330)], fill=INK)
d.polygon([(110, 84), (186, 240), (34, 240)], fill=INK)
d.polygon([(118, 118), (92, 182), (112, 182), (98, 226), (132, 166), (112, 166), (126, 118)], fill=AMBER)
text(d, (470, 130), "内有高压", font("HuangYou", 108), INK)
text(d, (470, 222), "请勿拆开", font("HuangYou", 66), INK)
worn(im, 2, 0.7).save(OUT / "sticker_warn.png")

# 型号标签
im = Image.new("RGBA", (720, 300), (206, 206, 200, 255))
d = ImageDraw.Draw(im)
text(d, (28, 56), "MODEL  HK-0321", font("Michroma", 40), INK, "lm")
text(d, (28, 112), "AC 100-240V  50/60Hz", font("Michroma", 24), INK, "lm")
r, x = random.Random(321), 28
while x < 690:
    w = r.choice((3, 3, 5, 8))
    d.rectangle((x, 156, x + w, 268), fill=INK)
    x += w + r.choice((4, 5, 9))
worn(im, 3, 0.4).save(OUT / "sticker_model.png")

# 拼图块贴纸
im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.polygon(piece_path(S * 0.44, S * 0.56, S * 0.56), fill=(*TEAL, 255), outline=(*PAPER, 255), width=16)
worn(im, 4, 0.3).save(OUT / "sticker_piece.png")

# 云纹贴纸
im = Image.new("RGBA", (900, 330), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle((6, 6, 894, 324), 40, fill=(*INK, 255), outline=(*PAPER, 255), width=8)
text(d, (450, 160), "风起云涌", font("MaShan", 190), PAPER)
worn(im, 5, 0.6).save(OUT / "sticker_cloud.png")


# ---- 面碗外壁，可左右平铺
W, H = 1600, 420
im = Image.new("RGB", (W, H), (236, 232, 222))
d = ImageDraw.Draw(im)
d.rectangle((0, 0, W, 74), fill=RED)
d.rectangle((0, H - 60, W, H), fill=RED)
for x in range(0, W, 80):  # 回纹
    for a, b, c, e in ((8, 14, 66, 22), (58, 14, 66, 58), (22, 50, 66, 58), (22, 30, 30, 58), (22, 30, 50, 38), (8, 14, 16, 58)):
        d.rectangle((x + a, b, x + c, e), fill=(245, 214, 120))
for i, x in enumerate(range(130, W, 400)):
    d.ellipse((x - 104, 118, x + 104, 326), fill=RED)
    text(d, (x, 220), "面", font("MaShan", 176), (246, 236, 214))
    text(d, (x + 200, 222), "风起", font("HuangYou", 92), INK)
im.save(OUT / "ramen.png")

# ---- 机架模块铭牌
for i, (a, b) in enumerate((("RAIN", "雨"), ("TUNER", "调谐"), ("RELAY", "中继"), ("CLOCK", "时钟"), ("CACHE", "缓存"))):
    im = Image.new("RGB", (420, 90), (22, 24, 28))
    d = ImageDraw.Draw(im)
    text(d, (14, 46), a, font("Michroma", 40), (196, 202, 206), "lm")
    text(d, (406, 46), b, font("HuangYou", 50), (238, 168, 40), "rm")
    im.save(OUT / f"rack_{i}.png")

# ---- 圆地毯：深紫底，一圈四角星，中间一只爪印
S = 1400
im = Image.new("RGB", (S, S), (38, 30, 66))
d = ImageDraw.Draw(im)
c = S / 2


def star4(d, x, y, r, fill, k=0.26, turn=0.0):
    """四角星：四条边往里弯。"""
    pts = []
    for i in range(4):
        a, b = math.tau * i / 4 + turn, math.tau * (i + 1) / 4 + turn
        for t in (j / 12 for j in range(12)):
            p0, p1 = (math.cos(a), math.sin(a)), (math.cos(b), math.sin(b))
            m = ((p0[0] + p1[0]) * k / 2, (p0[1] + p1[1]) * k / 2)
            u = 1 - t
            pts.append((x + r * (u * u * p0[0] + 2 * u * t * m[0] + t * t * p1[0]), y + r * (u * u * p0[1] + 2 * u * t * m[1] + t * t * p1[1])))
    d.polygon(pts, fill=fill)


def paw(d, x, y, r, fill):
    d.rounded_rectangle((x - r * 0.52, y - r * 0.02, x + r * 0.52, y + r * 0.66), r * 0.30, fill=fill)
    d.ellipse((x - r * 0.40, y - r * 0.22, x + r * 0.40, y + r * 0.50), fill=fill)
    for dx, dy in ((-0.62, -0.18), (-0.24, -0.58), (0.24, -0.58), (0.62, -0.18)):
        d.ellipse((x + dx * r - r * 0.17, y + dy * r - r * 0.23, x + dx * r + r * 0.17, y + dy * r + r * 0.23), fill=fill)


for r, col, w in ((0.485, (150, 132, 232), 14), (0.455, (92, 74, 172), 40), (0.300, (150, 132, 232), 8)):
    d.ellipse((c - S * r, c - S * r, c + S * r, c + S * r), outline=col, width=w)
for i in range(12):
    a = math.tau * i / 12
    star4(d, c + S * 0.375 * math.cos(a), c + S * 0.375 * math.sin(a), S * (0.052 if i % 2 else 0.034), (232, 190, 110) if i % 2 else (196, 182, 246), turn=a)
paw(d, c, c, S * 0.17, (196, 182, 246))
im.save(OUT / "rug.png")

# ---- 键帽图案：爪印、四角星
for name in ("paw", "star"):
    im = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if name == "paw":
        paw(d, 128, 128, 104, (90, 69, 200, 255))
    else:
        star4(d, 128, 128, 112, (255, 214, 130, 255))
    im.save(OUT / f"key_{name}.png")

# ---- 桌垫：青海波，越靠边越淡
W, H = 2400, 940
im = Image.new("RGB", (W, H), (24, 20, 42))
d = ImageDraw.Draw(im)
R = 92
for row in range(-1, H // (R // 2) + 3):
    for col in range(-1, W // (2 * R) + 2):
        x, y = col * 2 * R + (R if row % 2 else 0), row * R // 2
        for k, c in ((1.0, (74, 60, 140)), (0.94, (24, 20, 42)), (0.74, (58, 47, 110)), (0.68, (24, 20, 42)), (0.48, (58, 47, 110)), (0.42, (24, 20, 42))):
            r = R * k
            d.ellipse((x - r, y - r, x + r, y + r), fill=c)
g = Image.linear_gradient("L").rotate(90, expand=True).resize((W, H))
mask = ImageChops.lighter(g.point(lambda v: max(0, 150 - v) * 255 // 150), ImageChops.invert(g).point(lambda v: max(0, 110 - v) * 255 // 110))
im = Image.composite(im, Image.new("RGB", (W, H), (24, 20, 42)), mask)
d = ImageDraw.Draw(im)
d.rounded_rectangle((9, 9, W - 10, H - 10), 46, outline=(124, 104, 214), width=9)
text(d, (W - 74, H - 74), "Harukili", font("Michroma", 56), (150, 132, 232), "rs")
im.save(OUT / "deskmat.png")

sheet = Image.new("RGB", (1900, 900), (70, 74, 80))
x = y = hmax = 0
for p in sorted(OUT.glob("*.png")):
    s = Image.open(p).convert("RGBA")
    k = min(420 / s.width, 200 / s.height)
    s = s.resize((int(s.width * k), int(s.height * k)))
    if x + s.width > 1900:
        x, y = 0, y + 215
    sheet.paste(s, (x, y), s)
    x += s.width + 14
sheet.save(OUT / "_sheet.jpg", quality=90)
print("ok")
