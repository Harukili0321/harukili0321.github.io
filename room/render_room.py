"""渲染房间。

blender -b -P room/render_room.py -- preview 采样 名字:宽:x0,x1,z0,z1 ...   合成预览
blender -b -P room/render_room.py -- plate wide|tall fg|bg     网页用的分光源底图
blender -b -P room/render_room.py -- proxy                     投影用的简模 + 位置表
"""
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy  # noqa: E402
import room  # noqa: E402
from blendkit import BUILD, reset, tan_camera  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
MODE = ARGS[0]
OUT = BUILD / "room"
OUT.mkdir(exist_ok=True)

# 两张画幅（正切坐标，相对镜头正前方）：横屏和竖屏。四周比实际画面多一圈，留给视差
# 前景底图只裁有东西的那块；数字最后一位是每单位正切值的像素数
PLATES = {
    ("wide", "bg"): (-1.00, 1.00, -0.64, 0.41, 1500),
    ("wide", "fg"): (-0.74, 0.60, -0.64, 0.27, 1900),
    ("tall", "bg"): (-0.49, 0.49, -0.90, 0.61, 1250),
    ("tall", "fg"): (-0.49, 0.49, -0.66, 0.27, 1500),
}

scene = reset()
info = json.load(open(BUILD / "city" / "city.json"))
city = BUILD / "city" / ("city_final.exr" if (BUILD / "city" / "city_final.exr").exists() else "city_preview.exr")
marks = room.build(low=MODE == "proxy", city=city, city_info=info, show_city=MODE == "preview")

if MODE == "preview":
    # preview 采样 名字:宽:x0,x1,z0,z1 ...    一次建模，多个取景
    scene.cycles.samples = int(ARGS[1])
    scene.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    scene.render.image_settings.color_depth = "16"
    scene.render.use_persistent_data = True
    for spec in ARGS[2:]:
        name, w, crop = spec.split(":")
        tan_camera(scene, room.EYE, *[float(v) for v in crop.split(",")], int(w))
        scene.render.filepath = str(OUT / f"pv_{name}.exr")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"PREVIEW {name} {time.time() - t:.1f}s")


if MODE == "plate":
    # 每组光源单独一层，各自降噪；网页里按实时亮度和颜色叠加
    x0, x1, z0, z1, ppu = PLATES[(ARGS[1], ARGS[2])]
    scale = float(ARGS[4]) if len(ARGS) > 4 else 1.0
    tan_camera(scene, room.EYE, x0, x1, z0, z1, round((x1 - x0) * ppu * scale))
    if ARGS[2] == "bg":
        for ob in room.FG.objects:
            ob.visible_camera = False
    vl = bpy.context.view_layer
    scene.cycles.samples = int(ARGS[3])
    scene.cycles.use_denoising = False
    scene.cycles.adaptive_threshold = 0.006
    vl.cycles.denoising_store_passes = True
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    fo = nt.nodes.new("CompositorNodeOutputFile")
    fo.base_path = str(OUT)
    fo.format.file_format, fo.format.color_depth = "OPEN_EXR", "16"
    fo.file_slots.clear()
    for g in ("city", "neon", "tv", "holo"):
        dn = nt.nodes.new("CompositorNodeDenoise")
        dn.prefilter = "ACCURATE"
        nt.links.new(rl.outputs[f"Combined_{g}"], dn.inputs["Image"])
        nt.links.new(rl.outputs["Denoising Normal"], dn.inputs["Normal"])
        nt.links.new(rl.outputs["Denoising Albedo"], dn.inputs["Albedo"])
        fo.file_slots.new(f"plate_{ARGS[1]}_{ARGS[2]}_{g}_")
        nt.links.new(dn.outputs[0], fo.inputs[-1])
    t = time.time()
    bpy.ops.render.render(write_still=False)
    print(f"PLATE {ARGS[1]} {ARGS[2]} {scene.render.resolution_x}x{scene.render.resolution_y} {time.time() - t:.0f}s")

if MODE == "proxy":
    # 前景、背景各合成一个只有顶点的简模；坐标换成网页用的 y 朝上
    import numpy as np

    dg = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for key, col in (("fg", room.FG), ("bg", room.BG)):
        vs, fs, n = [], [], 0
        for ob in col.objects:
            if ob.get("skip_proxy") or ob.type not in {"MESH", "CURVE"} or ob.name.startswith("flower"):
                continue
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            v = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", v)
            f = np.empty(len(me.loop_triangles) * 3, np.int32)
            me.loop_triangles.foreach_get("vertices", f)
            m = np.array(ob.matrix_world, np.float32)
            v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
            vs.append(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1))
            fs.append(f + n)
            n += len(v)
            ev.to_mesh_clear()
        parts[key] = (np.concatenate(vs), np.concatenate(fs))
        print("PROXY", key, len(parts[key][0]), "verts", len(parts[key][1]) // 3, "tris")
    np.savez(OUT / "proxy.npz", **{f"{k}_{n}": a for k, (v, f) in parts.items() for n, a in (("v", v), ("f", f))})
    json.dump({"eye": room.EYE, "plates": {f"{a}_{b}": v[:4] for (a, b), v in PLATES.items()}, "city": info, "marks": marks}, open(OUT / "marks.json", "w"))
