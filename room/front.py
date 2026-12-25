"""正面：窗、霓虹灯牌、桌子和桌上的电脑。桌上的东西放 FG，墙和窗放 BG。"""
import json
import math
import random

import bpy
import kit as K
from kit import (EYE, M, MARKS, PROPS, Mat, Matrix, Vector, area, at, bbox, cyl, decal, droop, finish, glow, group, label3d, lathe, local, loft,
                 mark, mark_m, mesh, mesh_from, ring, rod, rot, slab, srgb, tube)
from mathutils import noise

DESK = 0.7500   # 桌面高度


def window():
    """窗、窗台和左边的墙垛。"""
    # 窗洞左边的整面墙垛：金属板 + 铆钉
    y = 1.15
    bbox("pier", (0.95, 0.2, 2.56), (-1.085, y + 0.12, 0), M["wall"], 0)
    for (cx, w) in ((-1.345, 0.42), (-0.865, 0.50)):
        for z, h in ((0.60, 0.30), (0.915, 0.62), (1.55, 0.62), (2.185, 0.36)):
            bbox("panel", (w - 0.012, 0.022, h - 0.012), (cx, y + 0.012, z), M["wall"], 0.004, 2)
            for sx in (-1, 1):
                for zz in (0.03, h - 0.045):
                    cyl("rivet", 0.0065, 0.004, (cx + sx * (w / 2 - 0.03), y + 0.001, z + zz), M["steel"], (0, -1, 0), 0.0045, 12, 0)
    bbox("wall_under", (2.2, 0.2, 0.62), (0.47, y + 0.12, 0), M["wall"], 0)
    bbox("wall_over", (2.2, 0.2, 0.2), (0.47, y + 0.12, 2.40), M["wall"], 0)
    bbox("wall_right", (0.4, 0.2, 2.56), (1.72, y + 0.12, 0), M["wall"], 0)

    # 窗框
    f = M["frame"]
    bbox("sill", (2.16, 0.24, 0.045), (0.455, y + 0.03, 0.615), f, 0.006)
    bbox("jamb_l", (0.075, 0.15, 1.78), (-0.590, y + 0.06, 0.65), f, 0.006)
    bbox("jamb_r", (0.075, 0.15, 1.78), (1.500, y + 0.06, 0.65), f, 0.006)
    bbox("mullion", (0.058, 0.12, 1.78), (0.640, y + 0.07, 0.65), f, 0.006)
    bbox("transom", (2.10, 0.10, 0.044), (0.455, y + 0.075, 2.175), f, 0.005)
    bbox("head", (2.16, 0.15, 0.07), (0.455, y + 0.06, 2.36), f, 0.006)
    for x in (-0.59, 0.64, 1.5):
        for z in (0.74, 1.2, 1.66, 2.10, 2.29):
            cyl("bolt", 0.010, 0.006, (x, y - 0.014 if x != 0.64 else y + 0.011, z), M["steel"], (0, -1, 0), 0.009, 6, 0)
    MARKS["glass"] = [[-0.556, y + 0.105, 0.655], [1.466, y + 0.105, 2.37]]

    # 窗台上的杂物，逆光剪影
    r = random.Random(5)
    for x, h, w, mat in ((-0.46, 0.115, 0.033, "teal"), (-0.385, 0.10, 0.033, "red"), (0.42, 0.13, 0.030, "gun"), (0.50, 0.17, 0.026, "teal"),
                         (0.80, 0.115, 0.033, "yellow"), (0.875, 0.115, 0.033, "gun")):
        cyl("can", w, h, (x, y + r.uniform(-0.04, 0.01), 0.660), M[mat], n=28, bevel=0.004)
    bbox("crate", (0.17, 0.12, 0.11), (-0.24, y - 0.01, 0.660), M["cardboard"], 0.002, m=rot(rz=8))


def desk():
    bbox("desk", (3.3, 1.02, 0.036), (0.06, -0.09, 0.714), M["desk"], 0.004)
    bbox("desk_edge", (3.3, 0.012, 0.040), (0.06, -0.606, 0.711), M["graphite"], 0.002)
    group(bbox("desk_strip", (3.24, 0.004, 0.004), (0.06, -0.600, 0.706), glow("desk_strip", K.PC, 5.0), 0), "pc")
    for x in (-1.36, 1.50):   # 升降桌腿
        bbox("leg", (0.085, 0.060, 0.690), (x, -0.06, 0.024), M["graphite"], 0.006)
        bbox("leg_in", (0.066, 0.044, 0.300), (x, -0.06, 0.40), M["alu"], 0.004)
        slab("leg_foot", (0.090, 0.720, 0.026), 0.020, (x, -0.09, 0.0), M["graphite"], 0.005)
    bbox("beam", (2.80, 0.040, 0.060), (0.07, -0.06, 0.640), M["graphite"], 0.004)
    slab("cable_tray", (1.20, 0.110, 0.070), 0.020, (0.10, 0.16, 0.630), M["graphite"], 0.004)
    # 桌下的抽屉柜
    with at(-0.86, -0.12, 0.0):
        slab("cab", (0.420, 0.520, 0.560), 0.022, (0, 0, 0.040), M["shell"], 0.004)
        for i, (z, h) in enumerate(((0.050, 0.250), (0.308, 0.136), (0.452, 0.136))):
            bbox("cab_front", (0.404, 0.018, h - 0.008), (0, -0.262, z), M["shell"], 0.004)
            bbox("cab_grip", (0.404, 0.012, 0.010), (0, -0.264, z + h - 0.010), M["graphite"], 0.002)
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl("caster", 0.022, 0.020, (sx * 0.160 - 0.010, sy * 0.200, 0.020), M["rubber"], (1, 0, 0), n=24)


def cables():
    # 天花板垂下来的线
    cab = (("rubber", 0.011), ("rubber", 0.008), ("red", 0.0045), ("rubber", 0.014), ("teal", 0.0045), ("rubber", 0.006))
    for i, (mat, rad) in enumerate(cab):
        a = (-1.55 + 0.05 * i, 0.98 + 0.02 * i, 2.54 - 0.018 * i)
        b = (1.38 + 0.05 * i, 0.72 + 0.03 * i, 2.24 + 0.03 * i)
        tube("hang", droop(a, b, 0.10 + 0.030 * i, 11, 0.010, i), rad, M[mat])
    for i, x in enumerate((-1.535, -1.487)):
        rod("pipe", (x, 1.07, 0.5), (x, 1.07, 2.56), 0.018 - 0.005 * i, M["steel"], n=20)


# ------------------------------------------------------------------ 霓虹灯牌
SIGN = json.loads((PROPS.parents[2] / "src/sign.json").read_text(encoding="utf-8"))   # 图案。每条是一根灯管：SVG 路径（只用 M L C Q），和网页上色用的颜色；100 格是 s 米，y 向下


