"""白天的光。屋里原来的几层光（render_room.py）是夜里的，这里另渲三层，网页按东京的太阳高度叠上去。

blender -b -P room/day.py -- front|fg|right|back|left|up|down 采样 [缩放]
blender -b -P room/day.py -- vine 采样                                        吊兰背后的样子，要先跑过 render_room.py 的 clean vine
blender -b -P room/day.py -- props 采样                                       会晃的东西背后的样子，要先跑过 render_room.py 的 props

sky 窗外的天光，按白光渲染，颜色由网页给；sun 傍晚从窗口斜射进来的太阳，也是白光；
hex 六边形灯板背后的灯，照在墙上的一圈光晕，和机箱 RGB 同一组颜色，打包时并进机箱那一层，白天晚上都有。
要先跑过 city.py -- final day 和 render_room.py -- proxy（用到它写的 marks.json）。
"""
import json
import math
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import kit as K  # noqa: E402
import props  # noqa: E402
import room  # noqa: E402
from blendkit import BUILD, Mat, mesh_from, reset, tan_camera  # noqa: E402
from kit import EYE, MARKS, X0, X1, Y1, area, group, wall  # noqa: E402
from mathutils import Vector  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
FACE, SAMPLES, SCALE = ARGS[0], int(ARGS[1]), float(ARGS[2]) if len(ARGS) > 2 else 1.0
OUT, GROUPS = BUILD / "room", ("sky", "sun", "hex")
LOOK = {"front": (0, 0, 2000), "fg": (0, 0, 2400), "right": (90, 0, 1800), "back": (180, 0, 2000), "left": (-90, 0, 2000), "up": (0, 90, 800), "down": (0, -90, 1000)}   # 朝向，每单位正切值多少像素
SUN = (0.150, 0.165)      # 太阳的方向（正切坐标），和 city.py 里看得到的那个对应；比画面里高一点，光才能越过显示器照到床上

scene = reset()
marks = json.load(open(OUT / "marks.json"))
info = json.load(open(BUILD / "city" / "city.json"))
if FACE == "props":
    props.watch(room)
room.build(city=BUILD / "city" / "city_final.exr", city_info=info, show_city=False)


def dark():
    """关掉所有夜里的灯和发光的东西。"""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.use_nodes else ():
            for s in n.inputs:
                if s.name == "Emission Strength" or (n.type == "EMISSION" and s.name == "Strength"):
                    for k in list(s.links):
                        m.node_tree.links.remove(k)
                    s.default_value = 0
    for li in bpy.data.lights:
        li.energy = 0


