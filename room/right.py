"""右墙：图库。画是悬空的全息投影，由网页实时画；这里有投影条、格栅墙和下面的矮柜。"""
import math
import random

import kit as K
from kit import M, MARKS, PROPS, Mat, Matrix, Vector, area, at, bbox, cyl, decal, glow, group, label3d, lathe, mark_m, mesh, paneling, ring, rod, rot, slab, tube, wall

ROW = dict(x=0.05, y=-0.150, z=1.460, w=2.450, h=0.500)   # 一排投影：中心和能占的范围
CAB = (-0.74, 1.30, 0.600)    # 矮柜：左、右、台面高
TINT = "#b7a4ff"


def slats():
    """格栅墙：细木条一根根竖着，灯从上往下擦过去。投影用的简模里只留一块平板。"""
    x0, x1 = -1.26, 1.36
    bbox("slat_back", (x1 - x0, 0.012, 2.52), ((x0 + x1) / 2, -0.006, 0.02), M["graphite"], 0)
    if K.LOW:
        bbox("slat_flat", (x1 - x0, 0.022, 2.52), ((x0 + x1) / 2, -0.022, 0.02), M["graphite"], 0)
        return
    m = Mat("slat")
    grain = m.noise(26, 6, 0.6, stretch=(6, 1, 0.35))
    m.pbr(base=m.mix(m.ramp(grain, ((0.35, 0.0), (0.70, 1.0))), (0.052, 0.040, 0.058), (0.110, 0.082, 0.112)), rough=0.52, spec=0.4)
    m.bump(grain, 0.15, 0.0006)
    n = round((x1 - x0) / 0.0345)
    for i in range(n):
        bbox("slat", (0.0205, 0.021, 2.52), (x0 + (i + 0.5) * (x1 - x0) / n, -0.0225, 0.02), m, 0.0014, 2)


def projector():
    """贴墙的一条投影器，光从顶上的细缝往上打。悬空的画面由网页实时画，这里只有机身，和画面照到屋里的光。"""
    cx, y, z = ROW["x"], ROW["y"], ROW["z"]
    top = z - 0.740
    slab("pj_bar", (ROW["w"] + 0.110, 0.074, 0.044), 0.020, (cx, y + 0.006, top - 0.044), M["graphite"], 0.005, 3)
    bbox("pj_slot", (ROW["w"] + 0.030, 0.020, 0.0016), (cx, y, top - 0.0004), M["gasket"], 0)
    group(bbox("pj_slit", (ROW["w"] + 0.010, 0.0055, 0.0016), (cx, y, top + 0.0004), glow("pj_slit", TINT, 26), 0), "city")
    for i in range(5):   # 固定在墙上的托臂
        bbox("pj_arm", (0.030, 0.085, 0.016), (cx - 1.10 + i * 0.55, y + 0.075, top - 0.040), M["alu_dark"], 0.003)
    group(bbox("pj_led", (0.016, 0.0014, 0.0030), (cx + ROW["w"] / 2 - 0.05, y - 0.0312, top - 0.024), glow("pj_led", "#ff9fd0", 8), 0), "city")
    for face in (1, -1):  # 画面本身是面光源：一半照墙，一半照屋里
        area("gal", (cx, y + 0.012 * face, z), (cx, y + face, z), ROW["w"], "#ffffff", 4.0, "gal", 180, size_y=ROW["h"])
    MARKS["gallery"] = dict(m=mark_m(Matrix.Translation((cx, y, z))), w=ROW["w"], h=ROW["h"], slit=[top - z, 0.0])
    if K.PREVIEW:
        x = cx - 1.137
        for name, w in (("gift-from-gemini", 0.5), ("gift-from-gpt", 0.5), ("cat-selfie", 0.3333), ("dragon-selfie", 0.3333), ("cat-bread", 0.5)):
            cut = PROPS / f"cut_{name}.png"
            decal("pj_pic", cut if cut.exists() else PROPS.parents[2] / f"public/img/{name}.jpg", w, (x + w / 2, y, z), alpha=cut.exists(), emit=0.50, h=0.5, lit=False)
            x += w + 0.027


