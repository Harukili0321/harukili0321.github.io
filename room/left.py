"""左墙：落地书架、家用机柜，靠窗那头两层浮空搁板。

局部坐标见 kit.py：x 向右（窗那头），y 向墙里，z 向上。镜头在局部 (0, -1.57, 1.32)。
Soup、books、faceted_star 这些小工具背后那面墙也用。
"""
import json
import math
import random

import bpy
import kit as K
from kit import M, MARKS, PROPS, Mat, Matrix, Vector, area, at, bbox, cyl, decal, glow, group, label3d, lathe, mark, mark_m, mesh, mesh_from, paneling, ring, rod, rot, slab, srgb, tube, wall

W = {}   # 这两面墙自己的材质


def materials():
    if W:
        return
    for name, along in (("oak_h", (1.2, 16, 16)), ("oak_v", (16, 16, 1.2))):  # 深色木纹，横板竖板各一种走向
        m = Mat(name)
        g = m.noise(3.2, 7, 0.62, stretch=along, dist=0.5)
        m.pbr(base=m.mix(m.ramp(g, ((0.32, 0.0), (0.70, 1.0))), (0.020, 0.013, 0.013), (0.062, 0.037, 0.030)), rough=m.math("ADD", 0.34, m.math("MULTIPLY", g, 0.22)), spec=0.45)
        m.bump(g, 0.10, 0.0008)
        W[name] = m
    m = Mat("covers")
    im = m.image(PROPS / "spines.png", uv=m.node("ShaderNodeUVMap", uv_map="uv").outputs[0], ext="EXTEND")
    fade = m.ramp(m.noise(9, 4), ((0.3, 0.80), (0.7, 1.0)))
    m.pbr(base=m.mix(1.0, im.outputs[0], fade, "MULTIPLY"), rough=0.46, spec=0.45, coat=0.12)
    W["covers"] = m
    m = Mat("pages")
    m.pbr(base=m.mix(m.noise(4, 2, stretch=(260, 1, 1)), srgb("#b9ac93"), srgb("#e6dcc6")), rough=0.9)
    W["pages"] = m
    W["gold"] = Mat("gold").pbr(base=srgb("#e2b468"), metal=1.0, rough=0.26)
    W["ceramic"] = Mat("ceramic").pbr(base=srgb("#f0ecf4"), rough=0.22, coat=0.5)
    W["bean"] = Mat("bean").pbr(base=srgb("#f39ab8"), rough=0.34, coat=0.3)
    W["terracotta"] = Mat("terracotta").pbr(base=srgb("#d9c9ec"), rough=0.7)
    m = Mat("soil")
    m.pbr(base=m.mix(m.noise(120, 4), (0.012, 0.008, 0.006), (0.05, 0.034, 0.024)), rough=1.0)
    m.bump(m.noise(160, 3), 0.8, 0.004)
    W["soil"] = m
    m = Mat("perforated")  # 机箱面板上的细孔
    v = m.node("ShaderNodeTexVoronoi", {"Vector": m.node("ShaderNodeTexCoord").outputs["Object"], "Scale": 210.0, "Randomness": 0.0}).outputs["Distance"]
    m.pbr(base=m.mix(m.ramp(v, ((0.30, 0.0), (0.38, 1.0))), (0.002, 0.002, 0.003), (0.040, 0.042, 0.050)), rough=0.42, metal=0.5)
    W["perforated"] = m
    m = Mat("globe")
    n = m.ramp(m.noise(1.35, 5, 0.6), ((0.50, 0.0), (0.525, 1.0)))
    m.pbr(base=m.mix(n, srgb("#2c2a6e"), srgb("#c9a4ea")), rough=0.32, coat=0.4)
    W["globe"] = m
    m = Mat("speaker")
    m.pbr(base=srgb("#3a3350"), rough=0.95)
    m.bump(m.noise(700, 2), 0.5, 0.001)
    W["speaker"] = m


# ------------------------------------------------------------------ 小工具
class Soup:
    """把许多小零件攒成一个网格：物体数少，渲染和导出都快。"""

    def __init__(self):
        self.v, self.f, self.uv, self.mi = [], [], [], []

    def face(self, pts, mat=0, uv=None):
        b = len(self.v)
        self.v += [tuple(p) for p in pts]
        self.f.append(tuple(range(b, b + len(pts))))
        self.uv += uv or [(0, 0)] * len(pts)
        self.mi.append(mat)

    def box(self, m, size, mats=0, front=None, rest=(0, 0)):
        """底面中心在原点、正面朝 -y、往 +y 长的盒子。front 是正面四角的 uv（左下起逆时针），其余面都取 rest 这一点。"""
        w, d, h = size
        c = [m @ Vector(p) for p in ((-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, d, 0), (-w / 2, d, 0), (-w / 2, 0, h), (w / 2, 0, h), (w / 2, d, h), (-w / 2, d, h))]
        mt = mats if isinstance(mats, tuple) else (mats,) * 6
        b = len(self.v)
        self.v += [tuple(p) for p in c]
        for i, q in enumerate(((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0))):  # 前 右 后 左 上 下
            self.f.append(tuple(b + k for k in q))
            self.uv += front if i == 0 and front else [rest] * 4
            self.mi.append(mt[i])

    def done(self, name, mats, bevel=0.0, seg=2, angle=35, skip=False):
        if not self.f:
            return None
        ob = mesh_from(name, self.v, self.f, mats if isinstance(mats, (list, tuple)) else [mats], K.BG, face_mats=self.mi)
        ly = ob.data.uv_layers.new(name="uv")
        ly.data.foreach_set("uv", [c for p in self.uv for c in p])
        K._put(ob)
        K.finish(ob, 0 if K.LOW else bevel, seg, angle)
        if skip:
            ob["skip_proxy"] = True
        return ob


def fine(ob):
    """贴在大物体上的细碎零件：底图里有，投影简模里不用。"""
    ob["skip_proxy"] = True
    return ob


