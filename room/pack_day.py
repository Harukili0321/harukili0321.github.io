"""把白天的光（city.py 的 day、day.py）打包成网页要的文件。

用法: python room/pack_day.py [quick] [only=front,city]     先跑过 render_room.py 的 face 和 pack.py
输出: public/room/{max,hi,lo}/<哪一面>-{day,hue,sun}.*     天光有多亮、各处是什么颜色、傍晚的太阳有多亮
      public/room/{city,vine}-{day,hue,sun}.*             窗外那座城的、书架上那盆吊兰的
      public/room/{max,hi,lo}/<哪一面>-lamp.*              重写一遍，机箱那一层里加上六边形灯落在墙上的光
"""
import json
import os
import pathlib
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, binary_opening, distance_transform_edt

from imglib import BUILD, HERE, grab, image_size, read_exr

QUICK = "quick" in sys.argv
ONLY = next((a[5:].split(",") for a in sys.argv if a.startswith("only=")), None)
ROOM, PUB = BUILD / "room", HERE.parent / "public" / "room"
NIGHT = pathlib.Path(os.environ.get("NIGHT", ROOM))          # 夜里那几层的 exr 在哪儿
HI = {"front": 1500, "fg": 1750, "right": 1100, "back": 1100, "left": 1100, "up": 560, "down": 640}   # 和 pack.py 一样
GAMMA, KNEE = 2.2, 2.0
GAIN = {"sky": 8.0, "sun": 2.0, "city": 1.0}                 # 屋里的天光很暗，存之前先提亮，八位才够细；网页里的强度按提亮以后的定
HEX = 2.2                                                    # 六边形灯照墙有多亮
LAMP = ("front", "right", "up", "down", "fg")                # 照得到的几面
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
rng = np.random.default_rng(2)
total, jobs, pool = {}, [], ThreadPoolExecutor(8)
curve = lambda x: np.power(np.maximum(x, 0) / (np.maximum(x, 0) + KNEE), 1 / GAMMA)  # noqa: E731


def fit(x, w, h):
    if (w, h) == (x.shape[1], x.shape[0]):
        return x
    one = lambda c: np.asarray(Image.fromarray(c.astype(np.float32)).resize((w, h), Image.HAMMING))  # noqa: E731
    return one(x) if x.ndim == 2 else np.stack([one(x[..., i]) for i in range(x.shape[2])], -1)


def write(name, x, q_avif, q_webp=0):
    im, p = Image.fromarray(np.clip(x * 255 + rng.uniform(-0.5, 0.5, x.shape) + 0.5, 0, 255).astype(np.uint8)), PUB / name
    im.save(p.with_suffix(".avif"), quality=q_avif, subsampling="4:0:0" if x.ndim == 2 else "4:4:4", speed=8 if QUICK else 3)
    if q_webp:
        im.save(p.with_suffix(".webp"), quality=q_webp, method=2 if QUICK else 6)
    total[name] = p.with_suffix(".avif").stat().st_size / 1024, im.size


save = lambda *a: jobs.append(pool.submit(write, *a))  # noqa: E731


def tone(sky, sun):
    """亮度各一张，颜色合用一张：两种光照出来的颜色都来自东西本身，比例差不多。"""
    a, b = curve(sky), curve(sun)
    s = a + b + 0.004
    return a.mean(-1), b.mean(-1), s / s.sum(-1, keepdims=True)


def lift(name, px, g):
    """和 pack.py 的 lift 一样：把单独一层的东西从这一面拿掉，换上它背后的样子；返回它自己的光。"""
    at = np.s_[px[2]:px[3], px[0]:px[1]]
    mine = {k: v[at].copy() for k, v in g.items()}
    for k in g:
        g[k][at] = np.maximum(grab(read_exr(ROOM / f"day_{name}_{k}_0001.exr"), ""), 0) * GAIN[k]
    a, b = sum(mine.values()), sum(v[at] for v in g.values())
    on = binary_opening(np.abs(a - b).sum(-1) > 0.3 * np.maximum(a, b).sum(-1) + 0.004, iterations=2)
    i, j = distance_transform_edt(~binary_erosion(on, iterations=1), return_distances=False, return_indices=True)
    return {k: v[i, j] for k, v in mine.items()}