def bend(d, tol):
    """路径变成折线。尖角磨圆一点，像真的弯玻璃管；离连线不到 tol 格的点省掉。"""
    t, P, i = d.split(), [], 0
    while i < len(t):
        n = "MLQC".index(t[i]) or 1
        q = [Vector((float(t[i + k]), float(t[i + k + 1]))) for k in range(1, 2 * n, 2)]
        if t[i] == "M":
            P = q
        else:
            c = [P[-1], *q]
            m = max(2, math.ceil(sum((u - v).length for u, v in zip(c, c[1:]))))   # 大约一格一个点
            for j in range(1, m + 1):
                v = c
                while len(v) > 1:
                    v = [a.lerp(b, j / m) for a, b in zip(v, v[1:])]
                P.append(v[0])
        i += 1 + 2 * n
    for _ in range(4):
        P = [P[0], *((a + b * 2 + c) / 4 for a, b, c in zip(P, P[1:], P[2:])), P[-1]]

    def thin(a, b):
        k = (P[b] - P[a]).normalized()
        far, j = max((abs((P[j] - P[a]).cross(k)), j) for j in range(a + 1, b)) if b - a > 1 else (0, 0)
        return thin(a, j)[:-1] + thin(j, b) if far > tol else [P[a], P[b]]

    return thin(0, len(P) // 2)[:-1] + thin(len(P) // 2, len(P) - 1)


def neon():
    cx, y, top, s, pitch = -1.250, 1.098, 2.150, 0.225, 0.258
    bbox("neon_board", (0.335, 0.012, pitch * 4 + 0.055), (cx, y + 0.030, top - pitch * 4 - 0.018), M["acrylic"], 0.004)
    for sx in (-1, 1):
        for z in (top + 0.012, top - pitch * 4 + 0.007):
            cyl("standoff", 0.009, 0.05, (cx + sx * 0.148, y + 0.022, z), M["chrome"], (0, 1, 0), n=20)
    tubes = [(bend(d, 0.25 if K.LOW else 0.02), small) for small, key in enumerate(("tubes", "small")) for d, _ in SIGN[key]]
    # 都按红光渲染，只存有多亮，颜色由网页给（src/sign.js）。另外几面墙上的光是照着总长 1560 格的灯管渲染的，长了短了就调亮度，两面墙接着的地方才对得上
    k = 1560 / sum((p - q).length for pts, _ in tubes for p, q in zip(pts, pts[1:]))
    lamp, lamp2 = glow("neon_tube", "#ff1a12", 34 * k), glow("neon_core", "#ff6a55", 60 * k)
    for path, small in tubes:
        # 小件贴着底板装，不然和自己的倒影叠在一起，看不出是什么
        yy, tail = (y + 0.016, 0.003) if small else (y, 0.0068)
        pts = [(cx - s / 2 + p.x / 100 * s, yy, top - 0.012 - p.y / 100 * s) for p in path]
        group(tube("neon", pts, 0.0058, lamp, smooth=False), "neon")
        core = group(tube("neon_core", [(a, b - 0.0045, c) for a, b, c in pts], 0.0019, lamp2, smooth=False), "neon")
        core["skip_proxy"] = True
        for e in (pts[0], pts[-1]):   # 灯管两头的黑套
            cyl("electrode", tail, y + 0.022 - yy if small else 0.026, (e[0], yy - (0 if small else 0.004), e[2]), M["rubber"], (0, 1, 0), n=14)
    MARKS["neon"] = [cx, y, top - pitch * 2]
    bbox("transformer", (0.16, 0.06, 0.085), (cx + 0.02, y + 0.015, 0.955), M["gun"], 0.006)
    group(bbox("transformer_led", (0.012, 0.004, 0.006), (cx + 0.07, y - 0.017, 1.005), glow("led_r", "#ff3a20", 30), 0), "neon")
    tube("neon_wire", [(cx + 0.02, y, 1.04), (cx + 0.03, y - 0.01, 1.075), (cx - 0.02, y + 0.005, 1.095), (cx, y + 0.02, 1.11)], 0.004, M["rubber"])
    tube("neon_wire2", [(cx - 0.05, y + 0.01, 0.98), (cx - 0.13, y, 0.93), (cx - 0.215, y - 0.02, 1.02), (cx - 0.225, y - 0.03, 1.5)], 0.005, M["rubber"])


# ------------------------------------------------------------------ 主角：曲面带鱼屏
SCREEN = dict(x=0.0, y=-0.08, z=1.110, w=1.100, h=0.465, R=1.5)


def arc(s, z, off=0.0):
    """曲面屏上弧长 s、高度 z 处的点；off 是沿法线往屏幕后面退多少。网页里用同一条公式。"""
    R, a = SCREEN["R"], s / SCREEN["R"]
    return (SCREEN["x"] + (R + off) * math.sin(a), SCREEN["y"] - R + (R + off) * math.cos(a), SCREEN["z"] + z)


def arc_ring(w, h, r, off, dz=0.0):
    """贴着弧面的圆角矩形一圈。横边要多分几段才跟得上弧度。"""
    n, m = (2, 10) if K.LOW else (5, 44)
    pts = []
    for sx, sz, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        ox, oz = sx * (w / 2 - r), sz * (h / 2 - r)
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((ox + r * math.cos(a), oz + r * math.sin(a)))
        if sx * sz > 0:  # 右上角之后走上边，左下角之后走下边
            x0, x1, zz = ox, -ox, oz + sz * r
            pts += [(x0 + (x1 - x0) * i / m, zz) for i in range(1, m)]
    return [arc(s, z + dz, off) for s, z in pts]


def monitor():
    S = SCREEN
    w, h, W, H, d = S["w"], S["h"], S["w"] + 0.013, S["h"] + 0.019, -0.003
    L = [arc_ring(W * 0.80, H * 0.62, 0.03, 0.052, d), arc_ring(W * 0.84, H * 0.70, 0.03, 0.046, d), arc_ring(W * 0.90, H * 0.80, 0.02, 0.026, d), arc_ring(W - 0.002, H - 0.002, 0.009, 0.019, d),
         arc_ring(W, H, 0.010, 0.0165, d), arc_ring(W, H, 0.010, 0.0008, d), arc_ring(W - 0.0016, H - 0.0016, 0.0095, -0.0009, d),
         arc_ring(w + 0.0030, h + 0.0030, 0.0045, -0.0009), arc_ring(w + 0.0004, h + 0.0004, 0.0040, 0.0012)]
    loft("mon", L, [M["shell"], M["graphite"], M["gasket"]], [0, 0, 0, 0, 0, 1, 1, 2], K.FG, angle=28)
    n = 8 if K.LOW else 56
    v = [arc(w * (i / n - 0.5), sz * h / 2, 0.0010) for i in range(n + 1) for sz in (-1, 1)]
    scr = group(mesh("mon_lcd", v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], glow("mon_light", K.SCREEN, 3.0), K.FG, angle=60), "tv")
    scr["skip_proxy"] = True
    if K.PREVIEW:  # 预览：把预告片封面贴在弧面上
        pic = Mat("mon_pic")
        pic.pbr(base=(0, 0, 0), rough=0.4, emit=pic.image(PROPS.parents[2] / "public/clips/puzzle.webp", uv=pic.node("ShaderNodeUVMap", uv_map="uv").outputs[0]).outputs[0], power=1.0)
        ob = mesh("mon_pic", [arc(w * (i / n - 0.5), sz * h / 2, 0.0004) for i in range(n + 1) for sz in (-1, 1)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], pic, K.FG, angle=60)
        ly = ob.data.uv_layers.new(name="uv")
        for li, lp in enumerate(ob.data.loops):
            ly.data[li].uv = (lp.vertex_index // 2 / n, lp.vertex_index % 2)
    MARKS["screen"] = dict(c=list(arc(0, 0)), w=w, h=h, R=S["R"])
    label3d("badge", "Harukili", 0.0094, (0, S["y"] - 0.0012, S["z"] - h / 2 - 0.0066), M["alu"], 0.0002, col=K.FG)

    # 支架：一片铝板颈 + 薄底座
    y = S["y"] + 0.066
    slab("mon_base", (0.310, 0.210, 0.0080), 0.032, (0, y + 0.004, DESK), M["alu"], 0.0018, 3, col=K.FG)
    bbox("mon_neck", (0.082, 0.014, 0.350), (0, y + 0.022, DESK + 0.006), M["alu"], 0.004, col=K.FG, m=rot(rx=3))
    cyl("mon_joint", 0.030, 0.036, (0, y - 0.022, S["z"] - 0.02), M["graphite"], (0, 1, 0), n=40, bevel=0.003, col=K.FG)
    group(bbox("mon_under", (0.180, 0.002, 0.0022), (0, y - 0.1016, DESK + 0.0028), glow("mon_under", K.PC, 9), 0, col=K.FG), "pc")

    # 挂在屏幕顶上的灯：照亮键盘，不照屏幕
    top = S["z"] + H / 2 + d
    yb = S["y"] - 0.020
    slab("bar_clip", (0.060, 0.062, 0.020), 0.012, (0, S["y"] + 0.006, top + 0.001), M["graphite"], 0.003, col=K.FG)
    cyl("bar", 0.0105, 0.580, (-0.290, yb, top + 0.018), M["graphite"], (1, 0, 0), n=32, bevel=0.0025, col=K.FG)
    for sx in (-1, 1):
        cyl("bar_cap", 0.0108, 0.010, (sx * 0.286 - 0.005, yb, top + 0.018), M["alu"], (1, 0, 0), n=32, bevel=0.002, col=K.FG)
    group(bbox("bar_led", (0.535, 0.0085, 0.0016), (0, yb - 0.0042, top + 0.0082), glow("bar_led", "#ffd9b0", 22), 0, col=K.FG, m=rot(rx=-26)), "city")

    # 夹在中间的全息投影器
    hz = top + 0.0215
    cyl("puck", 0.040, 0.013, (0, S["y"] + 0.002, hz), M["graphite"], r2=0.038, n=64, bevel=0.0025, seg=3, col=K.FG)
    group(cyl("puck_ring", 0.0345, 0.0012, (0, S["y"] + 0.002, hz + 0.0126), glow("holo_ring", "#5af0ff", 26), n=64, bevel=0, col=K.FG), "holo")
    cyl("puck_lens", 0.0300, 0.0026, (0, S["y"] + 0.002, hz + 0.0126), M["acrylic"], r2=0.026, n=56, bevel=0.0006, col=K.FG)
    MARKS["holo"] = dict(hub=[0, S["y"] + 0.002, hz + 0.0156], c=[0, S["y"] + 0.002, hz + 0.196])


# ------------------------------------------------------------------ 海景房机箱
def fan(r, mat="shell"):
    """12 厘米风扇，局部坐标里朝 -y。中间发光的一圈归到机箱 RGB。"""
    s = r * 1.075
    if K.LOW:
        bbox("fan", (2 * s, 0.022, 2 * s), (0, 0.011, -s), M[mat], 0, col=K.FG)
        return
    for a in range(4):
        bbox("fan_frame", (2 * s, 0.024, s * 0.10), (0, 0, 0), M[mat], 0.0015, 2, m=rot(ry=90 * a) @ Matrix.Translation((0, 0.012, s * 0.90)), col=K.FG)
    ring("fan_wall", r * 0.985, r * 0.045, (0, 0.012, 0), M[mat], (0, 1, 0), 72, 8, K.FG)
    group(ring("fan_glow", r * 0.93, r * 0.034, (0, 0.002, 0), glow("fan_glow", K.PC, 9), (0, 1, 0), 72, 8, K.FG), "pc")
    cyl("fan_hub", r * 0.33, 0.014, (0, 0.016, 0), M["graphite"], (0, -1, 0), r2=r * 0.31, n=40, bevel=0.002, col=K.FG)
    group(cyl("fan_dot", r * 0.17, 0.0006, (0, 0.0018, 0), glow("fan_dot", K.PC, 3), (0, -1, 0), n=32, bevel=0, col=K.FG), "pc")
    v, f = [], []
    for b in range(9):
        k = len(v)
        for i in range(7):
            t = i / 6
            q = r * (0.31 + 0.59 * t)
            for j, e in enumerate((0.0, 0.5, 1.0)):
                a = math.tau * b / 9 + 0.55 * t * t + (e - 0.5) * (0.66 - 0.16 * t)
                v.append((q * math.cos(a), 0.005 + 0.013 * e + 0.002 * math.sin(math.pi * e), q * math.sin(a)))
        f += [(k + 3 * i + j, k + 3 * i + j + 1, k + 3 * i + j + 4, k + 3 * i + j + 3) for i in range(6) for j in range(2)]
    mesh("fan_blade", v, f, M["frost"], K.FG, angle=60)


def pc():
    L, D, H = 0.460, 0.285, 0.470
    F = K.FG
    fr = Mat("frost")
    fr.pbr(base=(0.42, 0.40, 0.50), rough=0.35, trans=0.35, spec=0.5)
    M["frost"] = fr
    with at(0.930, 0.150, DESK + 0.0005, rz=14), local(Matrix.Scale(0.90, 4)):
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl("pc_foot", 0.017, 0.013, (sx * (L / 2 - 0.045), sy * (D / 2 - 0.040), 0), M["rubber"], n=28, col=F)
        slab("pc_base", (L, D, 0.040), 0.014, (0, 0, 0.012), M["shell"], 0.003, 3, col=F)
        slab("pc_top", (L, D, 0.032), 0.014, (0, 0, H - 0.032), M["shell"], 0.003, 3, col=F)
        slab("pc_mesh", (L - 0.060, D - 0.070, 0.0012), 0.010, (0, 0.006, H - 0.0006), M["gasket"], 0, col=F)["skip_proxy"] = True
        if not K.LOW:
            for i in range(30):
                bbox("pc_slat", (0.0050, D - 0.072, 0.0022), (-0.193 + i * 0.01331, 0.006, H - 0.0002), M["shell"], 0.0008, 1, col=F)
        # 底边一圈灯带，正面和左面
        for size, p in (((L - 0.030, 0.0016, 0.0036), (0, -D / 2 - 0.0004, 0.030)), ((0.0016, D - 0.030, 0.0036), (-L / 2 - 0.0004, 0, 0.030))):
            group(bbox("pc_strip", size, p, glow("pc_strip", K.PC, 7), 0, col=F), "pc")
        z0, z1 = 0.052, H - 0.032
        bbox("pc_back", (L - 0.012, 0.006, z1 - z0), (0, D / 2 - 0.008, z0), M["graphite"], 0.001, col=F)
        bbox("pc_side", (0.006, D - 0.012, z1 - z0), (L / 2 - 0.005, 0, z0), M["shell"], 0.001, col=F)
        for x, y in ((-L / 2 + 0.008, D / 2 - 0.008), (L / 2 - 0.008, -D / 2 + 0.008), (L / 2 - 0.008, D / 2 - 0.008)):
            bbox("pc_post", (0.013, 0.013, z1 - z0), (x, y, z0), M["shell"], 0.002, col=F)
        for size, p in (((L - 0.012, 0.0036, z1 - z0), (-0.004, -D / 2 + 0.004, z0)), ((0.0036, D - 0.016, z1 - z0), (-L / 2 + 0.004, -0.002, z0))):
            g = bbox("pc_glass", size, p, M["glass"], 0.0008, 1, col=F)
            g.visible_shadow = False
            g["skip_proxy"] = True

        # 主板和上面的东西
        yb = D / 2 - 0.014
        bbox("mb", (0.246, 0.004, 0.320), (-0.070, yb, 0.092), M["pcb"], 0.001, col=F)
        for i, (x, z, w, h, t, mat) in enumerate(((-0.160, 0.268, 0.046, 0.140, 0.034, "shell"), (-0.075, 0.374, 0.140, 0.030, 0.026, "shell"), (-0.040, 0.222, 0.150, 0.026, 0.010, "alu"),
                                                  (0.015, 0.140, 0.072, 0.066, 0.014, "shell"), (-0.110, 0.150, 0.110, 0.022, 0.009, "alu"))):
            bbox("mb_part", (w, t, h), (x, yb - t / 2, z), M[mat], 0.003, col=F)
        for i in range(5):
            bbox("mb_fin", (0.0040, 0.002, 0.120), (-0.178 + i * 0.0075, yb - 0.0345, 0.278), M["graphite"], 0.0006, 1, col=F)["skip_proxy"] = True
        for i in range(4):
            x = 0.0 + i * 0.0100
            bbox("ram", (0.0060, 0.036, 0.132), (x, yb - 0.018, 0.246), M["shell"], 0.0012, 2, col=F)
            group(bbox("ram_led", (0.0052, 0.0050, 0.128), (x, yb - 0.0385, 0.248), glow("ram_led", K.PC, 5), 0.0012, 2, col=F), "pc")
        # 水冷头：正面是一块小圆屏，网页实时画
        pz = 0.312
        cyl("pump", 0.0385, 0.046, (-0.078, yb, pz), M["shell"], (0, -1, 0), r2=0.0370, n=64, bevel=0.003, seg=3, col=F)
        group(ring("pump_ring", 0.0342, 0.0017, (-0.078, yb - 0.0462, pz), glow("pump_ring", K.PC, 9), (0, 1, 0), 72, 8, F), "pc")
        cyl("pump_lcd", 0.0318, 0.0012, (-0.078, yb - 0.0452, pz), M["acrylic"], (0, -1, 0), n=56, bevel=0, col=F)
        MARKS["pump"] = dict(m=mark_m(Matrix.Translation((-0.078, yb - 0.0476, pz))), r=0.0308)
        for i, dx in enumerate((-0.012, 0.012)):
            tube("pipe", [(-0.078 + dx, yb - 0.030, pz + 0.030), (-0.078 + dx, yb - 0.034, pz + 0.060), (-0.050 + dx, yb - 0.060, 0.408), (0.020 + dx, yb - 0.075, 0.420), (0.060 + dx, yb - 0.075, z1 + 0.004)], 0.0062, M["lilac"] if i else M["shell"], F)
        # 竖插显卡：三个小风扇朝外
        gz, gy = 0.070, -0.030
        slab("gpu", (0.318, 0.128, 0.044), 0.012, (-0.045, gy + 0.022, gz + 0.064), M["shell"], 0.0035, 3, m=rot(90), col=F)
        bbox("gpu_back", (0.312, 0.004, 0.122), (-0.045, gy + 0.0245, gz + 0.003), M["graphite"], 0.001, col=F)
        for i in range(3):
            with at(-0.146 + i * 0.101, gy - 0.0260, gz + 0.064):
                if K.LOW:
                    continue
                cyl("gpu_hole", 0.0455, 0.0010, (0, 0.0030, 0), M["gasket"], (0, -1, 0), n=56, bevel=0, col=F)
                with at(0, -0.0010, 0):
                    gpu_fan(0.0440)
        for i, x in enumerate((-0.0955, 0.0055)):
            group(bbox("gpu_line", (0.0030, 0.0012, 0.112), (x, gy - 0.0226, gz + 0.008), glow("gpu_line", K.PC, 8), 0, m=rot(ry=12), col=F), "pc")
        # 侧面三个、底下三个风扇
        for i in range(3):
            with at(L / 2 - 0.036, 0.006, z0 + 0.064 + i * 0.1235, rz=-90):
                fan(0.0560)
            with at(-0.135 + i * 0.1235, 0.030, z0 + 0.026, rx=-90):
                fan(0.0560)
        # 定制线：一排一排理好的编织线
        if not K.LOW:
            for i in range(10):
                x, mat = 0.060 + i * 0.0042, ("shell", "shell", "lilac")[i % 3]
                tube("sleeve", [(0.056, yb - 0.010, 0.200 + i * 0.0050), (0.080, yb - 0.030, 0.201 + i * 0.0050), (0.108, yb - 0.026, 0.198 + i * 0.0050), (0.128, yb + 0.004, 0.196 + i * 0.0050)], 0.0021, M[mat], F)
            for i in range(8):
                tube("sleeve2", [(-0.060 + i * 0.0048, gy + 0.018, gz + 0.126), (-0.058 + i * 0.0048, gy + 0.030, gz + 0.150), (-0.020 + i * 0.0048, gy + 0.075, gz + 0.150), (0.040 + i * 0.0048, yb - 0.004, gz + 0.120)], 0.0021, M["lilac" if i % 3 == 2 else "shell"], F)
        # 箱子里站着一位
        with at(-0.186, -0.098, z0, rz=-6):
            acrylic("cat-bread", 0.066, 0.066, base=False)
        area("pc_in", (0, -0.01, z1 - 0.006), (0, 0.0, 0.1), 0.36, K.PC, 0.95, "pc", 170, size_y=0.20)
        MARKS["pc"] = dict(m=mark_m(Matrix.Translation((0, 0, H / 2))), w=L, h=H, d=D)


def gpu_fan(r):
    group(ring("gpu_glow", r * 0.97, r * 0.022, (0, 0, 0), glow("gpu_glow", K.PC, 5), (0, 1, 0), 64, 8, K.FG), "pc")
    cyl("gpu_hub", r * 0.32, 0.0040, (0, 0.0018, 0), M["alu"], (0, -1, 0), r2=r * 0.29, n=36, bevel=0.001, col=K.FG)
    v, f = [], []
    for b in range(11):
        k = len(v)
        for i in range(5):
            t = i / 4
            q = r * (0.30 + 0.62 * t)
            for e in (0.0, 1.0):
                a = math.tau * b / 11 - 0.5 * t * t + (e - 0.5) * 0.46
                v.append((q * math.cos(a), -0.0012 + 0.0040 * e, q * math.sin(a)))
        f += [(k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2) for i in range(4)]
    mesh("gpu_blade", v, f, M["shell"], K.FG, angle=60)


# ------------------------------------------------------------------ 键盘、鼠标、旋钮屏、桌垫
def deskmat():
    m = Mat("deskmat")
    uv = m.node("ShaderNodeTexCoord").outputs["Generated"]
    m.pbr(base=m.image(PROPS / "deskmat.png", uv=uv).outputs[0], rough=0.86, spec=0.25)
    m.bump(m.noise(900, 2), 0.25, 0.0005)
    slab("deskmat", (0.940, 0.368, 0.0036), 0.020, (0.090, -0.372, DESK), m, 0.0012, 2)


def keyboard():
    """65% 配列，白帽配淡紫，Esc 是猫爪、回车是星星：图里被“优化”掉的那把键盘。"""
    u, rows = 0.0178, ([1] * 13 + [2], [1.5] + [1] * 12 + [1.5], [1.75] + [1] * 11 + [2.25], [2.25] + [1] * 10 + [1.75, 1], [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25])
    W, D = 15 * u + 0.018, 5 * u + 0.018
    with at(-0.060, -0.372, DESK + 0.0072, rx=5.5, rz=-1.5):
        slab("kb", (W, D, 0.0170), 0.009, (0, 0, 0), M["shell"], 0.0026, 3, col=K.FG)
        group(slab("kb_light", (W - 0.013, D - 0.013, 0.0006), 0.004, (0, 0, 0.0170), glow("kb_light", K.PC, 1.5), 0, col=K.FG), "pc")
        parts = {"shell": [], "lilac": [], "violet": []}
        for r_, row in enumerate(rows):
            x, k = -7.5 * u, 15 / sum(row)
            for i, wu in enumerate(row):
                w = wu * u * k
                last = i == len(row) - 1
                mat = "violet" if (r_, i) in ((0, 0), (2, len(row) - 1)) else "lilac" if (last or i == 0 or (r_ == 4 and i != 3) or (r_ == 3 and i >= len(row) - 2)) else "shell"
                parts[mat].append((x + w / 2, (2 - r_) * u, w - 0.0020, u - 0.0020))
                x += w
        for mat, ks in parts.items():
            v, f = [], []
            for cx, cy, w, d in ks:
                b = len(v)
                for zz, ins in ((0.0196, 0.0), (0.0284, 0.0027)):
                    v += [(cx - w / 2 + ins, cy - d / 2 + ins * 0.8, zz), (cx + w / 2 - ins, cy - d / 2 + ins * 0.8, zz), (cx + w / 2 - ins, cy + d / 2 - ins * 1.3, zz), (cx - w / 2 + ins, cy + d / 2 - ins * 1.3, zz)]
                f += [tuple(b + i for i in q) for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
            mesh("keys_" + mat, v, f, M[mat], K.FG, 0.0013, 3)
        decal("key_paw", PROPS / "key_paw.png", 0.0104, (-7.0 * u, 2 * u - 0.0004, 0.02855), rot(-90), K.FG, emit=0.0)
        decal("key_star", PROPS / "key_star.png", 0.0108, (6.4 * u, -0.0004, 0.02855), rot(-90), K.FG, emit=0.3)
        start = mark(-0.085, D / 2 + 0.002, 0.0085)
    # 弹簧线：先直一段，再绕成卷，最后钻到支架后面
    a, b = Vector(start), Vector((-0.250, -0.030, DESK + 0.011))
    ax = (b - a).normalized()
    s1 = ax.cross(Vector((0, 0, 1))).normalized()
    s2 = s1.cross(ax)
    pts, turns = [a, a + ax * 0.018], 19
    n = turns * (6 if K.LOW else 12)
    p0, p1 = a + ax * 0.030, a + ax * ((b - a).length - 0.050)
    for i in range(n + 1):
        t = math.tau * turns * i / n
        pts.append(p0.lerp(p1, i / n) + (s1 * math.cos(t) + s2 * math.sin(t)) * 0.0078 + Vector((0, 0, 0.0036)))
    pts += [b, b + Vector((-0.02, 0.05, -0.006)), (-0.10, 0.10, DESK + 0.004)]
    tube("coil", pts, 0.0021, M["lilac"], K.FG, 2)


def mouse():
    with at(0.196, -0.362, DESK + 0.0036, rz=-8):
        nx, ny = (16, 24) if K.LOW else (30, 44)
        L, W, H = 0.0620, 0.0318, 0.0385
        v = []
        for j in range(ny + 1):
            a = -math.pi / 2 + math.pi * j / ny
            y = L * math.sin(a)
            r = max(0.0, math.cos(a)) ** 0.62
            w = W * r * (1 - 0.10 * math.exp(-((y - 0.004) / 0.020) ** 2))
            h = H * max(0.0, math.cos(a * 0.93 - 0.18)) ** 0.62
            for i in range(nx + 1):
                b = math.pi * i / nx
                cx, sz = math.cos(b), math.sin(b)
                v.append((w * math.copysign(abs(cx) ** 0.72, cx), y, max(0.0, h * sz ** 0.60)))
        f = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
        mesh("mouse", v, f, M["shell"], K.FG, angle=70)
        if not K.LOW:  # 左右键之间、键和手托之间的缝，贴着曲面走
            hi = lambda j, i: Vector(v[j * (nx + 1) + i]) + Vector((0, 0, 0.0001))  # noqa: E731
            tube("mouse_gap", [hi(j, nx // 2) for j in range(ny // 2 + 2, ny - 5)], 0.0007, M["gasket"], K.FG)["skip_proxy"] = True
            tube("mouse_gap", [hi(ny // 2 + 2, i) for i in range(3, nx - 2)], 0.0006, M["gasket"], K.FG)["skip_proxy"] = True
        cyl("wheel", 0.0112, 0.0074, (-0.0037, 0.0330, 0.0272), M["graphite"], (1, 0, 0), n=32, bevel=0.0012, col=K.FG)
        group(cyl("wheel_led", 0.0114, 0.0018, (-0.0009, 0.0330, 0.0272), glow("wheel_led", K.PC, 8), (1, 0, 0), n=32, bevel=0, col=K.FG), "pc")


def dial():
    """铝旋钮，顶面是一块小圆屏。画面和转动都由网页实时画。"""
    with at(0.345, -0.350, DESK + 0.0036):
        slab("dial_foot", (0.092, 0.092, 0.010), 0.030, (0, 0, 0), M["shell"], 0.003, 3, col=K.FG)
        with at(0, 0, 0.0062, rx=13):
            n, r = (48, 0.0345) if K.LOW else (216, 0.0345)
            pts = [((r - 0.0009 * (0.5 + 0.5 * math.cos(math.tau * i / n * 72)) * (not K.LOW)) * math.cos(math.tau * i / n), (r - 0.0009 * (0.5 + 0.5 * math.cos(math.tau * i / n * 72)) * (not K.LOW)) * math.sin(math.tau * i / n)) for i in range(n)]
            group(cyl("dial_glow", 0.0372, 0.0026, (0, 0, 0.0050), glow("dial_glow", K.PC, 11), n=72, bevel=0, col=K.FG), "pc")
            v = [(a, b, 0.0076) for a, b in pts] + [(a, b, 0.0330) for a, b in pts]
            mesh("dial", v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))], M["alu"], K.FG, 0.0010, 2)
            cyl("dial_rim", 0.0332, 0.0012, (0, 0, 0.0328), M["alu"], n=72, bevel=0.0004, col=K.FG)
            cyl("dial_lcd", 0.0308, 0.0008, (0, 0, 0.0336), M["acrylic"], n=72, bevel=0.0002, col=K.FG)
            MARKS["dial"] = dict(m=mark_m(Matrix.Translation((0, 0, 0.0350)) @ rot(-90)), r=0.0302)


def acrylic(name, w, h, base=True, tint="#a08cff"):
    """亚克力灯牌：印着角色的透明板，插在发光底座上，边缘被灯导亮。局部坐标原点在底座底面中心。"""
    F, z = K.FG, 0.020 if base else 0.004
    if base:
        slab("ac_base", (w + 0.022, 0.050, 0.022), 0.012, (0, 0, 0), M["shell"], 0.003, 3, col=F)
        group(bbox("ac_slot", (w + 0.002, 0.0074, 0.0010), (0, 0, 0.0218), glow("ac_slot", tint, 2.4), 0, col=F), "city")
    else:
        slab("ac_foot", (w * 0.62, 0.030, 0.004), 0.006, (0, 0, 0), M["shell"], 0.001, 2, col=F)
    loop = [(x, 0, zz) for x, _, zz in K.rr(w, h, 0.012, 0, z + h / 2, 0, 5 if K.LOW else 8)]
    k = len(loop)
    g = mesh("ac_plate", [(x, -0.0028, zz) for x, _, zz in loop] + [(x, 0.0028, zz) for x, _, zz in loop],
             [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, k + i, k + (i + 1) % k, (i + 1) % k) for i in range(k)], M["glass"], F, angle=40)
    g.visible_shadow = False
    if not K.LOW:
        group(tube("ac_edge", loop + [loop[0]], 0.0011, glow("ac_edge", tint, 2.0 if base else 1.4), F, smooth=False), "city")
    # 画按板子的比例居中裁切；自己带一点光，像背光灯牌
    im = bpy.data.images.load(str(PROPS / f"cut_{name}.png"), check_existing=True)
    pw, ph = w - 0.005, h - 0.005
    r = (pw / ph) / (im.size[0] / im.size[1])
    du, dv = (1.0, 1.0 / r) if r > 1 else (r, 1.0)
    mt = Mat("ac_print")
    t = mt.image(PROPS / f"cut_{name}.png", uv=mt.node("ShaderNodeUVMap", uv_map="uv").outputs[0], ext="EXTEND")
    # 灯光会把浅色冲淡，先把画压暗、加对比，亮起来以后才接近原图
    deep = mt.node("ShaderNodeGamma", {"Color": t.outputs[0], "Gamma": 1.35}).outputs[0]
    mt.pbr(base=mt.mix(1.0, deep, (0.62, 0.62, 0.62), "MULTIPLY"), rough=0.6, spec=0.15, alpha=t.outputs[1], emit=deep, power=0.17)
    ring_ = K.rr(pw, ph, 0.010, 0, z + h / 2, 0, 8)
    ob = mesh("ac_pic", [(x, -0.0003, zz) for x, _, zz in ring_], [tuple(range(len(ring_)))], mt, F)
    ly = ob.data.uv_layers.new(name="uv")
    for li, lp in enumerate(ob.data.loops):
        x, _, zz = ob.data.vertices[lp.vertex_index].co
        ly.data[li].uv = (0.5 + x / pw * du, (1 - dv) * 0.35 + (zz - z - 0.0025) / ph * dv)
    ob["skip_proxy"] = True
    group(ob, "city")


def stands():
    with at(-0.588, -0.205, DESK, rz=15):
        acrylic("cat-selfie", 0.106, 0.156)
    with at(-0.728, -0.270, DESK, rz=23):
        acrylic("dragon-selfie", 0.098, 0.144, tint="#ff9fd8")


# ------------------------------------------------------------------ 桌上别的东西
def ramen():
    x, y, z, n = -0.905, -0.195, 0.7505, 48 if K.LOW else 72
    prof = [(0.0, 0.0), (0.044, 0.0), (0.0455, 0.004), (0.0615, 0.098), (0.0650, 0.0995), (0.0655, 0.1025), (0.0635, 0.1045), (0.0600, 0.1025), (0.0580, 0.086), (0.0, 0.084)]
    v, f, fm = [], [], []
    for r, h in prof:
        v += [(r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), h) for i in range(n)]
    for k in range(len(prof) - 1):
        for i in range(n):
            f.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
            fm.append(0 if k == 2 else 2 if k == len(prof) - 2 else 1)
    wrap = Mat("ramen_wrap")
    wrap.pbr(base=wrap.image(PROPS / "ramen.png", uv=wrap.node("ShaderNodeUVMap", uv_map="uv").outputs[0]).outputs[0], rough=0.5)
    soup = Mat("soup").pbr(base=srgb("#8a4a1c"), rough=0.12, coat=0.6)
    ob = mesh_from("ramen", v, f, [wrap, M["white"], soup], K.FG, face_mats=fm, smooth=40)
    ly = ob.data.uv_layers.new(name="uv")
    for p in ob.data.polygons:
        for li in p.loop_indices:
            c = ob.data.vertices[ob.data.loops[li].vertex_index].co
            a = (math.atan2(c.y, c.x) / math.tau) % 1
            ly.data[li].uv = (a, (c.z - 0.004) / 0.094)
        us = [ly.data[li].uv.x for li in p.loop_indices]
        if max(us) - min(us) > 0.5:
            for li in p.loop_indices:
                if ly.data[li].uv.x < 0.5:
                    ly.data[li].uv.x += 1
    ob.matrix_world = Matrix.Translation((x, y, z)) @ rot(rz=16)
    for dy, a in ((-0.006, 24), (0.008, 20)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        rod("chop", (x - 0.095 * c, y + dy - 0.095 * s, z + 0.1085), (x + 0.130 * c, y + dy + 0.130 * s, z + 0.1105), 0.0036, M["wood"], K.FG, 10, 0.0024)
    MARKS["steam"] = [x, y, z + 0.10]


def pieces():
    """桌上散着几块拼图，呼应第一个网页。"""
    def outline(s):
        pts = []
        prof = [(0, 0), (0.34, 0), (0.40, 0.03), (0.38, 0.10), (0.33, 0.17), (0.36, 0.25), (0.44, 0.29), (0.5, 0.30), (0.56, 0.29), (0.64, 0.25), (0.67, 0.17), (0.62, 0.10), (0.60, 0.03), (0.66, 0)]
        c = [(-0.5, 0.5), (0.5, 0.5), (0.5, -0.5), (-0.5, -0.5)]
        for i, kn in enumerate((1, 1, -1, -1)):
            a, b = Vector(c[i]), Vector(c[(i + 1) % 4])
            d = b - a
            nrm = Vector((-d.y, d.x))
            pts += [(a + d * t + nrm * k * kn) * s for t, k in prof]
        return pts[::-1]

    for at, rz, mat, tilt in (((0.500, -0.300, 0.7505), 18, "orange", 0), ((0.566, -0.262, 0.7505), -34, "teal", 0), ((0.560, -0.330, 0.7505), 65, "ivory", 0), ((0.622, -0.300, 0.7505), 8, "red", 0)):
        p = outline(0.036)
        n, h = len(p), 0.0048
        v = [(a.x, a.y, 0) for a in p] + [(a.x, a.y, h) for a in p]
        f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
        ob = finish(mesh_from("piece", v, f, [M[mat]], K.FG), 0.0007, 2)
        ob.matrix_world = Matrix.Translation(at) @ rot(rz=rz)


def bonsai():
    """玻璃罩里的樱花盆景：Haruki，春树。"""
    x, y, z, R, H = 1.375, 0.230, 0.7505, 0.092, 0.300
    cyl("jar_base", R + 0.010, 0.040, (x, y, z), M["gun"], r2=R + 0.007, n=64, col=K.FG, bevel=0.004)
    group(cyl("jar_ring", R + 0.0095, 0.0035, (x, y, z + 0.026), glow("jar_led", "#8df5e6", 6), n=64, bevel=0, col=K.FG), "city")
    cyl("jar_cap", R + 0.004, 0.022, (x, y, z + H), M["gun"], r2=R - 0.006, n=64, col=K.FG, bevel=0.004)
    cyl("jar_knob", 0.012, 0.016, (x, y, z + H + 0.022), M["steel"], n=28, col=K.FG, bevel=0.003)
    group(cyl("jar_lamp", R - 0.018, 0.002, (x, y, z + H - 0.0025), glow("jar_lamp", "#ffe9d2", 11), n=40, bevel=0, col=K.FG), "city")
    g = cyl("jar_glass", R, H - 0.040, (x, y, z + 0.040), M["glass"], n=72, bevel=0, col=K.FG, cap=False)
    g.visible_shadow = False
    if K.LOW:
        return
    moss = Mat("moss")
    moss.pbr(base=moss.mix(moss.noise(60, 4), srgb("#20361c"), srgb("#5c7a34")), rough=0.95)
    moss.bump(moss.noise(220, 3), 0.8, 0.004)
    v, f, n = [], [], 48
    for k in range(9):
        r = (R - 0.006) * (1 - k / 9)
        for i in range(n):
            a = math.tau * i / n
            p = Vector((r * math.cos(a), r * math.sin(a), 0))
            v.append((p.x, p.y, 0.010 + 0.020 * (1 - (r / R) ** 2) + 0.012 * noise.noise(p * 34)))
    for k in range(8):
        f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    f.append(tuple(8 * n + i for i in range(n)))
    ob = mesh_from("moss", v, f, [moss], K.FG, smooth=180)
    ob.location = (x, y, z + 0.036)

    bark = Mat("bark").pbr(base=srgb("#4a3529"), rough=0.9)
    bark.bump(bark.noise(90, 5, stretch=(1, 1, 0.3)), 0.7, 0.003)
    r_ = random.Random(24)
    tips = []

    def grow(p, d, L, rad, depth):
        pts, radii = [p.copy()], [rad]
        for i in range(4):
            d = (d + Vector((r_.uniform(-1, 1), r_.uniform(-1, 1), r_.uniform(-0.5, 0.7))) * 0.34).normalized()
            p = p + d * L / 4
            q = Vector((p.x - x, p.y - y, 0))
            if q.length > R - 0.022:  # 别长出玻璃罩
                q = q.normalized() * (R - 0.022)
                p.x, p.y = x + q.x, y + q.y
            p.z = min(p.z, z + H - 0.030)
            pts.append(p.copy())
            radii.append(rad * (1 - 0.13 * (i + 1)))
        tube("branch", pts, 1.0, bark, K.FG, 5, True, radii)
        if depth == 0:
            tips.append((p, d))
            return
        for _ in range(3 if depth > 1 else r_.choice((2, 3))):
            a = Vector((r_.uniform(-1, 1), r_.uniform(-1, 1), r_.uniform(-0.12, 0.62))).normalized()
            grow(pts[r_.choice((2, 3, 4))].copy(), (d * 0.45 + a).normalized(), L * r_.uniform(0.58, 0.76), rad * 0.56, depth - 1)
        tips.append((p, d))

    grow(Vector((x - 0.018, y, z + 0.050)), Vector((0.42, 0.05, 1)), 0.112, 0.0092, 3)

    # 花：五瓣
    pet = Mat("petal")
    out = pet.t.nodes["Material Output"].inputs[0]
    pet.t.nodes.remove(pet.bsdf)
    c = pet.mix(pet.node("ShaderNodeObjectInfo").outputs["Random"], srgb("#ffd3df"), srgb("#f58fb0"))
    df, tl = pet.node("ShaderNodeBsdfDiffuse", {"Color": c}), pet.node("ShaderNodeBsdfTranslucent", {"Color": c})
    pet.t.links.new(pet.node("ShaderNodeMixShader", {0: 0.45, 1: df.outputs[0], 2: tl.outputs[0]}).outputs[0], out)
    v, f = [], []
    for k in range(5):
        a = math.tau * k / 5
        ca, sa = math.cos(a), math.sin(a)
        b = len(v)
        for (u, w, h) in ((0.0006, 0, 0), (0.0030, -0.0019, 0.0011), (0.0030, 0.0019, 0.0011), (0.0058, -0.0021, 0.0027), (0.0052, 0, 0.0022), (0.0058, 0.0021, 0.0027)):
            v.append((u * ca - w * sa, u * sa + w * ca, h))
        f += [(b, b + 1, b + 2), (b + 1, b + 3, b + 4), (b + 1, b + 4, b + 2), (b + 2, b + 4, b + 5)]
    flower = bpy.data.meshes.new("flower")
    flower.from_pydata(v, [], f)
    flower.materials.append(pet.m)
    flower.shade_smooth()
    for p, d in tips:
        for _ in range(11):
            o = Vector((r_.gauss(0, 1), r_.gauss(0, 1), r_.gauss(0.2, 0.8))) * 0.0088
            q = p + o
            rel = Vector((q.x - x, q.y - y, 0))
            if rel.length > R - 0.010 or q.z > z + H - 0.014:
                continue
            ob = bpy.data.objects.new("flower", flower)
            K.FG.objects.link(ob)
            ob.matrix_world = Matrix.Translation(q) @ (o + Vector((0, -0.004, 0.004))).to_track_quat("Z", "Y").to_matrix().to_4x4() @ rot(rz=r_.uniform(0, 360)) @ Matrix.Scale(r_.uniform(0.85, 1.35), 4)
    for _ in range(26):  # 落在苔藓上的花瓣
        a, r = r_.uniform(0, math.tau), (R - 0.02) * math.sqrt(r_.random())
        ob = bpy.data.objects.new("fallen", flower)
        K.FG.objects.link(ob)
        ob.matrix_world = Matrix.Translation((x + r * math.cos(a), y + r * math.sin(a), z + 0.052 + 0.016 * (1 - (r / R) ** 2))) @ rot(r_.uniform(-25, 25), r_.uniform(-25, 25), r_.uniform(0, 360))


def guide():
    """透明玻璃屏：实时显示频道表。画面由网页画，这里只有玻璃、底座和边光。"""
    base = Matrix.Translation((-0.835, 0.095, 0.7505)) @ rot(rz=23)
    W, H = 0.262, 0.318

    def put(ob, x, y, z):
        ob.matrix_world = base @ Matrix.Translation((x, y, z))
        return ob

    put(bbox("guide_base", (0.200, 0.074, 0.026), (0, 0, 0), M["gun"], 0.005), 0, 0, 0)
    put(bbox("guide_clip", (0.150, 0.022, 0.034), (0, 0, 0), M["steel"], 0.003), 0, 0, 0.024)
    group(put(bbox("guide_led", (0.120, 0.002, 0.003), (0, 0, 0), glow("guide_led", "#3fe6f5", 14), 0), 0, -0.0375, 0.012), "city")
    g = put(bbox("guide_glass", (W, 0.0055, H), (0, 0, 0), M["glass"], 0.0015), 0, 0, 0.044)
    g.visible_shadow = False
    g["skip_proxy"] = True
    group(put(bbox("guide_edge", (W * 0.98, 0.0035, 0.0016), (0, 0, 0), glow("guide_edge", "#3fe6f5", 6), 0), 0, 0, 0.0440), "city")
    m4 = base @ Matrix.Translation((0, -0.0035, 0.044 + H / 2))
    MARKS["guide"] = dict(m=[list(r) for r in m4], w=W, h=H)


def lamp():
    base, elbow, head = Vector((-1.120, 0.150, 0.7505)), Vector((-1.215, 0.235, 1.165)), Vector((-0.905, 0.040, 1.232))
    cyl("lamp_base", 0.074, 0.016, base, M["gun"], r2=0.070, n=48, bevel=0.004, col=K.FG)
    cyl("lamp_post", 0.012, 0.030, base + Vector((0, 0, 0.016)), M["steel"], n=24, col=K.FG)
    for off in (-0.011, 0.011):
        rod("lamp_a", base + Vector((off, 0, 0.040)), elbow + Vector((off, 0, 0)), 0.0046, M["steel"], K.FG, 16)
        rod("lamp_b", elbow + Vector((0, off, 0)), head + Vector((-0.02, off, 0.012)), 0.0046, M["steel"], K.FG, 16)
    cyl("lamp_joint", 0.017, 0.034, elbow - Vector((0, 0.017, 0)), M["gun"], (0, 1, 0), n=28, bevel=0.003, col=K.FG)
    d = Vector((1, -0.52, -0.10)).normalized()
    bbox("lamp_head", (0.215, 0.034, 0.018), head, M["gun"], 0.006, m=d.to_track_quat("X", "Z").to_matrix().to_4x4(), col=K.FG)
    group(bbox("lamp_tube", (0.196, 0.020, 0.003), head - Vector((0, 0, 0.0036)), glow("lamp_light", "#ff9c4e", 95), 0, m=d.to_track_quat("X", "Z").to_matrix().to_4x4(), col=K.FG), "city")
    tube("lamp_wire", [base + Vector((0.05, -0.03, 0.006)), base + Vector((0.14, -0.10, 0.004)), base + Vector((0.10, -0.24, 0.004)), base + Vector((-0.12, -0.34, 0.004)), base + Vector((-0.4, -0.36, 0.004))], 0.003, M["rubber"])


# ------------------------------------------------------------------ 灯光
def lights(city_exr, city_info, show_city):
    # 城市本身就是光源：把城市底图立在窗外，位置和从镜头看到的一致
    D = 26.0
    m = Mat("cityglow")
    m.t.nodes.remove(m.bsdf)
    uv = m.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    im = m.image(city_exr, color=False, uv=uv, ext="CLIP")
    e = m.node("ShaderNodeEmission", {"Color": im.outputs[0], "Strength": 1.0})
    m.t.links.new(e.outputs[0], m.t.nodes["Material Output"].inputs[0])
    x0, x1, z0, z1 = (EYE[0] + city_info["x0"] * D, EYE[0] + city_info["x1"] * D, EYE[2] + city_info["z0"] * D, EYE[2] + city_info["z1"] * D)
    yy = EYE[1] + D
    ob = mesh_from("city_plane", [(x0, yy, z0), (x1, yy, z0), (x1, yy, z1), (x0, yy, z1)], [(0, 1, 2, 3)], [m], K.BG)
    ly = ob.data.uv_layers.new(name="uv")
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        ly.data[i].uv = q
    ob["skip_proxy"] = True
    ob.visible_camera = show_city
    group(ob, "city")

    area("sky_teal", (2.5, 3.0, 2.4), (0.1, 0.0, 0.95), 1.6, "#1fd0e6", 95, "city")
    area("sky_blue", (-0.1, 3.2, 3.1), (0.0, 0.0, 0.8), 1.8, "#2f8fd0", 60, "city")
    only = bpy.data.collections.new("FILLED")
    for ob in list(K.FG.objects) + [o for o in K.BG.objects if o.name.split(".")[0] in ("desk", "mat", "guide_base", "lamp_base")]:
        only.objects.link(ob)
    area("fill_teal", (1.45, -1.10, 1.72), (0.05, -0.1, 0.98), 0.50, "#35d6e8", 6.0, "city", 120)
    area("fill_top", (0.35, -1.25, 2.35), (0.05, 0.0, 0.95), 0.70, "#b9d6e6", 5.0, "city", 120)
    area("fill_red", (-1.40, -0.95, 1.50), (-0.05, -0.1, 0.98), 0.45, "#ff2a18", 6.0, "neon", 120, only)
    wash = area("neon_wash", (-1.250, 0.70, 1.64), (-1.250, 1.15, 1.62), 0.75, "#ff2114", 2.6, "neon", 170)
    mirror = bpy.data.collections.new("MIRROR")   # 灯牌的底板亮得能照人，会照出这盏灯方方的一块，所以不照它
    mirror.objects.link(bpy.data.objects["neon_board"])
    mirror.collection_objects[0].light_linking.link_state = "EXCLUDE"
    wash.light_linking.receiver_collection = mirror
    area("lamp_pool", (-0.905, 0.035, 1.217), (-0.74, -0.10, 0.75), 0.12, "#ffa861", 3.6, "city", 115)
    # 屏幕的光打到身后再弹回来，给桌上的东西正面补一点；墙和天花板靠真实的反弹
    area("tv_bounce", (0.0, -3.92, 1.55), (0.0, 0.6, 1.2), 2.3, "#ffffff", 30.0, "tv", 170, only)
    area("sky_red", (-1.6, 2.6, 1.0), (-0.2, 0.2, 0.9), 1.0, "#ff3a22", 26, "neon")

    h = MARKS["holo"]["c"]
    li = bpy.data.lights.new("holo_light", "POINT")
    li.energy, li.color, li.shadow_soft_size = 11.0, srgb("#4fe9ff"), 0.075
    ob = bpy.data.objects.new("holo_light", li)
    K.BG.objects.link(ob)
    ob.location, ob.visible_camera = h, False
    group(ob, "holo")


def build():
    window()
    desk()
    cables()
    neon()
    deskmat()
    monitor()
    pc()
    keyboard()
    mouse()
    dial()
    stands()
    lamp()
    ramen()
    pieces()
    bonsai()
    guide()