def mat_t(x, y, z, rx=0, ry=0, rz=0):
    return Matrix.Translation((x, y, z)) @ rot(rx, ry, rz)


def blob(name, size, at_, mat, m=None, n=40, k=20, power=1.0):
    """椭球；power 小于 1 时更方，像靠垫。"""
    n = K.steps(n, max(size), at_, 10)
    k = max(6, min(k, n // 2))
    sg = lambda c: math.copysign(abs(c) ** power, c)  # noqa: E731
    v, f = [], []
    for j in range(k + 1):
        a = math.pi * j / k - math.pi / 2
        for i in range(n):
            b = math.tau * i / n
            v.append((size[0] * sg(math.cos(a)) * sg(math.cos(b)), size[1] * sg(math.cos(a)) * sg(math.sin(b)), size[2] * sg(math.sin(a))))
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k) for i in range(n)]
    ob = mesh_from(name, v, f, [mat], K.BG, smooth=180)
    return K._put(ob, Matrix.Translation(at_) @ (m or Matrix()))


class Books:
    """往搁板上码书。cells 是书脊图集里每本书的位置。"""

    def __init__(self, seed):
        self.cells = json.load(open(PROPS / "spines.json"))
        self.r = random.Random(seed)
        self.s = Soup()
        self.used = {"thin": 0, "thick": 0}
        self.order = {k: self.r.sample(range(len(self.cells[k])), len(self.cells[k])) for k in ("thin", "thick")}

    def pick(self, kind):
        i = self.used[kind]
        self.used[kind] += 1
        c = self.order[kind]
        return self.cells[kind][c[i % len(c)]]

    def one(self, m, t, d, h, cell, hard=False):
        u, v, du, dv = cell
        e, g = 1.5 / 1920, 1.5 / 3600
        front = [(u + e, v + g), (u + du - e, v + g), (u + du - e, v + dv - g), (u + e, v + dv - g)]
        plain = (u + 4 / 1920, v + dv - 4 / 3600)
        if hard and not K.LOW:  # 精装：封面比书芯大一圈
            b, lip = 0.0024, 0.0030
            self.s.box(m, (t, b, h), 0, front, plain)
            for sx in (-1, 1):
                self.s.box(m @ Matrix.Translation((sx * (t - b) / 2, b, 0)), (b, d - b, h), 0, None, plain)
            self.s.box(m @ Matrix.Translation((0, b, lip)), (t - 2 * b - 0.0002, d - b - lip, h - 2 * lip), 1)
        else:
            self.s.box(m, (t, d, h), (0, 0, 1, 0, 1, 1), front, plain)

    def row(self, x, z, room, plan, y=-0.262, right=None):
        """从 x 往右摆。plan 里：("s",第几套,起,几本) 成套；("r",几本) 散本；("lean",几本) 歪靠；("gap",宽)；("flat",几本) 平放一摞。
        返回 [(平放那摞的中心 x, 顶面 z), ...] 和最后的 x。"""
        r, tops = self.r, []
        for step in plan:
            k = step[0]
            if k == "s":
                h, t, d = min(room - 0.03, r.uniform(0.178, 0.205)), r.uniform(0.0165, 0.0195), 0.128
                for i in range(step[2], step[2] + step[3]):
                    self.one(mat_t(x + t / 2, y + r.uniform(-0.0012, 0.0012), z), t, d, h, self.cells["series"][step[1]][i])
                    x += t + 0.0006
            elif k == "r":
                for _ in range(step[1]):
                    thick = r.random() < 0.52
                    t, h, d = (r.uniform(0.024, 0.040) if thick else r.uniform(0.011, 0.019)), min(room - 0.022, r.choice((0.186, 0.198, 0.212, 0.228, 0.243, 0.256)) + r.uniform(-0.004, 0.004)), r.uniform(0.135, 0.175)
                    if right and x + t > right:
                        break
                    self.one(mat_t(x + t / 2, y + r.uniform(-0.008, 0.012), z, rz=r.uniform(-0.8, 0.8)), t, d, h, self.pick("thick" if thick else "thin"), thick and r.random() < 0.6)
                    x += t + r.uniform(0.0004, 0.0018)
            elif k == "lean":  # 靠在左边那本上：越往右越斜
                for i in range(step[1]):
                    t, h, a = r.uniform(0.014, 0.030), min(room - 0.05, r.uniform(0.18, 0.22)), -(9 + i * 4.5)
                    off = h * math.sin(math.radians(-a))
                    if i == 0:
                        x += off
                    m = mat_t(x, y + r.uniform(-0.004, 0.008), z) @ rot(ry=a) @ Matrix.Translation((t / 2, 0, 0))
                    self.one(m, t, 0.14, h, self.pick("thick" if t > 0.022 else "thin"))
                    x += t / math.cos(math.radians(a)) + 0.012
            elif k == "gap":
                x += step[1]
            elif k == "flat":
                zz, wmax = z, 0.0
                for i in range(step[1]):
                    t, h, d = r.uniform(0.016, 0.034), r.uniform(0.198, 0.240) - i * 0.006, 0.155
                    m = mat_t(x + 0.12, y + r.uniform(-0.004, 0.008), zz + t / 2, rz=r.uniform(-3, 3)) @ rot(ry=90) @ Matrix.Translation((0, 0, -h / 2))
                    self.one(m, t, d, h, self.pick("thick" if t > 0.022 else "thin"), t > 0.024)
                    zz += t + 0.0004
                    wmax = max(wmax, h)
                tops.append((x + 0.12, zz))
                x += 0.12 + wmax / 2 + 0.008
        return tops, x

    def done(self, name):
        return self.s.done(name, [W["covers"], W["pages"]], 0.0010, 2, 30)


STAR_COLORS = ["#fff2fb", "#e7b6ff", "#b48cff", "#8b6cff", "#5a9bff", "#6fe0ff", "#d8c4ff", "#ffd0ee"]


def star_outline(R, k=0.42):
    """四角星的八个角：长角和凹角交替，从正上方顺时针。"""
    return [(math.sin(math.tau * i / 8) * (R if i % 2 == 0 else R * k), math.cos(math.tau * i / 8) * (R if i % 2 == 0 else R * k)) for i in range(8)]


