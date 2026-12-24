"""窗外的雨夜城市。输出一张 HDR 城市底图和一张深度图。

用法: blender -b -P room/city.py -- preview|final [day]     day 是白天：同一座城，灯都关掉，只算天光和傍晚的太阳
"""
import json
import math
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
from blendkit import BUILD, Mat, emitter, link, mesh_from, reset, srgb, tan_camera  # noqa: E402
from mathutils import Vector  # noqa: E402

FINAL, DAY = "final" in sys.argv, "day" in sys.argv
OUT = BUILD / "city"
X0, X1, Z0, Z1 = -0.32, 0.68, -0.34, 0.52  # 画面范围（正切坐标），比窗户略大，留给相机晃动
EYE = 150.0                                # 房间在 150 米高
rnd = random.Random(77)

scene = reset()
tan_camera(scene, (0, 0, EYE), X0, X1, Z0, Z1, (2400 if DAY else 3200) if FINAL else 800)
scene.cycles.samples = 400 if FINAL else 128
scene.cycles.max_bounces = 5
scene.cycles.volume_bounces = 1

# ---- 立面材质
FLOORS = {"hive": (20, 8), "office": (18, 32), "mega": (48, 1), "fins": (16, 32)}  # 每张贴图里有几层楼、几个开间
TILE = {"hive": (32, 60), "office": (32, 63), "mega": (32, 60), "fins": (32, 60)}


def facade(style, power):
    m = Mat(f"facade_{style}")
    uv = m.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    alb = m.image(OUT / f"{style}_albedo.png", uv=uv).outputs[0]
    per = m.node("ShaderNodeObjectInfo").outputs["Random"]
    # 每层楼随机横移整数个开间，灯光就不会一片片重复
    floors, bays = FLOORS[style]
    sep = m.node("ShaderNodeSeparateXYZ", {0: uv})
    level = m.math("FLOOR", m.math("MULTIPLY", sep.outputs[1], floors))
    wn = m.node("ShaderNodeTexWhiteNoise", {"W": m.math("ADD", level, m.math("MULTIPLY", per, 977.0))}, noise_dimensions="1D").outputs["Value"]
    shift = m.math("DIVIDE", m.math("FLOOR", m.math("MULTIPLY", wn, bays)), bays)
    pick = m.math("DIVIDE", m.math("FLOOR", m.math("MULTIPLY", m.node("ShaderNodeTexWhiteNoise", {"W": m.math("ADD", level, 31.7)}, noise_dimensions="1D").outputs["Value"], floors)), floors)
    uv2 = m.node("ShaderNodeCombineXYZ", {0: m.math("ADD", sep.outputs[0], shift), 1: m.math("ADD", sep.outputs[1], pick) if style != "mega" else sep.outputs[1]})
    emi = m.image(OUT / f"{style}_emit.png", uv=uv2.outputs[0] if style != "mega" else uv).outputs[0]
    m.pbr(base=alb, rough=0.55 if style in ("hive", "mega") else 0.25, emit=emi, power=m.math("MULTIPLY", power, m.math("ADD", 0.55, per)))
    return m


FACADE = {k: facade(k, p) for k, p in (("hive", 3.6), ("office", 3.4), ("mega", 1.5), ("fins", 3.6))}
ROOF = Mat("roof").pbr(base=(0.03, 0.033, 0.04), rough=0.6)
STEEL = Mat("steel").pbr(base=(0.05, 0.055, 0.065), rough=0.45, metal=0.6)
CONCRETE = Mat("concrete").pbr(base=(0.10, 0.105, 0.11), rough=0.8)
METALBOX = Mat("metalbox").pbr(base=(0.17, 0.18, 0.18), rough=0.55)
BEACON = emitter("beacon", srgb("#ff2a22"), 46)
LAMP = emitter("lamp", srgb("#ffc98a"), 26)


