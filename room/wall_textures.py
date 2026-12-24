"""背后和左边两面墙用的贴图：书脊图集、门禁屏、出口灯牌、机柜小屏、平板画面、被面、门垫。

用法: python room/wall_textures.py          输出到 room/.build/props/
书脊图集每格的左上角一小块是纯底色，封面和封底都取那里，书脊和封面颜色就对得上。
"""
import json
import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
FONTS, OUT = HERE / ".build" / "fonts", HERE / ".build" / "props"
OUT.mkdir(parents=True, exist_ok=True)

INK, CREAM = (34, 28, 46), (238, 230, 214)


def font(name, size):
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), size)


def star4(d, x, y, r, fill, k=0.26):
    pts = []
    for i in range(4):
        a, b = math.tau * i / 4, math.tau * (i + 1) / 4
        for j in range(10):
            t = j / 10
            u = 1 - t
            mx, my = (math.cos(a) + math.cos(b)) * k / 2, (math.sin(a) + math.sin(b)) * k / 2
            pts.append((x + r * (u * u * math.cos(a) + 2 * u * t * mx + t * t * math.cos(b)), y + r * (u * u * math.sin(a) + 2 * u * t * my + t * t * math.sin(b))))
    d.polygon(pts, fill=fill)


def paw(d, x, y, r, fill):
    d.ellipse((x - r * 0.50, y - r * 0.12, x + r * 0.50, y + r * 0.62), fill=fill)
    for dx, dy in ((-0.62, -0.16), (-0.23, -0.54), (0.23, -0.54), (0.62, -0.16)):
        d.ellipse((x + dx * r - r * 0.17, y + dy * r - r * 0.23, x + dx * r + r * 0.17, y + dy * r + r * 0.23), fill=fill)


def upright(im, s, f, cx, top, fill, gap=1.04, limit=None):
    """竖排文字，返回最下沿。"""
    d = ImageDraw.Draw(im)
    size = f.size
    if limit and len(s) * size * gap > limit:
        f = f.font_variant(size=int(limit / len(s) / gap))
        size = f.size
    y = top
    for ch in s:
        b = f.getbbox(ch)
        d.text((cx - (b[0] + b[2]) / 2, y + size * 0.5 - (b[1] + b[3]) / 2), ch, font=f, fill=fill)
        y += size * gap
    return y


def lum(c):
    return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]


# ------------------------------------------------------------------ 书脊图集
W, H = 1920, 3600
CH = 720
atlas = Image.new("RGB", (W, H), INK)
cells = {"thin": [], "thick": [], "series": []}
rnd = random.Random(20)


def put(im, x, y, kind, series=None):
    base = im.getpixel((2, 2))
    ImageDraw.Draw(im).rectangle((0, 0, 7, 7), fill=base)
    atlas.paste(im, (x, y))
    rec = [x / W, 1 - (y + CH) / H, im.width / W, CH / H]
    (cells["series"][series] if series is not None else cells[kind]).append(rec)


