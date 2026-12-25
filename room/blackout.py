"""停电解谜（src/blackout.js）里的道具：物品栏里的图标。玩偶在 plush.py。背景透明，材质和屋里的东西用同一套。

python room/blackout.py paint                                        画便签
blender -b --factory-startup -P room/blackout.py -- 采样 [only=torch,ram]
python room/blackout.py                                              裁边、压成 public/blackout/*.webp
"""
import math
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / ".build" / "blackout"

try:
    import bpy
except ImportError:
    bpy = None

SIZE = 440  # 图标出图多大


def pack():
    from PIL import Image
    pub = HERE.parent / "public" / "blackout"
    pub.mkdir(parents=True, exist_ok=True)
    for p in sorted(OUT.glob("[!_]*.png")):
        im = Image.open(p).convert("RGBA")
        a, b, c, d = im.getchannel("A").point(lambda v: 255 if v > 6 else 0).getbbox()
        s, x, y = max(c - a, d - b) * 1.06, (a + c) / 2, (b + d) / 2
        im = im.crop(tuple(round(v) for v in (x - s / 2, y - s / 2, x + s / 2, y + s / 2))).resize((256, 256), Image.LANCZOS)
        im.save(pub / f"{p.stem}.webp", quality=86, method=6)
        print(p.stem, im.size, round((pub / f"{p.stem}.webp").stat().st_size / 1000, 1), "KB")


def doodle(path):
    """便签：灯底下是空白的，只有角上一弯小月亮。"""
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (512, 512), "#ffd968")
    d = ImageDraw.Draw(im)
    d.ellipse((392, 392, 460, 460), fill="#3a2a6a")
    d.ellipse((374, 380, 438, 444), fill="#ffd968")
    im.save(path)


if bpy is None:
    OUT.mkdir(parents=True, exist_ok=True)
    doodle(OUT / "_note.png") if "paint" in sys.argv else pack()
    sys.exit()

sys.path.insert(0, str(HERE))
import kit as K  # noqa: E402
import back  # noqa: E402
import left  # noqa: E402
from blendkit import Mat, emitter, reset, srgb  # noqa: E402
from kit import M, at, bbox, cyl, mesh, ring, rot, slab, tube  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
ONLY = next((a[5:].split(",") for a in ARGS if a.startswith("only=")), None)
OUT.mkdir(parents=True, exist_ok=True)


def torch():
    """手电筒：石墨色的筒身，淡紫的按钮，头朝左上。"""
    with at(0, 0, 0, ry=-52, rz=18):
        body = M["graphite"]
        cyl("t_tail", 0.0155, 0.010, (0, 0, -0.066), body, n=72, bevel=0.002)
        cyl("t_body", 0.0148, 0.078, (0, 0, -0.056), body, n=72, bevel=0.0008)
        for i in range(9):
            ring("t_grip", 0.0149, 0.0011, (0, 0, -0.040 + i * 0.0052), M["gasket"], n=72, k=8)
        ring("t_band", 0.0152, 0.0013, (0, 0, 0.012), M["lilac"], n=72, k=8)
        cyl("t_neck", 0.0150, 0.016, (0, 0, 0.022), body, r2=0.0232, n=72, bevel=0.0006)
        cyl("t_head", 0.0232, 0.026, (0, 0, 0.038), body, n=72, bevel=0.0022)
        for i in range(12):
            a = math.tau * i / 12
            bbox("t_fin", (0.0030, 0.0030, 0.014), (0.0228 * math.cos(a), 0.0228 * math.sin(a), 0.043), body, 0.0006, m=rot(rz=math.degrees(a)))
        ring("t_rim", 0.0218, 0.0016, (0, 0, 0.0645), M["alu"], n=72, k=10)
        cyl("t_lens", 0.0205, 0.0010, (0, 0, 0.0630), emitter("t_light", srgb("#fff3d6"), 3.2), n=72, bevel=0)
        slab("t_btn", (0.0075, 0.0125, 0.0030), 0.0034, (0, -0.0158, 0.0045), M["lilac"], 0.0008, m=rot(rx=90))


