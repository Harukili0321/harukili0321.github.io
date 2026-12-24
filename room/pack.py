"""把渲染结果打包成网页要的文件。

用法: python room/pack.py
输出: public/room/*.avif|webp、public/room/room.bin、src/room.json
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image

from imglib import BUILD, HERE, blur, grab, read_exr

ROOM, PUB = BUILD / "room", HERE.parent / "public" / "room"
PUB.mkdir(parents=True, exist_ok=True)
GAMMA = 2.2
SCALE = {"base": 2.4, "tv": 0.9, "neon": 5.0, "core": 3.0, "holo": 0.7, "city": 6.0}
rng = np.random.default_rng(1)
total = {}


def enc(x, scale):
    """线性光 → 8 位；加一点抖动，暗部不出色带。"""
    y = np.power(np.clip(x / scale, 0, 1), 1 / GAMMA) * 255
    y = y + rng.uniform(-0.5, 0.5, y.shape)
    return np.clip(y + 0.5, 0, 255).astype(np.uint8)


def save(name, arr, q_avif, q_webp):
    im = Image.fromarray(arr)
    im.save(PUB / f"{name}.avif", quality=q_avif, subsampling="4:4:4", speed=3)
    im.save(PUB / f"{name}.webp", quality=q_webp, method=6)
    total[name] = ((PUB / f"{name}.avif").stat().st_size, (PUB / f"{name}.webp").stat().st_size, im.size)


def half(x):
    h, w = x.shape[0] // 2 * 2, x.shape[1] // 2 * 2
    x = x[:h, :w]
    return (x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]) / 4


meta = json.load(open(ROOM / "marks.json"))

for view in ("wide", "tall"):
    for layer in ("bg", "fg"):
        g = {k: grab(read_exr(ROOM / f"plate_{view}_{layer}_{k}_0001.exr"), "") for k in ("city", "neon", "tv", "holo")}
        save(f"{view}-{layer}-base", enc(g["city"], SCALE["base"]), 80, 90)
        save(f"{view}-{layer}-tv", enc(half(g["tv"]), SCALE["tv"]), 74, 86)
        # 霓虹是单色光、全息是青光：红通道存霓虹，绿通道存全息，蓝通道存灯管发白的芯
        nh = np.stack([enc(g["neon"][..., 0], SCALE["neon"]), enc(g["holo"][..., 1:3].mean(-1), SCALE["holo"]), enc(g["neon"][..., 1], SCALE["core"])], -1)
        save(f"{view}-{layer}-nh", nh, 78, 91)

# 城市底图 + 深度（给飞车做遮挡）
ch = read_exr(BUILD / "city" / "city_final.exr")
city = grab(ch, "Combined")
depth = grab(ch, "Depth")
save("city", enc(city, SCALE["city"]), 76, 88)
d = np.clip(np.log(np.clip(depth, 60, 4000) / 60) / np.log(4000 / 60), 0, 1)
save("city-depth", (half(half(d)) * 255 + 0.5).astype(np.uint8), 70, 90)

# 几何：Int16 量化坐标 + 索引
z = np.load(ROOM / "proxy.npz")
blob, geo = b"", {}
for key in ("bg", "fg"):
    v, f = z[f"{key}_v"], z[f"{key}_f"].astype(np.uint32)
    lo, hi = v.min(0), v.max(0)
    q = np.round((v - lo) / (hi - lo) * 65535).astype(np.uint16)
    uq, inv = np.unique(q, axis=0, return_inverse=True)
    f = inv.reshape(-1)[f].reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])].astype(np.uint16 if len(uq) < 65536 else np.uint32).reshape(-1)
    pad = lambda b: b + b"\0" * (-len(b) % 4)  # noqa: E731
    geo[key] = dict(lo=lo.tolist(), hi=hi.tolist(), verts=len(uq), tris=len(f) // 3, wide=f.dtype == np.uint32, at=len(blob))
    blob += pad(uq.tobytes())
    geo[key]["index"] = len(blob)
    blob += pad(f.tobytes())
(PUB / "room.bin").write_bytes(blob)


def conv(p):
    """Blender 坐标 → 网页坐标（y 朝上，-z 朝里）。"""
    return [round(p[0], 5), round(p[2], 5), round(-p[1], 5)]


def conv_m(m):
    m = np.array(m)
    c = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)
    return np.round((c @ m @ np.linalg.inv(c)).T.reshape(-1), 6).tolist()  # 列优先，直接给 Matrix4.fromArray


m = meta["marks"]
out = dict(
    eye=conv(meta["eye"]), plates=meta["plates"], scale=SCALE, gamma=GAMMA, geo=geo,
    city={k: meta["city"][k] for k in ("x0", "x1", "z0", "z1", "board")},
    glass=[conv(p) for p in m["glass"]], neon=conv(m["neon"]),
    screen=dict(m["screen"], c=conv(m["screen"]["c"])), led=dict(m["led"], c=conv(m["led"]["c"])), knob=dict(m["knob"], c=conv(m["knob"]["c"])),
    holo=dict(tips=[conv(p) for p in m["holo"]["tips"]], hub=conv(m["holo"]["hub"]), c=conv(m["holo"]["c"])), tv=dict(m["tv"], c=conv(m["tv"]["c"])),
    steam=conv(m["steam"]), leds=[[*conv(p[:3]), p[3]] for p in m["leds"]],
    guide=dict(m=conv_m(m["guide"]["m"]), w=m["guide"]["w"], h=m["guide"]["h"]), scope=dict(m=conv_m(m["scope"]["m"]), w=m["scope"]["w"], h=m["scope"]["h"]),
)
json.dump(out, open(HERE.parent / "src" / "room.json", "w"), separators=(",", ":"))

sys.stdout.reconfigure(encoding="utf-8")
for k, (a, w, s) in total.items():
    print(f"{k:16} {s[0]:>4}x{s[1]:<4} avif {a / 1024:6.0f} KB   webp {w / 1024:6.0f} KB")
for v in ("wide", "tall"):
    print(v, "avif 合计 %.0f KB" % (sum(a for k, (a, _, _) in total.items() if k.startswith(v) or k.startswith("city")) / 1024))
print("room.bin", len(blob) // 1024, "KB", {k: (g["verts"], g["tris"]) for k, g in geo.items()})
