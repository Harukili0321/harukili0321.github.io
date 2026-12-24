"""把渲染结果打包成网页要的文件。

用法: python room/pack.py [quick] [only=left,fg]     quick 只写体积小的 lo 套图，调试时用；only 只处理这几面
输出: public/room/{max,hi,lo}/*.avif|webp、public/room/vine-*、public/room/room.bin、src/room.json

三套图来自同一次渲染：lo 给手机；hi 是电脑上先看到的；max 是渲染原尺寸，进屋以后空下来才换上（只有 avif）。
"""
import json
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
for d in ("max", "hi", "lo"):
    (PUB / d).mkdir(parents=True, exist_ok=True)
# hi 每单位正切值多少像素：第一次进来要等它下完，别再加大
HI = {"front": 1500, "fg": 1750, "right": 1100, "back": 1100, "left": 1100, "up": 560, "down": 640}
# max 里除了底图本身，还有哪几层灯光值得更细（每单位正切值多少像素）。只有桌面要：键帽缝和机箱里的灯离得近。
# 别处的灯光很柔，沿用 hi 的看不出差别，省显存
MAX = {"fg": dict(lamp=2700)}
GAMMA, KNEE, CITY = 2.2, 2.0, 6.0
rng = np.random.default_rng(1)
total = {}

# 六个面在网页坐标（y 朝上，-z 朝里）里的 前、右、上
AXES = {
    "front": ((0, 0, -1), (1, 0, 0), (0, 1, 0)),
    "right": ((1, 0, 0), (0, 0, 1), (0, 1, 0)),
    "back": ((0, 0, 1), (-1, 0, 0), (0, 1, 0)),
    "left": ((-1, 0, 0), (0, 0, -1), (0, 1, 0)),
    "up": ((0, 1, 0), (1, 0, 0), (0, 0, 1)),
    "down": ((0, -1, 0), (1, 0, 0), (0, 0, -1)),
}


def dither(y):
    return np.clip(y * 255 + rng.uniform(-0.5, 0.5, y.shape) + 0.5, 0, 255).astype(np.uint8)


def curve(x):
    """线性光 → 0 到 1。先用 v/(v+KNEE) 压住高光再开 gamma：暗部够细，灯管又能亮到几十。"""
    x = np.maximum(x, 0)
    return np.power(x / (x + KNEE), 1 / GAMMA)


def fit(x, w, h):
    """缩小到 w x h。在 curve 之后缩：和显卡自己缩 max 的结果一样，换图时亮度不跳，灯管边缘也更顺。"""
    if (w, h) == (x.shape[1], x.shape[0]):
        return x
    one = lambda c: np.asarray(Image.fromarray(c.astype(np.float32)).resize((w, h), Image.HAMMING))  # noqa: E731
    return one(x) if x.ndim == 2 else np.stack([one(x[..., i]) for i in range(x.shape[2])], -1)


def split_tone(x):
    """颜色拆成亮度（整张）和红绿蓝各占多少（三分之一尺寸，加起来是 1，显存里只留两个数）：一个像素从 4 字节降到 1.2 字节，看不出差别。"""
    s = fit(x, x.shape[1] // 3, x.shape[0] // 3) + 0.004  # 几乎全黑的地方占比没意义，往灰里靠
    return x.mean(-1), s / s.sum(-1, keepdims=True)


pool = ThreadPoolExecutor(8)


def write(folder, name, arr, q_avif, q_webp=0):
    im, p = Image.fromarray(arr), PUB / folder / name
    im.save(p.with_suffix(".avif"), quality=q_avif, subsampling="4:0:0" if arr.ndim == 2 else "4:4:4", speed=8 if QUICK else 3)
    if q_webp:
        im.save(p.with_suffix(".webp"), quality=q_webp, method=2 if QUICK else 6)
    total[f"{folder}/{name}"] = (p.with_suffix(".avif").stat().st_size, p.with_suffix(".webp").stat().st_size if q_webp else 0, im.size)


def save(*a):
    jobs.append(pool.submit(write, *a))


def save_max(name, x):
    light, tint = split_tone(x)
    save("max", f"{name}-light", dither(light), 85)
    save("max", f"{name}-tint", dither(tint), 86)


jobs = []


meta = json.load(open(ROOM / "marks.json"))
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)



