"""停电解谜里的玩偶。和床上那只是同一个模型（back.py 的 cat_plush），多了一层短绒，眼睛能睁开，会系上红丝带。背景透明。

blender -b --factory-startup -P room/plush.py -- 采样 [only=face,stool,empty,open,happy]
python room/plush.py                                                 给眼睛补一圈光晕，压成 public/blackout/plush-*.webp
"""
import json
import math
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / ".build" / "plush"
R = 0.136                                       # 和床上那只一样大
SIZE = {"face": 1200, "stool": 960, "empty": 960, "open": 560, "happy": 560}
SEAT = {"far": 1.22, "up": 0.72, "aim": -0.10, "fov": 36}      # 暗室里的凳子：人的眼睛离它多远、比座面高多少，对着哪儿看，张角多大。blackout-den.js 按同样的数摆

try:
    import bpy
except ImportError:
    bpy = None


def pack():
    """出图。眼睛在哪儿由渲染时记下来（eyes.json），这里照着补光晕。"""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    pub, at = HERE.parent / "public" / "blackout", json.loads((OUT / "eyes.json").read_text())
    for name in SIZE:
        p = OUT / f"{name}.png"
        if not p.exists():
            continue
        im = Image.open(p).convert("RGBA")
        if name == "face":                      # 黑里贴到脸前的那张：两只眼睛自己发光，晕到绒毛上
            rgb, a = im.convert("RGB"), im.getchannel("A")
            lit = Image.new("RGB", im.size)
            for (x, y), r in zip(at[name]["eyes"], at[name]["r"]):
                box = tuple(round(v) for v in (x - r, y - r * 1.2, x + r, y + r * 1.2))
                lit.paste(rgb.crop(box), box[:2])
            soft = ImageChops.add(lit.filter(ImageFilter.GaussianBlur(26)).point(lambda v: v * 0.55), lit.filter(ImageFilter.GaussianBlur(80)).point(lambda v: v * 0.60))
            keep = Image.new("L", im.size)                                      # 眼珠本身不动，不然瞳孔会被洗灰
            for (x, y), r in zip(at[name]["eyes"], at[name]["r"]):
                ImageDraw.Draw(keep).ellipse((x - r * 0.98, y - r * 1.13, x + r * 0.98, y + r * 1.13), fill=255)
            rgb = Image.composite(rgb, ImageChops.screen(rgb, soft), keep.filter(ImageFilter.GaussianBlur(3)))
            rgb.putalpha(a)
            im = rgb
        elif at[name]["r"] == [] or name == "stool":                            # 地上的影子只留看得见的那点，边上的噪点去掉，图能小一半
            im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 10 else v))
        im.save(pub / f"plush-{name}.webp", quality=88, method=6)
        print(name, im.size, round((pub / f"plush-{name}.webp").stat().st_size / 1000, 1), "KB", at.get(name))


if bpy is None:
    pack()
    sys.exit()

sys.path.insert(0, str(HERE))
import kit as K  # noqa: E402
import back  # noqa: E402
from blendkit import Mat, reset, srgb  # noqa: E402
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402
from kit import M, at, bbox, cyl, mesh, ring, rot, tube  # noqa: E402
from left import blob  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:]
ONLY = next((a[5:].split(",") for a in ARGS if a.startswith("only=")), None)
OUT.mkdir(parents=True, exist_ok=True)
HERS = (((1.0, 0.050, 0.330), (0.300, 0.004, 0.090)), ((1.0, 0.560, 0.060), (0.330, 0.090, 0.004)))      # 她的眼睛：画面上左边粉，右边金。每只里外两种深浅


def front(u, w, out=0.0):
    """身体正面那一点。u、w 是左右、上下，按半径算"""
    a = 1 - (u / 1.14) ** 2 - ((w - 0.80) / 0.86) ** 2
    return Vector((u * R, -R * max(0.0, a) ** 0.43 - out, w * R))


