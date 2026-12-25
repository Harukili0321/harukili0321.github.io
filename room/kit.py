"""搭房间的工具箱：建模函数、材质、灯。四面墙各自的东西在 front / right / back / left 里。

坐标单位是米：x 向右，y 向里（窗的方向），z 向上。镜头固定在 EYE，可以原地转一整圈。

每面墙都用自己的局部坐标建模：站在屋子中间面朝那面墙，x 向右、y 向墙里、z 向上，y=0 是墙面。
    with wall("back"):
        bbox("shelf", (1, .3, .02), (0, -.15, 1.2), M["steel"])
"""
import contextlib
import math
import random

import bpy
from blendkit import BUILD, Mat, emitter, mesh_from, rot, srgb
from mathutils import Matrix, Vector

EYE = (0.0, -1.40, 1.32)
X0, X1, Y0, Y1, TOP = -1.57, 1.79, -4.00, 1.15, 2.56   # 房间内壁：左、右、后、前（窗）、天花板
PROPS, FONTS = BUILD / "props", BUILD / "fonts"
WALLS = {
    "front": Matrix(),
    "right": Matrix.Translation((X1, EYE[1], 0)) @ rot(rz=-90),
    "back": Matrix.Translation((0, Y0, 0)) @ rot(rz=180),
    "left": Matrix.Translation((X0, EYE[1], 0)) @ rot(rz=90),
}
LOW = False          # 导出投影用的简模时为 True：圆的东西按看上去的大小分段（steps），细碎零件不要
MARKS = {}           # 网页要用的位置：屏幕、旋钮、相框、指示灯……
FG = BG = None       # 桌上的东西（FG）和背景（BG）分开渲染，镜头平移时才有真实的遮挡
BASE = Matrix()      # 当前局部坐标系
M = {}               # 材质
PREVIEW = False      # 预览时屏幕和相框里直接放一张图，方便看构图
PC = SCREEN = "#ffffff"   # 机箱 RGB 和显示器的光色：出底图时是白光，颜色由网页实时给；预览时换成代表色


def start(low):
    global LOW, FG, BG
    LOW = low
    FG, BG = bpy.data.collections.new("FG"), bpy.data.collections.new("BG")
    for c in (FG, BG):
        bpy.context.scene.collection.children.link(c)
    materials()


@contextlib.contextmanager
def local(m):
    """在这个块里建的东西都放进 m 这个局部坐标系，可以嵌套。"""
    global BASE
    old, BASE = BASE, BASE @ m
    try:
        yield BASE
    finally:
        BASE = old


def wall(name):
    return local(WALLS[name])


def at(x, y, z, rx=0, ry=0, rz=0):
    """常用的局部坐标系：平移后再转（度）。"""
    return local(Matrix.Translation((x, y, z)) @ rot(rx, ry, rz))


def _put(ob, m=None):
    ob.matrix_world = BASE @ (m or Matrix())
    return ob


def mark(x, y, z):
    """局部坐标换成世界坐标，存进 MARKS 用。"""
    return list(BASE @ Vector((x, y, z)))


def mark_m(m=None):
    return [list(r) for r in BASE @ (m or Matrix())]


# ------------------------------------------------------------------ 建模
def steps(n, r, at=(0, 0, 0), least=8, turn=math.tau, fine=3000):
    """半径 r 的圆弧分几段。出图用 n；简模看它离镜头多远：弦和弧最多差 1/fine（每单位正切值），放大三倍也看不出折线，小东西反而更省。"""
    if not LOW:
        return n
    far = max(0.35, (BASE @ Vector(at) - Vector(EYE)).length)
    return min(n, max(least, math.ceil(turn / (2 * math.acos(1 - min(0.9, far / (fine * max(r, 1e-5))))))))


def finish(ob, bevel=0.0, seg=3, angle=35):
    me = ob.data
    me.shade_smooth()
    if bevel:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, steps(seg, bevel, BASE.inverted() @ ob.matrix_world.translation, 1, math.pi / 2, 1000), "ANGLE", math.radians(angle)
        b.harden_normals = True
    else:
        me.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def mesh(name, v, f, mats, col=None, bevel=0.0, seg=3, angle=35, m=None, face_mats=None):
    """自己给顶点和面；顶点是局部坐标。"""
    ob = mesh_from(name, v, f, mats if isinstance(mats, (list, tuple)) else [mats], col or BG, face_mats=face_mats)
    _put(ob, m)
    return finish(ob, bevel, seg, angle)