def faceted_star(name, R, power=2.2, tilt=-14, depth=0.24):
    """照着角色发卡做的四角星：金色包边，八个切面各一种颜色，微微发光。原点在星心，朝 -y。"""
    m = rot(ry=-tilt)
    rim, face = star_outline(R, 0.46), star_outline(R * 0.84, 0.44)
    n = 8
    v = [(x, 0.0, z) for x, z in rim] + [(x, -R * 0.10, z) for x, z in rim]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    mesh(name + "_rim", v, f, W["gold"], bevel=R * 0.035, seg=3, m=m)
    for i in range(n):
        a, b = face[i], face[(i + 1) % n]
        y0, y1 = -R * 0.105, -R * (0.10 + depth)
        ob = mesh(name + "_facet", [(a[0], y0, a[1]), (b[0], y0, b[1]), (0, y1, 0)], [(0, 1, 2)], glow("star_facet", STAR_COLORS[i], power), m=m)
        group(ob, "city")


LEAF = [(0, 0, 0), (0.30, 0.34, 0.05), (0.34, 0, 0.0), (0.30, -0.34, 0.05), (0.68, 0.27, 0.03), (0.70, 0, -0.03), (0.68, -0.27, 0.03), (1.0, 0, -0.10)]
LEAF_F = [(0, 2, 1), (0, 3, 2), (1, 2, 5, 4), (2, 3, 6, 5), (4, 5, 7), (5, 6, 7)]


def leaf(s, m, L, w=0.62):
    b = len(s.v)
    s.v += [tuple(m @ Vector((x * L, y * L * w, z * L))) for x, y, z in LEAF]
    for q in LEAF_F:
        s.f.append(tuple(b + i for i in q))
        s.uv += [(0, 0)] * len(q)
        s.mi.append(0)


def pot(x, y, z, r, h, mat):
    (fine if K.LOW and r < 0.05 else (lambda o: o))(lathe("pot", [(0, 0), (r * 0.74, 0), (r * 0.78, 0.003), (r, h), (r * 0.92, h), (r * 0.88, h - 0.012), (0, h - 0.012)], (x, y, z), [mat, W["soil"]], face_mats=[0, 0, 0, 0, 0, 1]))


def succulent(x, y, z, r=0.045, seed=1, n=26):
    q, s = random.Random(seed), Soup()
    pot(x, y, z, r, r * 1.25, W["terracotta"])
    if K.LOW:
        blob("succ", (r * 1.1, r * 1.1, r * 0.7), (x, y, z + r * 1.5), M["leaf"])
        return
    for i in range(n):
        t = i / n
        a, up = i * 137.5, 12 + 66 * (1 - t)
        leaf(s, mat_t(x, y, z + r * 1.18) @ rot(rz=a) @ rot(ry=-up + q.uniform(-6, 6)), r * (0.75 + 0.75 * t), 0.72)
    ob = s.done("succulent", W.get("succ") or M["leaf"], skip=True, angle=80)
    ob.modifiers.new("t", "SOLIDIFY").thickness = 0.0022