def fur(ob, count, length, mat, bald=()):
    """长一层短绒。bald 是 [(点, 半径)]：眼睛和嘴边上的毛要剪短"""
    g = ob.vertex_groups.new(name="fur")
    inv = K.BASE.inverted() @ ob.matrix_world
    for v in ob.data.vertices:
        p, w = inv @ v.co, 1.0
        for q, r in bald:
            w = min(w, max(0.12, min(1.0, ((p - q).length / r - 0.75) / 0.6)))
        g.add([v.index], w, "REPLACE")
    ob.data.materials.append(mat.m)
    s = ob.modifiers.new("fur", "PARTICLE_SYSTEM").particle_system
    s.vertex_group_length = "fur"
    s.seed = 7
    p = s.settings
    p.type, p.count, p.hair_length, p.hair_step, p.render_step = "HAIR", count, length, 4, 3
    p.use_modifier_stack = True
    p.child_type, p.rendered_child_count, p.child_length = "INTERPOLATED", 14, 1.0
    p.clump_factor, p.roughness_1, p.roughness_1_size, p.roughness_endpoint = 0.18, 0.0006, 0.02, 0.0005
    p.brownian_factor = 0.00012                 # 毛长由 hair_length 定；normal_factor 是另一种写法，别再设，一设就长成长毛怪
    p.root_radius, p.tip_radius, p.radius_scale = 1.0, 0.35, 0.00022
    p.material = len(ob.data.materials)


def cotton(name, a, b):
    m = Mat(name)
    m.pbr(base=m.mix(m.noise(9, 4), srgb(a), srgb(b)), rough=0.85, spec=0.15, sheen=0.25)
    return m


def iris(name, light, dark, glow):
    """玻璃眼珠：中间一条竖瞳，里亮外深，自己会发光，没有高光点。"""
    m = Mat(name)
    co = m.node("ShaderNodeTexCoord").outputs["Object"]
    x, _, z = m.node("ShaderNodeSeparateXYZ", {0: co}).outputs
    d = m.math("SQRT", m.math("ADD", m.math("POWER", x, 2), m.math("POWER", z, 2)))                                            # 模型里半径是 1
    slit = m.math("SQRT", m.math("ADD", m.math("POWER", m.math("DIVIDE", x, 0.23), 2), m.math("POWER", m.math("DIVIDE", z, 0.62), 2)))
    c = m.mix(m.ramp(d, [(0.0, 0.0), (0.34, 0.0), (0.86, 1.0), (1.0, 1.0)]), light, dark)
    c = m.mix(m.ramp(d, [(0.0, 0.0), (0.86, 0.0), (0.97, 1.0), (1.0, 1.0)]), c, (0.004, 0.001, 0.004))                         # 外面一圈黑边
    c = m.mix(m.ramp(slit, [(0.0, 1.0), (0.84, 1.0), (1.0, 0.0)]), c, (0.003, 0.001, 0.004))
    m.pbr(base=(0.004, 0.002, 0.006), rough=0.12, spec=0.35, coat=0.0, emit=c, power=glow)
    return m