def cells():
    """两节五号电池，一正一反。"""
    wrap, tip = M["violet"], M["alu"]
    for x, z, a, flip in ((-0.0092, 0.0, -10, 1), (0.0100, -0.002, 8, -1)):
        with at(x, 0, z, ry=a), K.local(Matrix.Scale(flip, 4, (0, 0, 1)) if flip > 0 else rot(rx=180)):
            cyl("c_body", 0.0072, 0.0290, (0, 0, -0.0235), wrap, n=64, bevel=0.0006)
            cyl("c_top", 0.00722, 0.0165, (0, 0, 0.0055), M["pink"], n=64, bevel=0.0006)
            cyl("c_cap", 0.0068, 0.0012, (0, 0, 0.0220), tip, n=64, bevel=0.0003)
            cyl("c_tip", 0.0027, 0.0022, (0, 0, 0.0232), tip, n=40, bevel=0.0007)
            cyl("c_end", 0.0066, 0.0010, (0, 0, -0.0245), tip, n=64, bevel=0.0003)


def cable():
    """盘起来的网线，两头是水晶头。"""
    teal = Mat("net").pbr(base=srgb("#28b8c8"), rough=0.42, spec=0.45)
    clear = Mat("plug").pbr(base=(0.80, 0.84, 0.92), rough=0.12, trans=0.75, ior=1.45, spec=0.6)
    gold = Mat("pin").pbr(base=(0.95, 0.66, 0.24), metal=1.0, rough=0.25)
    pts, turns = [], 4
    for i in range(turns * 24 + 1):
        a, t = math.tau * i / 24, i / (turns * 24)
        r = 0.040 + 0.0042 * math.sin(i * 0.9) + 0.004 * (t - 0.5)
        pts.append((r * math.cos(a), -0.008 + 0.016 * t + 0.002 * math.sin(i * 1.7), r * 0.86 * math.sin(a)))
    a, b = pts[0], pts[-1]
    lead = [(0.030, -0.020, -0.052), (0.044, -0.018, -0.034), (a[0], a[1] - 0.006, a[2] - 0.012)]
    tail = [(b[0] + 0.002, b[1], b[2] + 0.012), (0.036, 0.004, 0.036), (0.016, -0.006, 0.054)]
    tube("n_wire", lead + pts + tail, 0.0027, teal, res=10)
    for x in (-0.026, 0.028):  # 扎带
        ring("n_tie", 0.0112, 0.0016, (x, 0, 0.0325 if x < 0 else -0.031), M["violet"], (1, 0, 0.35), n=40, k=8)
    for p, m in (((0.030, -0.020, -0.052), rot(ry=128)), ((0.016, -0.006, 0.054), rot(ry=-58))):
        with K.local(Matrix.Translation(p) @ m):
            bbox("n_plug", (0.0116, 0.0080, 0.0205), (0, 0, 0.0005), clear, 0.0010)
            bbox("n_boot", (0.0092, 0.0066, 0.0100), (0, 0, -0.0090), teal, 0.0016)
            bbox("n_clip", (0.0052, 0.0014, 0.0150), (0, -0.0056, 0.0030), clear, 0.0004, m=rot(rx=-9))
            for i in range(8):
                bbox("n_pin", (0.0006, 0.0006, 0.0060), (-0.0040 + i * 0.00115, 0.0040, 0.0145), gold, 0)