def box(x0, x1, y0, y1, z0, z1, style, name="tower", roof=ROOF):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
    ob = mesh_from(name, v, f, [FACADE[style] if isinstance(style, str) else style, roof], face_mats=[0, 0, 0, 0, 1])
    if isinstance(style, str):
        tw, th = TILE[style]
        ou, ov = rnd.randrange(8) / 8, rnd.randrange(20) / 20
        layer = ob.data.uv_layers.new(name="uv")
        for p in ob.data.polygons:
            for li in p.loop_indices:
                c = ob.data.vertices[ob.data.loops[li].vertex_index].co
                u = c.x if abs(p.normal.y) > 0.5 else c.y
                layer.data[li].uv = (u / tw + ou, c.z / th + ov)
    return ob


def rooftop(x0, x1, y0, y1, z, density=1.0):
    w, d = x1 - x0, y1 - y0
    for _ in range(int(5 * density)):
        bw, bd, bh = w * rnd.uniform(0.08, 0.3), d * rnd.uniform(0.1, 0.4), rnd.uniform(2, 9)
        bx, by = x0 + (w - bw) * rnd.random(), y0 + (d - bd) * rnd.random()
        box(bx, bx + bw, by, by + bd, z, z + bh, STEEL, "roofbox")
    if rnd.random() < 0.7:
        ax, ay, ah = x0 + w * rnd.uniform(0.2, 0.8), y0 + d * 0.4, rnd.uniform(14, 46)
        box(ax - 0.35, ax + 0.35, ay - 0.35, ay + 0.35, z, z + ah, STEEL, "mast")
        box(ax - 0.6, ax + 0.6, ay - 0.6, ay + 0.6, z + ah, z + ah + 1.2, BEACON, "beacon", BEACON)


def tower(tx, tw, d, top, style, depth=None, steps=1):
    """tx/tw/top 用正切坐标，d 是距离（米）。steps 大于 1 时逐级收窄。"""
    x0, x1 = (tx - tw / 2) * d, (tx + tw / 2) * d
    depth = depth or (x1 - x0) * rnd.uniform(0.7, 1.3)
    z1 = EYE + top * d
    z, y0, y1 = 0.0, d, d + depth
    for i in range(steps):
        zt = z1 * (0.62 + 0.38 * (i + 1) / steps) if i < steps - 1 else z1
        box(x0, x1, y0, y1, z, zt, style)
        if i < steps - 1:
            rooftop(x0, x1, y0, y1, zt, 0.4)
        z, inset = zt, (x1 - x0) * rnd.uniform(0.07, 0.13)
        x0, x1, y0, y1 = x0 + inset, x1 - inset, y0 + inset * 0.6, y1 - inset
    rooftop(x0 - 0, x1, y0, y1, z1)


def clutter(tx, tw, d, top, depth, side):
    """近处住宅楼的立体细节。side 是朝向画面中央的那一侧（-1 左 / 1 右）。"""
    x0, x1 = (tx - tw / 2) * d, (tx + tw / 2) * d
    edge = x1 if side > 0 else x0
    for k in range(int((EYE - 60) / 3), int((EYE + top * d) / 3)):
        z = k * 3.0
        for u in range(int((x1 - x0) / 4)):
            x = x0 + u * 4 + 0.4
            t = rnd.random()
            if t < 0.42:
                w = rnd.uniform(2.0, 3.2)
                box(x, x + w, d - 1.1, d, z, z + rnd.choice((0.18, 1.0, 1.0)), CONCRETE, "balcony", CONCRETE)
            elif t < 0.7:
                box(x + 2, x + 2.9, d - 0.6, d, z + 0.6, z + 1.3, METALBOX, "ac", METALBOX)
        for v in range(int(depth / 4)):
            y = d + v * 4 + 0.6
            t = rnd.random()
            e0, e1 = (edge, edge + side * 1.1) if side > 0 else (edge - 1.1, edge)
            if t < 0.45:
                box(e0, e1, y, y + rnd.uniform(2, 3), z, z + rnd.choice((0.18, 1.0)), CONCRETE, "balcony", CONCRETE)
            elif t < 0.6:
                box(e0, e1 - 0.4 * (side > 0), y, y + 0.9, z + 0.6, z + 1.3, METALBOX, "ac", METALBOX)
    for _ in range(5):
        x = rnd.uniform(x0, x1)
        box(x, x + 0.22, d - 0.35, d - 0.1, 0, EYE + top * d, METALBOX, "pipe", METALBOX)


