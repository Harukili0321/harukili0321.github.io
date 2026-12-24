"""渲染房间。

blender -b -P room/render_room.py -- preview 采样 名字:宽:yaw,pitch:x0,x1,z0,z1 ... [only=front,back]    合成预览
blender -b -P room/render_room.py -- face front|fg|right|back|left|up|down 采样 [缩放]                    网页用的分光源底图
blender -b -P room/render_room.py -- clean vine 采样                                                     吊兰背后的样子（见 CLEAN）
blender -b -P room/render_room.py -- props 采样 [only=gift,plant]                                       会晃的东西背后的样子和轮廓（见 props.py）
blender -b -P room/render_room.py -- proxy                                                              投影用的简模 + 位置表

镜头原地转一圈看到的东西存成六个方向的方形底图（像骰子的六个面）；桌上的东西另存一张 fg。
"""
import json
import math
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import kit  # noqa: E402
import props  # noqa: E402
import room  # noqa: E402
from blendkit import BUILD, reset, tan_camera  # noqa: E402
from mathutils import Vector  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
MODE = ARGS[0]
OUT = BUILD / "room"
OUT.mkdir(exist_ok=True)

E = 1.004  # 每个面比 90 度多出一点点，接缝处采样不会取到边外
# 朝向（yaw 向右为正，pitch 抬头为正），画面范围（正切坐标），每单位正切值多少像素。
# 2560 宽的屏幕平时要 1300 左右，滚轮放到 3 倍要 4000；网页先用缩小的 hi，空下来再换成这个尺寸的 max（见 pack.py）
FACES = {
    "front": (0, 0, (-E, E, -E, E), 3000),
    "fg": (0, 0, (-0.875, 0.945, -0.60, 0.065), 3500),
    "right": (90, 0, (-E, E, -E, E), 2600),
    "back": (180, 0, (-E, E, -E, E), 3000),
    "left": (-90, 0, (-E, E, -E, E), 3000),
    "up": (0, 90, (-E, E, -E, E), 1200),
    "down": (0, -90, (-E, E, -E, E), 1500),
}

# 会晃的吊兰单独画一层，底图里就不能有它：这里补渲染它挡住的那一块。叶子不进镜头，影子照样落在柜子和相机上。
# 在哪一面，那一面底图上的像素范围（左右上下），藏起哪些物件
CLEAN = {"vine": ("left", (3600, 4168, 1608, 3650), ("pothos", "vine"))}

only = next((a[5:].split(",") for a in ARGS if a.startswith("only=")), None)
ARGS = [a for a in ARGS if not a.startswith("only=")]
scene = reset()
info = json.load(open(BUILD / "city" / "city.json"))
city = BUILD / "city" / ("city_final.exr" if (BUILD / "city" / "city_final.exr").exists() else "city_preview.exr")
if MODE == "preview":  # 网页里这两组光是实时上色的，预览时先给个代表色
    kit.PC, kit.SCREEN, kit.PREVIEW = "#8f6cff", "#a99ad8", True
if MODE == "props":
    pick, only = only, None
    props.watch(room)
marks = room.build(low=MODE == "proxy", city=city, city_info=info, show_city=MODE == "preview", only=only)

if MODE == "preview":
    scene.cycles.samples = int(ARGS[1])
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "16"
    scene.render.use_persistent_data = True
    for spec in ARGS[2:]:
        name, w, look, crop = spec.split(":")
        yaw, pitch = (float(v) for v in look.split(","))
        tan_camera(scene, room.EYE, *[float(v) for v in crop.split(",")], int(w), yaw=yaw, pitch=pitch)
        scene.render.filepath = str(OUT / f"pv_{name}.exr")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"PREVIEW {name} {time.time() - t:.1f}s")