def figure():
    """矮柜上的小投影底座，上面站着一个全息小人。局部坐标原点是底座底面中心。"""
    cyl("fg_base", 0.064, 0.016, (0, 0, 0), M["graphite"], r2=0.060, n=64, bevel=0.004, seg=3)
    group(ring("fg_ring", 0.0500, 0.0016, (0, 0, 0.0168), glow("fg_ring", TINT, 14), n=72, k=8), "city")
    cyl("fg_lens", 0.040, 0.0022, (0, 0, 0.0158), M["acrylic"], r2=0.036, n=56, bevel=0.0006)
    MARKS["figure"] = dict(m=mark_m(Matrix.Translation((0, 0, 0.0186))), h=0.250)


def hexes():
    """六角灯板，和机箱 RGB 同一组光，换色时一起变。"""
    R, S = 0.098, 0.098 * math.sqrt(3) + 0.006
    for i, (q, r, p) in enumerate(((0, 0, 0.62), (1, 0, 0.26), (2, 0, 0.80), (0, 1, 0.34), (1, 1, 0.95), (-1, 2, 0.70), (0, 2, 0.22), (1, -1, 0.44), (-1, 3, 0.38))):
        x, z = -2.02 + S * (q + r / 2), 1.47 + S * 0.866 * r
        cyl("hex_body", R, 0.010, (x, -0.020, z), M["shell"], (0, -1, 0), n=6, bevel=0.0025)
        ob = cyl("hex", R - 0.0035, 0.0016, (x, -0.0302, z), glow("hex", K.PC, p), (0, -1, 0), n=6, bevel=0)
        group(ob, "pc")
    for ob in K.BG.objects:  # 六棱柱默认尖角朝右，转成尖角朝上
        if ob.name.split(".")[0] in ("hex", "hex_body"):
            ob.matrix_world = ob.matrix_world @ rot(rz=30)


def cabinet():
    x0, x1, top = CAB
    w, cx, d = x1 - x0, (x0 + x1) / 2, 0.385
    y = -0.036 - d / 2
    slab("cab_top", (w + 0.024, d + 0.016, 0.022), 0.010, (cx, y - 0.004, top - 0.022), M["stone"], 0.0025, 3)
    bbox("cab_body", (w, d - 0.012, top - 0.022 - 0.105), (cx, y + 0.004, 0.105), M["graphite"], 0.002)
    n = 4
    for i in range(n):
        dw = w / n
        bbox("cab_door", (dw - 0.005, 0.018, top - 0.022 - 0.105 - 0.030), (x0 + dw * (i + 0.5), y - d / 2 + 0.004, 0.107), M["plum"], 0.0018)
    group(bbox("cab_led", (w - 0.02, 0.004, 0.005), (cx, y - d / 2 + 0.018, top - 0.036), glow("cab_led", TINT, 6), 0), "city")
    bbox("cab_plinth", (w - 0.10, d - 0.12, 0.105), (cx, y + 0.02, 0.0), M["graphite"], 0.002)
    group(bbox("cab_toe", (w - 0.12, 0.004, 0.006), (cx, y - d / 2 + 0.076, 0.094), glow("cab_toe", "#8a6cff", 22), 0), "city")
    return y, top