def brace(x0, x1, z0, z1, y, t=0.7):
    """X 形桁架。"""
    for a, b in (((x0, z0), (x1, z1)), ((x0, z1), (x1, z0))):
        dx, dz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dz)
        nx, nz = -dz / L * t / 2, dx / L * t / 2
        q = [(a[0] + nx, a[1] + nz), (b[0] + nx, b[1] + nz), (b[0] - nx, b[1] - nz), (a[0] - nx, a[1] - nz)]
        v = [(p[0], y, p[1]) for p in q] + [(p[0], y + t, p[1]) for p in q]
        mesh_from("brace", v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], [STEEL])


def panel(name, tx0, tx1, tz0, tz1, d, power, back=True):
    """一块正对房间的发光牌，按正切坐标摆。"""
    x0, x1, z0, z1 = tx0 * d, tx1 * d, EYE + tz0 * d, EYE + tz1 * d
    m = Mat(f"sign_{name}")
    uv = m.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    im = m.image(OUT / f"sign_{name}.png", uv=uv, ext="EXTEND").outputs[0]
    m.pbr(base=(0.02, 0.02, 0.02), rough=0.4, emit=im, power=power)
    ob = mesh_from(f"sign_{name}", [(x0, d, z0), (x1, d, z0), (x1, d, z1), (x0, d, z1)], [(0, 1, 2, 3)], [m])
    layer = ob.data.uv_layers.new(name="uv")
    for li, uvv in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))):
        layer.data[li].uv = uvv
    if back:
        t = 0.8
        box(x0 - 0.3, x1 + 0.3, d + 0.05, d + 0.05 + t, z0 - 0.3, z1 + 0.3, STEEL, "signback", STEEL)


def sign(name, tx, tz_top, tw, d, power=26):
    im = bpy.data.images.load(str(OUT / f"sign_{name}.png"), check_existing=True)
    h = tw * im.size[1] / im.size[0]
    panel(name, tx - tw / 2, tx + tw / 2, tz_top - h, tz_top, d, power)


# ---- 远景：雾里的楼海
for _ in range(190):
    d = rnd.uniform(850, 3600)
    k = (d - 850) / 2750
    tower(rnd.uniform(-0.42, 0.78), rnd.uniform(0.018, 0.05) * (1.25 - 0.5 * k), d, rnd.gauss(0.10, 0.075) + 0.03 * (1 - k),
          rnd.choice(("office", "fins", "hive", "mega", "fins")), steps=rnd.choice((1, 1, 2, 3)))

# ---- 中央巨塔：压暗，衬出电视上方的全息图
tower(0.005, 0.185, 560, 0.135, "mega", steps=1)
tower(0.012, 0.125, 566, 0.40, "mega", steps=3)
for sx in (-0.052, 0.076):
    box(sx * 560 - 1.1, sx * 560 + 1.1, 557, 559, EYE - 60, EYE + 0.30 * 560, STEEL, "rib")

# ---- 左侧峡谷
tower(-0.285, 0.175, 150, 0.62, "hive", depth=30)
clutter(-0.285, 0.175, 150, 0.60, 30, 1)
tower(-0.155, 0.075, 330, 0.245, "office", steps=2)
tower(-0.215, 0.06, 420, 0.36, "fins", steps=2)
tower(-0.105, 0.045, 700, 0.20, "hive")
sign("tvfix", -0.178, 0.150, 0.028, 146, 13)
sign("noodle", -0.172, 0.030, 0.038, 145, 13)
sign("fengqi", -0.174, 0.272, 0.034, 146, 13)
sign("arcade", -0.1255, 0.120, 0.017, 326, 14)
sign("open24", -0.146, 0.205, 0.040, 326, 10)
sign("bar", -0.108, -0.02, 0.018, 320, 14)