def pothos(x, y, z, vines, seed=3, r=0.07):
    """垂下来的绿萝。vines 是每根藤的 (方向角, 往外多远, 垂多长)。"""
    q, s = random.Random(seed), Soup()
    pot(x, y, z, r, r * 1.35, W["ceramic"])
    top = z + r * 1.35
    for i in range(30):
        a = q.uniform(0, 360)
        leaf(s, mat_t(x + q.uniform(-0.6, 0.6) * r, y + q.uniform(-0.6, 0.6) * r, top + q.uniform(-0.01, 0.05)) @ rot(rz=a) @ rot(ry=q.uniform(-50, 10)), q.uniform(0.045, 0.075), 0.8)
    for a, out, drop in vines:
        d = Vector((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
        p0 = Vector((x, y, top)) + d * r * 0.8
        p1 = Vector((x, y, top + 0.02)) + d * (r + out * 0.6)
        pts = [p0, p1]
        for i in range(1, 7):
            t = i / 6
            pts.append(Vector((x, y, top)) + d * (r + out) + Vector((q.uniform(-0.018, 0.018), q.uniform(-0.010, 0.010), 0.01 - drop * t)))
        fine(tube("vine", pts, 0.0016, M["leaf"]))
        for i in range(int(drop / 0.030)):
            t = (i + q.random()) / (drop / 0.030)
            c = Vector((x, y, top)) + d * (r + out + 0.004) + Vector((q.uniform(-0.016, 0.016), q.uniform(-0.012, 0.006), 0.01 - drop * t))
            leaf(s, Matrix.Translation(c) @ rot(rz=q.uniform(-175, -5)) @ rot(ry=q.uniform(28, 72)), q.uniform(0.040, 0.066) * (1.1 - 0.35 * t), 0.85)
    if not K.LOW:
        s.done("pothos", M["leaf"], skip=True, angle=80)


def storage(x, z, w, h, mat, label, d=0.24, y=-0.272):
    if K.LOW:
        bbox("bin", (w, d, h + 0.018), (x, y + d / 2, z), M[mat], 0)
        return
    slab("bin", (w, d, h), 0.012, (x, y + d / 2, z), M[mat], 0.005, 3)
    slab("bin_lid", (w + 0.006, d + 0.006, 0.018), 0.014, (x, y + d / 2, z + h), M[mat], 0.004, 3)
    decal("bin_label", PROPS / f"boxlabel_{label}.png", 0.074, (x, y - 0.0012, z + h * 0.60), alpha=False)
    bbox("bin_frame", (0.082, 0.0008, 0.043), (x, y - 0.0002, z + h * 0.60 - 0.0215), M["steel"], 0)["skip_proxy"] = True
    ob = tube("bin_pull", [(x - 0.022, y, z + h * 0.30), (x - 0.022, y - 0.014, z + h * 0.30), (x + 0.022, y - 0.014, z + h * 0.30), (x + 0.022, y, z + h * 0.30)], 0.0024, M["steel"], smooth=False)
    ob["skip_proxy"] = True


# ------------------------------------------------------------------ 摆设
def rubik(x, y, z, s=0.057, turn=28):
    col = [srgb(c) for c in ("#e8e6ee", "#f2b33c", "#d8443c", "#7c5cf0", "#3fae6a", "#ee8fc0")]
    mats = [M["gasket"]] + [Mat(f"cube{i}").pbr(base=c, rough=0.3, coat=0.3) for i, c in enumerate(col)]
    q = random.Random(12)
    with at(x, y, z, rz=turn):
        bbox("cube", (s, s, s), (0, 0, 0), M["gasket"], 0.003)
        so, e = Soup(), s / 3
        for i in range(3):
            for j in range(3):
                a, b = (i - 1) * e, (j + 0.5) * e
                so.box(mat_t(a, -s / 2 - 0.0008, b - e * 0.43), (e * 0.86, 0.001, e * 0.86), 1 + q.randrange(6))
                so.box(rot(rz=90) @ mat_t(a, -s / 2 - 0.0008, b - e * 0.43), (e * 0.86, 0.001, e * 0.86), 1 + q.randrange(6))
                so.box(rot(rz=-90) @ mat_t(a, -s / 2 - 0.0008, b - e * 0.43), (e * 0.86, 0.001, e * 0.86), 1 + q.randrange(6))
                so.box(mat_t(a, (j - 1) * e - e * 0.43, s), (e * 0.86, e * 0.86, 0.0008), 1 + q.randrange(6))
        if not K.LOW:
            so.done("cube_st", mats, 0.0012, skip=True)


def globe(x, y, z, r=0.062):
    cyl("globe_base", r * 0.62, 0.012, (x, y, z), W["gold"], r2=r * 0.54, n=48, bevel=0.003)
    rod("globe_post", (x, y, z + 0.010), (x, y, z + 0.030), 0.005, W["gold"])
    c = (x, y, z + 0.034 + r * 1.12)
    blob("globe", (r, r, r), c, W["globe"], rot(ry=23))
    ax = Vector((math.sin(math.radians(23)), 0, math.cos(math.radians(23))))
    with at(*c, ry=23):
        ob = ring("globe_arc", r * 1.12, 0.0032, (0, 0, 0), W["gold"], (0, 1, 0), 60, 8, arc=180)
        ob.matrix_world = K.BASE @ rot(rx=90) @ rot(rz=-90)
    for s in (-1, 1):
        p = Vector(c) + ax * r * 1.0 * s
        cyl("globe_pin", 0.0036, r * 0.16, p, W["gold"], ax * s, n=14)


def camera(x, y, z, turn=-14):
    with at(x, y, z, rz=turn):
        slab("cam", (0.128, 0.046, 0.058), 0.014, (0, 0, 0.004), M["rubber"], 0.002)
        slab("cam_top", (0.128, 0.046, 0.018), 0.014, (0, 0, 0.062), M["shell"], 0.003)
        slab("cam_foot", (0.128, 0.046, 0.005), 0.014, (0, 0, 0), M["shell"], 0.002)
        bbox("cam_prism", (0.036, 0.036, 0.014), (0, 0, 0.080), M["shell"], 0.004, taper=0.8)
        for r, h, d, mat in ((0.031, 0.012, 0.0, "graphite"), (0.029, 0.018, 0.012, "gun"), (0.0265, 0.012, 0.030, "graphite")):
            cyl("lens", r, h, (0, -0.022 - d, 0.036), M[mat], (0, -1, 0), n=56, bevel=0.0015)
        cyl("lens_glass", 0.021, 0.001, (0, -0.0645, 0.036), M["acrylic"], (0, -1, 0), n=48, bevel=0)
        fine(ring("lens_ring", 0.0225, 0.0010, (0, -0.0645, 0.036), M["violet"], (0, -1, 0), 48, 6))
        cyl("shutter", 0.0065, 0.005, (-0.046, 0, 0.080), M["alu"], n=24)
        cyl("dial", 0.010, 0.007, (0.044, 0, 0.080), M["graphite"], n=32)
        bbox("finder", (0.018, 0.002, 0.010), (0.040, -0.0232, 0.064), M["acrylic"], 0.001)


def paw(x, y, z, h=0.155, turn=0):
    """陶瓷猫爪摆件，抬手打招呼。"""
    with at(x, y, z, rz=turn):
        r = h * 0.24
        prof = [(0, 0), (r * 0.98, 0), (r * 1.04, 0.004), (r * 0.94, h * 0.30), (r * 0.96, h * 0.52), (r * 1.10, h * 0.70)]
        prof += [(r * 1.10 * math.cos(a), h * 0.70 + h * 0.30 * math.sin(a)) for a in (math.radians(12 * i) for i in range(1, 8))] + [(0, h)]
        ob = lathe("paw", prof, (0, 0, 0), W["ceramic"], smooth=180)
        ob.matrix_world = ob.matrix_world @ Matrix.Diagonal((1, 0.80, 1, 1))
        yy = -r * 0.86
        fine(blob("pad", (r * 0.46, 0.006, r * 0.38), (0, yy, h * 0.67), W["bean"], n=28, k=12))
        for a, b in ((-0.60, 0.79), (-0.22, 0.885), (0.22, 0.885), (0.60, 0.79)):
            fine(blob("toe", (r * 0.17, 0.006, r * 0.21), (a * r, yy + 0.004 + abs(a) * 0.004 + (b - 0.79) * 0.05, h * b), W["bean"], n=20, k=10))
        for k in (0.0,):
            cyl("paw_base", r * 1.25, 0.006, (0, 0, -0.0), W["gold"], n=56, bevel=0.002)


def acrylic_block(x, y, z, png, w, turn=0):
    """透明亚克力砖，图印在里面。"""
    im = bpy.data.images.load(str(PROPS / png), check_existing=True)
    h = w * im.size[1] / im.size[0]
    with at(x, y, z, rz=turn):
        slab("block_base", (w + 0.024, 0.040, 0.010), 0.008, (0, 0, 0), M["shell"], 0.002)
        decal("block_print", PROPS / png, w, (0, 0.0005, 0.014 + h / 2), emit=0.28, rough=0.4)
        ob = bbox("block", (w + 0.014, 0.020, h + 0.012), (0, 0, 0.010), M["glass"], 0.004)
        ob.visible_shadow = False
        ob["skip_proxy"] = True


def handheld(x, y, z, turn=8):
    """立在底座上的掌机，屏幕亮着。"""
    with at(x, y, z, rz=turn):
        slab("dock", (0.120, 0.060, 0.016), 0.012, (0, 0.010, 0), M["graphite"], 0.003)
        with at(0, -0.004, 0.012, rx=-10):
            bbox("pad", (0.176, 0.013, 0.104), (0, 0, 0), M["graphite"], 0.004)
            for s, mat in ((-1, "violet"), (1, "pink")):
                bbox("grip", (0.036, 0.016, 0.104), (s * 0.106, 0, 0), M[mat], 0.007, 4)
                cyl("stick", 0.0085, 0.007, (s * 0.106, -0.008, 0.074 if s < 0 else 0.040), M["rubber"], (0, -1, 0), n=28)
                for a in range(4):
                    b = math.tau * a / 4
                    cyl("key", 0.0032, 0.003, (s * 0.106 + 0.009 * math.cos(b), -0.008, (0.040 if s < 0 else 0.074) + 0.009 * math.sin(b)), M["shell"], (0, -1, 0), n=14)["skip_proxy"] = True
            group(decal("pad_lcd", PROPS / "tablet.png", 0.160, (0, -0.0070, 0.052), emit=0.62, alpha=False, h=0.090), "city")


def speaker(x, y, z, r=0.052, h=0.128):
    cyl("speaker", r, h, (x, y, z), W["speaker"], n=64, bevel=0.010, seg=4)
    cyl("speaker_top", r * 0.80, 0.002, (x, y, z + h - 0.0005), M["acrylic"], n=56, bevel=0.001)
    fine(group(ring("speaker_led", r * 0.80, 0.0014, (x, y, z + h + 0.001), glow("speaker_led", "#b48cff", 7), n=64, k=6), "city"))


# ------------------------------------------------------------------ 书架
XS = [-2.20, -1.62, -0.94, -0.24, 0.55]
DEPTH, T, HIGH = 0.300, 0.022, 2.28
LEVEL = {(1, 0): 0, (1, 2): 0, (1, 4): 0, (2, 0): 0, (2, 3): 2, (2, 5): 0, (3, 0): 0, (3, 2): 1, (3, 3): 2, (3, 5): 0}   # 每格灯带多亮：有主角的格子亮，其余压暗
ROWS = {1: [0.10, 0.45, 0.78, 1.10, 1.44, 1.78, HIGH], 2: [0.10, 0.50, 0.82, 1.17, 1.62, 1.94, HIGH], 3: [0.10, 0.42, 0.78, 1.09, 1.43, 1.77, HIGH]}


def carcass():
    a, b = XS[0], XS[-1]
    bbox("plinth", (b - a - 0.02, DEPTH - 0.05, 0.085), ((a + b) / 2, -(DEPTH - 0.05) / 2, 0), M["graphite"], 0.002)
    bbox("shelf_back", (b - a, 0.008, HIGH - 0.09), ((a + b) / 2, -0.026, 0.09), W["oak_v"], 0)
    for x in XS:
        bbox("upright", (T, DEPTH, HIGH - 0.075), (x, -DEPTH / 2, 0.085), W["oak_v"], 0 if K.LOW else 0.0016, 2)
    bbox("shelf_top", (b - a + T, DEPTH, T), ((a + b) / 2, -DEPTH / 2, HIGH), W["oak_h"], 0.0016, 2)
    bbox("shelf_low", (b - a - T, DEPTH, T), ((a + b) / 2, -DEPTH / 2, 0.085), W["oak_h"], 0.0016, 2)
    warm = [glow(f"shelf_strip{k}", "#ffab6e", p) for k, p in enumerate((3.4, 5.6, 9.0))]
    for i, zs in ROWS.items():
        x0, x1 = XS[i] + T / 2, XS[i + 1] - T / 2
        for z in zs[1:]:
            if z < HIGH:
                bbox("board", (x1 - x0, DEPTH - 0.012, T), ((x0 + x1) / 2, -(DEPTH - 0.012) / 2, z - T), W["oak_h"], 0 if K.LOW else 0.0014, 2)
            zt = z - T if z < HIGH else z
            y = -DEPTH + 0.030
            k = LEVEL.get((i, zs.index(z) - 1), 1)
            group(bbox("led_strip", (x1 - x0 - 0.03, 0.007, 0.0012), ((x0 + x1) / 2, y, zt - 0.0012), warm[k], 0), "city")["skip_proxy"] = True


def fill():
    """每格放什么。位置是手工排的：成套的书、散本、盒子和摆设穿插开。"""
    bk = Books(7)
    B = {i: [(z, (zs[k + 1] - (T if zs[k + 1] < HIGH else 0)) - z) for k, z in enumerate(zs[:-1])] for i, zs in ROWS.items()}
    x1, x2, x3 = XS[1] + T / 2 + 0.006, XS[2] + T / 2 + 0.006, XS[3] + T / 2 + 0.006
    r1, r2, r3 = XS[2] - T / 2 - 0.006, XS[3] - T / 2 - 0.006, XS[4] - T / 2 - 0.006

    # 靠机柜那一列
    z, h = B[1][0]
    storage(x1 + 0.158, z, 0.305, 0.205, "fabric_dark", 0)
    storage(x1 + 0.483, z, 0.305, 0.175, "fabric_violet", 3)
    z, h = B[1][1]
    bk.row(x1, z, h, [("s", 1, 0, 12), ("gap", 0.004), ("r", 9), ("lean", 2)], right=r1)
    z, h = B[1][2]
    top, x = bk.row(x1, z, h, [("r", 8), ("gap", 0.03), ("flat", 4)], right=r1)
    rubik(top[0][0] - 0.02, -0.19, top[0][1])
    succulent(r1 - 0.055, -0.185, z, 0.044, 5)
    z, h = B[1][3]
    bk.row(x1, z, h, [("s", 2, 0, 11), ("gap", 0.006), ("r", 5), ("lean", 1)], right=r1)
    speaker(r1 - 0.065, -0.185, z)
    z, h = B[1][4]
    bk.row(x1, z, h, [("r", 24)], right=r1 - 0.01)
    z, h = B[1][5]
    storage(x1 + 0.170, z, 0.330, 0.215, "fabric_white", 2)
    bk.row(x1 + 0.36, z, h, [("r", 7), ("lean", 1)], right=r1)

    # 中间一列：时钟那格是主角
    z, h = B[2][0]
    bk.row(x2, z, h, [("r", 9), ("lean", 2)], right=r2)
    storage(r2 - 0.150, z, 0.280, 0.225, "fabric_violet", 1)
    z, h = B[2][1]
    top, x = bk.row(x2, z, h, [("flat", 5), ("gap", 0.012), ("r", 12)], right=r2)
    z, h = B[2][2]
    bk.row(x2, z, h, [("r", 4), ("gap", 0.003), ("s", 0, 0, 12), ("gap", 0.003), ("r", 9)], right=r2)
    clock_bay(*B[2][3], x2 - 0.006, r2 + 0.006)
    z, h = B[2][4]
    bk.row(x2, z, h, [("s", 3, 0, 12), ("gap", 0.004), ("r", 7), ("lean", 2)], right=r2)
    z, h = B[2][5]
    bk.row(x2, z, h, [("r", 6), ("gap", 0.012)], right=r2)
    storage(r2 - 0.200, z, 0.380, 0.190, "fabric_dark", 2)

    # 靠桌子那一列
    z, h = B[3][0]
    storage(x3 + 0.175, z, 0.340, 0.200, "fabric_violet", 2)
    bk.row(x3 + 0.372, z, h, [("r", 14)], right=r3)
    z, h = B[3][1]
    bk.row(x3, z, h, [("r", 13), ("lean", 3), ("gap", 0.03), ("r", 9)], right=r3)
    z, h = B[3][2]
    top, x = bk.row(x3, z, h, [("s", 0, 6, 6), ("gap", 0.004), ("r", 6), ("gap", 0.02)], right=r3)
    handheld(x + 0.150, -0.190, z)
    bk.row(x + 0.300, z, h, [("r", 6)], right=r3)
    z, h = B[3][3]
    acrylic_block(x3 + 0.105, -0.200, z, "cut_cat-bread.png", 0.170, 9)
    top, x = bk.row(x3 + 0.225, z, h, [("r", 7), ("gap", 0.02), ("flat", 3)], right=r3)
    camera(top[0][0], -0.195, top[0][1])
    bk.row(x + 0.010, z, h, [("r", 5)], right=r3)
    z, h = B[3][4]
    bk.row(x3, z, h, [("r", 11), ("lean", 2), ("gap", 0.035), ("s", 1, 4, 8), ("gap", 0.004), ("r", 6)], right=r3)
    z, h = B[3][5]
    bk.row(x3, z, h, [("r", 9), ("lean", 2)], right=x3 + 0.40)
    pothos(r3 - 0.150, -0.190, z, [(-90, 0.055, 0.62), (-62, 0.060, 0.44), (-118, 0.058, 0.80), (-100, 0.050, 0.34), (-75, 0.048, 0.52)])
    bk.done("books")


def clock_bay(z, h, x0, x1):
    """电子时钟和几件小东西，背板从后面打紫粉色的光。"""
    cx, y = (x0 + x1) / 2, -0.060
    bbox("bay_back", (x1 - x0 - 0.004, 0.006, h - 0.004), (cx, -0.034, z + 0.002), M["graphite"], 0)
    slab("clock_body", (0.470, 0.026, 0.186), 0.010, (cx, y + 0.004, z + h - 0.212), M["graphite"], 0.004)
    ob = bbox("clock_glass", (0.446, 0.002, 0.162), (cx, y - 0.0098, z + h - 0.200), M["acrylic"], 0.002)
    with at(cx, y - 0.0138, z + h - 0.119):
        MARKS["clock"] = dict(m=mark_m(), w=0.420, h=0.140)
    halo = glow("clock_halo", "#c06bff", 9)
    for sx in (-1, 1):
        group(bbox("clock_side", (0.004, 0.004, 0.150), (cx + sx * 0.246, -0.044, z + h - 0.194), halo, 0), "city")["skip_proxy"] = True
    group(bbox("clock_under", (0.450, 0.004, 0.004), (cx, -0.044, z + h - 0.222), halo, 0), "city")["skip_proxy"] = True
    paw(cx - 0.235, -0.185, z, 0.150, 8)
    with at(cx - 0.015, -0.175, z + 0.103):
        faceted_star("star_lamp", 0.092, 0.85)
    cyl("star_foot", 0.034, 0.010, (cx - 0.015, -0.165, z), W["gold"], n=48, bevel=0.003)
    rod("star_post", (cx - 0.015, -0.165, z + 0.008), (cx - 0.004, -0.168, z + 0.070), 0.0032, W["gold"])
    globe(cx + 0.215, -0.180, z, 0.054)


# ------------------------------------------------------------------ 机柜
def homelab():
    x0, x1 = XS[0] + T / 2, XS[1] - T / 2
    cx, w = (x0 + x1) / 2, x1 - x0
    top = 1.70
    leds, q = [], random.Random(4)
    lm = {"g": glow("rk_g", "#4dffb0", 6), "c": glow("rk_c", "#46e6ff", 7), "a": glow("rk_a", "#ffb04a", 7), "r": glow("rk_r", "#ff5a8a", 7)}
    y = -DEPTH + 0.040   # 面板所在的平面
    pw = w - 0.060

    def led(x, z, c, size=(0.0052, 0.0052)):
        ob = group(bbox("rk_led", (size[0], 0.0016, size[1]), (x, y - 0.0025, z - size[1] / 2), lm[c], 0), "city")
        ob["skip_proxy"] = True
        leds.append([*mark(x, y - 0.0062, z), c])

    bbox("rack_dark", (w, 0.010, top - 0.12), (cx, -0.040, 0.11), M["gasket"], 0)
    for s in (-1, 1):
        bbox("rack_post", (0.024, 0.022, top - 0.115), (cx + s * (w / 2 - 0.014), y + 0.014, 0.108), M["graphite"], 0.002)
        for k in range(34):
            cyl("rack_hole", 0.0030, 0.0008, (cx + s * (w / 2 - 0.014), y + 0.0032, 0.13 + k * 0.0455), M["gasket"], (0, -1, 0), n=8, bevel=0)["skip_proxy"] = True

    def unit(z, u, mat="graphite", d=0.20):
        h = u * 0.0455 - 0.0025
        bbox("unit", (pw, d, h), (cx, y + d / 2, z), M[mat], 0 if K.LOW else 0.0018, 2)
        for s in (-1, 1):
            cyl("unit_screw", 0.0036, 0.0016, (cx + s * (pw / 2 - 0.010), y, z + h / 2), M["steel"], (0, -1, 0), 0.0030, 12, 0)["skip_proxy"] = True
        return z + h / 2, h

    z = 0.125
    # 不间断电源
    c, h = unit(z, 3)
    slab("ups_face", (pw - 0.050, 0.010, h - 0.016), 0.006, (cx, y - 0.004, z + 0.008), M["graphite"], 0.002)
    bbox("ups_lcd_b", (0.108, 0.003, 0.058), (cx - 0.02, y - 0.0085, c - 0.029), M["acrylic"], 0.002)
    group(bbox("ups_lcd", (0.090, 0.001, 0.034), (cx - 0.02, y - 0.0112, c - 0.017), glow("ups_lcd", "#4f74ff", 0.9), 0), "city")["skip_proxy"] = True
    cyl("ups_btn", 0.011, 0.004, (cx + 0.110, y - 0.008, c), M["steel"], (0, -1, 0), n=28)
    for k in range(3):
        led(cx + 0.150 + k * 0.014, c, "gga"[k])
    z += 3 * 0.0455 + 0.002
    # 存储：四排硬盘位
    c, h = unit(z, 6, "gun")
    nx, ny = 4, 4
    bw, bh = (pw - 0.060) / nx, (h - 0.016) / ny
    for i in range(nx):
        for j in range(ny):
            bx, bz = cx - (nx - 1) * bw / 2 + i * bw, z + 0.008 + j * bh
            bbox("bay", (bw - 0.005, 0.010, bh - 0.005), (bx, y - 0.003, bz + 0.0025), M["graphite"], 0 if K.LOW else 0.0020, 2)
            bbox("bay_vent", (bw - 0.046, 0.001, bh - 0.026), (bx - 0.006, y - 0.0084, bz + 0.0130), W["perforated"], 0)["skip_proxy"] = True
            bbox("bay_latch", (0.013, 0.004, bh - 0.020), (bx + bw / 2 - 0.016, y - 0.0085, bz + 0.010), M["lilac"], 0.001)["skip_proxy"] = True
            y0, y = y, y - 0.006
            led(bx - bw / 2 + 0.012, bz + bh * 0.66, "g" if q.random() < 0.85 else "a")
            led(bx - bw / 2 + 0.012, bz + bh * 0.38, "c")
            y = y0
    z += 6 * 0.0455 + 0.002
    # 两台服务器
    for n in range(2):
        c, h = unit(z, 2)
        bbox("srv_grill", (pw - 0.120, 0.004, h - 0.018), (cx - 0.022, y - 0.0015, z + 0.009), W["perforated"], 0.001)["skip_proxy"] = True
        for s in (-1, 1):
            tube("srv_grip", [(cx + s * (pw / 2 - 0.022), y, z + 0.012), (cx + s * (pw / 2 - 0.022), y - 0.020, z + 0.014), (cx + s * (pw / 2 - 0.022), y - 0.020, z + h - 0.014), (cx + s * (pw / 2 - 0.022), y, z + h - 0.012)], 0.0032, M["alu"], smooth=False)
        group(bbox("srv_line", (0.0026, 0.0012, h - 0.028), (cx + pw / 2 - 0.066, y - 0.0040, z + 0.014), glow("srv_line", "#8a5cff", 3.0), 0), "city")["skip_proxy"] = True
        for k in range(4):
            led(cx + pw / 2 - 0.052, z + 0.022 + k * 0.014, "gcca"[k])
        z += 2 * 0.0455 + 0.002
    # 理线、交换机、配线架
    c, h = unit(z, 1, "gun")
    bbox("brush", (pw - 0.090, 0.006, 0.014), (cx, y - 0.002, c - 0.007), M["rubber"], 0.001)
    z += 0.0475
    sw, _ = unit(z, 1)
    z += 0.0475
    pp, _ = unit(z, 1, "gun")
    z += 0.0475
    ports = [cx - 0.196 + i * 0.0325 + (i // 6) * 0.010 for i in range(12)]
    for zz in (sw, pp):
        so = Soup()
        for px in ports:
            so.box(mat_t(px, y - 0.0012, zz - 0.0085), (0.0170, 0.0012, 0.0140), 0)
        so.done("ports", M["gasket"], skip=True)
    for px in ports:
        led(px - 0.005, sw + 0.0135, "g" if q.random() < 0.7 else "c", (0.0042, 0.0032))
        if q.random() < 0.7:
            led(px + 0.005, sw + 0.0135, "a", (0.0042, 0.0032))
    for i, px in enumerate(ports):  # 短跳线，每组一种颜色
        if i in (5, 9):
            continue
        mat = ("violet", "violet", "violet", "pink", "pink", "teal", "lilac", "lilac", "lilac", "teal", "violet", "pink")[i]
        for zz in (pp, sw):
            bbox("plug", (0.0118, 0.016, 0.0095), (px, y - 0.008, zz - 0.006), M["shell"], 0.001)["skip_proxy"] = True
        d = q.uniform(0.030, 0.040)
        tube("patch", [(px, y - 0.014, pp - 0.001), (px, y - d, pp - 0.004), (px + q.uniform(-0.004, 0.004), y - d - 0.006, (pp + sw) / 2), (px, y - d, sw + 0.004), (px, y - 0.014, sw - 0.001)], 0.0026, M[mat])["skip_proxy"] = True
    # 状态屏
    c, h = unit(z, 2)
    bbox("rk_screen_b", (pw - 0.060, 0.004, 0.076), (cx, y - 0.0015, c - 0.038), M["acrylic"], 0.002)
    group(decal("rk_screen", PROPS / "rackscreen.png", pw - 0.076, (cx, y - 0.0046, c), emit=1.7, alpha=False), "city")
    z += 2 * 0.0455 + 0.002
    for u in (2, 1):
        c, h = unit(z, u, "graphite")
        so = Soup()
        for k in range(34):
            so.box(mat_t(cx - 0.198 + k * 0.012, y - 0.0008, z + h * 0.24), (0.0058, 0.0012, h * 0.52), 0)
        so.done("vent", M["gasket"], skip=True)
        z += u * 0.0455 + 0.002
    # 侧面走线
    for i, (mat, r) in enumerate((("rubber", 0.0042), ("violet", 0.0028), ("rubber", 0.0036))):
        xx = x0 + 0.036 + i * 0.008
        tube("riser", [(xx, y - 0.004, 0.16), (xx - 0.002, y - 0.010, 0.5), (xx + 0.003, y - 0.008, 0.9), (xx, y - 0.010, 1.2), (xx, y + 0.01, z - 0.02)], r, M[mat])["skip_proxy"] = True
    MARKS.setdefault("leds", []).extend(leds)

    # 机柜上面两格
    warm = glow("shelf_strip_rack", "#ffab6e", 6)
    for zz in (z + 0.030, 1.985):
        bbox("board", (w, DEPTH - 0.012, T), (cx, -(DEPTH - 0.012) / 2, zz - T), W["oak_h"], 0.0014, 2)
    for zz in (1.985 - T, HIGH):
        group(bbox("led_strip", (w - 0.03, 0.007, 0.0016), (cx, -DEPTH + 0.030, zz - 0.0012), warm, 0), "city")["skip_proxy"] = True
    bk = Books(31)
    bk.row(x0 + 0.010, z + 0.030, 1.985 - T - z - 0.030, [("r", 9), ("lean", 1)], right=cx + 0.05)
    storage(x1 - 0.120, z + 0.030, 0.215, 0.150, "fabric_white", 0)
    storage(cx - 0.05, 1.985, 0.400, 0.175, "fabric_dark", 3)
    bk.done("books_rack")
    print("机柜指示灯", len(leds))


# ------------------------------------------------------------------ 靠窗那头
def floating():
    bk = Books(53)
    a, b = 0.95, 2.36
    for z, plan, x in ((1.180, [("r", 8), ("lean", 1), ("gap", 0.15), ("s", 3, 0, 7), ("gap", 0.004), ("r", 5)], a + 0.05), (1.600, [("gap", 0.16), ("r", 9), ("lean", 2), ("gap", 0.20), ("r", 6)], a + 0.05)):
        bbox("float", (b - a, 0.205, 0.026), ((a + b) / 2, -0.1025 - 0.018, z - 0.026), W["oak_h"], 0.002, 2)
        group(bbox("float_led", (b - a - 0.06, 0.005, 0.0016), ((a + b) / 2, -0.205, z - 0.0276), glow("float_led", "#ff9a72", 3.4), 0), "city")["skip_proxy"] = True
        bk.row(x, z, 0.33, plan, y=-0.196, right=b - 0.03)
    succulent(a + 0.345, -0.115, 1.180, 0.046, 9)
    paw(a + 0.120, -0.110, 1.600, 0.135, 0)
    succulent(a + 0.660, -0.112, 1.600, 0.042, 14)
    speaker(b - 0.090, -0.112, 1.180, 0.046, 0.118)
    pothos(b - 0.170, -0.110, 1.600, [(-90, 0.030, 0.26), (-120, 0.034, 0.36), (-60, 0.030, 0.18)], 8, 0.052)
    bk.done("books_window")
    # 两块搁板之间的墙上：开关和温控
    slab("switch", (0.086, 0.010, 0.086), 0.004, (0.735, -0.022, 1.16), M["shell"], 0.002)
    bbox("switch_key", (0.066, 0.004, 0.066), (0.735, -0.027, 1.170), M["shell"], 0.002)
    group(bbox("switch_led", (0.010, 0.001, 0.002), (0.735, -0.0296, 1.180), glow("switch_led", "#ffb68a", 6), 0), "city")["skip_proxy"] = True


def build():
    materials()
    with wall("left"):
        paneling([-2.62, -1.90, -1.20, -0.50, 0.20, 0.74, 1.35, 1.95, 2.56], [0, 0.72, 1.44, 2.02, 2.56], bevel=0 if K.LOW else 0.003)
        carcass()
        fill()
        homelab()
        floating()


def lights():
    with wall("left"):
        # 书脊正面补一点暖光，机柜那头补一点紫
        area("shelf_fill", (-0.55, -1.30, 2.30), (-0.70, 0, 1.05), 0.9, "#ffc09a", 1.5, "city", 120)
        area("rack_fill", (-1.70, -1.10, 2.20), (-1.92, 0, 0.9), 0.6, "#a98cff", 5.0, "city", 120)
    for ob in K.BG.objects:
        if ob.name.split(".")[0] in ("shelf_fill", "rack_fill"):
            ob.visible_glossy = False
