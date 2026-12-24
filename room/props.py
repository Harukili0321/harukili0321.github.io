"""房间里的东西各由哪个建模函数造出来。spots.py 拿它算点击范围，render_room.py 和 day.py 拿它单独拍会晃的东西。"""
import functools
import math

SCOPED = {
    "left": ("paw", "faceted_star", "globe", "rubik", "camera", "handheld", "acrylic_block", "storage", "succulent", "speaker", "pothos", "homelab", "floating", "clock_bay"),
    "back": ("nook", "star_cushion", "cat_plush", "fairy_lights", "moon", "aircon", "door", "umbrella", "slippers", "snake_plant", "vacuum", "load_soft", "drawers"),
    "right": ("hexes", "headphones", "gift", "plant", "figure"),
    "front": ("acrylic", "lamp", "ramen", "pieces", "bonsai", "keyboard", "mouse", "pc", "guide", "deskmat"),
    "shell": ("rug", "ceiling"),
}
STACK, COUNT = [], {}


def scoped(mod, *names, mark=lambda where: None):
    """记住零件是哪个函数第几次造的，比如 ("storage", 3)。mark 在每次进出函数时调用：到这时为止新造的东西都算 where 的。"""
    for n in names:
        def wrap(*a, _n=n, _f=getattr(mod, n), **k):
            mark(tuple(STACK))
            STACK.append((_n, COUNT.setdefault(_n, 0)))
            COUNT[_n] += 1
            try:
                return _f(*a, **k)
            finally:
                mark(tuple(STACK))
                STACK.pop()
        setattr(mod, n, functools.wraps(getattr(mod, n))(wrap))


# 网页里会晃的东西（toys.js 的 MOVES）：[哪个函数, 第几次, 只要叫这些名字的零件, 只要中心的 x 离它不到 0.045 米的]
PHOTO = ("photo", "photo_im", "clip")
EXTRA = {"pillow1": ("plush_tail",)}   # 搭在它上面、得跟着一起动的零件：玩偶的尾巴搭在前面那只枕头上
SWAY = {
    "paw": ("paw", 0), "paw2": ("paw", 1), "star": ("faceted_star", 0), "block": ("acrylic_block", 0), "camera": ("camera", 0), "speaker1": ("speaker", 0), "speaker2": ("speaker", 1), "vine1": ("pothos", 1),
    **{f"succulent{i}": ("succulent", i) for i in range(3)}, **{f"bin{i}": ("storage", i) for i in range(8)},
    "plush": ("cat_plush", 0), "pillow0": ("load_soft", 1), "pillow1": ("load_soft", 2), "cushion": ("load_soft", 3), "starcushion": ("star_cushion", 0), "mug": ("nook", 0, ("mug", "mug_ear")),
    **{f"photo{i}": ("fairy_lights", 0, PHOTO, x) for i, x in enumerate((-0.379, -0.502, -0.644, -0.833))}, "photos": ("fairy_lights", 0, PHOTO),
    "umbrella": ("umbrella", 0), "exit": ("door", 0, ("exit_box", "exit")), "slipper1": ("slippers", 0, None, -0.150), "slipper-1": ("slippers", 0, None, -0.285), "planter": ("snake_plant", 0),
    "headphones": ("headphones", 0), "gift": ("gift", 0), "plant": ("plant", 0),
}
OWNER = {}  # 物件名 → 是哪个函数造的


def watch(room):
    """在 room.build() 之前调用，记下每个物件的来历。"""
    import bpy

    def mark(where):
        for ob in bpy.data.objects:
            OWNER.setdefault(ob.name, where)

    for mod, names in SCOPED.items():
        scoped(getattr(room, mod), *names, mark=mark)


def objects(key):
    """会晃的这样东西由哪些物件组成，和它们所有的顶点（世界坐标）。"""
    import bpy
    (fn, i, *more), dg, obs, points = SWAY[key], bpy.context.evaluated_depsgraph_get(), [], []
    names, x = (*more, None, None)[:2]
    lent = [n for k, v in EXTRA.items() if k != key for n in v]
    for ob in bpy.data.objects:
        base = ob.name.split(".")[0]
        mine = (fn, i) in OWNER.get(ob.name, ()) and (not names or base in names) and base not in lent
        if ob.type not in {"MESH", "CURVE", "FONT"} or not (mine or base in EXTRA.get(key, ())):
            continue
        ev = ob.evaluated_get(dg)
        ps = [ob.matrix_world @ v.co for v in ev.to_mesh().vertices]  # 曲线的 bound_box 不准，用真实的顶点
        ev.to_mesh_clear()
        if x is None or abs((min(p.x for p in ps) + max(p.x for p in ps)) / 2 - x) < 0.045:
            obs.append(ob)
            points += ps
    return obs, points


def shoot(obs, call, key):
    """拍它背后的样子，拍两遍：prop 是它不进镜头、影子还在，边上和底图接得上；bare 是整个拿走，挨着它的地方才不是黑的。pack_props.py 把两遍合起来。"""
    import bpy
    for name, attr, off in (("prop", "visible_camera", False), ("bare", "hide_render", True)):
        call(f"{name}_{key}")
        was = [getattr(ob, attr) for ob in obs]
        for ob in obs:
            setattr(ob, attr, off)
        bpy.ops.render.render(write_still=False)
        for ob, v in zip(obs, was):
            setattr(ob, attr, v)


def layered():
    """网页里已经单独成一层的东西：书架上那盆吊兰的叶子和藤。底图里没有它，拍别的东西时也要先收起来。"""
    import bpy
    return [ob for ob in bpy.data.objects if ("pothos", 0) in OWNER.get(ob.name, ()) and ob.name.split(".")[0] in ("pothos", "vine")]


def toward(c, eye):
    """从镜头正对着 c（网页坐标）看过去：yaw、pitch（弧度），和前、右、上三个方向（Blender 坐标）。toys.js 按同样的方向取。"""
    from mathutils import Vector
    n = (Vector((c[0], -c[2], c[1])) - Vector(eye)).normalized()
    yaw, pitch = math.atan2(n.x, n.y), math.asin(n.z)
    return yaw, pitch, n, Vector((math.cos(yaw), -math.sin(yaw), 0)), Vector((-math.sin(yaw) * math.sin(pitch), -math.cos(yaw) * math.sin(pitch), math.cos(pitch)))