# ---- 右侧：广告牌楼、近处住宅
tower(0.388, 0.255, 330, 0.292, "office", depth=70, steps=1)
for z in (0.225, 0.262):
    brace(0.268 * 329, 0.328 * 329, EYE + (z - 0.018) * 329, EYE + (z + 0.018) * 329, 328.6, 0.55)
tower(0.42, 0.13, 345, 0.43, "fins", steps=2)
tower(0.205, 0.062, 460, 0.335, "hive", steps=1)
tower(0.262, 0.05, 620, 0.40, "fins", steps=2)
tower(0.690, 0.165, 165, 0.70, "hive", depth=24)
clutter(0.690, 0.165, 165, 0.60, 24, -1)
tower(0.535, 0.055, 410, 0.36, "office", steps=2)
sign("chunshu", 0.2045, 0.315, 0.050, 455, 13)
sign("yunyong", 0.590, 0.275, 0.036, 160, 13)
sign("hotel", 0.586, 0.105, 0.032, 161, 14)
sign("pharmacy", 0.580, -0.015, 0.036, 160, 9)
sign("puzzle", 0.2725, 0.070, 0.020, 326, 4)
sign("pawn", 0.205, 0.045, 0.030, 440, 12)
sign("harukili", 0.408, 0.248, 0.135, 327, 9)

# 大广告牌：网页会把当前频道的画面实时贴在这里，底图里先放一块中性亮面
BOARD = (0.285, 0.487, 0.085, 0.2015)
bx0, bx1, bz0, bz1 = BOARD
D = 326
box(bx0 * D - 1.6, bx1 * D + 1.6, D + 0.1, D + 2, EYE + bz0 * D - 1.6, EYE + bz1 * D + 1.6, STEEL, "boardframe", STEEL)
mesh_from("board", [(bx0 * D, D, EYE + bz0 * D), (bx1 * D, D, EYE + bz0 * D), (bx1 * D, D, EYE + bz1 * D), (bx0 * D, D, EYE + bz1 * D)],
          [(0, 1, 2, 3)], [emitter("board", srgb("#7fb2c8"), 1.6)])

# ---- 空中连廊和高架
for z, y, x0, x1 in ((EYE + 14, 345, -44, -12), (EYE - 26, 400, -70, 40), (EYE + 42, 470, 62, 128), (EYE - 14, 350, 60, 98)):
    box(x0, x1, y, y + 7, z, z + 5, "office", "bridge")
for k in range(46):
    x = -190 + k * 9.0
    box(x, x + 0.5, 300, 300.5, EYE - 74, EYE - 72.5, LAMP, "streetlamp", LAMP)
box(-260, 260, 298, 312, EYE - 82, EYE - 80, STEEL, "highway")

# ---- 街面的光往上透
for x, y, c, p, s in ((-52, 300, "#ff4a26", 5.2e5, 40), (-70, 700, "#ff3a55", 5.0e5, 80), (96, 470, "#12c4d6", 1.7e6, 80),
                      (250, 420, "#ff2f62", 5.0e5, 60), (30, 900, "#19a9cf", 4.4e6, 170), (420, 1200, "#1f8fd0", 4.0e6, 200),
                      (-300, 1200, "#1b86c4", 4.4e6, 200), (160, 1900, "#2ac3d8", 6.0e6, 260)):
    li = bpy.data.lights.new("street", "AREA")
    li.energy, li.color, li.size = p, srgb(c), s
    ob = bpy.data.objects.new("street", li)
    ob.location, ob.rotation_euler = (x, y, 6), (math.pi, 0, 0)
    scene.collection.objects.link(ob)