def toned(g):
    """六组光 → 网页用的四张：底色、显示器的光、三种单色光、图库投影的光。"""
    # 三种单色光合成一张：红 = 霓虹，绿 = 全息，蓝 = 机箱 RGB（白光渲染，颜色由网页给）
    lamp = np.stack([g["neon"][..., 0], g["holo"][..., 1:3].mean(-1), g["pc"] @ LUM], -1)
    return dict(base=curve(g["city"]), tv=curve(g["tv"]), lamp=curve(lamp), gal=curve(g["gal"] @ LUM))


def lift(name, px, g):
    """把一件东西从底图里拿掉，换上它背后的样子（render_room.py 的 clean）；返回它自己的那几组光。"""
    at = np.s_[px[2]:px[3], px[0]:px[1]]
    mine = {k: v[at].copy() for k, v in g.items()}
    for k in g:
        g[k][at] = grab(read_exr(ROOM / f"clean_{name}_{k}_0001.exr"), "")
    a, b = sum(mine.values()), sum(v[at] for v in g.values())
    on = binary_opening(np.abs(a - b).sum(-1) > 0.3 * np.maximum(a, b).sum(-1) + 0.004, iterations=2)
    # 边上一两个像素混着背景，不要；它以外的地方用最近的颜色填满，动起来边缘才干净
    i, j = distance_transform_edt(~binary_erosion(on, iterations=1), return_distances=False, return_indices=True)
    return {k: v[i, j] for k, v in mine.items()}


LAYERS = {f.stem[6:]: json.load(open(f)) for f in ROOM.glob("clean_*.json")}  # 网页里单独画一层的东西
fine = {}  # 每一面换成 max 要多占多少 MB 显存、换哪几层灯光，网页按这个算着换