def ram():
    """内存条：带灯的马甲，底下一排金手指，中间偏一点有个缺口。"""
    gold = Mat("finger").pbr(base=(0.95, 0.66, 0.24), metal=1.0, rough=0.22)
    with at(0, 0, 0, ry=-14, rz=24, rx=0):
        L = 0.1334
        for a, b in ((-L / 2, 0.0045), (0.0065, L / 2)):
            bbox("r_pcb", (b - a, 0.0014, 0.0060), ((a + b) / 2, 0, -0.0180), M["pcb"], 0.0003)
        bbox("r_pcb", (L, 0.0014, 0.0240), (0, 0, -0.0125), M["pcb"], 0.0003)
        for i in range(76):
            x = -L / 2 + 0.0032 + i * 0.00170
            if abs(x - 0.0055) > 0.0018:
                bbox("r_pin", (0.0011, 0.0018, 0.0042), (x, 0, -0.0176), gold, 0)
        slab("r_vest", (L - 0.0030, 0.0072, 0.0250), 0.0022, (0, 0, -0.0100), M["shell"], 0.0010)
        for i, x in enumerate((-0.048, -0.040, -0.032, 0.032, 0.040, 0.048)):
            bbox("r_line", (0.0030, 0.0076, 0.0170), (x, 0, -0.0065), M["lilac"], 0.0004, m=rot(ry=18))
        bbox("r_bar", (L - 0.0060, 0.0064, 0.0060), (0, 0, 0.0150), emitter("r_glow", srgb("#b48cff"), 2.6), 0.0016)


def letter():
    """物业通知：信封，爪印火漆。"""
    paper, seal = Mat("envelope").pbr(base=srgb("#efe9f7"), rough=0.72), K.M["pink"]
    with at(0, 0, 0, ry=-9, rz=12):
        w, h = 0.124, 0.080
        bbox("e_body", (w, 0.0022, h), (0, 0, -h / 2), paper, 0.0006)
        flap = [(-w / 2 + 0.001, -0.0018, h / 2 - 0.001), (w / 2 - 0.001, -0.0018, h / 2 - 0.001), (0.004, -0.0032, -0.006), (-0.004, -0.0032, -0.006)]
        mesh("e_flap", flap + [(x, y + 0.0008, z) for x, y, z in flap], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], paper, bevel=0.0004)
        cyl("e_seal", 0.0125, 0.0024, (0, -0.0030, -0.005), seal, (0, -1, 0), n=48, bevel=0.0009)
        for x, z, r in ((0, -0.0078, 0.0042), (-0.0056, -0.0022, 0.0019), (-0.0021, 0.0006, 0.0020), (0.0021, 0.0006, 0.0020), (0.0056, -0.0022, 0.0019)):
            cyl("e_paw", r, 0.0008, (x, -0.0054, z), M["violet"], (0, -1, 0), n=28, bevel=0.0002)


