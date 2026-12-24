"""搭房间。只负责建模、材质和灯光；渲染与导出见 render_room.py。

坐标单位是米：x 向右，y 向里（离镜头越远越大），z 向上。镜头固定在 EYE，水平看向 +y。
"""
import math
import random

import bpy
from blendkit import BUILD, Mat, V, emitter, link, mesh_from, rot, srgb
from mathutils import Matrix, Vector, noise

EYE = (0.0, -1.40, 1.32)
PROPS, CITY, FONTS = BUILD / "props", BUILD / "city", BUILD / "fonts"
LOW = False          # 导出投影用的简模时为 True：倒角和圆柱少分几段
MARKS = {}           # 网页要用的位置：屏幕、旋钮、全息图、指示灯……
FG = BG = None       # 前景（电视和桌上的东西）与背景分开，网页里各用一张底图


# ------------------------------------------------------------------ 建模工具
def finish(ob, bevel=0.0, seg=3, angle=35):
    me = ob.data
    me.shade_smooth()
    if bevel:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, 1 if LOW else seg, "ANGLE", math.radians(angle)
        b.harden_normals = True
    else:
        me.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def bbox(name, size, at, mat, bevel=0.003, seg=3, m=None, col=None, taper=1.0):
    """带倒角的盒子。at 是底面中心；m 是附加旋转（绕底面中心）；taper 是顶面相对底面的比例。"""
    sx, sy, sz = (s / 2 for s in size)
    k = taper
    v = [(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0), (-sx * k, -sy * k, 2 * sz), (sx * k, -sy * k, 2 * sz), (sx * k, sy * k, 2 * sz), (-sx * k, sy * k, 2 * sz)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_from(name, v, f, [mat], col or BG)
    ob.matrix_world = Matrix.Translation(at) @ (m or Matrix())
    return finish(ob, bevel, seg)


def cyl(name, r, h, at, mat, axis=(0, 0, 1), r2=None, n=48, bevel=0.0015, seg=2, col=None, cap=True):
    """圆柱/圆台，从 at 沿 axis 伸出 h。"""
    n = max(10, n // 3) if LOW else n
    r2 = r if r2 is None else r2
    v = [(r * math.cos(t), r * math.sin(t), 0) for t in (math.tau * i / n for i in range(n))]
    v += [(r2 * math.cos(t), r2 * math.sin(t), h) for t in (math.tau * i / n for i in range(n))]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if cap:
        f += [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    ob = mesh_from(name, v, f, [mat], col or BG)
    ob.matrix_world = Matrix.Translation(at) @ Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix().to_4x4()
    return finish(ob, bevel, seg, 40)


def rod(name, a, b, r, mat, col=None, n=20, r2=None, bevel=0.0):
    a, b = Vector(a), Vector(b)
    return cyl(name, r, (b - a).length, a, mat, b - a, r2, n, bevel, 2, col)


def tube(name, pts, r, mat, col=None, res=6, smooth=True, radii=None):
    """沿点列的线缆。"""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", r, 1 if LOW else 4, 3 if LOW else res
    cu.use_fill_caps = True
    sp = cu.splines.new("NURBS" if smooth else "POLY")
    sp.points.add(len(pts) - 1)
    for i, (p, q) in enumerate(zip(sp.points, pts)):
        p.co = (*q, 1)
        p.radius = radii[i] if radii else 1
    if smooth:
        sp.order_u, sp.use_endpoint_u = 4, True
    ob = bpy.data.objects.new(name, cu)
    (col or BG).objects.link(ob)
    cu.materials.append(mat.m if isinstance(mat, Mat) else mat)
    return ob


def droop(a, b, sag, n=9, wob=0.0, seed=0):
    r = random.Random(seed)
    a, b = Vector(a), Vector(b)
    out = []
    for i in range(n):
        t = i / (n - 1)
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        if 0 < i < n - 1:
            p += Vector((r.uniform(-wob, wob), r.uniform(-wob, wob), r.uniform(-wob, wob) * 0.5))
        out.append(p)
    return out


def rr(w, h, r, cx, cz, y, n=None):
    """圆角矩形一圈点（xz 平面），从镜头看逆时针。"""
    n = n or (3 if LOW else 8)
    pts = []
    for sx, sz, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        ox, oz = cx + sx * (w / 2 - r), cz + sz * (h / 2 - r)
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((ox + r * math.cos(a), y, oz + r * math.sin(a)))
    return pts


def loft(name, loops, mats, seg_mat, col=None, cap_back=True, cap_front=False, angle=32):
    n, v, f, fm = len(loops[0]), [p for lp in loops for p in lp], [], []
    for k in range(len(loops) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
            fm.append(seg_mat[k])
    if cap_back:
        f.append(tuple(range(n - 1, -1, -1)))
        fm.append(seg_mat[0])
    if cap_front:
        f.append(tuple(range((len(loops) - 1) * n, len(loops) * n)))
        fm.append(seg_mat[-1])
    ob = mesh_from(name, v, f, mats, col or FG, face_mats=fm)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    w = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    w.keep_sharp = True
    return ob


def decal(name, png, w, at, m=None, col=None, emit=0.0, rough=0.5, alpha=True, h=None):
    """贴在物体表面的薄片。at 是中心，默认朝向镜头。"""
    im = bpy.data.images.load(str(png), check_existing=True)
    h = h or w * im.size[1] / im.size[0]
    mt = Mat(name)
    uv = mt.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    t = mt.image(png, uv=uv, ext="EXTEND")
    mt.pbr(base=t.outputs[0], rough=rough)
    if alpha:
        mt.pbr(alpha=t.outputs[1])
    if emit:
        mt.pbr(emit=t.outputs[0], power=emit)
    ob = mesh_from(name, [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], [mt], col or FG)
    ly = ob.data.uv_layers.new(name="uv")
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        ly.data[i].uv = q
    ob.matrix_world = Matrix.Translation(at) @ (m or Matrix())
    ob["skip_proxy"] = True
    return ob


def label3d(name, s, size, at, mat, depth=0.0008, m=None, col=None, font="Michroma.ttf"):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y = s, size, depth, "CENTER", "CENTER"
    cu.font = bpy.data.fonts.load(str(FONTS / font), check_existing=True)
    ob = bpy.data.objects.new(name, cu)
    (col or FG).objects.link(ob)
    ob.matrix_world = Matrix.Translation(at) @ (m or Matrix()) @ rot(90)
    cu.materials.append(mat.m if isinstance(mat, Mat) else mat)
    ob["skip_proxy"] = True
    return ob


def area(name, at, look, size, color, watts, group, spread=180, only=None):
    li = bpy.data.lights.new(name, "AREA")
    li.energy, li.color, li.size, li.spread = watts, srgb(color), size, math.radians(spread)
    ob = bpy.data.objects.new(name, li)
    BG.objects.link(ob)
    ob.location = at
    ob.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = False
    ob.lightgroup = group
    if only:  # 只照指定的物体
        ob.light_linking.receiver_collection = only
    return ob


def group(ob, name):
    ob.lightgroup = name
    return ob


# ------------------------------------------------------------------ 材质
M = {}


def materials():
    def plastic(name, base, grime, rough=0.42):
        m = Mat(name)
        ao = m.node("ShaderNodeAmbientOcclusion", {"Distance": 0.035}, samples=8, only_local=True).outputs["AO"]
        n = m.noise(9, 6, 0.6)
        dirt = m.math("MULTIPLY", m.ramp(ao, ((0.45, 0.0), (0.98, 1.0))), m.ramp(n, ((0.30, 0.72), (0.62, 1.0))))
        c = m.mix(m.ramp(m.noise(2.3, 3), ((0.35, 0.0), (0.7, 1.0))), base, tuple(a * b for a, b in zip(base, (0.93, 0.88, 0.76))))
        fine = m.noise(340, 2)
        m.pbr(base=m.mix(dirt, grime, c), rough=m.math("ADD", rough, m.math("MULTIPLY", m.noise(26, 5), 0.16)), spec=0.45)
        m.bump(fine, 0.10, 0.0004)
        return m

    M["ivory"] = plastic("ivory", srgb("#cfc8b6"), srgb("#4d4538"))
    M["shell"] = plastic("shell", srgb("#a9a392"), srgb("#38332a"), 0.5)
    M["dark"] = Mat("dark").pbr(base=(0.030, 0.032, 0.037), rough=0.40)
    M["gasket"] = Mat("gasket").pbr(base=(0.006, 0.006, 0.008), rough=0.35)
    M["rubber"] = Mat("rubber").pbr(base=(0.012, 0.013, 0.015), rough=0.7)

    def metal(name, base, rough, wear=0.0):
        m = Mat(name)
        s = m.noise(60, 4, 0.6, stretch=(1, 1, 14))
        m.pbr(base=m.mix(m.ramp(m.noise(7, 6), ((0.35, 0.0), (0.75, 1.0))), base, tuple(c * 0.6 for c in base)), metal=0.9,
              rough=m.math("ADD", rough, m.math("MULTIPLY", s, 0.22)))
        if wear:
            bev = m.node("ShaderNodeBevel", {"Radius": 0.004}, samples=4).outputs[0]
            geo = m.node("ShaderNodeNewGeometry").outputs["Normal"]
            dot = m.node("ShaderNodeVectorMath", {0: bev, 1: geo}, operation="DOT_PRODUCT").outputs["Value"]
            edge = m.math("MULTIPLY", m.ramp(dot, ((0.86, 1.0), (0.985, 0.0))), m.ramp(m.noise(40, 5), ((0.42, 0.0), (0.6, 1.0))))
            m.pbr(base=m.mix(m.math("MULTIPLY", edge, wear), base, (0.42, 0.42, 0.41)))
        return m

    M["gun"] = metal("gun", (0.085, 0.092, 0.104), 0.32, 0.8)
    M["steel"] = metal("steel", (0.24, 0.25, 0.27), 0.28, 0.5)
    M["chrome"] = Mat("chrome").pbr(base=(0.62, 0.63, 0.65), metal=1.0, rough=0.14)
    M["frame"] = metal("frame", (0.030, 0.034, 0.042), 0.36, 0.7)

    # 桌面：深色漆面，半镜面，带指印和细划痕，接得住霓虹倒影
    m = Mat("desk")
    smudge = m.ramp(m.noise(5.5, 7, 0.62, dist=0.6), ((0.35, 0.0), (0.72, 1.0)))
    scratch = m.ramp(m.noise(30, 3, 0.7, stretch=(1, 22, 1)), ((0.66, 0.0), (0.74, 1.0)))
    m.pbr(base=m.mix(m.noise(3, 5), (0.010, 0.011, 0.014), (0.020, 0.021, 0.025)),
          rough=m.math("ADD", m.math("ADD", 0.15, m.math("MULTIPLY", smudge, 0.17)), m.math("MULTIPLY", scratch, 0.12)), spec=0.55)
    m.bump(m.noise(70, 3), 0.03, 0.0006)
    M["desk"] = m

    # 墙板：旧金属，水渍
    m = Mat("wall")
    stain = m.ramp(m.noise(2.2, 8, 0.66, stretch=(3.5, 3.5, 0.5)), ((0.36, 0.0), (0.72, 1.0)))
    m.pbr(base=m.mix(stain, (0.105, 0.115, 0.128), (0.050, 0.054, 0.060)), rough=m.math("ADD", 0.38, m.math("MULTIPLY", stain, 0.25)), metal=0.35)
    m.bump(m.noise(24, 6), 0.12, 0.002)
    M["wall"] = m

    M["acrylic"] = Mat("acrylic").pbr(base=(0.004, 0.004, 0.005), rough=0.07, spec=0.6)
    M["red"] = Mat("red").pbr(base=srgb("#c8301c"), rough=0.4, coat=0.3)
    M["orange"] = Mat("orange").pbr(base=srgb("#e8601f"), rough=0.42)
    M["teal"] = Mat("teal").pbr(base=srgb("#1f7f86"), rough=0.4)
    M["yellow"] = Mat("yellow").pbr(base=srgb("#d69a22"), rough=0.45)
    M["white"] = Mat("white").pbr(base=srgb("#d8d6ce"), rough=0.45)
    M["cardboard"] = Mat("cardboard").pbr(base=srgb("#7d6448"), rough=0.85)
    M["paper"] = Mat("paper").pbr(base=srgb("#cfc9bb"), rough=0.8)
    M["wood"] = Mat("wood").pbr(base=srgb("#b98a55"), rough=0.55)

    # 薄玻璃：只要高光和一点点染色，不折射，免得噪点
    m = Mat("glass")
    out = m.t.nodes["Material Output"].inputs[0]
    m.t.nodes.remove(m.bsdf)
    fr = m.node("ShaderNodeLayerWeight", {"Blend": 0.22}).outputs["Fresnel"]
    tr = m.node("ShaderNodeBsdfTransparent", {"Color": (0.94, 0.97, 0.97)}).outputs[0]
    gl = m.node("ShaderNodeBsdfGlossy", {"Color": (1, 1, 1), "Roughness": 0.03}).outputs[0]
    lp = m.node("ShaderNodeLightPath").outputs["Is Shadow Ray"]
    fac = m.math("MULTIPLY", fr, m.math("SUBTRACT", 1.0, lp))
    mx = m.node("ShaderNodeMixShader", {0: fac, 1: tr, 2: gl})
    m.t.links.new(mx.outputs[0], out)
    M["glass"] = m


def glow(name, color, power):
    return emitter(name, srgb(color), power)


# ------------------------------------------------------------------ 外壳：墙、窗、桌
def shell():
    bbox("floor", (4.2, 3.8, 0.05), (0, -0.68, -0.05), M["wall"], 0)
    bbox("ceiling", (4.2, 3.8, 0.05), (0, -0.68, 2.56), M["wall"], 0)
    bbox("wall_l", (0.06, 3.8, 2.6), (-1.60, -0.68, 0), M["wall"], 0)
    bbox("wall_r", (0.06, 3.8, 2.6), (1.82, -0.68, 0), M["wall"], 0)
    bbox("wall_back", (4.2, 0.06, 2.6), (0, -2.55, 0), M["wall"], 0)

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

    # 左墙：墙板、两层搁板和上面的旧东西
    for yy in (0.22, 0.66):
        for z, h in ((0.80, 0.52), (1.335, 0.52), (1.87, 0.60)):
            bbox("side_panel", (0.018, 0.425, h), (-1.562, yy, z), M["wall"], 0.004, 2)
    for z, seed in ((1.115, 3), (1.545, 8)):
        bbox("shelf", (0.215, 0.80, 0.014), (-1.452, 0.62, z), M["steel"], 0.002)
        q = random.Random(seed)
        yy = 0.27
        while yy < 0.96:
            w, h = q.uniform(0.045, 0.13), q.uniform(0.06, 0.24)
            mat = M[q.choice(("gun", "ivory", "teal", "red", "cardboard", "dark", "yellow", "gun"))]
            if q.random() < 0.3:
                cyl("jar", w * 0.42, h * 0.75, (-1.44, yy + w / 2, z + 0.014), mat, n=28, bevel=0.004)
            else:
                bbox("stuff", (q.uniform(0.10, 0.17), w, h), (-1.45, yy + w / 2, z + 0.014), mat, 0.004, 2, rot(rz=q.uniform(-5, 5)))
            yy += w + q.uniform(0.004, 0.05)
    group(bbox("shelf_led", (0.004, 0.76, 0.004), (-1.350, 0.62, 1.111), glow("shelf_led", "#2fd8ea", 7), 0), "city")

    # 桌子
    bbox("desk", (3.3, 1.02, 0.036), (0.06, -0.09, 0.714), M["desk"], 0.004)
    bbox("desk_edge", (3.3, 0.012, 0.040), (0.06, -0.606, 0.711), M["steel"], 0.002)
    bbox("drawer", (0.70, 0.5, 0.16), (-0.62, -0.30, 0.55), M["gun"], 0.004)
    bbox("drawer2", (0.70, 0.5, 0.16), (0.62, -0.30, 0.55), M["gun"], 0.004)
    for x in (-0.62, 0.62):
        bbox("handle", (0.20, 0.018, 0.014), (x, -0.556, 0.625), M["steel"], 0.004)
    bbox("desk_strip", (1.2, 0.004, 0.004), (0, -0.560, 0.708), glow("strip", "#ff4a30", 2.2), 0)

    # 天花板垂下来的线
    cab = (("rubber", 0.011), ("rubber", 0.008), ("red", 0.0045), ("rubber", 0.014), ("teal", 0.0045), ("rubber", 0.006))
    for i, (mat, rad) in enumerate(cab):
        a = (-1.55 + 0.05 * i, 0.98 + 0.02 * i, 2.54 - 0.018 * i)
        b = (1.38 + 0.05 * i, 0.72 + 0.03 * i, 2.24 + 0.03 * i)
        tube("hang", droop(a, b, 0.10 + 0.030 * i, 11, 0.010, i), rad, M[mat])
    for i, x in enumerate((-1.50, -1.44)):
        rod("pipe", (x, 1.07, 0.5), (x, 1.07, 2.56), 0.018 - 0.005 * i, M["steel"], n=20)


# ------------------------------------------------------------------ 霓虹灯牌
STROKES = {  # 100x100 网格，y 向下；每条是一根灯管
    "风": [[(24, 14), (24, 44), (20, 70), (8, 90)], [(24, 14), (76, 14), (76, 52), (79, 76), (90, 88), (95, 72)],
          [(63, 31), (50, 54), (34, 74)], [(37, 34), (51, 53), (66, 72)]],
    "起": [[(10, 22), (46, 22)], [(28, 8), (28, 40)], [(5, 40), (50, 40)], [(29, 40), (29, 82)], [(29, 60), (47, 60)],
          [(15, 54), (13, 74), (4, 92)], [(12, 77), (30, 87), (60, 91), (96, 91)],
          [(57, 16), (89, 16), (89, 42), (59, 42), (59, 68), (64, 75), (88, 75), (94, 69), (94, 58)]],
    "云": [[(24, 18), (76, 18)], [(7, 42), (93, 42)], [(49, 42), (36, 62), (20, 84), (76, 79)], [(65, 62), (86, 92)]],
    "涌": [[(9, 13), (21, 24)], [(4, 38), (16, 47)], [(5, 90), (14, 76), (23, 58)], [(40, 11), (82, 11), (63, 26)], [(50, 18), (68, 31)],
          [(38, 36), (38, 68), (29, 92)], [(38, 36), (88, 36), (88, 82), (84, 91), (74, 88)], [(38, 53), (88, 53)], [(38, 70), (88, 70)], [(63, 36), (63, 91)]],
}


def round_path(pts, r=5.0, n=4):
    """把折线的拐角磨圆，像真的弯玻璃管。"""
    if len(pts) < 3:
        return [Vector((*p, 0)) for p in pts]
    P = [Vector((*p, 0)) for p in pts]
    out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, w = (a - b), (c - b)
        k = min(r, u.length * 0.45, w.length * 0.45)
        p, q = b + u.normalized() * k, b + w.normalized() * k
        out += [p.lerp(b, t).lerp(b.lerp(q, t), t) for t in (i / n for i in range(n + 1))]
    return out + [P[-1]]


def neon():
    cx, y, top, s, pitch = -1.085, 1.098, 2.030, 0.225, 0.258
    bbox("neon_board", (0.335, 0.012, pitch * 4 + 0.055), (cx, y + 0.030, top - pitch * 4 - 0.018), M["acrylic"], 0.004)
    for sx in (-1, 1):
        for z in (top + 0.012, top - pitch * 4 + 0.007):
            cyl("standoff", 0.009, 0.05, (cx + sx * 0.148, y + 0.022, z), M["chrome"], (0, 1, 0), n=20)
    lamp = glow("neon_tube", "#ff1a12", 34)
    lamp2 = glow("neon_core", "#ff6a55", 60)
    for i, ch in enumerate("风起云涌"):
        ox, oz = cx - s / 2, top - 0.012 - i * pitch
        for st in STROKES[ch]:
            pts = [(ox + p.x / 100 * s, y, oz - p.y / 100 * s) for p in round_path(st)]
            group(tube("neon", pts, 0.0058, lamp, smooth=False), "neon")
            group(tube("neon_core", [(a, b - 0.0045, c) for a, b, c in pts], 0.0019, lamp2, smooth=False), "neon")
            for e in (pts[0], pts[-1]):
                cyl("electrode", 0.0068, 0.026, (e[0], y - 0.004, e[2]), M["rubber"], (0, 1, 0), n=14)
    MARKS["neon"] = [cx, y, top - pitch * 2]
    bbox("transformer", (0.16, 0.06, 0.085), (cx + 0.02, y + 0.015, 0.835), M["gun"], 0.006)
    group(bbox("transformer_led", (0.012, 0.004, 0.006), (cx + 0.07, y - 0.017, 0.885), glow("led_r", "#ff3a20", 30), 0), "neon")
    tube("neon_wire", [(cx + 0.02, y, 0.92), (cx + 0.03, y - 0.01, 0.955), (cx - 0.02, y + 0.005, 0.975), (cx, y + 0.02, 0.99)], 0.004, M["rubber"])
    tube("neon_wire2", [(cx - 0.05, y + 0.01, 0.86), (cx - 0.20, y, 0.80), (cx - 0.33, y - 0.02, 0.95), (cx - 0.36, y - 0.03, 1.4)], 0.005, M["rubber"])


# ------------------------------------------------------------------ 主角：电视
TV = dict(x=0.0, y=-0.15, z=0.812, w=0.640, h=0.475, sw=0.432, sh=0.324, scx=-0.082, scz=0.012)


def tv():
    x, y, z, w, h = TV["x"], TV["y"], TV["z"], TV["w"], TV["h"]
    cz = z + h / 2
    sx, sz, sw, sh = x + TV["scx"], cz + TV["scz"], TV["sw"], TV["sh"]
    L = [rr(w * 0.55, h * 0.56, 0.05, x, cz - 0.01, y + 0.43), rr(w * 0.58, h * 0.60, 0.05, x, cz - 0.01, y + 0.42),
         rr(w * 0.64, h * 0.68, 0.05, x, cz - 0.008, y + 0.30), rr(w * 0.82, h * 0.86, 0.05, x, cz - 0.004, y + 0.215),
         rr(w * 0.945, h * 0.955, 0.036, x, cz, y + 0.17), rr(w * 0.965, h * 0.970, 0.034, x, cz, y + 0.155),
         rr(w * 0.965, h * 0.970, 0.034, x, cz, y + 0.072), rr(w * 0.945, h * 0.952, 0.030, x, cz, y + 0.070),
         rr(w * 0.945, h * 0.952, 0.030, x, cz, y + 0.062), rr(w - 0.004, h - 0.004, 0.032, x, cz, y + 0.060),
         rr(w, h, 0.034, x, cz, y + 0.056), rr(w, h, 0.034, x, cz, y + 0.010), rr(w - 0.005, h - 0.005, 0.032, x, cz, y + 0.0030),
         rr(w - 0.016, h - 0.016, 0.028, x, cz, y),
         rr(sw + 0.040, sh + 0.040, 0.040, sx, sz, y), rr(sw + 0.034, sh + 0.034, 0.039, sx, sz, y + 0.0025), rr(sw + 0.030, sh + 0.030, 0.038, sx, sz, y + 0.007),
         rr(sw + 0.028, sh + 0.028, 0.038, sx, sz, y + 0.0072), rr(sw - 0.004, sh - 0.004, 0.044, sx, sz, y + 0.030)]
    seg = [0] * 6 + [2, 2, 2] + [1] * 7 + [2, 3]
    loft("tv_shell", L, [M["shell"], M["ivory"], M["dark"], M["gasket"]], seg)

    # 屏幕：同一条公式网页里会再算一遍
    rings, v, f = (4 if LOW else 14), [], []
    n = len(rr(1, 1, 0.1, 0, 0, 0))
    edge, bulge = y + 0.026, 0.020
    for k in range(rings):
        s = 1 - k / rings
        v += [(sx + (px - sx) * s, edge - bulge * (1 - s * s), sz + (pz - sz) * s) for px, _, pz in rr(sw, sh, 0.046, sx, sz, 0)]
    v.append((sx, edge - bulge, sz))
    for k in range(rings - 1):
        f += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    f += [((rings - 1) * n + i, (rings - 1) * n + (i + 1) % n, rings * n) for i in range(n)]
    scr = group(mesh_from("tv_screen", v, f, [glow("tv_light", "#ffffff", 5.0)], FG, smooth=60), "tv")
    scr["skip_proxy"] = True
    MARKS["screen"] = dict(c=[sx, edge, sz], w=sw, h=sh, r=0.046, bulge=bulge)

    # 右侧控制面板
    px, pw = x + 0.246, 0.108
    bbox("tv_panel", (pw, 0.004, 0.392), (px, y - 0.0005, cz - 0.196), M["gun"], 0.0025, m=rot())
    bbox("tv_led_bezel", (0.090, 0.006, 0.050), (px, y - 0.003, cz + 0.128), M["gasket"], 0.002)
    MARKS["led"] = dict(c=[px, y - 0.0066, cz + 0.153], w=0.080, h=0.040)
    kz = cz + 0.045
    cyl("knob_ring", 0.045, 0.004, (px, y - 0.002, kz), M["steel"], (0, -1, 0), 0.043, 60)
    cyl("knob_skirt", 0.0385, 0.010, (px, y - 0.006, kz), M["rubber"], (0, -1, 0), 0.0365, 60)
    if LOW:
        cyl("knob", 0.031, 0.024, (px, y - 0.012, kz), M["dark"], (0, -1, 0), 0.029, 48)
    else:
        pts = []
        for i in range(144):
            a = math.tau * i / 144
            rr_ = 0.0312 - 0.0011 * (0.5 + 0.5 * math.cos(a * 36))
            pts.append((rr_ * math.cos(a), rr_ * math.sin(a)))
        vv = [(px + a, y - 0.014, kz + b) for a, b in pts] + [(px + a * 0.95, y - 0.036, kz + b * 0.95) for a, b in pts]
        ff = [(i, (i + 1) % 144, 144 + (i + 1) % 144, 144 + i) for i in range(144)] + [tuple(range(144, 288))]
        finish(mesh_from("knob", vv, ff, [M["dark"]], FG), 0.0008, 2)
    cyl("knob_cap", 0.0235, 0.0018, (px, y - 0.0360, kz), M["steel"], (0, -1, 0), 0.0228, 48)
    MARKS["knob"] = dict(c=[px, y - 0.0386, kz], r=0.0235)
    for i in range(11):
        a = math.radians(225 - 27 * i)
        at = (px + 0.0495 * math.cos(a), y - 0.0028, kz + 0.0495 * math.sin(a))
        bbox("tick", (0.0016, 0.001, 0.0065 if i % 5 == 0 else 0.0042), at, M["white"], 0, m=rot(ry=90 - math.degrees(a)) @ Matrix.Translation((0, 0, -0.002)))
    for i, (bx, mat) in enumerate(((-0.033, "red"), (0.0, "ivory"), (0.033, "ivory"))):
        bbox("btn", (0.022, 0.010, 0.013), (px + bx, y - 0.006, cz - 0.047), M[mat], 0.0016)
    for i in range(9):
        bbox("slot", (0.086, 0.003, 0.0052), (px, y - 0.0018, cz - 0.080 - i * 0.0115), M["gasket"], 0.0012, 2)
    for sx_ in (-1, 1):
        for sz_ in (-1, 1):
            cyl("screw", 0.0042, 0.0016, (px + sx_ * 0.0465, y - 0.0025, cz + sz_ * 0.188), M["steel"], (0, -1, 0), 0.0036, 16, 0.0004)

    # 铭牌、贴纸
    label3d("badge", "HARUKILI", 0.0235, (sx, y - 0.0008, z + 0.0290), M["gasket"], 0.0005)
    decal("st_round", PROPS / "sticker_round.png", 0.050, (x - 0.268, y - 0.0009, z + 0.0365), rot(ry=-9))
    decal("st_piece", PROPS / "sticker_piece.png", 0.036, (x + 0.103, y - 0.0009, z + 0.030), rot(ry=12))

    # 顶上：散热槽、提手、天线（也是全息投影器）
    top = z + h * 0.985
    for i in range(12):
        bbox("vent", (0.0085, 0.066, 0.002), (x - 0.215 + i * 0.0165, y + 0.112, top - 0.0008), M["gasket"], 0.0008, 1)
    cyl("hub", 0.060, 0.012, (x, y + 0.115, top - 0.003), M["gun"], r2=0.054, n=56, col=FG)
    cyl("hub2", 0.040, 0.016, (x, y + 0.115, top + 0.009), M["dark"], r2=0.034, n=48, col=FG)
    group(cyl("hub_ring", 0.0455, 0.0022, (x, y + 0.115, top + 0.0090), glow("holo_ring", "#5af0ff", 26), n=56, bevel=0, col=FG), "holo")
    tips = []
    for s in (-1, 1):
        a = Vector((x + s * 0.020, y + 0.115, top + 0.018))
        d = Vector((s * math.sin(math.radians(33)), 0.02, math.cos(math.radians(33)))).normalized()
        cyl("ball", 0.0105, 0.012, a - d * 0.002, M["steel"], d, 0.008, 24, 0.002, col=FG)
        for k, (l0, l1, r) in enumerate(((0.0, 0.13, 0.0046), (0.13, 0.25, 0.0036), (0.25, 0.355, 0.0026))):
            rod("ant", a + d * l0, a + d * l1, r, M["chrome"], FG, 18)
        t = a + d * 0.355
        cyl("tip", 0.0088, 0.024, t - d * 0.004, M["dark"], d, 0.0070, 24, 0.002, col=FG)
        group(cyl("tip_ring", 0.0093, 0.0035, t + d * 0.006, glow("holo_tip", "#7af4ff", 60), d, n=24, bevel=0, col=FG), "holo")
        tips.append(list(t + d * 0.02))
    MARKS["holo"] = dict(tips=tips, hub=[x, y + 0.115, top + 0.026], c=[x, y + 0.115, top + 0.262])
    MARKS["tv"] = dict(c=[x, y, cz], w=w, h=h)

    # 底座：信号处理器
    bz = 0.750
    bbox("deck", (0.600, 0.360, 0.050), (x, y + 0.195, bz + 0.004), M["gun"], 0.005)
    for s in (-1, 1):
        for d in (0.05, 0.33):
            cyl("foot", 0.018, 0.010, (x + s * 0.24, y + d, z - 0.0075), M["rubber"], n=24)
            cyl("foot2", 0.016, 0.006, (x + s * 0.26, y + d, bz - 0.0005), M["rubber"], n=20)
    bbox("deck_slot", (0.150, 0.006, 0.026), (x - 0.185, y + 0.0135, bz + 0.016), M["gasket"], 0.002)
    group(bbox("deck_strip", (0.190, 0.003, 0.0032), (x + 0.02, y + 0.0140, bz + 0.029), glow("deck_led", "#ffb25a", 9), 0), "city")
    for i in range(4):
        cyl("pot", 0.0085, 0.012, (x + 0.132 + i * 0.026, y + 0.016, bz + 0.029), M["steel"] if i % 2 else M["ivory"], (0, -1, 0), 0.0076, 24)
    decal("st_model", PROPS / "sticker_model.png", 0.056, (x + 0.262, y + 0.0146, bz + 0.0290), alpha=True, h=0.0235)


# ------------------------------------------------------------------ 桌上的东西
def keyboard():
    base = Matrix.Translation((0.0, -0.385, 0.757)) @ rot(rz=-2.5) @ rot(rx=5)
    u, rows = 0.0176, ([1] * 14, [1.5] + [1] * 12 + [0.5 + 1], [1.75] + [1] * 11 + [2.25 - 1], [2.25] + [1] * 10 + [1.75], [1.25, 1.25, 1.25, 5.25, 1.25, 1.25, 1.25, 1.25])
    W, D = 14 * u + 0.016, 5 * u + 0.016
    ob = bbox("kb", (W, D, 0.014), (0, 0, 0), M["gun"], 0.004, col=FG)
    ob.matrix_world = base
    pl = bbox("kb_glow", (W - 0.012, D - 0.012, 0.0008), (0, 0, 0), glow("kb_light", "#29d3e6", 1.0), 0, col=FG)
    pl.matrix_world = base @ Matrix.Translation((0, 0, 0.0142))
    group(pl, "city")
    parts = {"dark": [], "ivory": [], "orange": []}
    for r_, row in enumerate(rows):
        x = -7 * u
        k = 14 / sum(row)
        for i, wu in enumerate(row):
            w = wu * u * k
            mat = "orange" if (r_, i) in ((0, 0), (2, len(row) - 1)) else "ivory" if (r_ == 4 and i == 3) or (r_ in (1, 2, 3) and i == 0) else "dark"
            parts[mat].append((x + w / 2, (2 - r_) * u, w - 0.0021, u - 0.0021))
            x += w
    for mat, ks in parts.items():
        v, f = [], []
        for cx, cy, w, d in ks:
            b = len(v)
            for zz, ins in ((0.0175, 0.0), (0.0262, 0.0028)):
                v += [(cx - w / 2 + ins, cy - d / 2 + ins * 0.8, zz), (cx + w / 2 - ins, cy - d / 2 + ins * 0.8, zz), (cx + w / 2 - ins, cy + d / 2 - ins * 1.3, zz), (cx - w / 2 + ins, cy + d / 2 - ins * 1.3, zz)]
            f += [tuple(b + i for i in q) for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
        ob = finish(mesh_from("keys_" + mat, v, f, [M[mat]], FG), 0.0013, 3)
        ob.matrix_world = base
    tube("kb_cable", [(0.05, -0.33, 0.762), (0.06, -0.29, 0.756), (0.13, -0.245, 0.755), (0.24, -0.235, 0.755), (0.31, -0.19, 0.755), (0.335, -0.08, 0.755), (0.33, 0.05, 0.756)], 0.0032, M["orange"], FG)


def cartridges():
    def cart(name, png, at, m, mat):
        base = Matrix.Translation(at) @ m
        ob = bbox(name, (0.128, 0.084, 0.0205), (0, 0, 0), M[mat], 0.0022, col=FG)
        ob.matrix_world = base
        for i in range(3):
            g = bbox(name + "_rib", (0.0022, 0.0012, 0.014), (0, 0, 0), M["gasket"], 0, col=FG)
            g.matrix_world = base @ Matrix.Translation((-0.0585 + i * 0.0045, -0.0421, 0.003))
        d = decal(name + "_lb", PROPS / f"spine_{png}.png", 0.104, (0, 0, 0), alpha=False, h=0.0150)
        d.matrix_world = base @ Matrix.Translation((0.0065, -0.0424, 0.01025))

    x, y, z = -0.485, -0.155, 0.7505
    for i, (png, mat, rz, dx) in enumerate((("c", "dark", 3, 0), ("b", "ivory", -4, 0.004), ("a", "dark", 6, -0.003), ("puzzle", "dark", -2, 0.002))):
        cart(f"cart{i}", png, (x + dx, y, z + i * 0.0211), rot(rz=rz), mat)
    cart("cart_lean", "d", (-0.386, -0.105, 0.7515), rot(ry=-76) @ rot(rz=90) @ rot(rx=0), "ivory") if False else None


def ramen():
    x, y, z, n = -0.655, -0.265, 0.7505, 24 if LOW else 72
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
    ob = mesh_from("ramen", v, f, [wrap, M["white"], soup], FG, face_mats=fm, smooth=40)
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
        rod("chop", (x - 0.095 * c, y + dy - 0.095 * s, z + 0.1085), (x + 0.130 * c, y + dy + 0.130 * s, z + 0.1105), 0.0036, M["wood"], FG, 10, 0.0024)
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

    for at, rz, mat, tilt in (((0.262, -0.392, 0.7505), 18, "orange", 0), ((0.330, -0.352, 0.7505), -34, "teal", 0), ((0.318, -0.418, 0.7505), 65, "ivory", 0), ((0.372, -0.300, 0.7505), 8, "red", 0)):
        p = outline(0.036)
        n, h = len(p), 0.0048
        v = [(a.x, a.y, 0) for a in p] + [(a.x, a.y, h) for a in p]
        f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
        ob = finish(mesh_from("piece", v, f, [M[mat]], FG), 0.0007, 2)
        ob.matrix_world = Matrix.Translation(at) @ rot(rz=rz)


def bonsai():
    """玻璃罩里的樱花盆景：Haruki，春树。"""
    x, y, z, R, H = 0.500, 0.165, 0.7505, 0.092, 0.300
    cyl("jar_base", R + 0.010, 0.040, (x, y, z), M["gun"], r2=R + 0.007, n=64, col=FG, bevel=0.004)
    group(cyl("jar_ring", R + 0.0095, 0.0035, (x, y, z + 0.026), glow("jar_led", "#8df5e6", 6), n=64, bevel=0, col=FG), "city")
    cyl("jar_cap", R + 0.004, 0.022, (x, y, z + H), M["gun"], r2=R - 0.006, n=64, col=FG, bevel=0.004)
    cyl("jar_knob", 0.012, 0.016, (x, y, z + H + 0.022), M["steel"], n=28, col=FG, bevel=0.003)
    group(cyl("jar_lamp", R - 0.018, 0.002, (x, y, z + H - 0.0025), glow("jar_lamp", "#ffe9d2", 11), n=40, bevel=0, col=FG), "city")
    g = cyl("jar_glass", R, H - 0.040, (x, y, z + 0.040), M["glass"], n=72, bevel=0, col=FG, cap=False)
    g.visible_shadow = False
    if LOW:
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
    ob = mesh_from("moss", v, f, [moss], FG, smooth=180)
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
        tube("branch", pts, 1.0, bark, FG, 5, True, radii)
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
            FG.objects.link(ob)
            ob.matrix_world = Matrix.Translation(q) @ (o + Vector((0, -0.004, 0.004))).to_track_quat("Z", "Y").to_matrix().to_4x4() @ rot(rz=r_.uniform(0, 360)) @ Matrix.Scale(r_.uniform(0.85, 1.35), 4)
    for _ in range(26):  # 落在苔藓上的花瓣
        a, r = r_.uniform(0, math.tau), (R - 0.02) * math.sqrt(r_.random())
        ob = bpy.data.objects.new("fallen", flower)
        FG.objects.link(ob)
        ob.matrix_world = Matrix.Translation((x + r * math.cos(a), y + r * math.sin(a), z + 0.052 + 0.016 * (1 - (r / R) ** 2))) @ rot(r_.uniform(-25, 25), r_.uniform(-25, 25), r_.uniform(0, 360))


def guide():
    """透明玻璃屏：实时显示频道表。画面由网页画，这里只有玻璃、底座和边光。"""
    base = Matrix.Translation((-0.530, 0.070, 0.7505)) @ rot(rz=13)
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
    tube("guide_wire", [(-0.50, 0.12, 0.765), (-0.47, 0.17, 0.757), (-0.36, 0.20, 0.756), (-0.26, 0.17, 0.757)], 0.0034, M["orange"])


def lamp():
    base, elbow, head = Vector((-1.010, 0.130, 0.7505)), Vector((-1.100, 0.215, 1.150)), Vector((-0.800, 0.020, 1.215))
    cyl("lamp_base", 0.074, 0.016, base, M["gun"], r2=0.070, n=48, bevel=0.004, col=FG)
    cyl("lamp_post", 0.012, 0.030, base + Vector((0, 0, 0.016)), M["steel"], n=24, col=FG)
    for off in (-0.011, 0.011):
        rod("lamp_a", base + Vector((off, 0, 0.040)), elbow + Vector((off, 0, 0)), 0.0046, M["steel"], FG, 16)
        rod("lamp_b", elbow + Vector((0, off, 0)), head + Vector((-0.02, off, 0.012)), 0.0046, M["steel"], FG, 16)
    cyl("lamp_joint", 0.017, 0.034, elbow - Vector((0, 0.017, 0)), M["gun"], (0, 1, 0), n=28, bevel=0.003, col=FG)
    d = Vector((1, -0.52, -0.10)).normalized()
    bbox("lamp_head", (0.215, 0.034, 0.018), head, M["gun"], 0.006, m=d.to_track_quat("X", "Z").to_matrix().to_4x4(), col=FG)
    group(bbox("lamp_tube", (0.196, 0.020, 0.003), head - Vector((0, 0, 0.0036)), glow("lamp_light", "#ff9c4e", 95), 0, m=d.to_track_quat("X", "Z").to_matrix().to_4x4(), col=FG), "city")
    tube("lamp_wire", [base + Vector((0.05, -0.03, 0.006)), base + Vector((0.14, -0.10, 0.004)), base + Vector((0.10, -0.24, 0.004)), base + Vector((-0.12, -0.34, 0.004)), base + Vector((-0.4, -0.36, 0.004))], 0.003, M["rubber"])


def rack():
    """右边的机架：调谐器、中继、时钟……一排会闪的灯。"""
    r_ = random.Random(9)
    base = Matrix.Translation((1.275, 0.60, 0.7505)) @ rot(rz=-17)
    W, leds = 0.46, []

    def put(ob, x, y, z, m=None):
        ob.matrix_world = base @ Matrix.Translation((x, y, z)) @ (m or Matrix())
        return ob

    for sx in (-1, 1):
        put(bbox("post", (0.026, 0.030, 1.16), (0, 0, 0), M["steel"], 0.002), sx * (W / 2 + 0.013), 0, 0)
        put(bbox("post_b", (0.026, 0.030, 1.16), (0, 0, 0), M["gun"], 0.002), sx * (W / 2 + 0.013), 0.26, 0)
        for k in range(24):
            put(cyl("hole", 0.0036, 0.001, (0, 0, 0), M["gasket"], (0, -1, 0), n=10, bevel=0), sx * (W / 2 + 0.013), -0.0152, 0.03 + k * 0.048)
    z = 0.012
    kinds = ["vent", "leds", "patch", "scope", "leds", "drive", "vent", "leds", "patch"]
    hs = {"vent": 0.090, "leds": 0.088, "patch": 0.092, "scope": 0.176, "drive": 0.134}
    colors = {"g": ("#4dffb0", 6), "c": ("#46e6ff", 7), "a": ("#ff9a2c", 8), "r": ("#ff3b26", 10)}
    lm = {k: glow(f"rack_{k}", c, p) for k, (c, p) in colors.items()}
    for i, kind in enumerate(kinds):
        h = hs[kind]
        put(bbox("unit", (W, 0.25, h - 0.006), (0, 0, 0), M["gun"] if i % 3 else M["frame"], 0.0025), 0, 0.118, z)
        for sx in (-1, 1):
            put(tube("grip", [(0, 0, 0.010), (0, -0.022, 0.012), (0, -0.022, h - 0.018), (0, 0, h - 0.016)], 0.0036, M["steel"], smooth=False), sx * (W / 2 - 0.014), -0.007, z)
        name = decal("rk", PROPS / f"rack_{i % 5}.png", 0.070, (0, 0, 0), alpha=False, col=BG)
        put(name, -W / 2 + 0.068, -0.0078, z + h - 0.020)
        if kind == "vent":
            for k in range(26):
                put(bbox("fin", (0.0042, 0.003, h * 0.46), (0, 0, 0), M["gasket"], 0.0008, 1), -0.166 + k * 0.0135, -0.0075, z + 0.012)
        elif kind == "leds":
            for a in range(22):
                for b in range(3):
                    t = r_.random()
                    c = "c" if t < 0.42 else "a" if t < 0.62 else "r" if t < 0.72 else "g" if t < 0.78 else None
                    p = base @ Vector((-0.150 + a * 0.0148, -0.0085, z + 0.017 + b * 0.0165))
                    ob = put(bbox("led", (0.0068, 0.002, 0.0050), (0, 0, 0), lm[c] if c else M["gasket"], 0), -0.150 + a * 0.0148, -0.0080, z + 0.0145 + b * 0.0165)
                    if c:
                        group(ob, "city")
                        if r_.random() < 0.5:
                            leds.append([*p, c])
        elif kind == "patch":
            for a in range(9):
                p = Vector((-0.165 + a * 0.041, -0.0075, z + 0.030))
                put(cyl("jack", 0.0095, 0.006, (0, 0, 0), M["steel"], (0, -1, 0), n=20, bevel=0.001), *p)
                put(cyl("jackh", 0.0055, 0.0066, (0, 0, 0), M["gasket"], (0, -1, 0), n=14, bevel=0), *p)
            for a, b, mat in ((0, 4, "orange"), (2, 7, "teal"), (3, 8, "rubber"), (1, 6, "red")):
                pa, pb = Vector((-0.165 + a * 0.041, -0.014, z + 0.030)), Vector((-0.165 + b * 0.041, -0.014, z + 0.030))
                sag = r_.uniform(0.05, 0.12)
                pts = [pa, pa + Vector((0, -0.030, 0)), pa.lerp(pb, 0.25) + Vector((0, -0.046, -sag * 0.8)), pa.lerp(pb, 0.5) + Vector((0, -0.05, -sag)), pa.lerp(pb, 0.75) + Vector((0, -0.046, -sag * 0.8)), pb + Vector((0, -0.030, 0)), pb]
                put(tube("patch", pts, 0.0034, M[mat]), 0, 0, 0)
        elif kind == "scope":
            put(bbox("scope_b", (0.190, 0.008, 0.128), (0, 0, 0), M["gasket"], 0.004), -0.095 + 0.03, -0.010, z + 0.016)
            s = put(bbox("scope_s", (0.172, 0.002, 0.110), (0, 0, 0), glow("scope", "#0d5a52", 0.8), 0), -0.065, -0.0152, z + 0.025)
            group(s, "city")
            m4 = base @ Matrix.Translation((-0.065, -0.0175, z + 0.080))
            MARKS["scope"] = dict(m=[list(r) for r in m4], w=0.172, h=0.110)
            for a in range(2):
                for b in range(3):
                    put(cyl("sk", 0.0135, 0.016, (0, 0, 0), M["dark"] if (a + b) % 2 else M["ivory"], (0, -1, 0), 0.0115, 28, 0.0015), 0.085 + b * 0.044, -0.008, z + 0.045 + a * 0.055)
        elif kind == "drive":
            for a in range(6):
                put(bbox("bay", (0.054, 0.010, h - 0.052), (0, 0, 0), M["dark"], 0.002), -0.150 + a * 0.060, -0.009, z + 0.010)
                c = r_.choice("cca")
                group(put(bbox("bayled", (0.004, 0.002, 0.020), (0, 0, 0), lm[c], 0), -0.168 + a * 0.060, -0.0150, z + 0.018), "city")
                leds.append([*(base @ Vector((-0.168 + a * 0.060, -0.0165, z + 0.028))), c])
        z += h
    MARKS["leds"] = leds
    # 机架顶上的杂物和线
    put(bbox("topbox", (0.30, 0.20, 0.075), (0, 0, 0), M["ivory"], 0.006), -0.04, 0.12, 1.02)
    for i, (mat, rad) in enumerate((("rubber", 0.008), ("rubber", 0.006), ("teal", 0.0045), ("red", 0.0045))):
        a = base @ Vector((-W / 2 - 0.02, 0.16, 0.95 - i * 0.16))
        tube("rackwire", [a, a + Vector((-0.06, -0.02, -0.10)), (0.90 - i * 0.03, 0.42, 0.86), (0.80 - i * 0.04, 0.33, 0.758 + rad), (0.58 - i * 0.05, 0.31 + i * 0.012, 0.752 + rad), (0.24, 0.31 - i * 0.02, 0.765)], rad, M[mat])


def desk_cables():
    tube("c1", [(-0.29, 0.02, 0.775), (-0.36, 0.00, 0.765), (-0.42, 0.06, 0.756), (-0.60, 0.10, 0.756), (-0.75, 0.03, 0.756), (-0.90, 0.12, 0.757), (-1.2, 0.26, 0.757), (-1.5, 0.30, 0.757)], 0.0058, M["rubber"])
    tube("c2", [(-0.29, 0.05, 0.770), (-0.40, 0.08, 0.757), (-0.56, 0.02, 0.755), (-0.70, 0.12, 0.755), (-1.0, 0.33, 0.755), (-1.5, 0.38, 0.755)], 0.0035, M["red"])
    tube("c3", [(0.31, 0.16, 0.770), (0.36, 0.27, 0.757), (0.46, 0.33, 0.755), (0.62, 0.33, 0.755), (0.85, 0.32, 0.755), (1.00, 0.44, 0.757), (1.06, 0.60, 0.80)], 0.0046, M["yellow"])
    bbox("hubbox", (0.115, 0.075, 0.030), (0.425, -0.075, 0.7505), M["ivory"], 0.004, m=rot(rz=-14), col=FG)
    group(bbox("hubled", (0.040, 0.002, 0.0026), (0.4155, -0.1130, 0.7670), glow("hubled", "#ff5a34", 14), 0, m=rot(rz=-14), col=FG), "city")
    bbox("mat", (0.66, 0.225, 0.003), (0.085, -0.375, 0.7500), M["rubber"], 0.001, 1)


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
    ob = mesh_from("city_plane", [(x0, yy, z0), (x1, yy, z0), (x1, yy, z1), (x0, yy, z1)], [(0, 1, 2, 3)], [m], BG)
    ly = ob.data.uv_layers.new(name="uv")
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        ly.data[i].uv = q
    ob["skip_proxy"] = True
    ob.visible_camera = show_city
    group(ob, "city")

    area("sky_teal", (2.5, 3.0, 2.4), (0.1, 0.0, 0.95), 1.6, "#1fd0e6", 95, "city")
    area("sky_blue", (-0.1, 3.2, 3.1), (0.0, 0.0, 0.8), 1.8, "#2f8fd0", 60, "city")
    only = bpy.data.collections.new("FILLED")
    for ob in list(FG.objects) + [o for o in BG.objects if o.name.split(".")[0] in ("desk", "mat", "guide_base", "lamp_base")]:
        only.objects.link(ob)
    area("fill_teal", (1.45, -1.10, 1.72), (0.05, -0.1, 0.98), 0.50, "#35d6e8", 6.0, "city", 120)
    area("fill_top", (0.35, -1.25, 2.35), (0.05, 0.0, 0.95), 0.70, "#b9d6e6", 5.0, "city", 120)
    area("fill_red", (-1.40, -0.95, 1.50), (-0.05, -0.1, 0.98), 0.45, "#ff2a18", 6.0, "neon", 120, only)
    area("neon_wash", (-1.085, 0.70, 1.52), (-1.085, 1.15, 1.50), 0.75, "#ff2114", 2.6, "neon", 170)
    area("lamp_pool", (-0.800, 0.015, 1.200), (-0.62, -0.10, 0.75), 0.12, "#ffa861", 3.6, "city", 115)
    # 电视光打到身后的墙再弹回来：换台时整间屋子跟着变色
    area("tv_bounce", (0.0, -2.35, 1.45), (0.0, 0.6, 1.2), 2.2, "#ffffff", 16.0, "tv", 170)
    area("sky_red", (-1.6, 2.6, 1.0), (-0.2, 0.2, 0.9), 1.0, "#ff3a22", 26, "neon")

    h = MARKS["holo"]["c"]
    li = bpy.data.lights.new("holo_light", "POINT")
    li.energy, li.color, li.shadow_soft_size = 11.0, srgb("#4fe9ff"), 0.075
    ob = bpy.data.objects.new("holo_light", li)
    BG.objects.link(ob)
    ob.location, ob.visible_camera = h, False
    group(ob, "holo")


def build(low=False, city=None, city_info=None, show_city=True):
    global LOW, FG, BG
    LOW = low
    sc = bpy.context.scene
    FG, BG = bpy.data.collections.new("FG"), bpy.data.collections.new("BG")
    sc.collection.children.link(FG)
    sc.collection.children.link(BG)
    vl = bpy.context.view_layer
    for g in ("city", "neon", "tv", "holo"):
        vl.lightgroups.add(name=g)
    materials()
    shell()
    neon()
    tv()
    keyboard()
    cartridges()
    ramen()
    pieces()
    bonsai()
    guide()
    lamp()
    rack()
    desk_cables()
    for ob in list(BG.objects):  # tv() 里默认建到背景的零件归到前景
        if ob.name.split(".")[0] in TV_PARTS:
            BG.objects.unlink(ob)
            FG.objects.link(ob)
    if city:
        lights(city, city_info, show_city)
    return MARKS


TV_PARTS = {"tv_panel", "tv_led_bezel", "knob_ring", "knob_skirt", "knob", "knob_cap", "tick", "btn", "slot", "screw", "vent", "deck", "foot", "foot2", "deck_slot", "deck_strip", "pot"}