def toy(eyes, bow=False, key=False, turn=0.0):
    """eyes：open 黑扣子眼睛，happy 笑眯眯，hers 换成她的眼睛"""
    coat, pink, dark = cotton("plush", "#9a86ea", "#c0b0fa"), cotton("plush_pink", "#f0a3c4", "#fac6da"), M["gasket"]
    spots = []
    with at(0, 0, 0, rz=turn):
        face = [(front(s * 0.43, 0.95), 0.030 if eyes == "hers" else 0.026) for s in (-1, 1)] + [(front(s * 0.10, 0.73), 0.017) for s in (-1, 1)]
        fur(blob("body", (R * 1.14, R, R * 0.86), (0, 0, R * 0.80), coat, n=160, k=80, power=0.86), 34000, 0.0034, coat, face)
        for s in (-1, 1):
            for k, mat, dy, n in ((1.0, coat, 0.0, 5200), (0.62, pink, -0.0125, 1500)):
                e, h = R * 0.40 * k, R * 0.62 * k
                v = [(-e, 0.018, 0), (e, 0.018, 0), (e, -0.018, 0), (-e, -0.018, 0), (0, 0.004, h), (0, -0.004, h)]
                ear = mesh("ear", v, [(3, 2, 5), (1, 0, 4), (2, 1, 4, 5), (0, 3, 5, 4), (0, 1, 2, 3)], mat, bevel=0.012 * k, seg=5, m=Matrix.Translation((s * R * 0.62, -0.012 + dy, R * 1.40 + (0.010 if k < 1 else 0))) @ rot(ry=s * 20))
                fur(ear, n, 0.0028 if k == 1 else 0.0012, mat)
            fur(blob("paw", (0.024, 0.028, 0.019), (s * R * 0.44, -R * 0.88, 0.017), coat, n=48, k=24), 3000, 0.0028, coat)
            blob("blush", (0.0145, 0.0045, 0.0090), front(s * 0.67, 0.735, 0.0030), pink, n=40, k=20)
            tube("mouth", [front(s * 0.078 + 0.078 * math.cos(t), 0.765 - 0.062 * math.sin(t), 0.0046) for t in (math.pi * i / 10 for i in range(11))], 0.0021, dark, res=10)
        tail = tube("tail", [(R * 0.9, 0.02, 0.022), (R * 1.35, -0.01, 0.026), (R * 1.45, -0.06, 0.030), (R * 1.24, -0.105, 0.032)], 0.018, coat, radii=[1, 1, 0.95, 0.80])
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = tail
        tail.select_set(True)
        bpy.ops.object.convert(target="MESH")
        fur(bpy.context.view_layer.objects.active, 4600, 0.0028, coat)
        fur(blob("tip", (0.0150, 0.0190, 0.0150), (R * 1.24, -0.105, 0.032), coat, n=40, k=20), 900, 0.0028, coat)

        for i, s in enumerate((-1, 1)):
            p = front(s * 0.43, 0.95, 0.0016)
            spots.append((K.BASE @ p, 0.0225))
            if eyes == "happy":
                tube("eye", [(p.x + 0.0205 * math.cos(t), p.y - 0.0040, p.z - 0.0040 + 0.0130 * math.sin(t)) for t in (math.pi * j / 12 for j in range(13))], 0.0028, dark, res=10)
                continue
            if eyes == "open":
                wet, glint = Mat("eye").pbr(base=(0.012, 0.009, 0.026), rough=0.05, spec=0.8, coat=1.0), Mat("glint").pbr(base=(0, 0, 0), emit=(0.95, 0.90, 1.0), power=2.2)
                blob("eye", (0.0172, 0.0070, 0.0205), p, wet, n=48, k=24)
                blob("glint", (0.0050, 0.0014, 0.0056), p + Vector((-0.0050, -0.0062, 0.0070)), glint, n=24, k=12)
                blob("glint", (0.0024, 0.0010, 0.0026), p + Vector((0.0050, -0.0062, -0.0070)), glint, n=20, k=10)
                continue
            light, deep = HERS[i]
            v, f, n = [(0, -0.30, 0)], [], 72                                                                                  # 半径 1 的浅碗，再缩到眼睛那么大：材质按模型里的坐标画
            for j in range(1, 13):
                q = j / 12
                v += [(q * math.cos(a), -0.30 * math.sqrt(max(0, 1 - q * q)), q * math.sin(a)) for a in (math.tau * k / n for k in range(n))]
            f = [(0, 1 + (k + 1) % n, 1 + k) for k in range(n)] + [(1 + j * n + k, 1 + j * n + (k + 1) % n, 1 + (j + 1) * n + (k + 1) % n, 1 + (j + 1) * n + k) for j in range(11) for k in range(n)]
            aim = Vector((0, -1, 0)).rotation_difference(Vector((s * 0.20, -1, 0.02))).to_matrix().to_4x4()
            mesh("eye", v, f, iris(f"iris{i}", light, deep, 1.5), m=Matrix.Translation(p + Vector((0, -0.0040, 0))) @ aim @ Matrix.Diagonal((0.0215, 0.0200, 0.0250, 1)))
            ring("rim", 0.0222, 0.0016, (0, 0, 0), dark, (0, 1, 0), n=72, k=10).matrix_world = K.BASE @ Matrix.Translation(p + Vector((0, -0.0036, 0))) @ aim @ Matrix.Diagonal((1, 1, 1.155, 1)) @ Vector((0, 0, 1)).rotation_difference(Vector((0, 1, 0))).to_matrix().to_4x4()
        if bow:
            satin(key)
    return spots