def headphones():
    """猫耳耳机挂在架子上。局部坐标原点是底座底面中心。"""
    cyl("hp_base", 0.062, 0.010, (0, 0, 0), M["shell"], r2=0.060, n=56, bevel=0.003, seg=3)
    rod("hp_post", (0, 0.004, 0.008), (0, 0.004, 0.245), 0.0068, M["alu"], n=24)
    slab("hp_rest", (0.060, 0.030, 0.014), 0.014, (0, 0.004, 0.238), M["shell"], 0.004, 3)
    c, R = 0.166, 0.092
    ring("hp_band", R, 0.0085, (0, 0.004, c), M["lilac"], (0, 1, 0), 72, 12, arc=360)
    pad = [(math.sin(t) * (R - 0.012), 0.004, c + math.cos(t) * (R - 0.012)) for t in (-0.8 + 1.6 * i / 14 for i in range(15))]
    tube("hp_pad", pad, 0.0105, M["fabric_dark"])
    for s in (-1, 1):
        a = Vector((s, 0, -0.12)).normalized()
        p = Vector((s * (R - 0.020), 0.004, c - 0.052))
        cyl("hp_cushion", 0.041, 0.018, p - a * 0.016, M["fabric_dark"], a, n=48, bevel=0.007, seg=4)
        cyl("hp_cup", 0.043, 0.026, p + a * 0.002, M["shell"], a, r2=0.037, n=56, bevel=0.007, seg=4)
        group(ring("hp_ring", 0.0300, 0.0016, p + a * 0.0282, glow("hp_ring", K.PC, 10), a, 56, 8), "pc")
        # 猫耳：圆角三角形，内圈发光
        t = math.radians(33) * s
        e = Matrix.Translation((math.sin(t) * (R + 0.004), 0.004, c + math.cos(t) * (R + 0.004))) @ rot(ry=math.degrees(t) * 0.80)
        for name, k, y, h, mat in (("hp_ear", 1.0, 0.0085, 0.017, M["lilac"]), ("hp_ear_in", 0.62, -0.0088, 0.0012, None)):
            pts = []
            for i in range(3):
                a0 = math.pi / 2 + math.tau * i / 3
                q = Vector((math.cos(a0), math.sin(a0))) * (0.036 if i == 0 else 0.030) * k
                for j in range(5):
                    b = a0 - math.pi / 3 + math.tau / 3 * j / 4
                    pts.append((q.x * 0.72 + math.cos(b) * 0.0085 * k, q.y * 0.80 + math.sin(b) * 0.0085 * k + 0.010))
            m = len(pts)
            v = [(a_, y, b_) for a_, b_ in pts] + [(a_, y - h, b_) for a_, b_ in pts]
            f = [tuple(range(m - 1, -1, -1)), tuple(range(m, 2 * m))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)]
            ob = mesh(name, v, f, mat or glow("hp_ear_in", K.PC, 6), None, 0.002 if mat else 0, 2, m=e)
            if not mat:
                group(ob, "pc")


def ribbon(name, pts, w, mat, across=(0, 1, 0)):
    """一条缎带：沿点列的薄片。"""
    a = Vector(across) * (w / 2)
    v = [tuple(Vector(p) + s * a) for p in pts for s in (-1, 1)]
    return mesh(name, v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(pts) - 1)], mat, angle=80)


def gift():
    """紫色礼物盒，金色缎带和四角星：图里 Gemini 和 GPT 送的那种。"""
    s, h = 0.215, 0.140
    bbox("gift", (s, s, h), (0, 0, 0), M["violet"], 0.003)
    bbox("gift_lid", (s + 0.012, s + 0.012, 0.038), (0, 0, h - 0.004), M["violet"], 0.003)
    gold = Mat("gold").pbr(base=(0.86, 0.60, 0.26), metal=0.55, rough=0.32)
    top = h + 0.034
    for m in (Matrix(), rot(rz=90)):
        bbox("gift_rib", (0.034, s + 0.0145, h + 0.0355), (0, 0, 0), gold, 0.001, 1, m=m)
    for turn, k in ((24, 1.0), (-38, 0.86)):
        with at(0, 0, top + 0.004, rz=turn):
            pts = []
            for i in range(49):
                t = math.tau * i / 48
                q = 1 + math.sin(t) ** 2
                pts.append((0.098 * k * math.cos(t) / q, 0, 0.032 + 0.085 * k * abs(math.cos(t)) * 0.42 / q + 0.115 * k * math.sin(t) * math.cos(t) / q * math.copysign(1, math.cos(t))))
            ribbon("bow", pts, 0.032, gold)
    slab("bow_knot", (0.034, 0.040, 0.026), 0.010, (0, 0, top + 0.012), gold, 0.006, 3)
    for sx, L in ((-1, 0.115), (1, 0.100)):
        ribbon("bow_tail", [(sx * 0.008, -0.010, top + 0.016), (sx * 0.030, -0.040, top + 0.020), (sx * 0.052, -0.072, top + 0.010), (sx * (0.040 + L * 0.3), -0.100, top + 0.004)], 0.026, gold, (1, 0.2, 0))
    r = random.Random(4)
    for x, z, k in ((-0.072, 0.040, 0.030), (0.066, 0.086, 0.036), (-0.050, 0.092, 0.018), (0.080, 0.028, 0.017)):
        decal("gift_star", PROPS / "key_star.png", k, (x, -s / 2 - 0.0006, z), rot(ry=r.uniform(-14, 14)))