# 四套漫画：同一套的书脊连起来是一整幅图
def series(no, title, face, bg, ink, accent, art):
    w, n = 80, 12
    strip = Image.new("RGB", (w * n, CH), bg)
    art(ImageDraw.Draw(strip), w * n)
    cells["series"].append([])
    for i in range(n):
        im = strip.crop((i * w, 0, (i + 1) * w, CH))
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, w, 60), fill=bg)
        upright(im, title, font(face, 50), w / 2, 74, ink, limit=290)
        d.ellipse((10, CH - 92, w - 10, CH - 32), fill=accent)
        f = font("Smiley", 44 if i < 9 else 38)
        d.text((w / 2, CH - 62), str(i + 1), font=f, fill=ink if lum(accent) > 170 else bg if lum(bg) > 150 else CREAM, anchor="mm")
        d.line((0, 0, 0, CH), fill=tuple(int(c * 0.8) for c in bg), width=2)
        put(im, (no % 2) * w * n + i * w, (no // 2) * CH, "series", no)


def art_cloud(d, w):
    for k, col in ((0, (150, 136, 236)), (1, (122, 104, 220)), (2, (246, 178, 214))):
        for i in range(26):
            x, r = rnd.uniform(0, w), rnd.uniform(24, 70)
            d.ellipse((x - r, 470 + k * 52 - r * 0.6, x + r, 470 + k * 52 + r * 0.6), fill=col)
        d.rectangle((0, 470 + k * 52, w, CH), fill=col)
    for i in range(14):
        star4(d, rnd.uniform(0, w), rnd.uniform(380, 450), rnd.uniform(6, 16), (255, 214, 120))


def art_rain(d, w):
    x = 0
    while x < w:
        bw, bh = rnd.uniform(18, 60), rnd.uniform(70, 260)
        d.rectangle((x, CH - bh - 90, x + bw, CH), fill=(16, 22, 46))
        for _ in range(int(bh / 9)):
            wx, wy = x + rnd.uniform(3, max(4, bw - 6)), CH - rnd.uniform(30, bh + 80)
            d.rectangle((wx, wy, wx + 4, wy + 6), fill=rnd.choice(((255, 196, 110), (120, 220, 235), (255, 120, 150))))
        x += bw + 2
    for _ in range(170):
        x, y = rnd.uniform(0, w), rnd.uniform(360, CH)
        d.line((x, y, x - 5, y + 26), fill=(84, 120, 176), width=2)


def art_cat(d, w):
    d.rectangle((0, 520, w, CH), fill=(120, 88, 190))
    for i in range(9):
        paw(d, 60 + i * w / 9, 470 + 26 * math.sin(i * 1.9), 34, (255, 240, 246))
    for i in range(7):  # 猫耳起伏的轮廓
        x = 40 + i * w / 7
        d.polygon([(x - 44, 530), (x - 34, 470), (x - 6, 512), (x + 22, 512), (x + 50, 470), (x + 60, 530)], fill=(120, 88, 190))


def art_tree(d, w):
    d.line((0, 640, w, 560), fill=(108, 78, 62), width=16)
    for i in range(10):
        x = 40 + i * w / 10
        y = 640 - 80 * x / w
        d.line((x, y, x + 34, y - 96), fill=(108, 78, 62), width=7)
        for _ in range(16):
            a, r = rnd.uniform(0, math.tau), rnd.uniform(0, 52)
            px, py, s = x + 36 + r * math.cos(a), y - 100 + r * 0.7 * math.sin(a), rnd.uniform(7, 13)
            d.ellipse((px - s, py - s, px + s, py + s), fill=rnd.choice(((250, 188, 208), (244, 150, 182), (255, 222, 230))))


series(0, "云涌", "HuangYou", (226, 222, 248), (58, 40, 130), (108, 84, 214), art_cloud)
series(1, "雨夜列车", "HuangYou", (28, 38, 78), (236, 240, 250), (236, 92, 92), art_rain)
series(2, "猫与星", "KuaiLe", (246, 196, 218), (92, 52, 120), (255, 246, 250), art_cat)
series(3, "春树", "MaShan", (240, 233, 214), (62, 84, 58), (214, 96, 110), art_tree)

PALETTE = [(38, 32, 58), (74, 58, 140), (118, 96, 204), (176, 160, 240), (232, 226, 246), (240, 180, 206), (206, 92, 122), (122, 34, 58), (232, 168, 86), (196, 112, 60),
           (238, 228, 206), (52, 70, 112), (30, 92, 108), (112, 168, 168), (44, 78, 62), (142, 158, 110), (22, 22, 28), (150, 146, 160), (88, 60, 48), (214, 206, 192)]
TITLES = ["城市", "海边的灯", "夜航", "慢慢走", "雨的形状", "风起", "窗", "旧地图", "长夜", "星图", "植物志", "山与海", "晚安", "拼图入门", "面馆", "第七层", "雾", "像素", "云的名字",
          "有光", "远方", "冬日", "海底", "回声", "十二月", "一条线", "边界", "候鸟", "灯塔", "四季", "小行星", "夏天", "屋顶", "钟表", "礼物", "桥", "机械", "月面", "雪", "归途", "第3卷", "第8卷",
          "风物", "速写", "色彩", "折纸", "茶", "信", "庭院", "光与影", "字体", "午后", "潮汐", "地铁", "便当", "温室", "滑翔"]
rnd.shuffle(TITLES)
FACES = ["HuangYou", "XiaoWei", "MaShan", "KuaiLe", "Smiley", "XiaoWei", "Smiley"]


def single(w, title):
    bg = rnd.choice(PALETTE)
    pool = [c for c in PALETTE + [CREAM, INK] if abs(lum(c) - lum(bg)) > 85]
    ink = rnd.choice(pool)
    mark = rnd.choice(pool)
    im = Image.new("RGB", (w, CH), bg)
    d = ImageDraw.Draw(im)
    style = rnd.randrange(6)
    top, f = 86, font(rnd.choice(FACES), int(w * rnd.uniform(0.56, 0.72)))
    if style == 0:  # 上下两道线
        for y in (48, 60, CH - 62, CH - 50):
            d.rectangle((0, y, w, y + 3), fill=ink)
    elif style == 1:  # 色块标签
        d.rectangle((0, 70, w, 70 + 330), fill=mark)
        ink = bg
    elif style == 2:  # 下半截另一种颜色
        d.rectangle((0, 470, w, CH), fill=mark)
    elif style == 3:  # 底部小图形
        star4(d, w / 2, CH - 84, w * 0.30, mark)
    elif style == 4:  # 斜条
        for k in range(-2, 9):
            d.polygon([(0, 480 + k * 34), (w, 440 + k * 34), (w, 454 + k * 34), (0, 494 + k * 34)], fill=mark)
        d.rectangle((0, 0, w, 440), fill=bg)
    else:  # 圆点
        d.ellipse((w * 0.22, CH - 40 - w * 0.56, w * 0.78, CH - 40), fill=mark)
    end = upright(im, title, f, w / 2, top + (12 if style == 1 else 0), ink, limit=300)
    if style in (0, 2, 5) and rnd.random() < 0.7:  # 小字作者栏：看着像字就行
        c = ink if style != 2 else bg
        y = max(end + 40, 500 if style == 2 else 430)
        for _ in range(rnd.randint(2, 3)):
            d.rectangle((w * 0.40, y, w * 0.60, y + w * 0.18), fill=c)
            y += w * 0.28
    return im


it = iter(TITLES)
for i in range(24):
    put(single(80, next(it)), i * 80, 2 * CH, "thin")
for r in range(2):
    for i in range(16):
        put(single(120, next(it)), i * 120, (3 + r) * CH, "thick")
atlas.save(OUT / "spines.png")
json.dump(cells, open(OUT / "spines.json", "w"))


# ------------------------------------------------------------------ 门禁小屏
im = Image.new("RGB", (420, 700), (8, 14, 24))
d = ImageDraw.Draw(im)
d.text((210, 84), "21F", font=font("Michroma", 58), fill=(150, 226, 240), anchor="mm")
d.arc((140, 190, 280, 330), 180, 360, fill=(110, 240, 214), width=20)
d.line((150, 258, 150, 300), fill=(110, 240, 214), width=20)
d.line((270, 258, 270, 300), fill=(110, 240, 214), width=20)
d.rounded_rectangle((116, 292, 304, 430), 26, fill=(110, 240, 214))
paw(d, 210, 352, 40, (8, 14, 24))
d.text((210, 510), "已上锁", font=font("Smiley", 84), fill=(214, 246, 246), anchor="mm")
for i in range(3):
    d.ellipse((150 + i * 50, 600, 170 + i * 50, 620), fill=(60, 92, 116))
im.save(OUT / "lock.png")

# ---- 出口灯牌
im = Image.new("RGB", (900, 330), (10, 92, 74))
d = ImageDraw.Draw(im)
d.rounded_rectangle((16, 16, 884, 314), 30, outline=(196, 255, 232), width=9)
paw(d, 190, 158, 96, (214, 255, 240))
d.text((570, 162), "出口", font=font("Smiley", 210), fill=(224, 255, 244), anchor="mm")
im.save(OUT / "exit.png")

# ---- 机柜小屏：网络流量
im = Image.new("RGB", (1300, 230), (6, 10, 20))
d = ImageDraw.Draw(im)
r = random.Random(5)
for k, col in enumerate(((96, 220, 240), (176, 140, 255), (255, 146, 190))):
    x0 = 30 + k * 300
    pts, v = [], 0.5
    for i in range(53):
        v = min(0.95, max(0.08, v + r.uniform(-0.16, 0.16)))
        pts.append((x0 + i * 5, 196 - v * 130))
    d.polygon([(x0, 200), *pts, (x0 + 260, 200)], fill=tuple(int(c * 0.28) for c in col))
    d.line(pts, fill=col, width=5)
    d.rectangle((x0, 202, x0 + 260, 205), fill=(48, 60, 90))
for i in range(6):
    h = r.uniform(0.25, 0.95)
    d.rectangle((960 + i * 50, 200 - 150 * h, 992 + i * 50, 200), fill=(110, 240, 190) if h < 0.8 else (255, 180, 90))
im.save(OUT / "rackscreen.png")

# ---- 床头平板：深夜在听的歌
im = Image.new("RGB", (1000, 700), (34, 22, 66))
d = ImageDraw.Draw(im)
for i in range(700):
    t = i / 700
    d.line((0, i, 1000, i), fill=(int(58 + 150 * t), int(34 + 66 * t), int(110 + 80 * t)))
d.rounded_rectangle((70, 120, 470, 520), 34, fill=(246, 188, 214))
star4(d, 270, 320, 150, (255, 246, 226))
d.text((540, 200), "春夜", font=font("Smiley", 120), fill=(255, 250, 255), anchor="lm")
d.rounded_rectangle((540, 330, 920, 342), 6, fill=(255, 230, 245))
d.ellipse((690, 316, 730, 356), fill=(255, 255, 255))
d.polygon([(690, 420), (690, 500), (760, 460)], fill=(255, 255, 255))
im.save(OUT / "tablet.png")

# ---- 被面：深蓝紫底，撒四角星和爪印
im = Image.new("RGB", (1500, 1440), (50, 45, 92))
d = ImageDraw.Draw(im)
r = random.Random(8)
for j in range(11):
    for i in range(11):
        x, y = 60 + i * 140 + (70 if j % 2 else 0) + r.uniform(-14, 14), 60 + j * 134 + r.uniform(-14, 14)
        k = r.random()
        if k < 0.22:
            paw(d, x, y, 26, (184, 166, 246))
        else:
            star4(d, x, y, r.choice((18, 26, 40)), r.choice(((246, 206, 122), (246, 206, 122), (190, 174, 250), (246, 176, 210))))
d.rectangle((0, 0, 1499, 1439), outline=(168, 150, 240), width=26)
im.save(OUT / "duvet.png")

# ---- 门垫
im = Image.new("RGB", (1200, 760), (44, 40, 54))
d = ImageDraw.Draw(im)
d.rounded_rectangle((44, 44, 1156, 716), 46, outline=(142, 128, 190), width=14)
d.text((600, 384), "雨停了吗", font=font("Smiley", 230), fill=(190, 178, 232), anchor="mm")
im.filter(ImageFilter.GaussianBlur(1.2)).save(OUT / "doormat.png")

# ---- 收纳盒标签
for i, s in enumerate(("线材", "手柄", "信件", "杂物")):
    im = Image.new("RGB", (420, 200), (240, 236, 246))
    d = ImageDraw.Draw(im)
    d.text((210, 102), s, font=font("Smiley", 128), fill=(66, 48, 128), anchor="mm")
    im.save(OUT / f"boxlabel_{i}.png")

print("ok")