def bbox(name, size, at, mat, bevel=0.003, seg=3, m=None, col=None, taper=1.0):
    """带倒角的盒子。at 是底面中心；m 是附加旋转（绕底面中心）；taper 是顶面相对底面的比例。"""
    sx, sy, sz = (s / 2 for s in size)
    k = taper
    v = [(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0), (-sx * k, -sy * k, 2 * sz), (sx * k, -sy * k, 2 * sz), (sx * k, sy * k, 2 * sz), (-sx * k, sy * k, 2 * sz)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_from(name, v, f, [mat], col or BG)
    _put(ob, Matrix.Translation(at) @ (m or Matrix()))
    return finish(ob, bevel, seg)


def slab(name, size, r, at, mat, bevel=0.002, seg=3, m=None, col=None, n=8, taper=1.0):
    """圆角矩形的板或块：俯视是圆角矩形（圆角半径 r），高 size[2]。底座、键盘、坐垫都用它。"""
    w, d, h = size
    n = steps(n, r, at, 2, math.pi / 2)
    ring = [(x, y) for x, _, y in rr(w, d, min(r, w / 2 - 1e-4, d / 2 - 1e-4), 0, 0, 0, n)]
    k, v = len(ring), []
    v = [(x, y, 0) for x, y in ring] + [(x * taper, y * taper, h) for x, y in ring]
    f = [tuple(range(k - 1, -1, -1)), tuple(range(k, 2 * k))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    ob = mesh_from(name, v, f, [mat], col or BG)
    _put(ob, Matrix.Translation(at) @ (m or Matrix()))
    return finish(ob, bevel, seg, 40)


def cyl(name, r, h, at, mat, axis=(0, 0, 1), r2=None, n=48, bevel=0.0015, seg=2, col=None, cap=True):
    """圆柱/圆台，从 at 沿 axis 伸出 h。"""
    r2 = r if r2 is None else r2
    n = steps(n, max(r, r2), at)
    v = [(r * math.cos(t), r * math.sin(t), 0) for t in (math.tau * i / n for i in range(n))]
    v += [(r2 * math.cos(t), r2 * math.sin(t), h) for t in (math.tau * i / n for i in range(n))]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if cap:
        f += [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    ob = mesh_from(name, v, f, [mat], col or BG)
    _put(ob, Matrix.Translation(at) @ Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix().to_4x4())
    return finish(ob, bevel, seg, 40)


def rod(name, a, b, r, mat, col=None, n=20, r2=None, bevel=0.0):
    a, b = Vector(a), Vector(b)
    return cyl(name, r, (b - a).length, a, mat, b - a, r2, n, bevel, 2, col)


def ring(name, R, r, at, mat, axis=(0, 0, 1), n=64, k=10, col=None, arc=360):
    """圆环（灯圈、把手）。R 是大半径，r 是管半径；arc 小于 360 时是一段弧，从局部 +x 开始。"""
    n, k = steps(n, R + r, at, 6, math.radians(arc)), steps(k, r, at, 5)
    full = arc >= 360
    m = n if full else n + 1
    v = []
    for i in range(m):
        a = math.radians(arc) * i / n
        for j in range(k):
            b = math.tau * j / k
            v.append(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
    f = [(i * k + j, ((i + 1) % m) * k + j, ((i + 1) % m) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]
    if not full:
        f += [tuple(range(k - 1, -1, -1)), tuple(n * k + j for j in range(k))]
    ob = mesh_from(name, v, f, [mat], col or BG)
    _put(ob, Matrix.Translation(at) @ Vector((0, 0, 1)).rotation_difference(Vector(axis)).to_matrix().to_4x4())
    return finish(ob, 0, 0, 60)


def lathe(name, prof, at, mat, col=None, n=64, smooth=40, face_mats=None):
    """车削：prof 是 (半径, 高度) 列表，从下往上、从外往里。杯子、花盆、灯罩。"""
    n = steps(n, max(r for r, _ in prof), at)
    v = [(r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), h) for r, h in prof for i in range(n)]
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(prof) - 1) for i in range(n)]
    fm = [face_mats[k] for k in range(len(prof) - 1) for _ in range(n)] if face_mats else None
    ob = mesh_from(name, v, f, mat if isinstance(mat, (list, tuple)) else [mat], col or BG, face_mats=fm, smooth=smooth)
    return _put(ob, Matrix.Translation(at))


def tube(name, pts, r, mat, col=None, res=6, smooth=True, radii=None):
    """沿点列的线缆。"""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", r, max(1, steps(12, r, pts[0], 6) // 2 - 2), 4 if LOW else res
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
    return _put(ob)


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
    """把一圈圈点连成壳。seg_mat 是每段用第几个材质。"""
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
    ob = mesh_from(name, v, f, mats, col or BG, face_mats=fm)
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    w = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    w.keep_sharp = True
    return _put(ob)


def paneling(xs, zs, mat=None, gap=0.010, t=0.018, bevel=0.003, skip=()):
    """把一面墙分成一块块墙板。xs、zs 是分缝的位置；skip 里的 (第几列, 第几行) 留空。"""
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        for j, (c, d) in enumerate(zip(zs, zs[1:])):
            if (i, j) not in skip:
                bbox("panel", (b - a - gap, t, d - c - gap), ((a + b) / 2, -t / 2, c + gap / 2), mat or M["wall"], bevel, 2)


def decal(name, png, w, at, m=None, col=None, emit=0.0, rough=0.5, alpha=True, h=None, lit=True):
    """贴在物体表面的薄片。at 是中心，默认朝向镜头（局部 -y）。"""
    im = bpy.data.images.load(str(png), check_existing=True)
    h = h or w * im.size[1] / im.size[0]
    mt = Mat(name)
    uv = mt.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    t = mt.image(png, uv=uv, ext="EXTEND")
    mt.pbr(base=t.outputs[0] if lit else (0, 0, 0), rough=rough if lit else 1.0, spec=0.5 if lit else 0.0)
    if alpha:
        mt.pbr(alpha=t.outputs[1])
    if emit:
        mt.pbr(emit=t.outputs[0], power=emit)
    ob = mesh_from(name, [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], [mt], col or BG)
    ly = ob.data.uv_layers.new(name="uv")
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        ly.data[i].uv = q
    _put(ob, Matrix.Translation(at) @ (m or Matrix()))
    ob["skip_proxy"] = True
    return ob


def label3d(name, s, size, at, mat, depth=0.0008, m=None, col=None, font="Michroma.ttf"):
    """立体字，朝向局部 -y。"""
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude, cu.align_x, cu.align_y = s, size, depth, "CENTER", "CENTER"
    cu.font = bpy.data.fonts.load(str(FONTS / font), check_existing=True)
    ob = bpy.data.objects.new(name, cu)
    (col or BG).objects.link(ob)
    _put(ob, Matrix.Translation(at) @ (m or Matrix()) @ rot(90))
    cu.materials.append(mat.m if isinstance(mat, Mat) else mat)
    ob["skip_proxy"] = True
    return ob


# ------------------------------------------------------------------ 灯
LIGHTS = ("city", "neon", "tv", "holo", "pc", "gal")
# city 不变的光（窗外、台灯、灯带……）；neon 霓虹灯牌，会闪；tv 显示器的光，颜色跟着画面；
# holo 显示器上方的全息，青色；pc 机箱和键盘的 RGB；gal 图库投影照到屋里的光。tv、pc、gal 都按白光渲染，颜色由网页实时给；neon 按红光渲染，颜色也由网页给


def area(name, at, look, size, color, watts, group, spread=180, only=None, size_y=None):
    """看不见灯具的补光。at、look 是局部坐标。"""
    li = bpy.data.lights.new(name, "AREA")
    li.energy, li.color, li.size, li.spread = watts, srgb(color), size, math.radians(spread)
    if size_y:
        li.shape, li.size_y = "RECTANGLE", size_y
    ob = bpy.data.objects.new(name, li)
    BG.objects.link(ob)
    p, q = BASE @ Vector(at), BASE @ Vector(look)
    ob.location = p
    ob.rotation_euler = (q - p).to_track_quat("-Z", "Y").to_euler()
    ob.visible_camera = False
    ob.lightgroup = group
    if only:  # 只照指定的物体
        ob.light_linking.receiver_collection = only
    return ob


def group(ob, name):
    """这个发光体属于哪一组光（见 LIGHTS）。发光的东西都要归组，否则网页里是黑的。"""
    ob.lightgroup = name
    return ob


def glow(name, color, power):
    return emitter(name, srgb(color), power)


# ------------------------------------------------------------------ 材质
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
    M["dark"] = Mat("dark").pbr(base=(0.030, 0.032, 0.037), rough=0.40)
    M["gasket"] = Mat("gasket").pbr(base=(0.006, 0.006, 0.008), rough=0.35)
    M["rubber"] = Mat("rubber").pbr(base=(0.012, 0.013, 0.015), rough=0.7)

    # 新电脑的外壳：干净的白色和淡紫色哑光塑料
    def clean(name, base, rough=0.38, coat=0.0):
        m = Mat(name)
        m.pbr(base=base, rough=m.math("ADD", rough, m.math("MULTIPLY", m.noise(18, 4), 0.10)), spec=0.5, coat=coat)
        m.bump(m.noise(520, 2), 0.06, 0.0003)
        return m

    M["shell"] = clean("shell", srgb("#e4e2ee"))
    M["lilac"] = clean("lilac", srgb("#a99bf0"))
    M["violet"] = clean("violet", srgb("#5a45c8"))
    M["pink"] = clean("pink", srgb("#f0a8d4"))
    M["graphite"] = clean("graphite", (0.020, 0.021, 0.026), 0.34)
    M["alu"] = Mat("alu").pbr(base=(0.66, 0.66, 0.70), metal=1.0, rough=0.30)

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

    # 地面：抛光的深色地坪，映得出灯光
    m = Mat("floor")
    smudge = m.ramp(m.noise(3.2, 7, 0.62, dist=0.5), ((0.35, 0.0), (0.72, 1.0)))
    m.pbr(base=m.mix(m.noise(2.1, 6), (0.016, 0.016, 0.020), (0.036, 0.035, 0.042)), rough=m.math("ADD", 0.20, m.math("MULTIPLY", smudge, 0.24)), spec=0.5)
    m.bump(m.noise(48, 4), 0.05, 0.001)
    M["floor"] = m

    # 墙板：旧金属，水渍
    m = Mat("wall")
    stain = m.ramp(m.noise(2.2, 8, 0.66, stretch=(3.5, 3.5, 0.5)), ((0.36, 0.0), (0.72, 1.0)))
    m.pbr(base=m.mix(stain, (0.105, 0.115, 0.128), (0.050, 0.054, 0.060)), rough=m.math("ADD", 0.38, m.math("MULTIPLY", stain, 0.25)), metal=0.35)
    m.bump(m.noise(24, 6), 0.12, 0.002)
    M["wall"] = m

    m = Mat("pcb")
    m.pbr(base=m.mix(m.ramp(m.noise(120, 2, stretch=(1, 1, 6)), ((0.50, 0.0), (0.56, 1.0))), (0.012, 0.012, 0.018), (0.045, 0.040, 0.075)), rough=0.4)
    M["pcb"] = m
    M["acrylic"] = Mat("acrylic").pbr(base=(0.004, 0.004, 0.005), rough=0.07, spec=0.6)
    M["red"] = Mat("red").pbr(base=srgb("#c8301c"), rough=0.4, coat=0.3)
    M["orange"] = Mat("orange").pbr(base=srgb("#e8601f"), rough=0.42)
    M["teal"] = Mat("teal").pbr(base=srgb("#1f7f86"), rough=0.4)
    M["yellow"] = Mat("yellow").pbr(base=srgb("#d69a22"), rough=0.45)
    M["white"] = Mat("white").pbr(base=srgb("#d8d6ce"), rough=0.45)
    M["cardboard"] = Mat("cardboard").pbr(base=srgb("#7d6448"), rough=0.85)
    M["paper"] = Mat("paper").pbr(base=srgb("#cfc9bb"), rough=0.8)
    M["wood"] = Mat("wood").pbr(base=srgb("#b98a55"), rough=0.55)

    def fabric(name, a, b, scale=420):
        m = Mat(name)
        m.pbr(base=m.mix(m.noise(7, 5), a, b), rough=0.92, spec=0.2, sheen=0.35)
        m.bump(m.noise(scale, 3), 0.35, 0.0012)
        return m

    M["fabric_dark"] = fabric("fabric_dark", srgb("#23202f"), srgb("#383349"))
    M["fabric_violet"] = fabric("fabric_violet", srgb("#4a3b8f"), srgb("#6a58b8"))
    M["fabric_white"] = fabric("fabric_white", srgb("#c9c4d6"), srgb("#e2deeb"))
    M["leaf"] = Mat("leaf")
    M["leaf"].pbr(base=M["leaf"].mix(M["leaf"].noise(14, 4, stretch=(1, 1, 0.25)), srgb("#173a24"), srgb("#4f7f45")), rough=0.45, spec=0.4)

    # 薄玻璃：只要高光和一点点染色，不折射，免得噪点
    m = Mat("glass")
    out = m.t.nodes["Material Output"].inputs[0]
    m.t.nodes.remove(m.bsdf)
    fr = m.node("ShaderNodeLayerWeight", {"Blend": 0.22}).outputs["Fresnel"]
    tr = m.node("ShaderNodeBsdfTransparent", {"Color": (0.94, 0.97, 0.97)}).outputs[0]
    gl = m.node("ShaderNodeBsdfGlossy", {"Color": (1, 1, 1), "Roughness": 0.03}).outputs[0]
    lp = m.node("ShaderNodeLightPath").outputs["Is Shadow Ray"]
    back = m.node("ShaderNodeNewGeometry").outputs["Backfacing"]  # 从板子里往外看时不算反射，否则斜着看会全反射成黑的
    fac = m.math("MULTIPLY", fr, m.math("MULTIPLY", m.math("SUBTRACT", 1.0, lp), m.math("SUBTRACT", 1.0, back)))
    mx = m.node("ShaderNodeMixShader", {0: fac, 1: tr, 2: gl})
    m.t.links.new(mx.outputs[0], out)
    M["glass"] = m