# ---- 雨雾
fog = Mat("fog")
fog.t.nodes.remove(fog.bsdf)
sc = fog.node("ShaderNodeVolumeScatter", {"Color": srgb("#a9cfe2"), "Density": 0.00120, "Anisotropy": 0.55})
fog.t.links.new(sc.outputs[0], fog.t.nodes["Material Output"].inputs["Volume"])
S, T, B = 2600, 900, -5
mesh_from("fog", [(-S, -20, B), (S, -20, B), (S, 4300, B), (-S, 4300, B), (-S, -20, T), (S, -20, T), (S, 4300, T), (-S, 4300, T)],
          [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], [fog])
mesh_from("ground", [(-S, 0, 0), (S, 0, 0), (S, 4300, 0), (-S, 4300, 0)], [(0, 1, 2, 3)], [Mat("ground").pbr(base=(0.03, 0.03, 0.035), rough=0.2)])
bg = scene.world.node_tree.nodes["Background"].inputs
bg[0].default_value, bg[1].default_value = (*srgb("#14506a"), 1), 0.11

SUN = (0.150, 0.110)  # 傍晚的太阳在窗外哪儿（正切坐标）：中央巨塔和「春树」那栋楼之间的空当


def daylight():
    """把夜里的灯全关掉，换成天光（白光，颜色由网页按时间给）和一个低低的太阳，各算一层。"""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.use_nodes else ():
            for s in n.inputs:
                if s.name == "Emission Strength" or (n.type == "EMISSION" and s.name == "Strength"):
                    for k in list(s.links):
                        m.node_tree.links.remove(k)
                    s.default_value = 0
    for li in bpy.data.lights:
        li.energy = 0
    vl = bpy.context.view_layer
    for g in ("sky", "sun"):
        vl.lightgroups.add(name=g)
    bg[0].default_value, bg[1].default_value = (1, 1, 1, 1), 1.0
    scene.world.lightgroup = "sky"
    li = bpy.data.lights.new("sun", "SUN")
    li.energy, li.angle = 9.0, math.radians(1.6)
    ob = bpy.data.objects.new("sun", li)
    ob.rotation_euler = Vector((SUN[0], 1, SUN[1])).to_track_quat("Z", "Y").to_euler()  # 灯朝自己的 -Z 照，所以 +Z 对着太阳
    ob.lightgroup = "sun"
    scene.collection.objects.link(ob)


def split():
    """天光和太阳各存一张，分开降噪。"""
    vl = bpy.context.view_layer
    scene.cycles.use_denoising, vl.cycles.denoising_store_passes = False, True
    scene.render.compositor_denoise_device = "GPU"
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    rl, fo = nt.nodes.new("CompositorNodeRLayers"), nt.nodes.new("CompositorNodeOutputFile")
    fo.base_path, fo.format.file_format, fo.format.color_depth = str(OUT), "OPEN_EXR", "16"
    fo.file_slots.clear()
    for g in ("sky", "sun"):
        dn = nt.nodes.new("CompositorNodeDenoise")
        for a, b in ((f"Combined_{g}", "Image"), ("Denoising Normal", "Normal"), ("Denoising Albedo", "Albedo")):
            nt.links.new(rl.outputs[a], dn.inputs[b])
        fo.file_slots.new(f"day_{g}_")
        nt.links.new(dn.outputs[0], fo.inputs[-1])


if DAY:
    daylight()
    split()
    bpy.ops.render.render(write_still=False)
    print("CITY DAY DONE")
    sys.exit()

# ---- 输出
bpy.context.view_layer.use_pass_z = True
r = scene.render
r.image_settings.file_format = "OPEN_EXR_MULTILAYER"
r.image_settings.color_depth = "16"
r.filepath = str(OUT / ("city_final.exr" if FINAL else "city_preview.exr"))
bpy.ops.render.render(write_still=True)
json.dump({"x0": X0, "x1": X1, "z0": Z0, "z1": Z1, "board": BOARD}, open(OUT / "city.json", "w"))
print("CITY DONE", r.filepath)