def note():
    """便签：一角翘起来。"""
    png = OUT / "_note.png"
    m = Mat("sticky")
    m.pbr(base=m.image(png, uv=m.node("ShaderNodeUVMap", uv_map="uv").outputs[0], ext="EXTEND").outputs[0], rough=0.8, spec=0.2)
    n, s, v, f, uv = 24, 0.076, [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, w = i / n, j / n
            curl = 0.016 * max(0, (u - w) - 0.25) ** 2 * 1.6 + 0.004 * (1 - w) ** 2
            v.append(((u - 0.5) * s, -curl, (w - 0.5) * s))
            uv.append((u, w))
    for j in range(n):
        for i in range(n):
            k = j * (n + 1) + i
            f.append((k, k + 1, k + n + 2, k + n + 1))
    with at(0, 0, 0, ry=8, rz=14):
        ob = mesh("s_note", v, f, m)
        ly = ob.data.uv_layers.new(name="uv")
        for p in ob.data.polygons:
            for li in p.loop_indices:
                ly.data[li].uv = uv[ob.data.loops[li].vertex_index]


def fish():
    """小鱼干。"""
    skin = Mat("fish").pbr(base=srgb("#c98a4a"), rough=0.42, spec=0.5, coat=0.25)
    dark = Mat("fish_dark").pbr(base=srgb("#7a4a22"), rough=0.5)
    with at(0, 0, 0, ry=24, rz=16):
        n, k, v, f = 26, 18, [], []
        for i in range(n):
            t = i / (n - 1)
            r = 0.0145 * math.sin(math.pi * min(1, t * 1.12) ** 0.72) + 0.0012
            for j in range(k):
                a = math.tau * j / k
                v.append((-0.046 + 0.078 * t, 0.42 * r * math.cos(a), r * math.sin(a) * (1 + 0.06 * math.sin(i * 1.4)) + 0.004 * math.sin(t * 3)))
        f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]
        f += [tuple(range(k)), tuple(range((n - 1) * k + k - 1, (n - 1) * k - 1, -1))]
        mesh("f_body", v, f, skin, angle=60)
        fin = [(0.030, 0, 0.002), (0.054, 0.0006, 0.020), (0.047, 0.0004, 0.002), (0.055, 0.0006, -0.015)]
        mesh("f_tail", fin + [(x, y - 0.0016, z) for x, y, z in fin], [(0, 1, 2), (0, 2, 3), (6, 5, 4), (7, 6, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], dark, bevel=0.0004)
        for i in range(3):  # 两侧浅浅的几道
            bbox("f_rib", (0.0011, 0.0100 - 0.0014 * i, 0.0120 - 0.0022 * i), (-0.010 + i * 0.0085, 0, -0.0030 + 0.0012 * i), dark, 0.0003, m=rot(ry=16))
        cyl("f_eye", 0.0024, 0.0012, (-0.0335, -0.0046, 0.0052), M["gasket"], (0, -1, 0), n=28, bevel=0.0003)


def star():
    """书架上那颗水晶星星，从底座上取下来的。"""
    left.W.setdefault("gold", Mat("gold").pbr(base=(0.86, 0.56, 0.26), metal=1.0, rough=0.24))
    with at(0, 0, 0, rz=20):
        left.faceted_star("item", 0.056, 1.0, tilt=-10)


def camera():
    """书架上的相机。"""
    left.camera(0, 0, -0.044, turn=-24)


def pawhand():
    """举起来的小爪子，粉色肉垫朝外。"""
    from left import blob
    fur, bean = back._fabric("plush", "#9a86ea", "#c0b0fa"), back._fabric("plush_pink", "#f0a3c4", "#fac6da")
    blob("p_arm", (0.036, 0.026, 0.046), (0, 0.006, -0.050), fur, power=0.8)
    blob("p_palm", (0.050, 0.030, 0.042), (0, 0, 0.0), fur, power=0.9)
    for x, z, k in ((-0.036, 0.026, 0.92), (-0.0135, 0.041, 1.0), (0.0135, 0.041, 1.0), (0.036, 0.026, 0.92)):
        blob("p_toe", (0.0165 * k, 0.0190 * k, 0.0175 * k), (x, -0.003, z), fur)
        blob("p_bean", (0.0088 * k, 0.0050, 0.0100 * k), (x, -0.0200 * k, z + 0.002), bean, n=28, k=14)
    blob("p_pad", (0.0215, 0.0075, 0.0160), (0, -0.0275, -0.004), bean, n=40, k=20)
    for x in (-0.0105, 0.0105):
        blob("p_pad", (0.0125, 0.0070, 0.0110), (x, -0.0270, -0.0135), bean, n=32, k=16)


def key():
    """小铜钥匙，拴着红线。"""
    brass, red = Mat("brass").pbr(base=(0.78, 0.50, 0.18), metal=1.0, rough=0.26), Mat("yarn").pbr(base=(0.62, 0.014, 0.024), rough=0.5)
    with at(0, 0, 0, ry=38, rz=14):
        for x, z in ((-0.0085, 0.034), (0.0085, 0.034), (0, 0.047)):
            ring("k_bow", 0.0090, 0.0024, (x, 0, z), brass, (0, 1, 0), n=48, k=14)
        cyl("k_neck", 0.0046, 0.010, (0, 0, 0.018), brass, r2=0.0062, n=40, bevel=0.001)
        cyl("k_stem", 0.0032, 0.066, (0, 0, -0.046), brass, n=40, bevel=0.0008)
        ring("k_ring", 0.0042, 0.0012, (0, 0, 0.010), brass, n=40, k=8)
        for z, w in ((-0.040, 0.0170), (-0.029, 0.0125)):
            bbox("k_bit", (w, 0.0032, 0.0072), (w / 2, 0, z), brass, 0.0007)
        bbox("k_tooth", (0.0050, 0.0034, 0.0050), (0.0150, 0, -0.0340), brass, 0.0006)
        tube("k_yarn", [(0, -0.004, 0.047), (-0.012, -0.010, 0.056), (-0.030, -0.008, 0.050), (-0.036, -0.004, 0.030), (-0.031, -0.006, 0.010)], 0.0013, red, res=10)
        tube("k_yarn", [(0, -0.004, 0.047), (-0.016, -0.012, 0.050), (-0.027, -0.010, 0.036), (-0.026, -0.006, 0.016)], 0.0013, red, res=10)


def diary():
    """粉色日记本，扣着一把心形的小锁。"""
    gold = Mat("d_gold").pbr(base=(0.86, 0.58, 0.24), metal=1.0, rough=0.24)
    skin = K.M["pink"]
    with at(0, 0, 0, ry=-10, rz=26):
        for y in (-0.0125, 0.0125):
            slab("d_cover", (0.080, 0.0036, 0.112), 0.004, (0, y, -0.056), skin, 0.0016)
        slab("d_spine", (0.0080, 0.0270, 0.112), 0.0034, (-0.038, 0, -0.056), skin, 0.0018)
        bbox("d_pages", (0.0720, 0.0215, 0.105), (0.001, 0, -0.0525), M["shell"], 0.0006)
        for x, z in ((0.036, 0.052), (0.036, -0.052), (-0.034, 0.052), (-0.034, -0.052)):
            slab("d_corner", (0.012, 0.0044, 0.012), 0.003, (x, -0.0130, z - 0.006), gold, 0.0008)
        slab("d_strap", (0.034, 0.0036, 0.017), 0.004, (0.028, -0.0155, -0.0085), skin, 0.0012)
        pts = [(0.0122 * math.sin(t) ** 3, 0.0009 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))) for t in (math.tau * i / 48 for i in range(48))]
        n = len(pts)
        v = [(0.014 + x, y, z) for y in (-0.0225, -0.0165) for x, z in pts]
        mesh("d_heart", v, [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], gold, bevel=0.0014, seg=3)
        cyl("d_hole", 0.0018, 0.0006, (0.014, -0.0226, 0.0012), M["gasket"], (0, -1, 0), n=24, bevel=0)
        bbox("d_hole", (0.0016, 0.0006, 0.0050), (0.014, -0.0229, -0.0042), M["gasket"], 0)