for face in (*AXES, "fg"):
    src = ROOM / f"face_{face}_city_0001.exr"
    if not src.exists():
        print("缺少", face)
        continue
    x0, x1, z0, z1 = meta["faces"][face]
    size = lambda ppu: (round((x1 - x0) * ppu), round(round((x1 - x0) * ppu) * (z1 - z0) / (x1 - x0)))  # noqa: E731
    W, H = image_size(src)
    w, h = size(HI[face])
    soft = 1 if face in ("front", "fg") else 2  # 另几面看不到灯管本身，只有散开的光
    big = {k: size(v) for k, v in MAX.get(face, {}).items()}
    old = {"lamp": w * h * 4 / soft**2, "tv": w * h, "gal": w * h / 16}
    more = W * H * (4 / 3 + 2 / 9) - w * h * 4 + sum(a * b * (1 if k == "gal" else 4) - old[k] for k, (a, b) in big.items())
    fine[face] = dict(mb=round(more / 2**20), layers=list(big))
    if ONLY and face not in ONLY:
        continue
    g = {k: grab(read_exr(ROOM / f"face_{face}_{k}_0001.exr"), "") for k in ("city", "neon", "tv", "holo", "pc", "gal")}
    for name, c in LAYERS.items():
        if c["face"] == face:
            for k, x in toned(lift(name, c["px"], g)).items():
                s = dict(base=1, gal=4).get(k, 2)
                save("", f"{name}-{k}", dither(fit(x, x.shape[1] // s, x.shape[0] // s)), 76, 88)
    t = toned(g)
    del g
    if not QUICK:
        save_max(face, t["base"])
        for k in big:
            save("max", f"{face}-{k}", dither(fit(t[k], *big[k])), 84)
    for folder in (("lo",) if QUICK else ("hi", "lo")):
        if folder == "lo":
            w, h = w // 2, h // 2
        save(folder, f"{face}-base", dither(fit(t["base"], w, h)), 78, 88)
        save(folder, f"{face}-tv", dither(fit(t["tv"], w // 2, h // 2)), 72, 84)
        save(folder, f"{face}-lamp", dither(fit(t["lamp"], w // soft, h // soft)), 76, 88)
        save(folder, f"{face}-gal", dither(fit(t["gal"], w // 4, h // 4)), 74, 86)  # 图库投影照到屋里的光，很柔，四分之一大小就够

# 城市底图 + 深度（给飞车做遮挡）
if not (QUICK or ONLY) or (ONLY and "city" in ONLY):
    ch = read_exr(BUILD / "city" / "city_final.exr")
    sky = np.power(np.clip(grab(ch, "Combined") / CITY, 0, 1), 1 / GAMMA)
    save_max("city", sky)
    save("", "city", dither(fit(sky, 1600, 1376)), 76, 88)
    d = np.clip(np.log(np.clip(grab(ch, "Depth"), 60, 4000) / 60) / np.log(4000 / 60), 0, 1)
    save("", "city-depth", (fit(d, 400, 344) * 255 + 0.5).astype(np.uint8), 70, 90)


# ---- 几何：按六个面切开，每块只配一张底图；坐标量化成 Uint16
def split(tri, n):
    """用过镜头、法线为 n 的平面切三角形，留下正面那半。交点按固定的端点顺序算，相邻两面的接缝才对得上。"""
    s = (tri - eye) @ n
    inside = s > 0
    k = inside.sum(1)
    out = [tri[k == 3]]
    for want, lone in ((1, True), (2, False)):  # 一个点在里面 → 一个三角形；两个点在里面 → 两个三角形
        t, d, ins = tri[k == want], s[k == want], inside[k == want]
        if not len(t):
            continue
        i = np.argmax(ins == lone, 1)
        r = np.arange(len(t))
        a, b, c = (t[r, (i + j) % 3] for j in range(3))
        da, db, dc = (d[r, (i + j) % 3] for j in range(3))

        def cut(p, q, dp, dq):
            flip = (p[:, 0] > q[:, 0]) | ((p[:, 0] == q[:, 0]) & ((p[:, 1] > q[:, 1]) | ((p[:, 1] == q[:, 1]) & (p[:, 2] > q[:, 2]))))
            p2, q2 = np.where(flip[:, None], q, p), np.where(flip[:, None], p, q)
            dp2, dq2 = np.where(flip, dq, dp), np.where(flip, dp, dq)
            return p2 + (q2 - p2) * (dp2 / (dp2 - dq2))[:, None]

        ab, ac = cut(a, b, da, db), cut(a, c, da, dc)
        if lone:
            out.append(np.stack([a, ab, ac], 1))
        else:
            out += [np.stack([ab, b, c], 1), np.stack([ab, c, ac], 1)]
    return np.concatenate(out)


z = np.load(ROOM / "proxy.npz")
eye = np.array([meta["eye"][0], meta["eye"][2], -meta["eye"][1]], np.float64)
blob, geo = b"", {}


def squeeze(a, step):
    """存和前一个的差，高低字节分开放：数据变得很有规律，服务器一压就小了。网页里 stage.js 的 unpack 还原。"""
    a = a.astype(np.int64).reshape(-1)
    d = a.copy()
    d[step:] -= a[:-step]
    d = (d + 32768) % 65536 - 32768
    z = np.where(d < 0, -2 * d - 1, 2 * d).astype("<u2").view(np.uint8)
    return z[0::2].tobytes() + z[1::2].tobytes()


def pack(name, tri, lo, hi):
    global blob
    q = np.round((tri.reshape(-1, 3) - lo) / (hi - lo) * 65535).astype(np.uint16)
    uq, inv = np.unique(q, axis=0, return_inverse=True)
    f = inv.reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])].reshape(-1)
    used, first = np.unique(f, return_index=True)
    order = used[np.argsort(first)]  # 顶点按第一次用到的先后排，挨着的顶点位置也挨着
    where = np.zeros(len(uq), np.int64)
    where[order] = np.arange(len(order))
    uq, f = uq[order], where[f]
    assert len(uq) < 65536, "这一面顶点太多了，简模要再简化"
    geo[name] = dict(lo=lo.tolist(), hi=hi.tolist(), verts=len(uq), tris=len(f) // 3, at=len(blob))
    blob += squeeze(uq, 3) + squeeze(f, 1)


def seen(k):
    """封闭物体背对镜头的面永远看不到，剔掉。镜头会在桌前小幅移动，所以快要侧过来的留着。"""
    t, shut = z[f"{k}_v"].astype(np.float64)[z[f"{k}_f"].reshape(-1, 3)], z[f"{k}_s"]
    nrm, view = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), eye - t.mean(1)
    cos = (nrm * view).sum(1) / np.maximum(np.linalg.norm(nrm, axis=1) * np.linalg.norm(view, axis=1), 1e-12)
    return t[~shut | (cos > -0.35)]


bg, fg = seen("bg"), seen("fg")
lo, hi = bg.reshape(-1, 3).min(0), bg.reshape(-1, 3).max(0)
for face, (F, R, U) in AXES.items():
    t = bg
    for n in (R, U):
        for sgn in (-1, 1):
            t = split(t, np.array(F, float) + sgn * np.array(n, float))
    pack(face, t, lo, hi)
t = (fg.reshape(-1, 3) - eye) / -(fg.reshape(-1, 3) - eye)[:, 2:]
r = meta["faces"]["fg"]
if t[:, 0].min() < r[0] or t[:, 0].max() > r[1] or t[:, 1].min() < r[2] or t[:, 1].max() > r[3]:
    print("注意：有前景物体超出 fg 底图的范围", t.min(0)[:2], t.max(0)[:2], r)
pack("fg", fg, fg.reshape(-1, 3).min(0), fg.reshape(-1, 3).max(0))
(PUB / "room.bin").write_bytes(blob)


# ---- 位置表
def conv(p):
    """Blender 坐标 → 网页坐标（y 朝上，-z 朝里）。"""
    return [round(p[0], 5), round(p[2], 5), round(-p[1], 5)]


def conv_m(m):
    c = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)
    return np.round((c @ np.array(m) @ np.linalg.inv(c)).T.reshape(-1), 6).tolist()  # 列优先，直接给 Matrix4.fromArray


def web(v):
    """位置表里约定：m 是 4x4 矩阵，c、hub 和裸的三元组是点，其余原样。"""
    if isinstance(v, dict):
        return {k: conv_m(x) if k == "m" else conv(x) if k in ("c", "hub") else web(x) for k, x in v.items()}
    if isinstance(v, list) and v and isinstance(v[0], (dict, list)):
        return [web(x) for x in v]
    if isinstance(v, list) and len(v) in (3, 4) and all(isinstance(x, (int, float)) for x in v[:3]):
        return conv(v[:3]) + v[3:]
    return v


rect = {k: v for k, v in meta["faces"].items()}


def crop(face, px):
    """底图上的像素范围 → 正切坐标。"""
    (x0, x1, z0, z1), (W, H) = rect[face], image_size(ROOM / f"face_{face}_city_0001.exr")
    return [round(v, 6) for v in (x0 + (x1 - x0) * px[0] / W, x0 + (x1 - x0) * px[1] / W, z1 - (z1 - z0) * px[3] / H, z1 - (z1 - z0) * px[2] / H)]


out = dict(eye=conv(meta["eye"]), gamma=GAMMA, knee=KNEE, cityScale=CITY, geo=geo, max=fine, layers={k: dict(face=c["face"], rect=crop(c["face"], c["px"])) for k, c in LAYERS.items()},
           faces={k: dict(f=AXES[k][0], r=AXES[k][1], u=AXES[k][2], rect=rect[k]) for k in AXES},
           city={k: meta["city"][k] for k in ("x0", "x1", "z0", "z1", "board")}, **web(meta["marks"]))
out["faces"]["fg"] = dict(out["faces"]["front"], rect=rect["fg"])
PLACE = HERE.parent / "src" / "room.json"
if PLACE.exists():   # pack_day.py 和 pack_props.py 写进去的先留着，它们再跑一遍时会更新
    old = json.load(open(PLACE))
    out["props"] = old.get("props", {})
    for face, v in fine.items():
        if "day" in old.get("max", {}).get(face, {}):
            v["day"] = old["max"][face]["day"]
json.dump(out, open(PLACE, "w"), separators=(",", ":"))

for j in jobs:
    j.result()
sys.stdout.reconfigure(encoding="utf-8")
for k, (a, w, s) in sorted(total.items()):
    print(f"{k:16} {s[0]:>4}x{s[1]:<4} avif {a / 1024:6.0f} KB   webp {w / 1024:6.0f} KB")
for v in ("max", "hi", "lo"):
    print(v, "avif 合计 %.0f KB" % (sum(a for k, (a, _, _) in total.items() if k.startswith(v)) / 1024))
print("room.bin", len(blob) // 1024, "KB", {k: (g["verts"], g["tris"]) for k, g in geo.items()})
