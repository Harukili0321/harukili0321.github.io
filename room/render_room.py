"""渲染房间。

blender -b -P room/render_room.py -- preview 采样 名字:宽:yaw,pitch:x0,x1,z0,z1 ... [only=front,back]    合成预览
blender -b -P room/render_room.py -- face front|fg|right|back|left|up|down 采样 [缩放]                    网页用的分光源底图
blender -b -P room/render_room.py -- clean vine 采样                                                     吊兰背后的样子（见 CLEAN）
blender -b -P room/render_room.py -- proxy                                                              投影用的简模 + 位置表

镜头原地转一圈看到的东西存成六个方向的方形底图（像骰子的六个面）；桌上的东西另存一张 fg。
"""
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import kit  # noqa: E402
import room  # noqa: E402
from blendkit import BUILD, reset, tan_camera  # noqa: E402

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

if MODE in ("face", "clean"):
    # 每组光源单独一层，各自降噪；网页里按实时亮度和颜色叠加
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
    vl = bpy.context.view_layer
    scene.cycles.samples = int(ARGS[2])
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
        dn.prefilter = "ACCURATE" if scene.cycles.samples >= 300 else "FAST"  # 草稿省一半时间
        nt.links.new(rl.outputs[f"Combined_{g}"], dn.inputs["Image"])
        nt.links.new(rl.outputs["Denoising Normal"], dn.inputs["Normal"])
        nt.links.new(rl.outputs["Denoising Albedo"], dn.inputs["Albedo"])
        fo.file_slots.new(f"{MODE}_{name}_{g}_")
        nt.links.new(dn.outputs[0], fo.inputs[-1])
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