def film():
    """一截底片，卷着边。"""
    base = Mat("film").pbr(base=(0.060, 0.022, 0.012), rough=0.16, coat=0.6)
    frame = [Mat(f"frame{i}").pbr(base=c, rough=0.2) for i, c in enumerate(((0.30, 0.12, 0.05), (0.42, 0.20, 0.09), (0.22, 0.09, 0.05), (0.36, 0.15, 0.07)))]
    with at(0, 0, 0, ry=26, rz=10):
        curl = lambda z: 0.020 * math.sin(z * 34) + 6.0 * z * z  # noqa: E731
        n, w = 60, 0.0190
        zs = [-0.070 + 0.140 * i / n for i in range(n + 1)]
        mesh("f_strip", [(s * w, curl(z), z) for z in zs for s in (-1, 1)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], base, angle=80)
        for k in range(4):
            z0 = -0.064 + k * 0.0325
            q = [z0 + 0.0285 * i / 12 for i in range(13)]
            mesh("f_frame", [(s * 0.0122, curl(z) - 0.0006, z) for z in q for s in (-1, 1)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(12)], frame[k], angle=80)
        for i in range(26):
            z = -0.0675 + i * 0.0054
            for s in (-1, 1):
                bbox("f_hole", (0.0030, 0.0006, 0.0026), (s * 0.0158, curl(z) - 0.0007, z), M["shell"], 0)


