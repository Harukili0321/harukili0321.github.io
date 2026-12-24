"""几个 Blender 脚本共用的小工具：清场、渲染设置、建模、材质。"""
import math
import pathlib

import bpy
from mathutils import Matrix, Vector

HERE = pathlib.Path(__file__).resolve().parent
BUILD = HERE / ".build"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    c = s.cycles
    c.device = "GPU"
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_use_gpu = True
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.01
    c.sample_clamp_indirect = 6
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.blur_glossy = 0.6
    c.max_bounces = 8
    s.world = bpy.data.worlds.new("World")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    return s


def tan_camera(scene, loc, x0, x1, z0, z1, width_px, name="Cam", yaw=0.0, pitch=0.0):
    """画面范围用「正切坐标」给出（离开视轴 1 米处的左右下上）。yaw=0 看向 +y，正数向右转；pitch 正数抬头（度）。"""
    cam = bpy.data.cameras.new(name)
    ob = bpy.data.objects.new(name, cam)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (math.radians(90 + pitch), 0, math.radians(-yaw))
    w, h = x1 - x0, z1 - z0
    cam.sensor_fit = "HORIZONTAL"
    cam.sensor_width = 36
    cam.lens = 36 / w
    cam.shift_x = (x0 + x1) / 2 / w
    cam.shift_y = (z0 + z1) / 2 / w
    cam.clip_start, cam.clip_end = 0.02, 9000
    scene.camera = ob
    scene.render.resolution_x = width_px
    scene.render.resolution_y = round(width_px * h / w)
    scene.render.resolution_percentage = 100
    return ob


# ---- 材质
def srgb(hex_or_rgb):
    if isinstance(hex_or_rgb, str):
        v = hex_or_rgb.lstrip("#")
        rgb = [int(v[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    else:
        rgb = [c / 255 for c in hex_or_rgb]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)


class Mat:
    """链式搭节点，省得到处写 nodes.new。"""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.bsdf = self.t.nodes["Principled BSDF"]

    def node(self, kind, inputs=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.set(n.inputs[k], v)
        return n

    def set(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and sock.type == "RGBA":
            sock.default_value = (*v, 1)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for s, v in zip(n.inputs, (a, b, c)):
            self.set(s, v)
        return n.outputs[0]

    def mix(self, fac, a, b, mode="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        self.set(n.inputs["Factor"], fac)
        self.set(n.inputs[6], a)
        self.set(n.inputs[7], b)
        return n.outputs[2]

    def ramp(self, fac, stops):
        n = self.node("ShaderNodeValToRGB")
        self.set(n.inputs[0], fac)
        el = n.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (p, c) in zip(el, stops):
            e.position = p
            e.color = (c, c, c, 1) if isinstance(c, (int, float)) else (*c, 1)
        return n.outputs[0]

    def noise(self, scale, detail=4.0, rough=0.55, coord="Object", stretch=(1, 1, 1), dist=0.0):
        tc = self.node("ShaderNodeTexCoord")
        # 每个物体错开一段，免得同样形状的东西花纹一模一样
        far = self.node("ShaderNodeVectorMath", {0: self.node("ShaderNodeObjectInfo").outputs["Random"], 1: (37.0, 53.0, 71.0)}, operation="MULTIPLY").outputs[0]
        mp = self.node("ShaderNodeMapping", {"Vector": tc.outputs[coord], "Location": far, "Scale": stretch})
        n = self.node("ShaderNodeTexNoise", {"Vector": mp.outputs[0], "Scale": scale, "Detail": detail, "Roughness": rough, "Distortion": dist})
        return n.outputs[0]

    def image(self, path, color=True, uv=None, ext="REPEAT"):
        im = bpy.data.images.load(str(path), check_existing=True)
        im.colorspace_settings.name = "sRGB" if color else "Non-Color"
        n = self.node("ShaderNodeTexImage", image=im, extension=ext, interpolation="Smart")
        if uv is not None:
            self.set(n.inputs[0], uv)
        return n

    def pbr(self, **k):
        names = {"base": "Base Color", "rough": "Roughness", "metal": "Metallic", "emit": "Emission Color", "power": "Emission Strength",
                 "coat": "Coat Weight", "coat_rough": "Coat Roughness", "trans": "Transmission Weight", "ior": "IOR", "spec": "Specular IOR Level",
                 "normal": "Normal", "alpha": "Alpha", "sheen": "Sheen Weight", "sss": "Subsurface Weight"}
        for key, v in k.items():
            self.set(self.bsdf.inputs[names[key]], v)
        return self

    def bump(self, height, strength=0.2, dist=0.001):
        n = self.node("ShaderNodeBump", {"Height": height, "Strength": strength, "Distance": dist})
        self.set(self.bsdf.inputs["Normal"], n.outputs[0])
        return self


def emitter(name, color, power, camera_only=False):
    m = Mat(name)
    m.t.nodes.remove(m.bsdf)
    e = m.node("ShaderNodeEmission", {"Color": color, "Strength": power})
    m.t.links.new(e.outputs[0], m.t.nodes["Material Output"].inputs[0])
    return m.m


# ---- 建模
def link(name, mesh, mats=(), col=None):
    ob = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(ob)
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]):
        mesh.materials.append(m.m if isinstance(m, Mat) else m)
    return ob


def mesh_from(name, verts, faces, mats=(), col=None, smooth=None, face_mats=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = link(name, me, mats, col)
    if face_mats:
        for p, i in zip(me.polygons, face_mats):
            p.material_index = i
    if smooth is not None:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(smooth))
    return ob


def rot(rx=0, ry=0, rz=0):
    return Matrix.Rotation(math.radians(rz), 4, "Z") @ Matrix.Rotation(math.radians(ry), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X")


def V(*a):
    return Vector(a)