def split_lights(samples, depth=False):
    """每组光源单独一层，各自降噪；网页里按实时亮度和颜色叠加。depth 是再存一张远近。返回一个函数，改存成什么名字。"""
    vl = bpy.context.view_layer
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.compositor_denoise_device = "GPU"
    scene.cycles.adaptive_threshold = 0.006
    scene.cycles.filter_width = 1.2  # 默认 1.5，字和木纹会软一点
    vl.cycles.denoising_store_passes = True
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    fo = nt.nodes.new("CompositorNodeOutputFile")
    fo.base_path = str(OUT)
    fo.format.file_format, fo.format.color_depth = "OPEN_EXR", "16"
    fo.file_slots.clear()
    for g in kit.LIGHTS:
        dn = nt.nodes.new("CompositorNodeDenoise")
        dn.prefilter = "ACCURATE" if samples >= 300 else "FAST"  # 草稿省一半时间
        nt.links.new(rl.outputs[f"Combined_{g}"], dn.inputs["Image"])
        nt.links.new(rl.outputs["Denoising Normal"], dn.inputs["Normal"])
        nt.links.new(rl.outputs["Denoising Albedo"], dn.inputs["Albedo"])
        fo.file_slots.new(g)
        nt.links.new(dn.outputs[0], fo.inputs[-1])
    if depth:
        vl.use_pass_z = True
        fo.file_slots.new("depth")
        nt.links.new(rl.outputs["Depth"], fo.inputs[-1])

    def call(name):
        for slot, g in zip(fo.file_slots, (*kit.LIGHTS, "depth")):
            slot.path = f"{name}_{g}_"
    return call


if MODE == "props":
    # 会晃的东西各拍几张：它背后的样子，它自己露在外面的轮廓，它有多远（挡在它前面的东西，它晃过去时不能盖住）。镜头正对着它的中心
    eye = Vector(room.EYE)
    table, own = {}, {}
    for key in props.SWAY:
        if pick and key not in pick:
            continue
        own[key], ps = props.objects(key)
        lo, hi = ([f(p[a] for p in ps) for a in range(3)] for f in (min, max))
        c = [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2, -(lo[1] + hi[1]) / 2]   # 网页坐标：y 朝上，-z 朝里
        yaw, pitch, n, R, U = props.toward(c, room.EYE)
        PPU = 900 if key.startswith("bin") else 1300   # 每单位正切值多少像素。收纳盒又大又暗，粗一点看不出来
        W, H = (math.ceil((max(abs((p - eye).dot(a) / (p - eye).dot(n)) for p in ps) * PPU + 6) / 2) * 4 for a in (R, U))  # 四的倍数，缩一半、缩四分之一都对得齐
        table[key] = dict(c=c, half=[W / PPU / 2, H / PPU / 2], size=[W, H])
        print("PROP", key, len(own[key]), "件", W, H)
        tan_camera(scene, room.EYE, -W / PPU / 2, W / PPU / 2, -H / PPU / 2, H / PPU / 2, W, name="cam_" + key, yaw=math.degrees(yaw), pitch=math.degrees(pitch))
        table[key]["cam"] = scene.camera.name
    for ob in [*kit.FG.objects, *props.layered()]:
        ob.visible_camera = False
    scene.render.use_persistent_data = True

    def aim(key):
        scene.camera = bpy.data.objects[table[key]["cam"]]
        scene.render.resolution_x, scene.render.resolution_y = table[key]["size"]

    t, call = time.time(), split_lights(int(ARGS[1]), depth=True)
    for key, obs in own.items():
        aim(key)
        props.shoot(obs, call, key)
    print(f"PROPS 背后 {time.time() - t:.0f}s")

    t = time.time()
    scene.use_nodes, scene.render.film_transparent, scene.cycles.samples, scene.cycles.max_bounces = False, True, 48, 0
    scene.render.resolution_percentage = 200
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "PNG", "RGBA", "8"
    alone = bpy.data.collections.new("ALONE")
    scene.collection.children.link(alone)
    bpy.context.view_layer.layer_collection.children["BG"].holdout = True
    for key, obs in own.items():
        aim(key)
        for ob in obs:
            kit.BG.objects.unlink(ob)
            alone.objects.link(ob)
        scene.render.filepath = str(OUT / f"prop_{key}_own.png")
        bpy.ops.render.render(write_still=True)
        # 它自己有多远：别的都拿走，只拍它
        rooms = [c for c in bpy.context.view_layer.layer_collection.children if c.name in ("BG", "FG")]
        for c in rooms:
            c.exclude = True
        scene.use_nodes, scene.render.resolution_percentage, scene.cycles.samples = True, 100, 1
        call(f"self_{key}")
        bpy.ops.render.render(write_still=False)
        scene.use_nodes, scene.render.resolution_percentage, scene.cycles.samples = False, 200, 48
        for c in rooms:
            c.exclude = False
        bpy.context.view_layer.layer_collection.children["BG"].holdout = True
        for ob in obs:
            alone.objects.unlink(ob)
            kit.BG.objects.link(ob)
    print(f"PROPS 轮廓 {time.time() - t:.0f}s")
    f = OUT / "props.json"
    json.dump({**(json.load(open(f)) if pick and f.exists() else {}), **{k: dict(c=v["c"], half=v["half"], size=v["size"]) for k, v in table.items()}}, open(f, "w"))