def plant():
    """虎皮兰，白色陶盆。"""
    lathe("pot", [(0.0, 0.0), (0.062, 0.0), (0.068, 0.006), (0.084, 0.150), (0.086, 0.158), (0.080, 0.160), (0.076, 0.150), (0.0, 0.142)], (0, 0, 0), [M["shell"], M["gasket"]], face_mats=[0, 0, 0, 0, 0, 0, 1])
    r = random.Random(12)
    for i in range(13):
        a = math.tau * i / 13 * 1.9 + r.uniform(-0.3, 0.3)
        L, w, lean = r.uniform(0.24, 0.50), r.uniform(0.017, 0.024), r.uniform(0.05, 0.30)
        b, tw = 0.012 + 0.030 * r.random(), r.uniform(-0.9, 0.9)
        v, n = [], 6 if K.LOW else 14
        for k in range(n + 1):
            t = k / n
            q = Vector((math.cos(a), math.sin(a), 0)) * (b + lean * L * t * t)
            hw = w * (0.72 + 0.9 * t - 0.4 * t * t) * (1 - max(0, t - 0.55) ** 1.6 * 3.65) if t < 1 else 0.0004
            hw = max(hw, 0.0004)
            u = a + math.pi / 2 + tw * t
            side, up = Vector((math.cos(u), math.sin(u), 0)), Vector((0, 0, 0.142 + L * t * (1 - 0.18 * lean)))
            fold = Vector((-math.sin(u), math.cos(u), 0)) * hw * 0.42
            v += [tuple(q + up - side * hw + fold), tuple(q + up), tuple(q + up + side * hw + fold)]
        f = [(3 * k + j, 3 * k + j + 1, 3 * k + j + 4, 3 * k + j + 3) for k in range(n) for j in range(2)]
        mesh("leaf", v, f, M["leaf"], angle=80)


def speaker():
    m = M["fabric_white"]
    prof = [(0.0, 0.0)] + [(0.074 * max(0.0, math.cos(a)) ** 0.55, 0.064 + 0.064 * math.copysign(abs(math.sin(a)) ** 0.80, a)) for a in (-1.20 + 2.40 * i / 24 for i in range(25))] + [(0.0, 0.1265)]
    lathe("speaker", prof, (0, 0, 0), m, smooth=80)
    cyl("speaker_top", 0.043, 0.0022, (0, 0, 0.1250), M["acrylic"], n=48, bevel=0.0006)
    group(cyl("speaker_led", 0.012, 0.0006, (0, 0, 0.1272), glow("speaker_led", "#ff9fd0", 5), n=32, bevel=0), "city")


def build():
    M["alu_dark"] = Mat("alu_dark").pbr(base=(0.090, 0.088, 0.105), metal=0.9, rough=0.28)
    m = Mat("stone")
    m.pbr(base=m.mix(m.ramp(m.noise(4.0, 8, 0.6, dist=1.2), ((0.47, 0.0), (0.53, 1.0))), (0.080, 0.076, 0.092), (0.030, 0.029, 0.038)), rough=0.24, spec=0.5)
    M["stone"] = m
    M["plum"] = Mat("plum").pbr(base=(0.040, 0.031, 0.062), rough=0.42, spec=0.45)
    with wall("right"):
        paneling([-2.55, -1.90, -1.265], [0, 0.9, 1.75, 2.56])
        paneling([1.365, 1.99, 2.60], [0, 0.9, 1.75, 2.56])
        slats()
        projector()
        group(label3d("sign", "图库", 0.115, (-1.000, -0.056, 1.868), glow("sign", "#ff8fcb", 4), 0.004, font="Smiley.ttf"), "city")
        label3d("sign_back", "图库", 0.115, (-1.000, -0.047, 1.868), M["graphite"], 0.006, font="Smiley.ttf")
        hexes()
        y, top = cabinet()
        with at(-0.440, y - 0.020, top):
            figure()
        with at(-0.045, y - 0.020, top, rz=10):
            headphones()
        with at(0.330, y + 0.010, top, rz=-13):
            gift()
        with at(0.640, y - 0.040, top):
            speaker()
            MARKS["speaker"] = dict(m=mark_m(Matrix.Translation((0, 0, 0.064))), r=0.074, h=0.128)
        with at(1.050, y + 0.015, top):
            plant()


def lights():
    with wall("right"):
        area("gallery_wash", (0.05, -0.20, 2.50), (0.05, -0.02, 1.2), 2.4, "#c4b2ff", 7.0, "city", 120, size_y=0.05)
        area("gallery_fill", (0.05, -1.5, 2.2), (0.05, -0.1, 1.0), 0.9, "#ffc0dc", 3.2, "city", 120)