def paper():
    """相纸：从黑袋子里抽出来一半的一张白纸。"""
    with at(0, 0, 0, ry=-12, rz=16):
        slab("p_sheet", (0.086, 0.0012, 0.104), 0.002, (0.004, -0.002, -0.028), M["shell"], 0.0002)
        slab("p_bag", (0.100, 0.0060, 0.088), 0.003, (0, 0, -0.070), M["gasket"], 0.0016)
        slab("p_flap", (0.100, 0.0010, 0.030), 0.003, (0, 0.0036, 0.012), M["gasket"], 0.0002, m=rot(rx=-14))
        bbox("p_label", (0.046, 0.0008, 0.028), (0, -0.0036, -0.050), M["paper"], 0)


def thread():
    """一卷红线。"""
    red = Mat("yarn").pbr(base=(0.62, 0.014, 0.024), rough=0.55, spec=0.3)
    with at(0, 0, 0, ry=-22, rz=18, rx=8):
        for z in (-0.040, 0.034):
            cyl("t_flange", 0.0300, 0.0065, (0, 0, z), M["wood"], n=72, bevel=0.0018)
        cyl("t_core", 0.0200, 0.070, (0, 0, -0.035), red, n=64, bevel=0)
        for i in range(27):
            z = -0.0315 + i * 0.00242
            ring("t_turn", 0.0212 + 0.0034 * math.sin(math.pi * (i + 0.5) / 27), 0.00145, (0, 0, z), red, (0.03 * (-1) ** i, 0, 1), n=72, k=8)
        tube("t_end", [(0.022, -0.010, 0.010), (0.034, -0.020, 0.000), (0.044, -0.016, -0.022), (0.036, -0.012, -0.044), (0.050, -0.010, -0.058)], 0.0014, red, res=10)


ITEMS = {"key": key, "diary": diary, "film": film, "paper": paper, "thread": thread, "star": star, "camera": camera, "paw": pawhand, "torch": torch, "cells": cells, "cable": cable, "ram": ram, "letter": letter, "note": note, "fish": fish}
SPAN = {"key": 0.124, "diary": 0.150, "film": 0.168, "paper": 0.196, "thread": 0.158, "star": 0.136, "camera": 0.150, "paw": 0.170, "torch": 0.152, "cells": 0.060, "cable": 0.176, "ram": 0.146, "letter": 0.140, "note": 0.092, "fish": 0.116}

for name, build in ITEMS.items():
    if ONLY and name not in ONLY:
        continue
    scene = reset()
    K.start(False)
    vl = bpy.context.view_layer
    for g in K.LIGHTS:
        vl.lightgroups.add(name=g)
    build()
    cam = bpy.data.cameras.new("Cam")
    ob = bpy.data.objects.new("Cam", cam)
    scene.collection.objects.link(ob)
    scene.camera = ob
    cam.type = "ORTHO"
    aim, away = Vector((0, 0, 0)), Vector((0.10, -1, 0.34))
    ob.location = aim + away.normalized() * 1.2
    ob.rotation_euler = (aim - ob.location).to_track_quat("-Z", "Y").to_euler()
    cam.ortho_scale = SPAN[name]

    def light(where, look, size, color, watts):
        li = bpy.data.lights.new("L", "AREA")
        li.energy, li.color, li.size = watts, srgb(color), size
        o = bpy.data.objects.new("L", li)
        scene.collection.objects.link(o)
        o.location = where
        o.rotation_euler = (Vector(look) - Vector(where)).to_track_quat("-Z", "Y").to_euler()

    light((-0.30, -0.55, 0.60), aim, 0.34, "#fff2e6", 5.2)
    light((0.55, 0.10, 0.30), aim, 0.26, "#b08cff", 4.6)
    light((-0.45, 0.35, -0.10), aim, 0.30, "#7fc4ff", 2.6)
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.10, 0.09, 0.14, 1)
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.cycles.samples = int(ARGS[0])
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("ITEM", name)