def daylight():
    # 城市的白天版立在窗外原来的位置，桌面和地板才映得出同一座城
    D = 26.0
    m = Mat("dayglow")
    m.t.nodes.remove(m.bsdf)
    uv = m.node("ShaderNodeUVMap", uv_map="uv").outputs[0]
    im = m.image(OUT.parent / "city" / "day_sky_0001.exr", color=False, uv=uv, ext="CLIP")
    e = m.node("ShaderNodeEmission", {"Color": im.outputs[0], "Strength": 1.0})
    m.t.links.new(e.outputs[0], m.t.nodes["Material Output"].inputs[0])
    x0, x1, z0, z1 = (EYE[0] + info["x0"] * D, EYE[0] + info["x1"] * D, EYE[2] + info["z0"] * D, EYE[2] + info["z1"] * D)
    yy = EYE[1] + D
    ob = mesh_from("day_plane", [(x0, yy, z0), (x1, yy, z0), (x1, yy, z1), (x0, yy, z1)], [(0, 1, 2, 3)], [m], K.BG)
    ly = ob.data.uv_layers.new(name="uv")
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        ly.data[i].uv = q
    ob.visible_camera = False
    group(ob, "sky")
    for o in K.BG.objects:   # 这两块立着的城市图只管发光，别把太阳挡在外面
        if o.name.split(".")[0] in ("day_plane", "city_plane"):
            o.visible_shadow = False
    # 整扇窗就是一块柔光；墙很黑，反弹不出多少光，头顶再补一点点
    (gx0, _, gz0), (gx1, _, gz1) = marks["marks"]["glass"]
    gx, gz = (gx0 + gx1) / 2, (gz0 + gz1) / 2
    area("day_window", (gx, Y1 + 0.16, gz), (gx, Y1 - 1, gz - 0.12), gx1 - gx0 - 0.04, "#ffffff", 60, "sky", 180, size_y=gz1 - gz0 - 0.04).visible_glossy = False
    area("day_fill", (0.1, -1.3, 2.30), (0.1, -1.3, 0), 2.6, "#ffffff", 5, "sky", 180, size_y=4.0).visible_glossy = False
    # 窗以外的地方在墙外面挡严实，桌子底下才不漏光
    y, far = Y1 + 0.30, 4.0
    for x0, x1, z0, z1 in ((-far, gx0 - 0.03, -1, far), (gx1 + 0.03, far, -1, far), (gx0 - 0.03, gx1 + 0.03, -1, gz0 - 0.03), (gx0 - 0.03, gx1 + 0.03, gz1 + 0.03, far)):
        o = mesh_from("day_block", [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [(0, 1, 2, 3)], [K.M["gasket"]], K.BG)
        o.visible_camera = False
    li = bpy.data.lights.new("day_sun", "SUN")
    li.energy, li.angle = 6.0, math.radians(1.4)
    ob = bpy.data.objects.new("day_sun", li)
    ob.rotation_euler = Vector((SUN[0], 1, SUN[1])).to_track_quat("Z", "Y").to_euler()
    K.BG.objects.link(ob)
    ob.lightgroup = "sun"


def hexes():
    """每块灯板前面一点放一个看不见的小灯，光落在周围的墙上，越远越淡。"""
    with wall("right"):
        for ob in [o for o in K.BG.objects if o.name.split(".")[0] == "hex_body"]:
            c = K.BASE.inverted() @ ob.matrix_world.translation
            li = bpy.data.lights.new("hex_spill", "POINT")
            li.energy, li.shadow_soft_size = 0.9, 0.055
            o = bpy.data.objects.new("hex_spill", li)
            K.BG.objects.link(o)
            o.location = K.BASE @ Vector((c.x, -0.115, c.z))
            o.visible_camera = o.visible_glossy = False
            o.lightgroup = "hex"


dark()
vl = bpy.context.view_layer
for g in GROUPS:
    vl.lightgroups.add(name=g)
daylight()
hexes()

CLEAN = {"vine": ("pothos", "vine")}          # 单独一层的东西，和 render_room.py 的 CLEAN 一样
if FACE in CLEAN:
    crop = json.load(open(OUT / f"clean_{FACE}.json"))
    (yaw, pitch, _), r, (a, b, t, d), ppu = LOOK[crop["face"]], marks["faces"][crop["face"]], crop["px"], 3000   # 3000：render_room.py 里这一面的精度
    rect = r[0] + a / ppu, r[0] + b / ppu, r[3] - d / ppu, r[3] - t / ppu
    for ob in bpy.data.objects:
        if ob.name.split(".")[0] in CLEAN[FACE]:
            ob.visible_camera = False
elif FACE != "props":
    yaw, pitch, ppu = LOOK[FACE]
    rect = marks["faces"][FACE]
if FACE != "props":
    tan_camera(scene, EYE, *rect, round((rect[1] - rect[0]) * ppu * SCALE), yaw=yaw, pitch=pitch)
if FACE != "fg":
    for ob in K.FG.objects:
        ob.visible_camera = False
c = scene.cycles
c.samples, c.use_denoising, c.adaptive_threshold, c.filter_width = SAMPLES, False, 0.006, 1.2
c.sample_clamp_indirect = 3
scene.render.compositor_denoise_device = "GPU"
vl.cycles.denoising_store_passes = True
scene.use_nodes = True
nt = scene.node_tree
nt.nodes.clear()
rl = nt.nodes.new("CompositorNodeRLayers")
fo = nt.nodes.new("CompositorNodeOutputFile")
fo.base_path = str(OUT)
fo.format.file_format, fo.format.color_depth = "OPEN_EXR", "16"
fo.file_slots.clear()
for g in GROUPS:
    dn = nt.nodes.new("CompositorNodeDenoise")
    dn.prefilter = "ACCURATE" if SAMPLES >= 200 else "FAST"
    nt.links.new(rl.outputs[f"Combined_{g}"], dn.inputs["Image"])
    nt.links.new(rl.outputs["Denoising Normal"], dn.inputs["Normal"])
    nt.links.new(rl.outputs["Denoising Albedo"], dn.inputs["Albedo"])
    fo.file_slots.new(f"day_{FACE}_{g}_")
    nt.links.new(dn.outputs[0], fo.inputs[-1])
t = time.time()
if FACE == "props":
    for ob in props.layered():
        ob.visible_camera = False
    scene.render.use_persistent_data = True
    for key, v in json.load(open(OUT / "props.json")).items():
        (yaw, pitch, *_), (a, b), obs = props.toward(v["c"], EYE), v["half"], props.objects(key)[0]
        tan_camera(scene, EYE, -a, a, -b, b, v["size"][0], yaw=math.degrees(yaw), pitch=math.degrees(pitch))

        def call(name):
            for slot, g in zip(fo.file_slots, GROUPS):
                slot.path = f"{name}_{g}_"
        props.shoot(obs, call, key)
else:
    bpy.ops.render.render(write_still=False)
print(f"DAY {FACE} {scene.render.resolution_x}x{scene.render.resolution_y} {time.time() - t:.0f}s")