LAYERS = {f.stem[6:]: json.load(open(f)) for f in ROOM.glob("clean_*.json")}
faces = json.load(open(ROOM / "marks.json"))["faces"]
for face, (x0, x1, z0, z1) in faces.items():
    if ONLY and face not in ONLY or not (ROOM / f"day_{face}_sky_0001.exr").exists():
        continue
    size = lambda ppu: (round((x1 - x0) * ppu), round(round((x1 - x0) * ppu) * (z1 - z0) / (x1 - x0)))  # noqa: E731
    w, h = size(HI[face])
    read = lambda g: grab(read_exr(ROOM / f"day_{face}_{g}_0001.exr"), "")  # noqa: E731
    g = {k: read(k) * GAIN[k] for k in ("sky", "sun")}
    for name, c in LAYERS.items():
        if c["face"] == face:
            W, H = g["sky"].shape[1], g["sky"].shape[0]
            g = {k: fit(v, 6024, 6024).copy() for k, v in g.items()}   # 放大到夜里那套的尺寸，才对得上那一小块的位置
            d, s, c3 = tone(*lift(name, c["px"], g).values())
            save(f"{name}-day", d, 78, 88)
            save(f"{name}-sun", fit(s, s.shape[1] // 2, s.shape[0] // 2), 76, 86)
            save(f"{name}-hue", fit(c3, d.shape[1] // 3, d.shape[0] // 3), 82, 90)
            g = {k: fit(v, W, H) for k, v in g.items()}
    day, sun, hue = tone(g["sky"], g["sun"])
    if not QUICK:
        save(f"max/{face}-day", day, 82)
    if face in LAMP:
        g = {k: grab(read_exr(NIGHT / f"face_{face}_{k}_0001.exr"), "") for k in ("neon", "holo", "pc")}
        H, W = g["pc"].shape[:2]
        lamp = curve(np.stack([g["neon"][..., 0], g["holo"][..., 1:3].mean(-1), g["pc"] @ LUM + fit(read("hex") @ LUM, W, H) * HEX], -1))
        del g
        if face == "fg" and not QUICK:
            save("max/fg-lamp", fit(lamp, *size(2700)), 84)
    for folder in ("lo",) if QUICK else ("hi", "lo"):
        if folder == "lo":
            w, h = w // 2, h // 2
        save(f"{folder}/{face}-day", fit(day, w, h), 76, 86)
        save(f"{folder}/{face}-hue", fit(hue, w // 3, h // 3), 82, 90)
        save(f"{folder}/{face}-sun", fit(sun, w // 2, h // 2), 74, 86)
        if face in LAMP:
            soft = 1 if face in ("front", "fg") else 2
            save(f"{folder}/{face}-lamp", fit(lamp, w // soft, h // soft), 76, 88)

if not ONLY or "city" in ONLY:
    day, sun, hue = tone(*(grab(read_exr(BUILD / "city" / f"day_{g}_0001.exr"), "") * GAIN["city"] for g in ("sky", "sun")))
    if not QUICK:
        save("max/city-day", day, 82)
    save("city-day", fit(day, 1600, 1376), 76, 86)
    save("city-hue", fit(hue, 534, 459), 82, 90)
    save("city-sun", fit(sun, 800, 688), 76, 86)

# 白天的光换成细的要多占多少 MB 显存，记进位置表，网页按这个算着换。pack.py 会重写位置表，所以这个脚本要在它后面跑
place = HERE.parent / "src" / "room.json"
info = json.loads(place.read_text(encoding="utf-8"))
for face, (x0, x1, z0, z1) in faces.items():
    f = ROOM / f"day_{face}_sky_0001.exr"
    if f.exists():
        W, H = image_size(f)
        info["max"][face]["day"] = round((W * H * 4 / 3 - (x1 - x0) * (z1 - z0) * HI[face] ** 2) / 2**20)
place.write_text(json.dumps(info, separators=(",", ":")), encoding="utf-8")

for j in jobs:
    j.result()
sys.stdout.reconfigure(encoding="utf-8")
for k, (kb, s) in sorted(total.items()):
    print(f"{k:16} {s[0]:>4}x{s[1]:<4} avif {kb:6.0f} KB")
for v in ("max", "hi", "lo"):
    print(v, "avif 合计 %.0f KB" % sum(a for k, (a, _) in total.items() if k.startswith(v)))