def satin(key):
    """脖子上系一圈红缎带，前面打个蝴蝶结；key 是上面挂不挂大门钥匙"""
    red = Mat("satin")
    red.pbr(base=red.mix(red.noise(60, 2), (0.52, 0.004, 0.018), (0.74, 0.012, 0.034)), rough=0.42, spec=0.5, sheen=0.5)
    h, z = 0.0105, R * 0.375
    n, v = 140, []
    for i in range(n):                                                                                                         # 贴着身体绕一圈
        a = math.tau * i / n
        u = 1.14 * math.copysign(abs(math.cos(a)) ** 0.86, math.cos(a))
        w = math.copysign(abs(math.sin(a)) ** 0.86, math.sin(a))
        for dz, o in ((-h, 0.0045), (-h * 0.5, 0.0072), (0, 0.0082), (h * 0.5, 0.0072), (h, 0.0045)):
            k = (1 - abs(((z + dz) / R - 0.80) / 0.86) ** (2 / 0.86)) ** 0.43
            v.append((u * R * k + math.cos(a) * o, w * R * k + math.sin(a) * o, z + dz))
    f = [(i * 5 + j, (i + 1) % n * 5 + j, (i + 1) % n * 5 + j + 1, i * 5 + j + 1) for i in range(n) for j in range(4)]
    mesh("band", v, f, red, angle=80)
    y = front(0, 0.375).y - 0.0110

    def strip(pts, wide, name="loop"):
        """一条缎带：pts 是中线上的点，和每一点有多宽"""
        q, vs = len(pts), []
        for i, (p, k) in enumerate(pts):
            d = (pts[min(q - 1, i + 1)][0] - pts[max(0, i - 1)][0]).normalized()
            side = d.cross(Vector((0, -1, 0))).normalized()
            side = (side + Vector((0, 0.18 * math.sin(i * 0.9), 0))).normalized()
            for t, bulge in ((-1, 0), (-0.5, 0.0011), (0, 0.0016), (0.5, 0.0011), (1, 0)):
                vs.append(p + side * wide * k * t + Vector((0, -bulge, 0)))
        ob = mesh(name, vs, [(i * 5 + j, (i + 1) * 5 + j, (i + 1) * 5 + j + 1, i * 5 + j + 1) for i in range(q - 1) for j in range(4)], red, angle=80)
        ob.modifiers.new("thick", "SOLIDIFY").thickness = 0.0008
        return ob
    for s in (-1, 1):
        loop = []
        for i in range(25):                                                                                                    # 往外鼓一圈再回来
            t = i / 24
            a = math.pi * 2 * t
            loop.append((Vector((s * (0.036 * (1 - math.cos(a)) / 2 + 0.005), y - 0.0075 * math.sin(a), z + 0.0060 * math.sin(a) * (1 if t < 0.5 else 0.7) + 0.0065 * math.sin(math.pi * t))), 0.50 + 0.50 * math.sin(math.pi * t)))
        strip(loop, 0.0115)
        strip([(Vector((s * (0.004 + 0.030 * t + 0.006 * math.sin(t * 5)), y - 0.0060 - 0.0060 * math.sin(t * 6.0), z - 0.004 - 0.044 * t)), 0.55 + 0.5 * t) for t in (i / 16 for i in range(17))], 0.0090, "tail")
    blob("knot", (0.0088, 0.0075, 0.0088), (0, y - 0.0065, z), red, n=48, k=24, power=0.8)
    if not key:
        return
    brass = Mat("brass").pbr(base=(0.80, 0.52, 0.20), metal=1.0, rough=0.24)
    with at(0, 0, 0):
        m = Matrix.Translation((0.002, y - 0.0190, z - 0.0470)) @ rot(ry=9) @ Matrix.Scale(0.70, 4)
        base = K.BASE.copy()
        K.BASE = base @ m
        for x, zz in ((-0.0085, 0.034), (0.0085, 0.034), (0, 0.047)):
            ring("k_bow", 0.0090, 0.0024, (x, 0, zz), brass, (0, 1, 0), n=48, k=14)
        cyl("k_neck", 0.0046, 0.010, (0, 0, 0.018), brass, r2=0.0062, n=40, bevel=0.001)
        cyl("k_stem", 0.0032, 0.066, (0, 0, -0.046), brass, n=40, bevel=0.0008)
        for zz, w in ((-0.040, 0.0170), (-0.029, 0.0125)):
            bbox("k_bit", (w, 0.0032, 0.0072), (w / 2, 0, zz), brass, 0.0007)
        K.BASE = base


def stool(h=0.60):
    """暗室门边的小圆凳。座面在 z = 0，腿往下伸"""
    wood = Mat("stool")
    wood.pbr(base=wood.mix(wood.noise(16, 5, stretch=(1, 7, 1)), srgb("#5a3a2a"), srgb("#8a5c40")), rough=0.42, spec=0.4, coat=0.2)
    cyl("seat", 0.165, 0.030, (0, 0, -0.031), wood, n=96, bevel=0.009, seg=5)
    for i in range(4):
        a = math.tau * (i + 0.5) / 4
        d = Vector((math.cos(a), math.sin(a), 0))
        K.rod("leg", d * 0.105 + Vector((0, 0, -0.030)), d * 0.170 + Vector((0, 0, -h)), 0.0125, wood, n=28, r2=0.0095)
    ring("rail", 0.142, 0.0068, (0, 0, -h * 0.60), wood, n=80, k=14)


