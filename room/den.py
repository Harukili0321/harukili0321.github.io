"""停电解谜（src/blackout.js）里墙后面的暗室：冲洗台、钉满照片的墙、收着主人东西的罐子、进来的那扇门。
镜头和主屋在同一个位置，六个方向各渲染一张；镜头在里面不挪步，所以网页里不用模型，贴在一个盒子上就行。

先跑 python room/den_textures.py 照片文件夹
blender -b --factory-startup -P room/den.py -- preview 采样 名字:宽:yaw,pitch:x0,x1,z0,z1 ...
blender -b --factory-startup -P room/den.py -- face front|right|back|left|up|down 采样 [缩放]
blender -b --factory-startup -P room/den.py -- marks          只重写 src/den.json
python room/den.py            压成 public/blackout/den/*.avif|webp
"""
import json
import math
import pathlib
import random
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT, TEX = HERE / ".build" / "den" / "out", HERE / ".build" / "den"
X, YF, YB, H = 1.32, -0.12, -2.80, 2.34          # 两侧墙、前墙、后墙、天花板（镜头在 0, -1.40, 1.32）
E = 1.004
FACES = {"front": (0, 0), "right": (90, 0), "back": (180, 0), "left": (-90, 0), "up": (0, 90), "down": (0, -90)}
SIZE = {"up": 1100, "down": 1100}                # 其余四面 2048
# 三种单色光合成一张：红 = 安全灯，绿 = 放大机的灯，蓝 = 小屏幕。底图是平光，给手电用
GROUPS = {"city": "base", "neon": "red", "gal": "lamp", "tv": "tv"}