if MODE in ("face", "clean"):
    name = ARGS[1]
    if MODE == "clean":
        face, (px0, px1, py0, py1), hide = CLEAN[name]
        yaw, pitch, rect, ppu = FACES[face]
        rect, scale = (rect[0] + px0 / ppu, rect[0] + px1 / ppu, rect[3] - py1 / ppu, rect[3] - py0 / ppu), 1.0
        gone = [ob for ob in bpy.data.objects if ob.name.split(".")[0] in hide]
        for ob in gone:
            ob.visible_camera = False
        print("藏起", len(gone), "件")
        json.dump(dict(face=face, px=[px0, px1, py0, py1]), open(OUT / f"clean_{name}.json", "w"))
    else:
        yaw, pitch, rect, ppu = FACES[name]
        scale = float(ARGS[3]) if len(ARGS) > 3 else 1.0
    tan_camera(scene, room.EYE, *rect, round((rect[1] - rect[0]) * ppu * scale), yaw=yaw, pitch=pitch)
    if name != "fg":
        for ob in kit.FG.objects:
            ob.visible_camera = False
    split_lights(int(ARGS[2]))(f"{MODE}_{name}")
    t = time.time()
    bpy.ops.render.render(write_still=False)
    print(f"{MODE.upper()} {name} {scene.render.resolution_x}x{scene.render.resolution_y} {time.time() - t:.0f}s")

if MODE == "proxy":
    # 前景、背景各合成一个只有顶点的简模；坐标换成网页用的 y 朝上
    import bmesh
    import numpy as np

    dg = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for key, col in (("fg", kit.FG), ("bg", kit.BG)):
        vs, fs, shut, n = [], [], [], 0
        for ob in col.objects:
            if ob.get("skip_proxy") or ob.type not in {"MESH", "CURVE"}:
                continue
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            bm = bmesh.new()  # 法线统一朝外，并记下是不是封闭的：封闭物体的背面打包时可以剔掉
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            closed = all(e.is_manifold for e in bm.edges)
            bm.to_mesh(me)
            bm.free()
            me.calc_loop_triangles()
            v = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", v)
            f = np.empty(len(me.loop_triangles) * 3, np.int32)
            me.loop_triangles.foreach_get("vertices", f)
            m = np.array(ob.matrix_world, np.float32)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            vs.append(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1))
            fs.append(f + n)
            shut.append(np.full(len(f) // 3, closed))
            n += len(v)
            ev.to_mesh_clear()
        parts[key] = (np.concatenate(vs), np.concatenate(fs), np.concatenate(shut))
        print("PROXY", key, len(parts[key][0]), "verts", len(parts[key][1]) // 3, "tris")
    np.savez(OUT / "proxy.npz", **{f"{k}_{n}": a for k, (v, f, s) in parts.items() for n, a in (("v", v), ("f", f), ("s", s))})
    json.dump({"eye": room.EYE, "faces": {k: v[2] for k, v in FACES.items()}, "city": info, "marks": marks}, open(OUT / "marks.json", "w"))