def light(where, look, size, color, watts, shape="AREA"):
    li = bpy.data.lights.new("L", shape)
    li.energy, li.color = watts, srgb(color) if isinstance(color, str) else color
    if shape == "AREA":
        li.size = size
    else:
        li.shadow_soft_size = size
    o = bpy.data.objects.new("L", li)
    bpy.context.scene.collection.objects.link(o)
    o.location = where
    o.rotation_euler = (Vector(look) - Vector(where)).to_track_quat("-Z", "Y").to_euler()


SPOTS = json.loads((OUT / "eyes.json").read_text()) if (OUT / "eyes.json").exists() else {}
for name, size in SIZE.items():
    if ONLY and name not in ONLY:
        continue
    scene = reset()
    K.start(False)
    for g in K.LIGHTS:
        bpy.context.view_layer.lightgroups.add(name=g)
    cam = bpy.data.cameras.new("Cam")
    ob = bpy.data.objects.new("Cam", cam)
    scene.collection.objects.link(ob)
    scene.camera = ob
    aim = Vector((0, 0, 0.115))
    world = (0.10, 0.09, 0.14)
    if name == "face":                          # 贴到脸前：离得很近，灯都在它背后，脸上只有自己眼睛的光
        eyes = toy("hers", bow=True, key=True)
        aim = Vector((0.020, 0, 0.104))
        ob.location = (0.006, -0.60, 0.122)
        cam.lens_unit, cam.angle = "FOV", math.radians(41.5)
        light((-0.55, 0.30, 0.42), aim, 0.24, "#ff3a48", 17)                                                                    # 门锁的红
        light((0.40, 0.42, 0.58), aim, 0.30, "#ffb070", 16)                                                                     # 灯串的暖
        light((0.05, -1.0, 0.75), aim, 0.7, "#b8a4ff", 3.4)
        light((0.10, -0.42, -0.06), (0, -0.14, 0.02), 0.10, "#ffd9a0", 0.55)                                                     # 照亮钥匙
        for (p, _), (c, _) in zip(eyes, HERS):
            light(p + Vector((0, -0.050, 0.004)), p, 0.012, c, 0.10, "POINT")
        world = (0.018, 0.012, 0.030)
    elif name in ("stool", "empty"):            # 坐着的人往下看它
        eyes = toy("hers", bow=True) if name == "stool" else []
        stool()
        floor = mesh("floor", [(-2, -2, -0.6), (2, -2, -0.6), (2, 2, -0.6), (-2, 2, -0.6)], [(0, 1, 2, 3)], cotton("floor", "#888888", "#888888"))
        floor.is_shadow_catcher = True
        aim = Vector((0, 0, SEAT["aim"]))
        ob.location = (0, -SEAT["far"], SEAT["up"])
        cam.lens_unit, cam.angle = "FOV", math.radians(SEAT["fov"])
        light((-0.5, -1.1, 1.0), (0, 0, 0.1), 0.5, "#fff4ea", 15)
        light((0.9, 0.2, 0.6), (0, 0, 0.1), 0.5, "#ffffff", 7)
        light((-0.9, 0.4, 0.4), (0, 0, 0.0), 0.5, "#ffffff", 5)
    else:                                       # 骑着机器人的：在地上，也是往下看
        eyes = toy(name, turn=-12)
        ob.location = aim + Vector((0, -1, 0.62)).normalized() * 1.2
        cam.type, cam.ortho_scale = "ORTHO", 0.46
        light((-0.25, -1.1, 1.0), aim, 0.5, "#fff4ea", 11)
        light((0.9, 0.2, 0.6), aim, 0.5, "#a98cff", 7)
        light((-0.9, 0.3, 0.5), aim, 0.5, "#8fb4ff", 4)
    ob.rotation_euler = (aim - ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (*world, 1)
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.cycles.samples = int(ARGS[0])
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.context.view_layer.update()
    see = [world_to_camera_view(scene, ob, p) for p, _ in eyes]
    wide = [(world_to_camera_view(scene, ob, p + ob.matrix_world.to_3x3() @ Vector((r, 0, 0))) - q).length for (p, r), q in zip(eyes, see)]
    SPOTS[name] = {"eyes": [[round(q.x * size, 1), round((1 - q.y) * size, 1)] for q in see], "r": [round(w * size, 1) for w in wide]}
    bpy.ops.render.render(write_still=True)
    print("ITEM", name, SPOTS[name])
(OUT / "eyes.json").write_text(json.dumps(SPOTS))
