"""把会晃的东西各自的轮廓和背后的样子（render_room.py 和 day.py 的 props）拼成两张图。

用法: python room/pack_props.py     在 pack.py 和 pack_day.py 后面跑
输出: public/room/props-own.*       是下面那张上半截的两倍大。红：它的轮廓；绿：挡在它前面的东西，它晃过去时不能盖住
      public/room/props-hid.*       背后的样子。上半截是底色；下半截分四格，都缩了一半：
                                    显示器的光 | 三种单色光
                                    图库投影、天光、太阳 | 白天的颜色
      src/room.json 的 props        每样东西的中心、半宽半高（正切值），在上半截里的左上角和宽高
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, binary_opening, distance_transform_edt, gaussian_filter

from imglib import BUILD, HERE, grab, read_exr

ROOM, PUB, PLACE = BUILD / "room", HERE.parent / "public" / "room", HERE.parent / "src" / "room.json"
WIDE = 1024
# 下面这些和 pack.py、pack_day.py 里的一样
GAMMA, KNEE, SKY, SUN, HEX, LAMP = 2.2, 2.0, 8.0, 2.0, 2.2, ("front", "right", "up", "down")
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
curve = lambda x: np.power(np.maximum(x, 0) / (np.maximum(x, 0) + KNEE), 1 / GAMMA)  # noqa: E731
half = lambda x: x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, -1).mean((1, 3))  # noqa: E731


def heal(prop, bare, out):
    """影子还在的那遍，边上和底图接得上，可是挨着它的地方全黑；整个拿走的那遍里面不黑，边上又太亮。
    按边上（out）两遍亮度的比例往里推，把后一遍调暗到接得上。它自己会发光的，照亮的地方以前一遍为准。"""
    a, b = prop.mean(-1), bare.mean(-1)
    e = 0.02 * b.mean() + 1e-4
    r, got, fill = np.clip((a + e) / (b + e), 0, 3), 0, 0
    for s in (2, 6, 16, 45):   # 近处的说了算，近处没有再看远处
        w = gaussian_filter(out.astype(np.float32), s)
        k = np.clip(w * 6, 0, 1) * (1 - got)
        fill, got = fill + k * gaussian_filter(r * out, s) / np.maximum(w, 1e-6), got + k
    fill = np.where(got > 1e-3, fill / np.maximum(got, 1e-3), 1)
    return np.where(out[..., None], prop, np.maximum(prop, bare * fill[..., None]))


info, props = json.loads(PLACE.read_text(encoding="utf-8")), json.load(open(ROOM / "props.json"))
rows, T = [], 0   # 一排排往下放，高的先放，前面哪排还有空就塞进去。每排记着：已经放到多宽、从哪儿开始
for v in sorted(props.values(), key=lambda v: -v["size"][1]):
    w, h = v["size"]
    row = next((r for r in rows if r[0] + w <= WIDE), None)
    if not row:
        rows.append(row := [0, T])
        T += h
    v["at"] = tuple(row)
    row[0] += w

def before(name, me):
    """哪些地方是挡在它前面的东西：比离得最近的那一点它自己还要近。"""
    z, mine = (np.squeeze(grab(read_exr(ROOM / f"{n}_{name}_depth_0001.exr"), "")) for n in ("prop", "self"))
    z, mine = (a if a.ndim == 2 else a[..., 0] for a in (z, mine))
    i, j = distance_transform_edt(mine > 50, return_distances=False, return_indices=True)
    return binary_opening((z < mine[i, j] - 0.015) & (me < 128), iterations=1)


own, hid = np.zeros((T * 2, WIDE * 2, 3), np.uint8), np.zeros((T * 2, WIDE, 3), np.float32)
for name, v in props.items():
    (x, y), (w, h), d = v["at"], v["size"], np.array(v["c"]) - np.array(info["eye"])
    own[y * 2:(y + h) * 2, x * 2:(x + w) * 2, 0] = me = np.asarray(Image.open(ROOM / f"prop_{name}_own.png"))[..., 3]
    small = half(me.astype(np.float32))[..., 0]
    top = before(name, small).repeat(2, 0).repeat(2, 1)
    own[y * 2:(y + h) * 2, x * 2:(x + w) * 2, 1] = np.clip(gaussian_filter(top.astype(np.float32), 1.0) * 255, 0, 255)
    out = binary_erosion(small < 2, border_value=1)
    g = {k: heal(*(np.maximum(grab(read_exr(ROOM / f"{n}_{name}_{k}_0001.exr"), ""), 0) for n in ("prop", "bare")), out) for k in ("city", "neon", "tv", "holo", "pc", "gal", "sky", "sun", "hex")}
    face = max((k for k in info["faces"] if k != "fg"), key=lambda k: d @ np.array(info["faces"][k]["f"]))
    lamp = np.stack([g["neon"][..., 0], g["holo"][..., 1:3].mean(-1), g["pc"] @ LUM + (g["hex"] @ LUM * HEX if face in LAMP else 0)], -1)
    sky, sun = curve(g["sky"] * SKY), curve(g["sun"] * SUN)
    hue = sky + sun + 0.004
    one = np.stack([curve(g["gal"] @ LUM), sky.mean(-1), sun.mean(-1)], -1)
    hid[y:y + h, x:x + w] = curve(g["city"])
    for a, col, line in ((curve(g["tv"]), 0, 0), (curve(lamp), 1, 0), (one, 0, 1), (hue / hue.sum(-1, keepdims=True), 1, 1)):
        i, j = T + line * T // 2 + y // 2, col * WIDE // 2 + x // 2
        hid[i:i + h // 2, j:j + w // 2] = half(a)
info["props"] = {k: [round(a, 5) for a in (*v["c"], *v["half"], v["at"][0] / WIDE, v["at"][1] / T, v["size"][0] / WIDE, v["size"][1] / T)] for k, v in props.items()}
PLACE.write_text(json.dumps(info, separators=(",", ":")), encoding="utf-8")

rng = np.random.default_rng(3)
sys.stdout.reconfigure(encoding="utf-8")
for name, im, q in (("own", own, 72), ("hid", np.clip(hid * 255 + rng.uniform(-0.5, 0.5, hid.shape) + 0.5, 0, 255).astype(np.uint8), 82)):
    im, p = Image.fromarray(im), PUB / f"props-{name}"
    im.save(p.with_suffix(".avif"), quality=q, subsampling="4:4:4", speed=3)
    im.save(p.with_suffix(".webp"), quality=q + 6, method=6)
    print(p.name, im.size, *(f"{p.with_suffix(e).stat().st_size / 1024:.0f} KB" for e in (".avif", ".webp")))
