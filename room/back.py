"""背后：墙里嵌着胶囊床龛，旁边是门。

局部坐标见 kit.py：站在屋子中间朝门看，x 向右，y 向墙里，z 向上。镜头在局部 (0, -2.60, 1.32)。

被子和枕头是布料模拟出来的，先单独跑一次，结果存在 .build/props/soft_*.npz：
    blender -b --factory-startup -P room/back.py -- soft          （只重做被子：-- soft duvet）
"""
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy
import kit as K
import numpy as np
from kit import M, MARKS, PROPS, Mat, Matrix, Vector, area, at, bbox, cyl, decal, glow, group, label3d, lathe, loft, mesh, mesh_from, ring, rod, rot, rr, slab, srgb, tube, wall

IMG = pathlib.Path(__file__).resolve().parent.parent / "public" / "img"
CX, CZ, W, H, R, DEEP = 0.44, 1.035, 1.84, 1.03, 0.17, 1.04     # 床龛洞口：中心、宽高、圆角、深
BED = CZ - H / 2 + 0.150                                       # 床垫顶面


# ------------------------------------------------------------------ 布料：单独跑，存成网格
def soft():
    from blendkit import reset

    sc = reset()
    sc.frame_start, sc.frame_end = 1, 120

    def grid(nx, ny, w, d, z, bump=0.0, seed=1):
        r = random.Random(seed)
        v = [((i / nx - 0.5) * w, (j / ny - 0.5) * d, z + r.uniform(-bump, bump)) for j in range(ny + 1) for i in range(nx + 1)]
        return v, [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]

    def obj(name, v, f):
        me = bpy.data.meshes.new(name)
        me.from_pydata(v, [], f)
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        return ob

    def solid(name, size, at_, bevel=0.02):
        x, y, z = (s / 2 for s in size)
        v = [(sx * x, sy * y, sz * z) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
        ob = obj(name, v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)])
        ob.location = at_
        b = ob.modifiers.new("b", "BEVEL")
        b.width, b.segments = bevel, 4
        ob.modifiers.new("c", "COLLISION")
        ob.collision.thickness_outer, ob.collision.cloth_friction = 0.006, 70
        return ob

    def cloth(ob, frames, **k):
        c = ob.modifiers.new("cloth", "CLOTH")
        s, col = c.settings, c.collision_settings
        s.quality, s.mass, s.air_damping = 8, 0.3, 2.0
        s.tension_stiffness = s.compression_stiffness = 12
        s.shear_stiffness, s.bending_stiffness = 6, k.get("bend", 0.6)
        s.shrink_min = k.get("shrink", 0.0)
        if "pin" in k:
            g = ob.vertex_groups.new(name="pin")
            g.add(k["pin"], 1.0, "REPLACE")
            s.vertex_group_mass = "pin"
        if "pressure" in k:
            s.use_pressure, s.uniform_pressure_force = True, k["pressure"]
        col.collision_quality, col.distance_min = 4, 0.006
        col.use_self_collision, col.self_distance_min = k.get("self", True), 0.006
        c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
        for f in range(1, frames + 1):
            sc.frame_set(f)
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", v)
        f = np.array([p.vertices[:] for p in me.polygons], np.int32)
        ev.to_mesh_clear()
        return v.reshape(-1, 3), f

    # 枕头：上下两片缝在一起，充气
    def pillow(name, w, d, nx, ny, pressure, seed):
        n = (nx + 1) * (ny + 1)
        a, fa = grid(nx, ny, w, d, 0.006, 0.0012, seed)
        b, fb = grid(nx, ny, w, d, -0.006, 0.0012, seed + 1)
        edge = [i for i in range(n) if i % (nx + 1) in (0, nx) or i // (nx + 1) in (0, ny)]
        same = {i: k for k, i in enumerate(edge)}
        rest = {i: n + k for k, i in enumerate(i for i in range(n) if i not in same)}
        v = [(*p[:2], 0.0) if i in same else p for i, p in enumerate(a)] + [b[i] for i in rest]
        f = fa + [tuple(i if i in same else rest[i] for i in q[::-1]) for q in fb]
        sc.gravity = (0, 0, 0)
        out = cloth(obj(name, v, f), 46, pressure=pressure, bend=0.25, shrink=-0.03, self=False)
        np.savez(PROPS / f"soft_{name}.npz", v=out[0], f=out[1])
        print("SOFT", name, len(out[0]), out[0].min(0), out[0].max(0))

    if "duvet" not in sys.argv:
        pillow("pillow", 0.62, 0.42, 52, 36, 2.6, 3)
        pillow("cushion", 0.42, 0.42, 42, 42, 3.4, 8)
    for ob in list(sc.collection.objects):
        bpy.data.objects.remove(ob)

    # 被子：斜着铺在床垫上，里侧那条边固定住，外侧一角从床沿垂下来
    sc.gravity = (0, 0, -9.81)
    floor = CZ - H / 2
    solid("mattress", (1.82, 0.97, 0.150), (CX, 0.505, floor + 0.075), 0.045)
    solid("lip", (2.4, 0.150, 0.50), (CX, -0.005, floor + 0.012 - 0.25), 0.030)
    solid("deep", (2.4, 0.1, 1.2), (CX, DEEP + 0.03, CZ))
    solid("front", (2.4, 0.06, 0.6), (CX, -0.036, 0.20), 0.01)
    solid("head", (0.54, 0.62, 0.10), (CX + 0.62, 0.52, BED + 0.04), 0.045)
    nx, ny = 88, 84
    v, f = grid(nx, ny, 1.16, 1.10, 0.0, 0.004, 5)
    a = math.radians(-11)
    ca, sa = math.cos(a), math.sin(a)
    v = [(CX - 0.27 + x * ca - y * sa, 0.385 + x * sa + y * ca, BED + 0.050 + z + 0.040 * math.sin(x * 8 + y * 5) + 0.030 * math.sin(y * 10 - x * 6)) for x, y, z in v]
    out = cloth(obj("duvet", v, f), 62, bend=7.0, shrink=-0.125, pin=[ny * (nx + 1) + i for i in range(nx + 1)])
    np.savez(PROPS / "soft_duvet.npz", v=out[0], f=out[1], grid=(nx, ny))
    print("SOFT duvet", len(out[0]), out[0].min(0), out[0].max(0))


def load_soft(name, mat, m=None, scale=(1, 1, 1), thick=0.0, sub=1):
    """放一件模拟好的布料。简模里抽稀。"""
    z = np.load(PROPS / f"soft_{name}.npz")
    ob = mesh_from(name, (z["v"] * np.array(scale, np.float32)).tolist(), z["f"].tolist(), [mat], K.BG, smooth=180)
    K._put(ob, m)
    if "grid" in z:  # 被面有花纹：贴图坐标就是布片展平时的位置
        nx, ny = z["grid"]
        ly = ob.data.uv_layers.new(name="uv")
        idx = np.empty(len(ob.data.loops), np.int32)
        ob.data.loops.foreach_get("vertex_index", idx)
        ly.data.foreach_set("uv", np.stack([idx % (nx + 1) / nx, idx // (nx + 1) / ny], 1).astype(np.float32).reshape(-1))
    if K.LOW:
        ob.modifiers.new("d", "DECIMATE").ratio = 0.035
        return ob
    if thick:
        s = ob.modifiers.new("t", "SOLIDIFY")
        s.thickness, s.offset = thick, 1.0
    if sub:
        ob.modifiers.new("s", "SUBSURF").render_levels = sub
        ob.modifiers["s"].levels = 0
    return ob


# ------------------------------------------------------------------ 床龛
def nook():
    import left

    padded = Mat("padded")
    padded.pbr(base=padded.mix(padded.noise(3, 3), srgb("#8f82b8"), srgb("#a99cd0")), rough=0.62, spec=0.35)
    padded.bump(padded.noise(380, 2), 0.12, 0.0008)

    # 墙面上留出洞：外沿是方的，内沿是圆角的
    y = -0.018
    loft("collar", [rr(2.190, 1.232, 0.004, 0.480, 1.036, y), rr(1.98, 1.17, 0.23, CX, CZ, y)], [M["wall"]], [0], cap_back=False)
    lip = [(2.02, 1.21, 0.250, -0.012), (2.02, 1.21, 0.250, -0.054), (2.012, 1.202, 0.246, -0.063), (1.990, 1.180, 0.236, -0.069), (1.915, 1.105, 0.205, -0.069),
           (1.888, 1.078, 0.194, -0.062), (1.874, 1.064, 0.187, -0.048), (1.870, 1.060, 0.185, 0.030), (W, H, R, 0.034)]
    loft("capsule_frame", [rr(w, h, r, CX, CZ, yy) for w, h, r, yy in lip], [M["shell"]], [0] * 9, cap_back=False, angle=50)
    inner, yy = [(W, H, R, 0.034)], 0.034
    for k in range(4):  # 内壁每隔一段一道压线
        yy = 0.034 + 0.245 * (k + 1)
        inner += [(W, H, R, yy - 0.014), (W + 0.012, H + 0.012, R, yy - 0.008), (W + 0.012, H + 0.012, R, yy - 0.004), (W, H, R, yy + 0.002)]
    inner += [(W - 0.012, H - 0.012, R - 0.006, DEEP - 0.012), (W - 0.05, H - 0.05, R - 0.02, DEEP)]
    loft("capsule", [rr(w, h, r, CX, CZ, q) for w, h, r, q in inner][::-1], [padded], [0] * len(inner), cap_back=True, angle=40)

    # 灯圈：从紫慢慢过渡到粉
    loop = rr(1.866, 1.056, 0.183, CX, CZ, -0.010, 8)
    loop.append(loop[0])
    n = len(loop) - 1
    a, b = srgb("#7a52ff"), srgb("#ff7ad0")
    for i in range(n):
        p, q = Vector(loop[i]), Vector(loop[i + 1])
        t = min(1, max(0, ((p.x + q.x) / 2 - CX) / W + 0.5))
        c = [u + (w - u) * t for u, w in zip(a, b)]
        cu = tube("nook_led", [p, q], 0.0058, _glow3(f"nook_led{i}", c, 8.5), smooth=False)
        group(cu, "city")["skip_proxy"] = True

    # 床上
    floor = CZ - H / 2
    slab("mattress", (W - 0.030, 0.965, 0.150), 0.070, (CX, 0.508, floor), M["fabric_white"], 0.028, 5)
    print_ = Mat("duvet_print")
    print_.pbr(base=print_.image(PROPS / "duvet.png", uv=print_.node("ShaderNodeUVMap", uv_map="uv").outputs[0]).outputs[0], rough=0.92, spec=0.2, sheen=0.25)
    print_.bump(print_.noise(420, 3), 0.35, 0.0012)
    load_soft("duvet", print_, thick=0.020)
    load_soft("pillow", M["fabric_white"], Matrix.Translation((CX + 0.655, 0.64, BED + 0.150)) @ rot(rx=52, rz=0) @ rot(rz=4), (0.92, 1, 0.62))
    load_soft("pillow", _fabric("fabric_lilac", "#a493e6", "#c5b8f4"), Matrix.Translation((CX + 0.560, 0.36, BED + 0.082)) @ rot(rx=20, ry=-3, rz=9), (0.86, 0.95, 0.60))
    load_soft("cushion", _fabric("fabric_pink", "#cf6a9f", "#ea9cc4"), Matrix.Translation((CX - 0.62, 0.800, BED + 0.185)) @ rot(rx=68, rz=-10), (0.88, 0.88, 0.74))
    star_cushion(CX - 0.300, 0.760, BED + 0.170, 0.205)
    cat_plush(CX + 0.235, 0.235, BED + 0.020)

    # 里侧的小搁板
    sx, sz, sy = CX - 0.440, 1.190, DEEP - 0.075
    slab("nook_shelf", (0.68, 0.150, 0.018), 0.020, (sx, sy, sz - 0.018), M["shell"], 0.004)
    bk = left.Books(77)
    bk.row(sx - 0.315, sz, 0.235, [("r", 7), ("lean", 1)], y=sy - 0.070, right=sx - 0.04)
    bk.done("books_nook")
    with at(sx + 0.115, sy - 0.010, sz, rx=-12, rz=6):
        slab("tablet", (0.212, 0.008, 0.150), 0.004, (0, 0, 0), M["graphite"], 0.0015)
        group(decal("tablet_lcd", PROPS / "tablet.png", 0.200, (0, -0.0046, 0.075), emit=0.55, alpha=False, h=0.139), "city")
    lathe("mug", [(0, 0), (0.030, 0), (0.034, 0.004), (0.036, 0.082), (0.0335, 0.082), (0.031, 0.010), (0, 0.010)], (sx + 0.280, sy - 0.018, sz), M["teal"])
    with at(sx + 0.316, sy - 0.018, sz + 0.042):
        ring("mug_ear", 0.020, 0.0045, (0, 0, 0), M["teal"], (0, 1, 0), 32, 8)["skip_proxy"] = True

    fairy_lights()
    moon(CX + 0.690, DEEP - 0.075, 1.250, 0.082)


def _glow3(name, rgb, power):
    from blendkit import emitter
    return emitter(name, tuple(rgb), power)


def _fabric(name, a, b):
    m = Mat(name)
    m.pbr(base=m.mix(m.noise(7, 5), srgb(a), srgb(b)), rough=0.92, spec=0.2, sheen=0.4)
    m.bump(m.noise(420, 3), 0.35, 0.0012)
    return m


def star_cushion(x, y, z, r):
    """四角星抱枕，鼓鼓的。"""
    rings, per = (4, 1) if K.LOW else (14, 9)
    c = [((r if i % 2 == 0 else r * 0.47) * math.cos(math.tau * i / 8), (r if i % 2 == 0 else r * 0.47) * math.sin(math.tau * i / 8)) for i in range(8)]
    out = [(a[0] + (b[0] - a[0]) * j / per, a[1] + (b[1] - a[1]) * j / per) for a, b in zip(c, c[1:] + c[:1]) for j in range(per)]
    n = len(out)
    for _ in range(0 if K.LOW else 5):  # 尖角磨圆
        out = [((out[i - 1][0] + 2 * out[i][0] + out[(i + 1) % n][0]) / 4, (out[i - 1][1] + 2 * out[i][1] + out[(i + 1) % n][1]) / 4) for i in range(n)]
    v, f = [], []
    for s in (1, -1):
        for j in range(rings):
            q = 1 - j / rings
            v += [(a * q, s * r * 0.36 * math.sqrt(max(0, 1 - q ** 2.2)), b * q) for a, b in out]
        v.append((0, s * r * 0.36, 0))
    top = rings * n + 1
    for s, b in ((0, 0), (1, top)):
        for j in range(rings - 1):
            f += [(b + j * n + i, b + j * n + (i + 1) % n, b + (j + 1) * n + (i + 1) % n, b + (j + 1) * n + i)[:: 1 if s else -1] for i in range(n)]
        f += [(b + (rings - 1) * n + i, b + (rings - 1) * n + (i + 1) % n, b + rings * n)[:: 1 if s else -1] for i in range(n)]
    ob = mesh_from("star_cushion", v, f, [_fabric("fabric_gold", "#e0a53c", "#f7cf78")], K.BG, smooth=180)
    K._put(ob, Matrix.Translation((x, y, z)) @ rot(rx=-18, ry=16))


def cat_plush(x, y, z, r=0.136):
    """圆滚滚的紫猫玩偶，闭着眼睡觉。"""
    from left import blob

    fur, pink, dark = _fabric("plush", "#9a86ea", "#c0b0fa"), _fabric("plush_pink", "#f0a3c4", "#fac6da"), M["gasket"]
    with at(x, y, z, rz=-12):
        blob("plush_body", (r * 1.14, r * 1.0, r * 0.86), (0, 0, r * 0.80), fur, power=0.86)
        for s in (-1, 1):
            for k, mat, dy in ((1.0, fur, 0.0), (0.62, pink, -0.011)):
                e, h = r * 0.40 * k, r * 0.62 * k
                v = [(-e, 0.018, 0), (e, 0.018, 0), (e, -0.018, 0), (-e, -0.018, 0), (0, 0.004, h), (0, -0.004, h)]
                mesh("plush_ear", v, [(3, 2, 5), (1, 0, 4), (2, 1, 4, 5), (0, 3, 5, 4), (0, 1, 2, 3)], mat, bevel=0.011 * k, seg=4, m=Matrix.Translation((s * r * 0.62, -0.012 + dy, r * 1.40 + (0.010 if k < 1 else 0))) @ rot(ry=s * 20))

        def on(u, w):  # 身体正面那一点
            a = 1 - (u / 1.14) ** 2 - ((w - 0.80) / 0.86) ** 2
            return (u * r, -r * max(0.0, a) ** 0.43 - 0.0015, w * r)

        for s in (-1, 1):
            tube("plush_eye", [on(s * 0.43 + 0.15 * math.cos(t), 0.92 - 0.10 * math.sin(t)) for t in (math.pi * i / 8 for i in range(9))], 0.0024, dark)["skip_proxy"] = True
            tube("plush_mouth", [on(s * 0.075 + 0.075 * math.cos(t), 0.76 - 0.06 * math.sin(t)) for t in (math.pi * i / 8 for i in range(9))], 0.0019, dark)["skip_proxy"] = True
            p = on(s * 0.66, 0.74)
            blob("plush_blush", (0.013, 0.004, 0.008), (p[0], p[1] + 0.002, p[2]), pink, n=20, k=10)["skip_proxy"] = True
            blob("plush_paw", (0.022, 0.026, 0.017), (s * r * 0.44, -r * 0.88, 0.017), fur, n=24, k=12)["skip_proxy"] = True
        tube("plush_tail", [(r * 0.9, 0.02, 0.022), (r * 1.35, -0.01, 0.026), (r * 1.45, -0.06, 0.030), (r * 1.20, -0.10, 0.030)], 0.017, fur)


def fairy_lights():
    """沿里墙挂一串小灯，夹着几张照片。"""
    y = DEEP - 0.012
    x0, x1, top = CX - 0.80, CX + 0.80, CZ + H / 2 - 0.055
    pts = []
    for s in range(3):
        a, b = x0 + (x1 - x0) * s / 3, x0 + (x1 - x0) * (s + 1) / 3
        for i in range(8):
            t = i / 8
            pts.append(Vector((a + (b - a) * t, y - 0.010, top - 0.075 * 4 * t * (1 - t))))
    pts.append(Vector((x1, y - 0.010, top)))
    tube("fairy_wire", pts, 0.0012, M["gasket"], smooth=False)["skip_proxy"] = True
    bulb = glow("fairy", "#ffc27a", 42)
    for i, p in enumerate(pts):
        lathe("fairy_bulb", [(0, -0.013), (0.0044, -0.009), (0.0048, -0.004), (0.0022, 0.0), (0, 0.0)], p, bulb, n=14)
        group(bpy.data.objects[-1] if False else K.BG.objects[-1], "city")["skip_proxy"] = True
    shots = (("gift-from-gemini", 0.128, 0.128, 11, -4), ("cat-selfie", 0.098, 0.147, 13, 3), ("dragon-selfie", 0.098, 0.147, 15, -3), ("gift-from-gpt", 0.128, 0.128, 18, 5))
    for name, w, h, k, tilt in shots:
        p = pts[k]
        m = Matrix.Translation((p.x, y - 0.013, p.z)) @ rot(ry=tilt)
        bbox("photo", (w + 0.012, 0.0008, h + 0.012), (0, 0, 0), M["white"], 0, m=None)
        ob = K.BG.objects[-1]
        K._put(ob, m @ Matrix.Translation((0, 0, -h - 0.018)))
        ob["skip_proxy"] = True
        K._put(decal("photo_im", IMG / f"{name}.jpg", w, (0, 0, 0), alpha=False, h=h, emit=0.06), m @ Matrix.Translation((0, -0.0008, -h / 2 - 0.012)))
        group(K.BG.objects[-1], "city")
        bbox("clip", (0.010, 0.006, 0.024), (0, 0, 0), M["wood"], 0.001)
        K._put(K.BG.objects[-1], m @ Matrix.Translation((0, -0.003, -0.018)))
        K.BG.objects[-1]["skip_proxy"] = True


def moon(x, y, z, r):
    """月亮灯。"""
    from left import blob

    m = Mat("moon")
    c = m.mix(m.ramp(m.noise(14, 6, 0.62), ((0.36, 0.0), (0.66, 1.0))), srgb("#e39a5c"), srgb("#ffe3bb"))
    m.pbr(base=c, rough=0.9, emit=c, power=1.15)
    group(blob("moon", (r, r, r), (x, y, z), m, n=64, k=32), "city")
    cyl("moon_plate", 0.030, 0.012, (x, y + r - 0.006, z), W0("gold"), (0, 1, 0), n=40)


def W0(name):
    from left import W as mats
    return mats[name]


def drawers():
    y = -0.018
    bbox("plinth_b", (2.17, 0.05, 0.075), (0.480, 0.060, 0), M["gasket"], 0)
    group(bbox("toe_led", (2.10, 0.004, 0.005), (0.480, 0.032, 0.058), glow("toe_led", "#8f5cff", 9), 0), "city")
    bbox("drawer_dark", (2.17, 0.010, 0.355), (0.480, 0.022, 0.062), M["gasket"], 0)
    for i in range(2):
        x = 0.480 + (i - 0.5) * 1.098
        bbox("drawer_f", (1.086, 0.022, 0.330), (x, y + 0.006, 0.078), M["graphite"], 0.005, 3)
        bbox("pull_dark", (0.300, 0.004, 0.030), (x, y - 0.0062, 0.352), M["gasket"], 0.002)
        slab("pull", (0.300, 0.012, 0.010), 0.004, (x, y - 0.010, 0.372), W0("gold"), 0.002)
    decal("drawer_no", PROPS / "boxlabel_2.png", 0.070, (0.480 - 1.02, y - 0.0052, 0.375), alpha=False)


def aircon():
    x, z = CX, 2.040
    with at(x, 0, z):
        prof = [(-0.018, 0.0), (-0.120, 0.004), (-0.182, 0.030), (-0.196, 0.075), (-0.196, 0.190), (-0.180, 0.212), (-0.018, 0.216)]
        n = len(prof)
        v = [(s * 0.43, yy, zz) for s in (-1, 1) for yy, zz in prof]
        f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
        mesh("ac", v, f, M["shell"], bevel=0.007, seg=4)
        bbox("ac_mouth", (0.76, 0.050, 0.004), (0, -0.150, 0.0125), M["gasket"], 0.001, m=rot(rx=-22))
        bbox("ac_vane", (0.74, 0.044, 0.005), (0, -0.166, 0.004), M["shell"], 0.002, m=rot(rx=-32))
        bbox("ac_seam", (0.858, 0.001, 0.0018), (0, -0.1964, 0.082), M["gasket"], 0)["skip_proxy"] = True
        group(label3d("ac_temp", "24", 0.034, (0.335, -0.1968, 0.128), glow("ac_led", "#9fd8ff", 3.5), 0.0003), "city")


# ------------------------------------------------------------------ 门和门边
def door():
    x0, x1, top = -1.700, -0.800, 2.080
    cx, w = (x0 + x1) / 2, x1 - x0
    for s, x in ((-1, x0), (1, x1)):
        bbox("jamb", (0.052, 0.110, top + 0.050), (x, -0.010, 0), M["graphite"], 0.004)
    bbox("lintel", (w + 0.052, 0.110, 0.055), (cx, -0.010, top), M["graphite"], 0.004)
    bbox("threshold", (w, 0.090, 0.010), (cx, -0.005, 0), M["steel"], 0.002)
    dw = w - 0.060
    zs = [0.012, 0.300, 0.330, 0.960, 1.240, 1.700, 1.730, top - 0.006]
    for a, b in zip(zs, zs[1:]):
        thin = b - a < 0.05
        bbox("door", (dw, 0.036, b - a - 0.004), (cx, 0.022 + (0.006 if thin else 0), a), M["steel"] if thin else M["gun"], 0.003 if not thin else 0.001)
    bbox("door_core", (dw, 0.004, top - 0.02), (cx, 0.044, 0.012), M["gasket"], 0)
    # 竖灯缝
    sx = cx - 0.150
    slab("slit_frame", (0.082, 0.014, 1.500), 0.005, (sx, 0.0, 0.330), M["graphite"], 0.003)
    group(slab("slit", (0.034, 0.006, 1.440), 0.0028, (sx, -0.0072, 0.360), glow("slit", "#35cfe8", 2.8), 0.001), "city")
    for k in range(5):
        bbox("slit_bar", (0.040, 0.004, 0.010), (sx, -0.0115, 0.600 + k * 0.24), M["graphite"], 0.001)["skip_proxy"] = True
    # 拉手：竖着的长条，藏在凹槽里
    hx = cx + 0.300
    slab("handle_well", (0.074, 0.008, 0.420), 0.0035, (hx, 0.001, 0.880), M["gasket"], 0.002)
    slab("handle", (0.022, 0.020, 0.380), 0.009, (hx, -0.020, 0.900), M["alu"], 0.004)
    for z in (0.930, 1.250):
        cyl("handle_leg", 0.006, 0.026, (hx, 0.002, z), M["alu"], (0, -1, 0), n=20)
    label3d("floor_no", "21", 0.215, (cx + 0.170, 0.0036, 1.480), M["lilac"], 0.0004, font="Smiley.ttf")
    # 上轨
    bbox("rail", (w + 0.50, 0.026, 0.034), (cx + 0.18, -0.078, top + 0.080), M["alu"], 0.003)
    for x in (cx - 0.30, cx + 0.30):
        bbox("hanger", (0.034, 0.010, 0.130), (x, -0.094, top - 0.030), M["graphite"], 0.003)
        cyl("roller", 0.030, 0.016, (x, -0.070, top + 0.106), M["graphite"], (0, -1, 0), n=40, bevel=0.003)
        cyl("roller_pin", 0.009, 0.030, (x, -0.070, top + 0.106), M["alu"], (0, -1, 0), n=20)

    # 出口灯牌
    ex, ez = cx, 2.345
    bbox("exit_box", (0.350, 0.046, 0.134), (ex, -0.048, ez - 0.067), M["graphite"], 0.004)
    group(decal("exit", PROPS / "exit.png", 0.330, (ex, -0.0716, ez), emit=1.15, alpha=False), "city")

    # 门禁
    px, pz = -0.710, 1.230
    slab("lock", (0.112, 0.022, 0.214), 0.009, (px, -0.029, pz - 0.107), M["graphite"], 0.004)
    group(decal("lock_lcd", PROPS / "lock.png", 0.090, (px, -0.0408, pz + 0.018), emit=1.25, alpha=False), "city")
    group(bbox("lock_led", (0.050, 0.001, 0.003), (px, -0.0406, pz - 0.086), glow("lock_led", "#5affc8", 9), 0), "city")

    # 伞桶和伞
    ux, uy = -0.690, -0.170
    lathe("stand", [(0, 0), (0.074, 0), (0.078, 0.004), (0.078, 0.330), (0.075, 0.334), (0.072, 0.330), (0.072, 0.012), (0, 0.012)], (ux, uy, 0), M["shell"], n=64)
    ring("stand_ring", 0.0785, 0.0024, (ux, uy, 0.300), W0("gold"), n=64, k=8)
    with at(ux + 0.010, uy - 0.010, 0.018, rx=-7, ry=4):
        umbrella()

    # 门垫：贴图朝上
    slab("doormat", (0.800, 0.500, 0.012), 0.030, (cx, -0.420, 0), M["fabric_dark"], 0.004)
    decal("doormat_top", PROPS / "doormat.png", 0.770, (cx, -0.420, 0.0128), rot(rx=-90), alpha=False, h=0.470, rough=0.95)


def umbrella():
    n, zs = 16, [0.0, 0.030, 0.080, 0.300, 0.520, 0.600, 0.625, 0.640]
    rs = [0.006, 0.011, 0.018, 0.030, 0.036, 0.030, 0.016, 0.009]
    loops = [[((r * (1.0 if i % 2 else 0.70)) * math.cos(math.tau * i / n + z * 1.6), (r * (1.0 if i % 2 else 0.70)) * math.sin(math.tau * i / n + z * 1.6), z) for i in range(n)] for r, z in zip(rs, zs)]
    loft("umbrella", loops, [M["fabric_violet"]], [0] * len(loops), cap_front=True, angle=80)
    rod("ferrule", (0, 0, -0.012), (0, 0, 0.004), 0.004, M["alu"], n=16)
    ring("strap", 0.0355, 0.004, (0, 0, 0.480), M["pink"], n=40, k=8)
    rod("shaft", (0, 0, 0.62), (0, 0, 0.760), 0.0046, M["alu"], n=18)
    tube("crook", [(0, 0, 0.750), (0, 0, 0.830), (0, 0, 0.870), (0.012, 0, 0.900), (0.040, 0, 0.912), (0.068, 0, 0.900), (0.080, 0, 0.872), (0.080, 0, 0.848)], 0.0088, M["wood"])


def slippers():
    """猫耳拖鞋。"""
    from left import blob

    pink, sole = _fabric("slipper", "#ea96bf", "#f7bdd8"), M["fabric_white"]
    for s, x, rz in ((-1, 0.150, 8), (1, 0.285, -5)):
        with at(x, -0.330, 0, rz=rz):
            slab("sole", (0.098, 0.262, 0.026), 0.048, (0, 0, 0), sole, 0.009, 4)
            blob("upper", (0.052, 0.082, 0.052), (0, -0.056, 0.030), pink, power=0.9)
            for e in (-1, 1):
                v = [(-0.015, 0.006, 0), (0.015, 0.006, 0), (0.015, -0.006, 0), (-0.015, -0.006, 0), (0, 0, 0.030)]
                mesh("ear", v, [(3, 2, 4), (1, 0, 4), (2, 1, 4), (0, 3, 4), (0, 1, 2, 3)], pink, bevel=0.004, seg=3, m=Matrix.Translation((e * 0.028, -0.050, 0.070)) @ rot(ry=e * 16))
            for e in (-1, 1):
                blob("eye", (0.0042, 0.003, 0.0052), (e * 0.020, -0.1335, 0.044), M["gasket"], n=14, k=8)["skip_proxy"] = True


def snake_plant(x, y, h=0.62, r=0.098, seed=6):
    from left import W as mats

    q = random.Random(seed)
    lathe("planter", [(0, 0), (r * 0.80, 0), (r * 0.84, 0.004), (r, 0.185), (r * 0.985, 0.190), (r * 0.93, 0.186), (r * 0.91, 0.165), (0, 0.165)], (x, y, 0), [M["shell"], mats["soil"]], face_mats=[0] * 6 + [1], n=72)
    m = Mat("sansevieria")
    band = m.ramp(m.noise(5.5, 5, 0.7, coord="Object", stretch=(1.2, 1.2, 5.0), dist=0.8), ((0.40, 0.0), (0.60, 1.0)))
    m.pbr(base=m.mix(band, srgb("#1f4a34"), srgb("#7fa878")), rough=0.38, spec=0.5)
    rim = Mat("sansevieria_rim").pbr(base=srgb("#d9cf7a"), rough=0.45)
    for i in range(13):
        a, d = i * 137.5 + q.uniform(-14, 14), r * 0.62 * math.sqrt((i + 0.4) / 13)
        L, w = h * q.uniform(0.62, 1.0) * (1.0 - 0.18 * i / 13), q.uniform(0.022, 0.030)
        lean, tw = 4 + 13 * i / 13 + q.uniform(-3, 3), q.uniform(-45, 45)
        n, v, f, fm = (3 if K.LOW else 12), [], [], []
        for k in range(n + 1):
            t = k / n
            ww = w * (0.62 + 0.62 * math.sin(math.pi * min(1, t * 0.92 + 0.10)) ** 0.9) * (1 if t < 0.72 else max(0.02, 1 - ((t - 0.72) / 0.28) ** 1.7))
            b = math.radians(tw * t)
            for u, dep in ((-1, 0.0), (-0.86, 0.0016), (0, 0.0062), (0.86, 0.0016), (1, 0.0)):
                px, py = u * ww, dep * (1 - 0.6 * t)
                v.append((px * math.cos(b) - py * math.sin(b), px * math.sin(b) + py * math.cos(b), L * t))
        for k in range(n):
            for j in range(4):
                f.append((k * 5 + j, k * 5 + j + 1, (k + 1) * 5 + j + 1, (k + 1) * 5 + j))
                fm.append(1 if j in (0, 3) else 0)
        ob = mesh_from("blade", v, f, [m, rim], K.BG, face_mats=fm, smooth=80)
        K._put(ob, Matrix.Translation((x + d * math.cos(math.radians(a)), y + d * math.sin(math.radians(a)), 0.160)) @ rot(rz=a) @ rot(ry=lean) @ rot(rz=q.uniform(0, 180)))
        if not K.LOW:
            ob.modifiers.new("t", "SOLIDIFY").thickness = 0.0026


def vacuum(x, y):
    """扫地机器人，停在床边。"""
    cyl("vac", 0.168, 0.072, (x, y, 0.010), M["graphite"], n=96, bevel=0.012, seg=4)
    cyl("vac_top", 0.150, 0.003, (x, y, 0.082), M["shell"], n=96, bevel=0.0015)["skip_proxy"] = True
    cyl("vac_eye", 0.044, 0.018, (x, y + 0.030, 0.085), M["graphite"], n=56, bevel=0.004)
    group(ring("vac_led", 0.054, 0.0016, (x, y + 0.030, 0.0858), glow("vac_led", "#b18cff", 8), n=56, k=6), "city")["skip_proxy"] = True
    slab("vac_btn", (0.044, 0.014, 0.002), 0.006, (x, y - 0.090, 0.0852), M["graphite"], 0.0006)["skip_proxy"] = True


def panels():
    y, t = 0.0, 0.018

    def p(x0, x1, z0, z1):
        bbox("panel", (x1 - x0 - 0.008, t, z1 - z0 - 0.008), ((x0 + x1) / 2, y - t / 2, z0 + 0.004), M["wall"], 0.003, 2)

    p(-1.800, -1.724, 0, 2.560)
    p(-1.724, -0.618, 2.130, 2.560)
    p(-0.776, -0.618, 0, 1.000)
    p(-0.776, -0.618, 1.000, 2.130)
    p(-0.618, 0.480, 1.654, 2.560)
    p(0.480, 1.578, 1.654, 2.560)
    # 天花板底下一条细灯带，把墙和顶分开
    group(bbox("cove", (3.30, 0.005, 0.005), (-0.105, -0.024, 2.520), glow("cove", "#7a5cff", 4.0), 0), "city")


def build():
    import left

    left.materials()
    with wall("back"):
        panels()
        nook()
        drawers()
        aircon()
        door()
        slippers()
        snake_plant(1.165, -0.250)
        vacuum(0.800, -0.430)


def lights():
    with wall("back"):
        area("nook_top", (CX - 0.10, 0.42, CZ + H / 2 - 0.02), (CX - 0.10, 0.42, 0.6), 1.1, "#d993ff", 1.7, "city", 170, size_y=0.40)
        area("nook_moon", (CX + 0.62, 0.86, 1.33), (CX + 0.45, 0.30, 0.80), 0.16, "#ffb676", 1.5, "city", 170)
        area("back_fill", (0.60, -2.10, 2.35), (0.30, 0, 0.75), 0.8, "#c3a9ff", 5.0, "city", 120)
        area("door_fill", (-1.05, -1.50, 2.30), (-1.25, 0, 1.00), 0.6, "#9fb6ff", 3.0, "city", 120)
        area("slit_spill", (-1.40, -0.06, 1.05), (-1.40, -1.2, 0.0), 0.10, "#35cfe8", 1.3, "city", 170, size_y=1.3)
    for ob in K.BG.objects:  # 补光只管照亮，不在光滑的面上留倒影
        if ob.name.split(".")[0] in ("nook_top", "nook_moon", "back_fill", "door_fill", "slit_spill"):
            ob.visible_glossy = False


if __name__ == "__main__" and "soft" in sys.argv:
    soft()