def pack():
    import numpy as np
    from PIL import Image
    from imglib import grab, read_exr
    pub = HERE.parent / "public" / "blackout" / "den"
    (pub / "lo").mkdir(parents=True, exist_ok=True)
    curve = lambda x: np.power(np.maximum(x, 0) / (np.maximum(x, 0) + 2.0), 1 / 2.2)  # noqa: E731  和 pack.py 一样，网页用 hdr() 还原
    lum = np.array([0.2126, 0.7152, 0.0722], np.float32)
    rng = np.random.default_rng(2)
    total = 0
    for face in FACES:
        g = {k: grab(read_exr(OUT / f"face_{face}_{k}_0001.exr"), "") for k in GROUPS}
        lamp = np.stack([g["neon"][..., 0], g["gal"] @ lum, g["tv"] @ lum], -1)
        for name, x, q in (("base", g["city"], 80), ("lamp", lamp, 80)):
            y = np.clip(curve(x) * 255 + rng.uniform(-0.5, 0.5, x.shape) + 0.5, 0, 255).astype(np.uint8)
            im = Image.fromarray(y)
            im.save(pub / f"{face}-{name}.avif", quality=q, subsampling="4:4:4", speed=3)
            im.save(pub / f"{face}-{name}.webp", quality=84, method=6)
            lo = im.resize((round(im.width * 0.625),) * 2, Image.LANCZOS)     # 手机用的：显存只占四成
            lo.save(pub / "lo" / f"{face}-{name}.avif", quality=q, subsampling="4:4:4", speed=3)
            lo.save(pub / "lo" / f"{face}-{name}.webp", quality=84, method=6)
            total += (pub / f"{face}-{name}.avif").stat().st_size
            print(face, name, im.size, (pub / f"{face}-{name}.avif").stat().st_size // 1024, (pub / f"{face}-{name}.webp").stat().st_size // 1024, "KB")
    print("avif 一共", total // 1024, "KB")


try:
    import bpy
except ImportError:
    pack()
    sys.exit()

import back  # noqa: E402
import kit as K  # noqa: E402
import left  # noqa: E402
from blendkit import Mat, reset, srgb, tan_camera  # noqa: E402
from kit import M, Matrix, Vector, area, at, bbox, cyl, decal, droop, glow, group, lathe, mesh, ring, rod, rot, slab, tube, wall  # noqa: E402
from left import blob  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT.mkdir(parents=True, exist_ok=True)
scene = reset()
K.WALLS.update(front=Matrix.Translation((0, YF, 0)), right=Matrix.Translation((X, K.EYE[1], 0)) @ rot(rz=-90), back=Matrix.Translation((0, YB, 0)) @ rot(rz=180), left=Matrix.Translation((-X, K.EYE[1], 0)) @ rot(rz=90))
K.start(False)
for g_ in K.LIGHTS:
    bpy.context.view_layer.lightgroups.add(name=g_)
left.materials()
R = random.Random(12)
POLA = sorted(TEX.glob("pola*.png"))
WALL = []


def mats():
    m = Mat("plaster")
    n = m.noise(3.0, 8, 0.62)
    m.pbr(base=m.mix(m.ramp(n, ((0.32, 0.0), (0.72, 1.0))), (0.150, 0.120, 0.155), (0.250, 0.210, 0.245)), rough=0.86, spec=0.25)
    m.bump(m.noise(34, 6), 0.25, 0.003)
    M["plaster"] = m
    m = Mat("concrete")
    n = m.noise(2.4, 8, 0.64, dist=0.4)
    m.pbr(base=m.mix(m.ramp(n, ((0.34, 0.0), (0.70, 1.0))), (0.060, 0.054, 0.066), (0.135, 0.122, 0.140)), rough=m.math("ADD", 0.30, m.math("MULTIPLY", n, 0.42)), spec=0.45)
    m.bump(m.noise(60, 5), 0.12, 0.002)
    M["concrete"] = m
    m = Mat("cork")
    m.pbr(base=m.mix(m.ramp(m.noise(150, 4), ((0.36, 0.0), (0.66, 1.0))), (0.085, 0.052, 0.040), (0.215, 0.140, 0.098)), rough=0.95, spec=0.1)
    m.bump(m.noise(220, 3), 0.6, 0.002)
    M["cork"] = m
    m = Mat("bath")   # 药水：黑亮的一层
    m.pbr(base=(0.020, 0.014, 0.022), rough=0.045, spec=0.7)
    m.bump(m.noise(9, 3, 0.5), 0.05, 0.004)
    M["bath"] = m
    M["enamel"] = Mat("enamel").pbr(base=srgb("#dcd6dc"), rough=0.20, coat=0.5)
    M["amber"] = Mat("amber").pbr(base=(0.130, 0.040, 0.012), rough=0.09, spec=0.6, coat=0.6)
    M["velvet"] = Mat("velvet").pbr(base=(0.090, 0.010, 0.024), rough=0.95, sheen=0.8)
    M["thread"] = Mat("thread").pbr(base=(0.560, 0.012, 0.022), rough=0.55, spec=0.3)
    M["duck"] = Mat("duck").pbr(base=srgb("#ffc61c"), rough=0.30, coat=0.4)
    M["cactus"] = Mat("cactus")
    M["cactus"].pbr(base=M["cactus"].mix(M["cactus"].noise(30, 4), srgb("#2c7a3a"), srgb("#5fb45a")), rough=0.55)
    M["mugred"] = Mat("mugred").pbr(base=srgb("#d3202c"), rough=0.22, coat=0.6)
    M["bottle"] = Mat("bottle").pbr(base=srgb("#1f6fe0"), rough=0.26, coat=0.5)
    m = Mat("knit")
    m.pbr(base=m.mix(m.noise(9, 4), srgb("#e8679c"), srgb("#f79dc0")), rough=0.95, sheen=0.6)
    m.bump(m.noise(70, 2, stretch=(1, 1, 0.35)), 0.9, 0.006)
    M["knit"] = m


def pola(k, w, p, m=None, sag=0.0):
    """一张拍立得。k 是第几张图。"""
    ob = decal("pola", POLA[k % len(POLA)], w, p, m, alpha=False, rough=0.32)
    ob.visible_shadow = True
    return ob


# ------------------------------------------------------------------ 屋子
def shell():
    d, cy = YF - YB, (YF + YB) / 2
    bbox("floor", (2 * X + 0.1, d + 0.1, 0.05), (0, cy, -0.05), M["concrete"], 0)
    bbox("ceil", (2 * X + 0.1, d + 0.1, 0.05), (0, cy, H), M["plaster"], 0)
    for s in (-1, 1):
        bbox("side", (0.05, d + 0.1, H), (s * (X + 0.025), cy, 0), M["plaster"], 0)
    bbox("front", (2 * X + 0.1, 0.05, H), (0, YF + 0.025, 0), M["plaster"], 0)
    bbox("rear", (2 * X + 0.1, 0.05, H), (0, YB - 0.025, 0), M["plaster"], 0)
    for x, y, w, l in ((0, YF - 0.008, 2 * X, 0.016), (0, YB + 0.008, 2 * X, 0.016)):
        bbox("skirt", (w, l, 0.07), (x, y, 0), M["graphite"], 0.002)
    for s in (-1, 1):
        bbox("skirt", (0.016, d, 0.07), (s * (X - 0.008), cy, 0), M["graphite"], 0.002)
    # 顶上两根水管、一根电线
    for x, r in ((-1.02, 0.042), (-0.90, 0.020)):
        cyl("pipe", r, d, (x, YB, H - 0.10), M["steel"], (0, 1, 0), n=32, bevel=0)
        for i in range(4):
            cyl("pipe_ring", r + 0.007, 0.022, (x, YB + 0.3 + i * 0.68, H - 0.10), M["gun"], (0, 1, 0), n=32, bevel=0.002)
    tube("wire", droop((0.28, YF - 0.44, H), (1.25, YB + 0.1, H - 0.03), 0.05, 9, 0.02, 3), 0.004, M["rubber"])


def ceiling():
    """横着拉的几根绳子，挂满了照片。"""
    n = 8
    for i, (y, a, b) in enumerate(((-0.92, 0.02, -0.03), (-1.40, -0.02, 0.03), (-1.92, 0.03, -0.02), (-2.38, -0.02, 0.02))):
        p, q = (-X, y + a, H - 0.10), (X, y + b, H - 0.12)
        line = droop(p, q, 0.055, 13, 0.0, i)
        tube("line", line, 0.0016, M["gasket"])
        count = R.randrange(5, 7)
        for k in range(count):
            t = (k + 0.5 + R.uniform(-0.25, 0.25)) / count
            x = -X + 2 * X * t
            z = p[2] + (q[2] - p[2]) * t - 0.055 * 4 * t * (1 - t)
            w = R.uniform(0.100, 0.125)
            yy = y + a + (b - a) * t
            for face in (0, 180):
                pola(n, w, (x, yy + (0.0006 if face else -0.0006), z - w * 0.62), rot(rx=R.uniform(-4, 4), rz=face + R.uniform(-2, 2), ry=R.uniform(-3, 3)))
            bbox("peg", (0.008, 0.010, 0.026), (x, yy, z - 0.016), M["wood"], 0.001)
            n += 1


def floor():
    for i in range(11):
        a, d = R.uniform(0, math.tau), R.uniform(0.55, 1.12)
        x, y = d * math.cos(a) * 1.0, K.EYE[1] + d * math.sin(a) * 1.0
        if y > -0.72 or abs(x) > 1.15 or y < -2.6:
            continue
        pola(20 + i, 0.110, (x, y, 0.0012 + i * 0.0004), rot(rx=-90) @ rot(ry=R.uniform(0, 360)))
    cyl("drain", 0.055, 0.004, (0.55, -1.05, 0), M["gun"], n=40, bevel=0.001)
    for i in range(5):
        bbox("slit", (0.070, 0.005, 0.0008), (0.55, -1.05 + (i - 2) * 0.014, 0.004), M["gasket"], 0)


# ------------------------------------------------------------------ 冲洗台
BENCH = 0.860
TRAYS = (-0.640, -0.235, 0.170)
EASEL = (0.830, 1.385, 0.380, 0.285)             # 放大机照着的那块白板：中心 x、z，宽，高


def bench():
    slab("bench", (2 * X, 0.560, 0.034), 0.004, (0, -0.280, BENCH - 0.034), left.W["oak_h"], 0.004)
    bbox("edge", (2 * X, 0.006, 0.034), (0, -0.563, BENCH - 0.034), M["alu"], 0.001)
    bbox("body", (2 * X, 0.500, BENCH - 0.034 - 0.09), (0, -0.250, 0.09), M["graphite"], 0)
    n = 5
    for i in range(n):
        w = 2 * X / n
        bbox("door", (w - 0.008, 0.018, BENCH - 0.034 - 0.09 - 0.022), (-X + w * (i + 0.5), -0.505, 0.100), M["wall"], 0.003)
        slab("grip", (0.090, 0.010, 0.010), 0.004, (-X + w * (i + 0.5), -0.520, 0.740), left.W["gold"], 0.002)
    bbox("plinth", (2 * X, 0.44, 0.09), (0, -0.23, 0), M["gasket"], 0)
    # 墙上一截瓷砖
    k = 0.098
    for i in range(27):
        for j in range(3):
            bbox("tile", (k - 0.004, 0.007, k - 0.004), (-X + k * (i + 0.5), -0.0035, BENCH + k * j + 0.002), M["enamel"], 0.0012, 1)


def tray(x):
    w, d, h, t = 0.318, 0.246, 0.052, 0.006
    with at(x, -0.300, BENCH):
        slab("tray", (w, d, t), 0.016, (0, 0, 0), M["enamel"], 0.001)
        for s in (-1, 1):
            bbox("tray_w", (w, t, h), (0, s * (d / 2 - t / 2), 0), M["enamel"], 0.0022)
            bbox("tray_w", (t, d, h), (s * (w / 2 - t / 2), 0, 0), M["enamel"], 0.0022)
        bbox("rim", (w + 0.010, 0.010, 0.005), (0, -d / 2 + 0.001, h - 0.003), M["violet"], 0.002)
        bbox("bath", (w - 2 * t, d - 2 * t, 0.034), (0, 0, t * 0.5), M["bath"], 0)
        for s in (-1, 1):  # 夹子搭在边上
            rod("tong", (w * 0.36, 0.05 + s * 0.010, 0.030), (w * 0.62, -0.060 + s * 0.004, 0.094), 0.0032, M["chrome"], n=12)
        cyl("tong_tip", 0.0060, 0.030, (w * 0.33, 0.060, 0.026), M["pink"], (0.8, -0.35, 0.35), n=16)


def paperbox():
    with at(-1.080, -0.300, BENCH, rz=7):
        slab("pbox", (0.262, 0.212, 0.040), 0.004, (0, 0, 0), M["graphite"], 0.002)
        with at(0.012, 0.012, 0.040, rx=5):
            slab("plid", (0.268, 0.218, 0.014), 0.004, (0, 0, 0), M["graphite"], 0.002)
            bbox("plabel", (0.150, 0.085, 0.0006), (0, -0.012, 0.0142), M["enamel"], 0)
        bbox("psheet", (0.230, 0.180, 0.006), (-0.004, -0.020, 0.036), M["enamel"], 0.0005)


def enlarger():
    """放大机：横着照，光打在墙上那块白板上。旋钮和按钮在朝着人的这一面。"""
    x, z = EASEL[0], BENCH
    with at(x, -0.340, z):
        slab("en_foot", (0.230, 0.300, 0.016), 0.030, (0, 0, 0), M["graphite"], 0.003)
        for s in (-1, 1):
            cyl("en_leg", 0.010, 0.050, (s * 0.080, 0.02, 0.014), M["chrome"], n=20)
        slab("en_body", (0.206, 0.226, 0.128), 0.026, (0, -0.010, 0.056), M["shell"], 0.008, 4)
        bbox("en_band", (0.208, 0.150, 0.010), (0, -0.010, 0.100), M["violet"], 0.002)
        for i in range(6):
            bbox("en_vent", (0.120, 0.006, 0.0026), (0, 0.030 + i * 0.013, 0.1838), M["gasket"], 0)
        cyl("en_house", 0.056, 0.040, (0, -0.046, 0.183), M["graphite"], n=56, bevel=0.006, seg=3)
        for i in range(5):  # 风琴一样的皮腔，再到镜头
            bbox("en_bellow", (0.110 - i * 0.012, 0.011, 0.090 - i * 0.010), (0, 0.112 + i * 0.013, 0.074 + i * 0.005), M["rubber"], 0.004)
        cyl("en_lens", 0.030, 0.040, (0, 0.172, 0.121), M["gun"], (0, 1, 0.14), n=48, bevel=0.003)
        group(cyl("en_glass", 0.021, 0.002, (0, 0.2115, 0.1268), glow("en_glass", "#fff2dc", 60), (0, 1, 0.14), n=40, bevel=0), "gal")
        slab("en_slot", (0.120, 0.010, 0.016), 0.004, (0, 0.092, 0.182), M["gasket"], 0.002)
        # 背面：旋钮（网页上再画一根指针）、按钮
        cyl("en_knob0", 0.040, 0.004, (-0.044, -0.1235, 0.112), M["graphite"], (0, -1, 0), n=64, bevel=0.001)
        cyl("en_knob", 0.031, 0.022, (-0.044, -0.127, 0.112), M["alu"], (0, -1, 0), r2=0.029, n=64, bevel=0.003, seg=3)
        for i in range(28):
            a = math.tau * i / 28
            rod("en_rib", (-0.044 + 0.0305 * math.cos(a), -0.128, 0.112 + 0.0305 * math.sin(a)), (-0.044 + 0.0290 * math.cos(a), -0.146, 0.112 + 0.0290 * math.sin(a)), 0.0012, M["chrome"], n=8)
        cyl("en_btn0", 0.021, 0.004, (0.052, -0.1235, 0.112), M["graphite"], (0, -1, 0), n=48, bevel=0.001)
        cyl("en_btn", 0.0150, 0.010, (0.052, -0.127, 0.112), M["mugred"], (0, -1, 0), n=48, bevel=0.003, seg=3)
    # 墙上的白板，四个角各一个夹子
    ex, ez, w, h = EASEL
    bbox("easel", (w + 0.040, 0.012, h + 0.040), (ex, -0.012, ez - h / 2 - 0.020), M["graphite"], 0.003)
    bbox("easel_w", (w, 0.003, h), (ex, -0.0195, ez - h / 2), M["enamel"], 0.0008)
    for s in (-1, 1):
        for q in (-1, 1):
            bbox("easel_clip", (0.030, 0.008, 0.012), (ex + s * (w / 2 - 0.004), -0.0225, ez + q * (h / 2 - 0.002) - 0.006), M["chrome"], 0.002)
    area("beam", (ex, -0.120, BENCH + 0.125), (ex, -0.02, ez), 0.045, "#fff0d8", 1.5, "gal", 95)


def shelf_front():
    y = -0.082
    bbox("shelf", (1.560, 0.150, 0.022), (-0.500, y, 1.690), left.W["oak_h"], 0.002)
    for x in (-1.18, -0.50, 0.20):
        bbox("bracket", (0.014, 0.120, 0.050), (x, y + 0.01, 1.640), M["gun"], 0.002)
    r = random.Random(3)
    x = -1.200
    while x < 0.16:
        w, h = r.choice(((0.036, 0.140), (0.044, 0.176), (0.030, 0.112), (0.048, 0.150)))
        if x + 2 * w > 0.25:
            break
        cx = x + w
        mat = r.choice((M["amber"], M["amber"], M["amber"], M["bottle"], M["enamel"]))
        lathe("flask", [(0, 0), (w - 0.004, 0), (w, 0.005), (w, h * 0.66), (w * 0.86, h * 0.74), (w * 0.36, h * 0.84), (w * 0.34, h * 0.96)], (cx, y, 1.712), mat)
        cyl("flask_cap", w * 0.42, h * 0.10, (cx, y, 1.712 + h * 0.93), M["gasket"], n=32, bevel=0.002)
        bbox("flask_label", (w * 1.25, 0.0012, h * 0.30), (cx, y - w * 1.002, 1.712 + h * 0.20), M["paper"], 0)
        x += 2 * w + r.uniform(0.012, 0.034)
    # 晾照片的绳子，中间给底片留一段空
    p, q = (-X, -0.350, 1.985), (X, -0.350, 1.960)
    tube("dry", droop(p, q, 0.050, 15), 0.0018, M["gasket"])
    for i, x in enumerate((-1.10, -0.93, -0.74, -0.57, -0.38, -0.20, 0.72, 0.90, 1.08)):
        t = (x + X) / (2 * X)
        z = p[2] + (q[2] - p[2]) * t - 0.050 * 4 * t * (1 - t)
        w = 0.128
        pola((3, 7, 14, 1, 22, 9, 5, 26, 10)[i], w, (x, -0.352, z - w * 0.64), rot(ry=R.uniform(-3, 3), rz=R.uniform(-6, 6)))
        for s in (-0.3, 0.3):
            bbox("peg", (0.009, 0.012, 0.030), (x + s * w, -0.350, z - 0.020), M["wood"], 0.001)
    # 停在八点前一分钟的定时钟
    with at(-1.080, -0.018, 1.360):
        cyl("timer", 0.094, 0.030, (0, 0.010, 0), M["mugred"], (0, -1, 0), n=72, bevel=0.006, seg=3)
        cyl("dial", 0.080, 0.002, (0, -0.0200, 0), M["enamel"], (0, -1, 0), n=72, bevel=0)
        for i in range(12):
            a = math.tau * i / 12
            bbox("tick", (0.0040 if i % 3 else 0.0075, 0.001, 0.012), (0.066 * math.sin(a), -0.0226, 0.066 * math.cos(a) - 0.006), M["gasket"], 0, m=None)
        for a, L, w in ((239.5, 0.040, 0.0030), (354, 0.058, 0.0020)):
            b = math.radians(a)
            rod("hand", (0, -0.0245, 0), (L * math.sin(b), -0.0245, L * math.cos(b)), w, M["gasket"], n=10)
        cyl("pin", 0.005, 0.005, (0, -0.0225, 0), M["mugred"], (0, -1, 0), n=20)


def safelight():
    """吊着的安全灯：一屋子只有它的红光。"""
    with at(0.300, -0.560 - 0.0, 0):
        pass
    x, y, z = 0.330, YF - 0.620, 1.985
    rod("cord", (x, y, z + 0.10), (x, y, H), 0.0040, M["rubber"], n=10)
    lathe("shade", [(0.118, 0.000), (0.112, 0.012), (0.058, 0.078), (0.030, 0.100), (0.0, 0.102)], (x, y, z), M["graphite"], smooth=60)
    b = blob("bulb", (0.046, 0.046, 0.044), (x, y, z + 0.018), glow("bulb", "#ff0000", 34), n=48, k=24)
    group(b, "neon")
    b.visible_shadow = False
    area("safe", (x, y, z - 0.03), (x, y, 0), 0.10, "#ff0000", 21, "neon", 180)
    area("safe_up", (x, y, z + 0.02), (x - 0.3, y - 0.8, H), 0.10, "#ff0000", 2.2, "neon", 180)
    # 门头上还有一盏小的，照着身后
    with wall("back"):
        slab("lamp2", (0.110, 0.050, 0.060), 0.012, (0, -0.030, 2.115), M["graphite"], 0.005)
        group(slab("lamp2_glass", (0.092, 0.010, 0.040), 0.004, (0, -0.058, 2.124), glow("lamp2", "#ff0000", 14), 0.003), "neon")
        area("safe2", (0, -0.10, 2.13), (0, -1.0, 0.9), 0.10, "#ff0000", 11, "neon", 170)


# ------------------------------------------------------------------ 钉满照片的墙
STAR = (0.0, 1.360, 0.475)                       # 七张照片围成的一圈：中心 x、z，半径
BOX = (0.250, 0.310)                             # 正中间的玻璃框，里面是那半封信


def photos():
    x0, x1, z0, z1 = -1.235, 1.235, 0.560, 2.175
    bbox("board", (x1 - x0 + 0.05, 0.022, z1 - z0 + 0.05), ((x0 + x1) / 2, -0.011, z0 - 0.025), M["cork"], 0.002)
    for a, b, w, h in (((x0 + x1) / 2, z0 - 0.045, x1 - x0 + 0.09, 0.030), ((x0 + x1) / 2, z1 + 0.018, x1 - x0 + 0.09, 0.030)):
        bbox("frame", (w, 0.030, h), (a, -0.015, b), left.W["oak_h"], 0.003)
    for x in (x0 - 0.032, x1 + 0.032):
        bbox("frame", (0.030, 0.030, z1 - z0 + 0.09), (x, -0.015, z0 - 0.045), left.W["oak_v"], 0.003)
    cx, cz, rad = STAR
    r, put, n = random.Random(21), [], 0
    for _ in range(9000):
        w = r.uniform(0.098, 0.150)
        x, z = r.uniform(x0 + w * 0.45, x1 - w * 0.45), r.uniform(z0 + w * 0.5, z1 - w * 0.5)
        if math.hypot(x - cx, (z - cz) * 1.02) < rad + 0.128 + w * 0.5 or any(math.hypot(x - a, z - b) < (w + c) * 0.46 for a, b, c in put):
            continue
        put.append((x, z, w))
        turn = r.uniform(-9, 9)
        pola(n, w, (x, -0.0235 - n * 0.00006, z), rot(ry=turn))
        cyl("pin", 0.0042, 0.0070, (x + 0.02 * w * math.sin(turn), -0.024, z + w * 0.56), M["thread"], (0, -1, 0), n=16, bevel=0.001)
        n += 1
        if n > 96:
            break
    print("墙上", n, "张")
    WALL.extend([round(-K.EYE[1] + x, 4), round(z, 4), i % len(POLA) % 12] for i, (x, z, _) in enumerate(put))   # 网页里点到哪张就放大哪张：横、竖、是十二张里的第几张
    # 四角的照片之间也牵着线
    far = [p for p in put if math.hypot(p[0] - cx, p[1] - cz) > rad + 0.30]
    for i in range(0, len(far) - 1, 3):
        a = far[i]
        b = min(far[i + 1:], key=lambda p: abs(math.hypot(p[0] - a[0], p[1] - a[1]) - 0.26))
        if math.hypot(a[0] - b[0], a[1] - b[1]) < 0.42:
            tube("yarn", droop((a[0], -0.031, a[1] + a[2] * 0.56), (b[0], -0.031, b[1] + b[2] * 0.56), 0.008, 7), 0.0011, M["thread"])
    # 正中的玻璃框：深色绒底
    w, h = BOX
    bbox("case", (w, 0.004, h), (cx, -0.024, cz - h / 2), M["velvet"], 0)
    for s in (-1, 1):
        bbox("case_side", (0.018, 0.034, h + 0.036), (cx + s * (w / 2 + 0.009), -0.039, cz - h / 2 - 0.018), left.W["gold"], 0.003)
        bbox("case_bar", (w, 0.034, 0.018), (cx, -0.039, cz + s * (h / 2 + 0.009) - 0.009), left.W["gold"], 0.003)


# ------------------------------------------------------------------ 罐子、小屏幕、她的窝
JARS = (-0.780, -0.390, 0.0, 0.390, 0.780)
JAR_Z = 1.215
KEEP = ("mug", "bottle", "duck", "cactus", "cap")  # 从左到右罐子里是什么。日期由网页写在标签上


def keepsake(k):
    if k == "mug":
        lathe("mug", [(0, 0), (0.030, 0), (0.034, 0.004), (0.035, 0.080), (0.0320, 0.080), (0.0305, 0.010), (0, 0.010)], (0, 0, 0), M["mugred"])
        with at(0.040, 0, 0.042):
            ring("mug_ear", 0.020, 0.0048, (0, 0, 0), M["mugred"], (0, 1, 0), 40, 10)
    if k == "bottle":
        lathe("btl", [(0, 0), (0.026, 0), (0.029, 0.004), (0.029, 0.110), (0.026, 0.120), (0.016, 0.126), (0.016, 0.134)], (0, 0, 0), M["bottle"])
        cyl("btl_cap", 0.0185, 0.020, (0, 0, 0.133), M["graphite"], n=40, bevel=0.003)
        ring("btl_loop", 0.012, 0.003, (0, 0, 0.160), M["graphite"], (0, 1, 0), 32, 8)
    if k == "duck":
        with at(0, 0, 0, rz=-32):
            blob("dk", (0.047, 0.036, 0.030), (0, 0, 0.030), M["duck"], power=0.92)
            blob("dk", (0.0275, 0.0265, 0.0265), (-0.022, 0, 0.076), M["duck"])
            mesh("dk_tail", [(0.030, -0.014, 0.036), (0.030, 0.014, 0.036), (0.062, 0, 0.060), (0.038, 0, 0.026)], [(0, 1, 2), (1, 3, 2), (3, 0, 2), (0, 3, 1)], M["duck"], bevel=0.004)
            blob("dk_bill", (0.0150, 0.0130, 0.0050), (-0.052, 0, 0.072), M["orange"], n=24, k=12)
            for s in (-1, 1):
                blob("dk_eye", (0.0040, 0.0030, 0.0050), (-0.037, s * 0.0190, 0.085), M["gasket"], n=16, k=8)
                blob("dk_wing", (0.024, 0.007, 0.015), (0.010, s * 0.034, 0.034), M["duck"], n=28, k=12)
    if k == "cactus":
        lathe("pot", [(0, 0), (0.026, 0), (0.028, 0.004), (0.036, 0.046), (0.037, 0.052), (0.033, 0.052), (0.031, 0.044), (0, 0.042)], (0, 0, 0), M["enamel"])
        n, v, f = 60, [], []
        for j in range(17):
            a = -0.9 + (math.pi / 2 + 0.9) * j / 16
            for i in range(n):
                b = math.tau * i / n
                q = 0.034 * math.cos(a) * (1 + 0.13 * math.cos(12 * b))
                v.append((q * math.cos(b), q * math.sin(b), 0.074 + 0.036 * math.sin(a)))
        f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(16) for i in range(n)]
        mesh("cactus", v, f, M["cactus"], angle=180)
        for i in range(12):
            for j in range(5):
                a, b = -0.35 + j * 0.38, math.tau * i / 12
                p = Vector((0.0385 * math.cos(a) * math.cos(b), 0.0385 * math.cos(a) * math.sin(b), 0.074 + 0.0365 * math.sin(a)))
                rod("spine", p, p + Vector((math.cos(a) * math.cos(b), math.cos(a) * math.sin(b), math.sin(a) + 0.3)) * 0.0085, 0.0005, M["enamel"], n=5)
    if k == "cap":
        prof = [(0.050, 0.000), (0.054, 0.004), (0.054, 0.026), (0.050, 0.030), (0.0505, 0.034)] + [(0.0505 * math.cos(a), 0.034 + 0.062 * math.sin(a)) for a in (math.pi / 2 * i / 12 for i in range(1, 12))] + [(0.0, 0.096)]
        lathe("beanie", prof, (0, 0, 0), M["knit"], smooth=60)
        for i in range(36):
            a = math.tau * i / 36
            rod("rib", (0.0545 * math.cos(a), 0.0545 * math.sin(a), 0.004), (0.0545 * math.cos(a), 0.0545 * math.sin(a), 0.026), 0.0022, M["knit"], n=8)
        blob("pom", (0.022, 0.022, 0.021), (0, 0, 0.112), M["knit"], n=32, k=16)


def jars():
    y = -0.130
    bbox("jshelf", (2.360, 0.250, 0.024), (0, y + 0.004, JAR_Z - 0.024), left.W["oak_h"], 0.002)
    for x in (-1.08, 0, 1.08):
        bbox("jbracket", (0.016, 0.200, 0.060), (x, y + 0.02, JAR_Z - 0.084), M["gun"], 0.002)
    for x, k in zip(JARS, KEEP):
        with at(x, y, JAR_Z):
            cyl("jbase", 0.086, 0.014, (0, 0, 0), left.W["oak_h"], r2=0.083, n=64, bevel=0.003)
            with at(0, 0, 0.014):
                keepsake(k)
            prof = [(0.076, 0.014), (0.076, 0.150)] + [(0.076 * math.cos(a), 0.150 + 0.072 * math.sin(a)) for a in (math.pi / 2 * i / 14 for i in range(1, 14))] + [(0.0, 0.222)]
            g = lathe("bell", prof, (0, 0, 0), M["glass"], smooth=180, n=96)
            g.visible_shadow = False
            blob("bell_knob", (0.010, 0.010, 0.010), (0, 0, 0.231), left.W["gold"], n=28, k=14)
            slab("jtag", (0.108, 0.003, 0.052), 0.003, (0, -0.100, -0.046), M["enamel"], 0.0006)
    # 上面一层：旧相机、胶卷筒、装照片的盒子
    yy = -0.105
    bbox("jshelf", (2.360, 0.190, 0.022), (0, yy, 1.640), left.W["oak_h"], 0.002)
    left.camera(-0.960, yy, 1.662, turn=10)
    left.camera(-0.300, yy, 1.662, turn=-16)
    left.camera(0.880, yy, 1.662, turn=20)
    r = random.Random(8)
    for i in range(9):
        a, b = divmod(i, 5)
        x = -0.790 + b * 0.046 + a * 0.023
        cyl("roll", 0.0205, 0.050, (x, yy - 0.01, 1.662 + a * 0.050), r.choice((M["gasket"], M["graphite"], M["mugred"], M["duck"])), n=36, bevel=0.002)
    for x, w, h, mt in ((0.020, 0.240, 0.110, "violet"), (0.300, 0.220, 0.130, "graphite"), (0.556, 0.200, 0.095, "pink")):
        bbox("pbx", (w, 0.150, h), (x, yy, 1.662), M[mt], 0.003)
        bbox("pbx_lid", (w + 0.006, 0.156, 0.028), (x, yy, 1.662 + h - 0.020), M[mt], 0.003)
        bbox("pbx_label", (0.080, 0.0012, 0.034), (x, yy - 0.0795, 1.662 + h * 0.32), M["paper"], 0)
    back.cat_plush(0.180, yy - 0.012, 1.662 + 0.130 + 0.012 - 0.022, 0.052)


SCREENS = ((-0.440, 5), (0.0, 0), (0.440, -5))    # 三块小屏幕：x，转多少度
SCREEN_Z, SCREEN_W, SCREEN_H = 0.830, 0.330, 0.220


def nest():
    bbox("cab", (1.420, 0.330, 0.560), (0, -0.175, 0.030), M["graphite"], 0.004)
    slab("cab_top", (1.450, 0.350, 0.022), 0.008, (0, -0.180, 0.590), left.W["oak_h"], 0.003)
    for i in range(3):
        bbox("cab_door", (0.460, 0.016, 0.500), ((i - 1) * 0.470, -0.345, 0.050), M["wall"], 0.003)
        slab("cab_grip", (0.080, 0.010, 0.010), 0.004, ((i - 1) * 0.470, -0.358, 0.500), left.W["gold"], 0.002)
    for x, turn in SCREENS:
        with at(x, -0.215, 0.612, rz=turn):
            slab("mon_foot", (0.140, 0.110, 0.008), 0.010, (0, 0, 0), M["graphite"], 0.002)
            bbox("mon_neck", (0.034, 0.014, 0.120), (0, 0.030, 0.006), M["graphite"], 0.002)
            slab("mon_case", (SCREEN_W + 0.026, 0.030, SCREEN_H + 0.026), 0.008, (0, 0, SCREEN_Z - 0.612 - SCREEN_H / 2 - 0.013), M["graphite"], 0.004)
            group(bbox("mon_lcd", (SCREEN_W, 0.0012, SCREEN_H), (0, -0.0156, SCREEN_Z - 0.612 - SCREEN_H / 2), glow("mon_lcd", "#ffffff", 0.9), 0), "tv")
    for x0, x1 in ((-0.440, 0.0), (0.0, 0.440)):
        tube("mon_wire", droop((x0, -0.13, 0.70), (x1, -0.13, 0.70), 0.06, 7, 0.01, 4), 0.003, M["rubber"])
    decal("tally", TEX / "tally0.png", 0.940, (0.0, -0.0015, 1.935), rough=0.9)
    # 屋角：她平时蹲着看屏幕的地方
    with at(-1.000, -0.290, 0, rz=18):
        back.load_soft("cushion", back._fabric("fabric_pink", "#cf6a9f", "#ea9cc4"), Matrix.Translation((0, 0, 0.075)) @ rot(rx=2), (1.25, 1.25, 0.95))
        back.load_soft("pillow", back._fabric("fabric_lilac", "#a493e6", "#c5b8f4"), Matrix.Translation((-0.02, 0.170, 0.260)) @ rot(rx=70), (0.74, 0.80, 0.60))
    back.cat_plush(-1.030, -0.330, 0.145, 0.100)


# ------------------------------------------------------------------ 进来的那扇门
def door():
    w, h = 0.800, 1.960
    for s in (-1, 1):
        bbox("jamb", (0.060, 0.060, h + 0.050), (s * (w / 2 + 0.030), -0.020, 0), M["gun"], 0.004)
    bbox("lintel", (w + 0.120, 0.060, 0.055), (0, -0.020, h), M["gun"], 0.004)
    bbox("leaf", (w - 0.008, 0.036, h - 0.012), (0, -0.018, 0.008), M["wall"], 0.004)
    for z, k in ((0.090, 0.700), (1.000, 0.860)):
        bbox("field", (w - 0.150, 0.010, k), (0, -0.038, z), M["wall"], 0.006)
    for z in (0.260, 1.700):
        cyl("hinge", 0.011, 0.100, (-w / 2 + 0.004, -0.046, z), M["chrome"], n=24, bevel=0.002)
    slab("plate", (0.050, 0.008, 0.190), 0.004, (w / 2 - 0.058, -0.038, 0.930), M["alu"], 0.002)
    rod("lever0", (w / 2 - 0.058, -0.040, 1.040), (w / 2 - 0.058, -0.086, 1.040), 0.010, M["alu"], n=28)
    rod("lever", (w / 2 - 0.050, -0.084, 1.040), (w / 2 - 0.176, -0.084, 1.040), 0.0090, M["alu"], n=28, bevel=0.002)
    # 猫洞
    slab("flap0", (0.260, 0.012, 0.270), 0.004, (0, -0.052, 0.120), M["graphite"], 0.003)
    slab("flap", (0.208, 0.008, 0.216), 0.004, (0, -0.060, 0.148), M["shell"], 0.003)
    decal("flap_paw", K.PROPS / "key_paw.png", 0.080, (0, -0.0660, 0.256))
    decal("scratch", TEX / "scratch.png", 0.560, (0.060, -0.0505, 0.560), rough=0.7)
    decal("tally", TEX / "tally1.png", 0.560, (-0.890, -0.0015, 1.300), rough=0.9)
    decal("tally", TEX / "tally2.png", 0.560, (0.890, -0.0015, 1.300), rough=0.9)
    for i, (x, z) in enumerate(((-1.12, 0.46), (-0.76, 0.40), (0.80, 0.42), (1.12, 0.50))):
        pola(30 + i, 0.13, (x, -0.003, z), rot(ry=R.uniform(-8, 8)))


# ------------------------------------------------------------------ 平光：手电照着的时候，东西本来是什么颜色
def flat():
    ex, ey, ez = K.EYE
    area("flat_top", (0, (YF + YB) / 2, H - 0.05), (0, (YF + YB) / 2, 0), 1.9, "#ffffff", 13, "city", 180)
    for x, y in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        area("flat_eye", (ex + x * 0.12, ey + y * 0.12, ez + 0.22), (ex + x, ey + y, ez - 0.10), 0.32, "#ffffff", 3.4, "city", 170)
    area("flat_down", (ex, ey, ez - 0.25), (ex, ey, 0), 0.30, "#ffffff", 2.0, "city", 170)
    for ob in bpy.data.objects:                  # 玻璃罩、瓷砖上不要映出这几盏灯
        if ob.type == "LIGHT" and ob.name.startswith("flat"):
            ob.visible_glossy = False


mats()
shell()
ceiling()
floor()
safelight()
with wall("front"):
    bench()
    for x_ in TRAYS:
        tray(x_)
    paperbox()
    enlarger()
    shelf_front()
with wall("right"):
    photos()
with wall("left"):
    jars()
    nest()
with wall("back"):
    door()
flat()


def web(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def marks():
    """网页要用的位置（y 朝上，-z 朝里），写进 src/den.json。"""
    out = dict(box=[-X, 0, -YF, X, H, -YB], wall=WALL)
    with wall("front"):
        out["trays"] = [web(K.mark(x, -0.300, BENCH + 0.038)) for x in TRAYS]
        out["paper"] = web(K.mark(-1.080, -0.300, BENCH + 0.030))
        out["easel"] = [*web(K.mark(EASEL[0], -0.0225, EASEL[1])), EASEL[2], EASEL[3]]
        out["knob"], out["button"] = web(K.mark(EASEL[0] - 0.044, -0.340 - 0.150, BENCH + 0.112)), web(K.mark(EASEL[0] + 0.052, -0.340 - 0.140, BENCH + 0.112))
        out["slot"] = web(K.mark(EASEL[0], -0.300, BENCH + 0.150))
        out["film"], out["poster"] = web(K.mark(0.385, -0.352, 1.720)), web(K.mark(-0.235, -0.010, 1.390))
    with wall("right"):
        cx, cz, rad = STAR
        out["pins"] = [web(K.mark(cx + rad * math.sin(math.tau * i / 7), -0.034, cz + rad * math.cos(math.tau * i / 7))) for i in range(7)]
        out["case"] = [*web(K.mark(cx, -0.030, cz)), *BOX]
    with wall("left"):
        out["jars"] = [web(K.mark(x, -0.130, JAR_Z + 0.110)) for x in JARS]
        out["tags"] = [web(K.mark(x, -0.2325, JAR_Z - 0.020)) for x in JARS]
        out["screens"] = []
        for x, turn in SCREENS:
            with at(x, -0.215, 0.612, rz=turn):
                out["screens"].append([*web(K.mark(0, -0.0170, SCREEN_Z - 0.612)), turn])
        out["screen"] = [SCREEN_W, SCREEN_H]
    with wall("back"):
        out["door"], out["handle"] = web(K.mark(0, -0.040, 0.98)), web(K.mark(0.280, -0.084, 1.040))
        out["list"], out["lock"] = web(K.mark(-0.175, -0.0505, 1.660)), web(K.mark(0, -0.0505, 1.300))
    json.dump(out, open(HERE.parent / "src" / "den.json", "w"), separators=(",", ":"))
    print("MARKS", len(out))


marks()
scene.render.use_persistent_data = True
if ARGS[0] == "marks":
    pass
elif ARGS[0] == "preview":
    scene.cycles.samples = int(ARGS[1])
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGB"
    scene.view_settings.view_transform = "AgX"
    only = next((a[5:] for a in ARGS if a.startswith("only=")), "neon")
    for li in [o for o in bpy.data.objects if o.type == "LIGHT" or o.lightgroup in GROUPS]:   # 只开一组灯看效果
        li.hide_render = li.lightgroup not in only.split(",")
    for spec in [a for a in ARGS[2:] if not a.startswith("only=")]:
        name, w, look, crop = spec.split(":")
        yaw, pitch = (float(v) for v in look.split(","))
        tan_camera(scene, K.EYE, *[float(v) for v in crop.split(",")], int(w), yaw=yaw, pitch=pitch)
        scene.render.filepath = str(OUT / f"_{name}.png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"PREVIEW {name} {time.time() - t:.1f}s")
else:
    for name in ARGS[1].split(","):
        yaw, pitch = FACES[name]
        size = round(SIZE.get(name, 2048) * (float(ARGS[3]) if len(ARGS) > 3 else 1))
        tan_camera(scene, K.EYE, -E, E, -E, E, size, yaw=yaw, pitch=pitch)
        vl = bpy.context.view_layer
        scene.cycles.samples, scene.cycles.use_denoising = int(ARGS[2]), False
        scene.render.compositor_denoise_device = "GPU"
        vl.cycles.denoising_store_passes = True
        scene.use_nodes = True
        nt = scene.node_tree
        nt.nodes.clear()
        rl, fo = nt.nodes.new("CompositorNodeRLayers"), nt.nodes.new("CompositorNodeOutputFile")
        fo.base_path = str(OUT)
        fo.format.file_format, fo.format.color_depth = "OPEN_EXR", "16"
        fo.file_slots.clear()
        for g_ in GROUPS:
            dn = nt.nodes.new("CompositorNodeDenoise")
            dn.prefilter = "ACCURATE"
            for a, b in ((f"Combined_{g_}", "Image"), ("Denoising Normal", "Normal"), ("Denoising Albedo", "Albedo")):
                nt.links.new(rl.outputs[a], dn.inputs[b])
            fo.file_slots.new(f"face_{name}_{g_}_")
            nt.links.new(dn.outputs[0], fo.inputs[-1])
        t = time.time()
        bpy.ops.render.render(write_still=False)
        print(f"FACE {name} {size} {time.time() - t:.0f}s")
