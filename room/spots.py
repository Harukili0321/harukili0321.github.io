"""不用打开 Blender，从建模脚本里算出网页互动要用的位置。

用法: python room/spots.py        要先跑过 wall_textures.py（用到书脊图集），public/room/hi 里要有底图
要装: pip install numpy scipy pillow mathutils
输出: src/spots.json  房间里能碰的东西：点击范围、小屏幕的位置、灯泡
      src/shelf.json  每本书的位置、尺寸、底色、受到的光
      src/vine.json   吊兰的叶子和藤：网页里单独一层，会晃

做法：拿一个什么都不做的假 bpy 顶上，把建模脚本照常跑一遍，记下每个零件的顶点和矩阵。
改了模型或者重新渲染以后，再跑一次就对得上了。
"""
import base64
import functools
import json
import math
import pathlib
import sys
import types
from unittest.mock import MagicMock

import mathutils
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

HERE = pathlib.Path(__file__).resolve().parent
ROOT, BUILD = HERE.parent, HERE / ".build"
sys.path.insert(0, str(HERE))
sys.stdout.reconfigure(encoding="utf-8")

# ------------------------------------------------------------------ 假的 bpy
LOG, STACK, COUNT = [], [], {}


class Objects(list):
    link = list.append


class Part:
    """记下一个零件：名字、顶点、矩阵，是在哪个函数里造的。"""

    def __init__(self, name, v, f=None, col=None):
        self.name, self.v, self.f, self.col, self.props = name, [tuple(p) for p in v], f, col, {}
        self.matrix_world, self.data, self.modifiers, self.where = Matrix(), MagicMock(), MagicMock(), tuple(STACK)
        LOG.append(self)
        if col is not None:
            col.objects.append(self)

    def __setitem__(self, k, v):
        self.props[k] = v

    def get(self, k, d=None):
        return self.props.get(k, d)

    location = property(lambda s: None, lambda s, p: setattr(s, "matrix_world", Matrix.Translation(p)))


class Mat:
    def __init__(self, name):
        self.m, self.t, self.bsdf = name, MagicMock(), MagicMock()

    def pbr(self, *a, **k):
        return self

    bump = pbr

    def __getattr__(self, k):
        return lambda *a, **kw: MagicMock()


def rot(rx=0, ry=0, rz=0):
    return Matrix.Rotation(math.radians(rz), 4, "Z") @ Matrix.Rotation(math.radians(ry), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X")


def load(path, **k):
    im = MagicMock()
    im.size = Image.open(path).size if pathlib.Path(path).exists() else (1000, 1000)
    return im


bpy = MagicMock()
bpy.data.images.load = load
bpy.data.collections.new = lambda name: types.SimpleNamespace(name=name, objects=Objects())
bk = types.ModuleType("blendkit")
bk.BUILD, bk.Mat, bk.rot, bk.srgb = BUILD, Mat, rot, lambda h: (0.5, 0.5, 0.5)
bk.emitter = lambda name, *a, **k: name
bk.mesh_from = lambda name, v, f, mats=(), col=None, smooth=None, face_mats=None: Part(name, v, f, col)
mathutils.noise = types.SimpleNamespace(noise=lambda *a: 0.0)
sys.modules.update(bpy=bpy, blendkit=bk)

import kit as K  # noqa: E402


def tube(name, pts, r, mat, col=None, *a, **k):
    return K._put(Part(name, pts, None, col or K.BG))


def label3d(name, s, size, at, mat, depth=0, m=None, col=None, font=""):
    w = size * len(s) * 0.6
    return K._put(Part(name, [(-w / 2, 0, -size / 2), (w / 2, 0, size / 2)], None, col or K.BG), Matrix.Translation(at) @ (m or Matrix()))


K.tube, K.label3d = tube, label3d
K.start(True)
import back  # noqa: E402
import front  # noqa: E402
import left  # noqa: E402
import right  # noqa: E402
import shell  # noqa: E402


def scoped(mod, *names):
    """记住零件是哪个函数第几次造的，比如 ("storage", 3)。"""
    for n in names:
        def wrap(*a, _n=n, _f=getattr(mod, n), **k):
            STACK.append((_n, COUNT.setdefault(_n, 0)))
            COUNT[_n] += 1
            try:
                return _f(*a, **k)
            finally:
                STACK.pop()
        setattr(mod, n, functools.wraps(getattr(mod, n))(wrap))


scoped(left, "paw", "faceted_star", "globe", "rubik", "camera", "handheld", "acrylic_block", "storage", "succulent", "speaker", "pothos", "homelab", "floating", "clock_bay")
scoped(back, "nook", "star_cushion", "cat_plush", "fairy_lights", "moon", "aircon", "door", "umbrella", "slippers", "snake_plant", "vacuum", "load_soft", "drawers")
scoped(right, "hexes", "headphones", "gift", "plant", "figure")
scoped(front, "acrylic", "lamp", "ramen", "pieces", "bonsai", "keyboard", "mouse", "pc", "guide", "deskmat")
scoped(shell, "rug", "ceiling")


def soft(name, mat, m=None, scale=(1, 1, 1), thick=0.0, sub=1):  # 布料是模拟出来的，这里只要大概的范围
    d = {"pillow": (0.31, 0.21, 0.07), "cushion": (0.21, 0.21, 0.08)}.get(name)
    v = [(x * d[0] * scale[0], y * d[1] * scale[1], z * d[2] * scale[2]) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)] if d else [(-0.42, -0.10, 0.36), (0.40, 0.60, 0.74)]
    return K._put(Part("soft_" + name, v, None, K.BG), m)


back.load_soft = soft
scoped(back, "load_soft")
BOOKS, one = [], left.Books.one


def log_one(self, m, t, d, h, cell, hard=False):
    BOOKS.append(dict(m=K.BASE @ m, t=t, d=d, h=h, cell=cell, hard=hard, where=STACK[0][0] if STACK else ""))
    return one(self, m, t, d, h, cell, hard)


left.Books.one = log_one
for part in (shell, front, right, back, left):
    part.build()

# ------------------------------------------------------------------ 位置表。网页坐标：y 朝上，-z 朝里
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
web = lambda p: np.array(C @ Vector((*p, 1)))[:3]  # noqa: E731
nums = lambda a, n=4: [round(float(v), n) + 0.0 for v in a]  # noqa: E731
web_m = lambda m: nums(np.array(C @ m @ C.inverted()).T.reshape(-1), 5)  # noqa: E731  列优先，直接给 Matrix4.fromArray


def parts(where, only=None):
    n, i = where if isinstance(where, tuple) else (where, None)
    r = [p for p in LOG if any(a == n and (i is None or i == b) for a, b in p.where) and (only is None or p.name in only)]
    assert r, where
    return r


def box(ps, pad=0.0):
    """包围盒：中心，和三个方向的半长。"""
    v = np.array([web(p.matrix_world @ Vector(q)) for p in ps for q in p.v])
    lo, hi = v.min(0) - pad, v.max(0) + pad
    return nums([*(lo + hi) / 2, *(hi - lo) / 2])


def screen(where, name):
    p = parts(where, (name,))[0]
    v = np.array(p.v)
    return dict(m=web_m(p.matrix_world), w=round(float(np.ptp(v[:, 0])), 4), h=round(float(np.ptp(v[:, 2])), 4))


LOGS = {p.name: p for p in LOG}
boxes = {
    # 左墙
    "paw": box(parts(("paw", 0))), "star": box(parts(("faceted_star", 0))), "globe": box(parts("globe")), "cube": box(parts("rubik")), "camera": box(parts("camera")), "pad": box(parts("handheld")), "block": box(parts("acrylic_block")),
    "clock": box(parts("clock_bay", ("clock_body",))), "speaker1": box(parts(("speaker", 0))), "speaker2": box(parts(("speaker", 1))), "paw2": box(parts(("paw", 1))), "rack": box(parts("homelab", ("unit",))), "switch": box(parts("floating", ("switch",))),
    "succulent0": box(parts(("succulent", 0))), "succulent1": box(parts(("succulent", 1))), "succulent2": box(parts(("succulent", 2))), "vine0": box(parts(("pothos", 0))), "vine1": box(parts(("pothos", 1))),
    **{f"bin{i}": box(parts(("storage", i))) for i in range(COUNT["storage"])},
    # 背后
    "plush": box(parts("cat_plush", ("plush_body", "plush_ear"))), "cushion": box(parts(("load_soft", 3))), "pillow0": box(parts(("load_soft", 1))), "pillow1": box(parts(("load_soft", 2))), "duvet": box(parts(("load_soft", 0))), "starcushion": box(parts("star_cushion")),
    "moon": box(parts("moon", ("moon",))), "tablet": box(parts("nook", ("tablet",))), "mug": box(parts("nook", ("mug", "mug_ear"))), "nook": box(parts("nook", ("capsule_frame",))), "fairy": box(parts("fairy_lights", ("fairy_wire",)), 0.02),
    "aircon": box(parts("aircon")), "door": box(parts("door", ("door",))), "lock": box(parts("door", ("lock",))), "exit": box(parts("door", ("exit_box",))), "umbrella": box(parts("umbrella")), "stand": box(parts("door", ("stand",))), "doormat": box(parts("door", ("doormat",))),
    "slippers": box(parts("slippers")), "planter": box(parts("snake_plant")), "vacuum": box(parts("vacuum")),
    # 右墙
    "figure": box(parts("figure")), "headphones": box(parts("headphones")), "gift": box(parts("gift")), "plant": box(parts("plant")), "sign": box([LOGS["sign"]], 0.02), "hexes": box(parts("hexes")),
    # 桌上，和头顶、脚下
    "cat": box(parts(("acrylic", 1))), "dragon": box(parts(("acrylic", 2))), "lamp": box(parts("lamp", ("lamp_head", "lamp_tube"))), "lampbase": box(parts("lamp", ("lamp_base", "lamp_a", "lamp_post"))), "ramen": box(parts("ramen", ("ramen",))), "bonsai": box(parts("bonsai")),
    "keyboard": box(parts("keyboard", ("kb", "keys_shell", "keys_lilac", "keys_violet"))), "mouse": box(parts("mouse")), "loop": box(parts("ceiling", ("loop_lamp",))), "rug": box(parts("rug")),
    **{f"piece{i}": box([p]) for i, p in enumerate(parts("pieces"))}, **{f"photo{i}": box([p]) for i, p in enumerate(parts("fairy_lights", ("photo_im",)))},
}
g, cube, kb = parts("globe", ("globe",))[0], parts("rubik", ("cube",))[0], parts("keyboard", ("kb",))[0]
spots = dict(
    boxes=boxes,
    screens={"pad": screen("handheld", "pad_lcd"), "tablet": screen("nook", "tablet_lcd"), "rack": screen("homelab", "rk_screen"), "lock": screen("door", "lock_lcd"), "doormat": screen("door", "doormat_top"), "aircon": dict(m=web_m(parts("aircon", ("ac_temp",))[0].matrix_world), w=0.050, h=0.040)},
    globe=dict(m=web_m(g.matrix_world), r=round(max(p[0] for p in g.v), 4)), cube=dict(m=web_m(cube.matrix_world), s=0.057), keyboard=web_m(kb.matrix_world),
    eyes=[box([p])[:3] for p in parts("cat_plush", ("plush_eye",))],
    bulbs=[nums(web(p.matrix_world @ Vector((0, 0, -0.006)))) for p in parts("fairy_lights", ("fairy_bulb",))],
)
(ROOT / "src/spots.json").write_text(json.dumps(spots, separators=(",", ":")), encoding="utf-8")
print("能碰的东西", len(boxes))


# ------------------------------------------------------------------ 书架
room = json.loads((ROOT / "src/room.json").read_text(encoding="utf-8"))
eye, FACES = np.array(room["eye"]), room["faces"]
cells, atlas = json.loads((BUILD / "props/spines.json").read_text()), Image.open(BUILD / "props/spines.png").convert("RGB")
AW, AH = atlas.size
x8 = np.asarray(atlas).astype(np.float32) / 255
albedo = np.where(x8 <= 0.04045, x8 / 12.92, ((x8 + 0.055) / 1.055) ** 2.4)
sets = {tuple(c): k for k, row in enumerate(cells["series"]) for c in row}
LEVELS = {"左列": left.ROWS[1], "中列": left.ROWS[2], "右列": left.ROWS[3]}


def zone(b):
    x, y, z = b["p"]
    if b["where"] in ("nook", "homelab"):
        return {"nook": "床头", "homelab": "机柜上"}[b["where"]]
    if b["where"] == "floating":
        return "窗边上层" if y > 1.5 else "窗边下层"
    a = -left.XS[1] + eye[2], -left.XS[2] + eye[2], -left.XS[3] + eye[2]   # 局部 x 换成网页 z
    c = "左列" if z > a[1] else "中列" if z > a[2] else "右列"
    return c + "一二三四五六"[max(i for i, v in enumerate(LEVELS[c][:-1]) if y > v - 0.02)] + "层"


for b in BOOKS:
    m = np.array(C @ b["m"])
    b.update(x=m[:3, 0], i=m[:3, 1], u=m[:3, 2], p=m[:3, 3])
    b["zone"] = zone(b)
    u, v, du, dv = b["cell"]
    b["at"] = round(u * AW), round((1 - v - dv) * AH), round(du * AW), round(dv * AH)
    b["bg"] = "#%02x%02x%02x" % atlas.getpixel((b["at"][0] + 3, b["at"][1] + 3))


def project(face, p):
    f = FACES[face]
    d = np.asarray(p) - eye
    z, r = d @ np.array(f["f"], float), f["rect"]
    return np.stack([(d @ np.array(f["r"], float) / z - r[0]) / (r[1] - r[0]), 1 - (d @ np.array(f["u"], float) / z - r[2]) / (r[3] - r[2])], -1), z


def grow():
    """吊兰用精细版重新长一遍。返回三角形、每个三角形属于第几根藤（0 是盆里的叶子）、盆沿有多高。"""
    K.LOW = False
    n, z, vines = len(LOG), left.ROWS[3][5], [(-90, 0.055, 0.62), (-62, 0.060, 0.44), (-118, 0.058, 0.80), (-100, 0.050, 0.34), (-75, 0.048, 0.52)]
    with K.wall("left"):
        left.pothos(left.XS[4] - left.T / 2 - 0.156, -0.190, z, vines)
    K.LOW = True
    tris, ids, k, top = [], [], 0, 0
    owner = [0] * 30 + [i + 1 for i, (_, _, drop) in enumerate(vines) for _ in range(int(drop / 0.030))]  # 和 left.py 里 pothos() 长叶子的顺序一样
    for p in LOG[n:]:
        m = np.array(C @ p.matrix_world)
        v = np.array(p.v) @ m[:3, :3].T + m[:3, 3]
        if p.name == "pothos":
            assert len(p.f) == len(owner) * len(left.LEAF_F), "叶子的片数对不上，pothos() 改过了"
            for j, f in enumerate(p.f):
                for i in range(1, len(f) - 1):
                    tris.append(v[[f[0], f[i], f[i + 1]]])
                    ids.append(owner[j // len(left.LEAF_F)])
        elif p.name == "vine":
            k, top, v = k + 1, float(v[0][1]), spline(v)
            for a, b in zip(v, v[1:]):
                s = np.cross(b - a, (a + b) / 2 - eye)
                s = s / np.linalg.norm(s) * 0.0017
                tris += [np.array([a - s, a + s, b + s]), np.array([a - s, b + s, b - s])]
                ids += [k, k]
    return np.array(tris), np.array(ids), top


def spline(P, n=24, k=3):
    """和 Blender 的 NURBS 曲线一样：四阶，两头钳住。"""
    m, out = len(P), []
    kn = np.concatenate([[0] * k, np.arange(m - k + 1), [m - k] * k]).astype(float)
    for t in np.linspace(0, m - k - 1e-9, n):
        N = [1.0 if kn[i] <= t < kn[i + 1] else 0.0 for i in range(len(kn) - 1)]
        for d in range(1, k + 1):
            N = [((t - kn[i]) / (kn[i + d] - kn[i]) * N[i] if kn[i + d] > kn[i] else 0) + ((kn[i + d + 1] - t) / (kn[i + d + 1] - kn[i + 1]) * N[i + 1] if kn[i + d + 1] > kn[i + 1] else 0) for i in range(len(N) - 1)]
        out.append(np.array(N) @ P)
    return np.array(out)


b64 = lambda a: base64.b64encode(a.tobytes()).decode()  # noqa: E731
tris, ids, top = grow()
P = tris.reshape(-1, 3)
lo, hi = P.min(0), P.max(0)
uq, inv = np.unique(np.concatenate([np.round((P - lo) / (hi - lo) * 65535), np.repeat(ids, 3)[:, None]], 1).astype(np.uint16), axis=0, return_inverse=True)
(ROOT / "src/vine.json").write_text(json.dumps(dict(lo=nums(lo, 5), hi=nums(hi, 5), top=round(top, 4), v=b64(uq[:, :3]), id=b64(uq[:, 3].astype(np.uint8)), f=b64(inv.reshape(-1).astype(np.uint16))), separators=(",", ":")), encoding="utf-8")
print("吊兰三角形", len(tris), "顶点", len(uq))
plates, LUM = {}, np.array([0.2126, 0.7152, 0.0722])


def plate(face):
    if face not in plates:
        def hdr(k):
            x = (np.asarray(Image.open(ROOT / f"public/room/hi/{face}-{k}.webp").convert("RGB")).astype(np.float32) / 255) ** room["gamma"]
            return room["knee"] * x / (1.0005 - x)
        raw = lambda k, s=None: np.asarray((lambda i: i.resize(s, Image.BILINEAR) if s else i)(Image.open(ROOT / f"public/room/hi/{face}-{k}.webp").convert("RGB"))).astype(np.float32) / 255  # noqa: E731
        day = {}
        for k in ("day", "sun"):  # 白天的两层：亮度一张，颜色合用一张（pack_day.py）
            y = raw(k)
            x = np.clip(3 * y * raw("hue", (y.shape[1], y.shape[0])), 0, 1) ** room["gamma"]
            day[k] = (room["knee"] * x / (1.0005 - x)) @ LUM.astype(np.float32)[:, None]
        plates[face] = {**{k: hdr(k) for k in ("base", "tv", "lamp", "gal")}, **day}
    return plates[face]


def sample(im, q):
    h, w = im.shape[:2]
    return np.stack([map_coordinates(im[..., k], [q[:, 1] * h - 0.5, q[:, 0] * w - 0.5], order=1, mode="nearest") for k in range(im.shape[2])], -1)


def visible(b, P):
    """从镜头看过去，这些点有没有被旁边的书挡住。"""
    ok, d = np.ones(len(P), bool), P - eye
    for o in BOOKS:
        if o is b or np.linalg.norm(o["p"] - b["p"]) > 0.5:
            continue
        M = np.stack([o["x"], o["i"], o["u"]])
        e, r = M @ (eye - o["p"]), d @ M.T
        with np.errstate(divide="ignore", invalid="ignore"):
            a, c = (np.array([-o["t"] / 2, 0, 0]) - e) / r, (np.array([o["t"] / 2, o["d"], o["h"]]) - e) / r
        n, f = np.minimum(a, c).max(1), np.maximum(a, c).min(1)
        ok &= ~((n < f) & (n > 0) & (n < 0.9985))
    return ok


# 底图 = 原来书脊的颜色 × 光 + 一点反光。颜色是已知的，反过来就能求出光：每本书 4 档高度、8 路光，再加白天的 2 路
KN, CH = 4, 10
rows = []
for b in BOOKS:
    d = b["p"] + b["u"] * b["h"] / 2 - eye
    face = max((k for k in FACES if k != "fg"), key=lambda k: d @ np.array(FACES[k]["f"], float))
    pl = plate(face)
    n = max(7, int(b["t"] * 700))
    s, v = (a.ravel() for a in np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(40) + 0.5) / 40))
    P = b["p"] + np.outer((s - 0.5) * b["t"], b["x"]) + np.outer(v * b["h"], b["u"])
    q, z = project(face, P)
    ok = (q > 0.001).all(1) & (q < 0.999).all(1) & (z > 0.1) & (s > 0.14) & (s < 0.86) & (v > 0.015) & (v < 0.985)
    ok &= visible(b, P)
    x0, y0, w, h = b["at"]
    px = np.linalg.norm(d) / (1500 if face == "front" else 1100)   # 底图一个像素在书上有多大
    im = np.stack([gaussian_filter(albedo[y0:y0 + h, x0:x0 + w, k], [px / b["h"] * h / 2, px / b["t"] * w / 2], mode="nearest") for k in range(3)], -1)
    A = np.stack([map_coordinates(im[..., k], [(1 - v) * h - 0.5, s * w - 0.5], order=1, mode="nearest") for k in range(3)], -1)
    B, T, L, G, D, U = (sample(pl[k], q) for k in ("base", "tv", "lamp", "gal", "day", "sun"))
    rows.append((ok, v, [(A[:, 0], B[:, 0]), (A[:, 1], B[:, 1]), (A[:, 2], B[:, 2]), (A @ LUM, T @ LUM), (A[:, 0], L[:, 0]), (A[:, 1:].mean(1), L[:, 1]), (A @ LUM, L[:, 2]), (A @ LUM, G[:, 0]), (A @ LUM, D[:, 0]), (A @ LUM, U[:, 0])]))


def fit(prior=None):
    E, S, info = np.zeros((len(BOOKS), CH, KN)), np.zeros((len(BOOKS), CH)), np.zeros((len(BOOKS), CH))
    for n, (ok, v, chans) in enumerate(rows):
        if ok.sum() < 12:
            if prior:
                E[n], S[n] = prior[0][n], prior[1][n]
            continue
        t = np.clip(v[ok] * (KN - 1), 0, KN - 1 - 1e-6)
        k = t.astype(int)
        H = np.zeros((len(t), KN))
        H[np.arange(len(t)), k] = 1 - (t - k)
        H[np.arange(len(t)), k + 1] += t - k
        for c, (a, y) in enumerate(chans):
            a, y = a[ok], y[ok]
            X, w = np.concatenate([H * a[:, None], np.ones((len(a), 1))], 1), np.ones(len(a))
            info[n, c] = (a * a).sum()
            lam, e0, s0 = (0.006 * len(a), prior[0][n, c], prior[1][n, c]) if prior else (0.002 * len(a), np.full(KN, (a @ y) / max(a @ a, 1e-9)), 0)
            D = np.diag([lam] * KN + [0.3 * len(a)])
            for _ in range(6):  # 字的边缘对不齐的点，权重一轮轮压低
                W = X * w[:, None]
                x = np.maximum(np.linalg.solve(W.T @ X + D, W.T @ y + D @ np.append(e0, s0)), 0)
                r = np.abs(X @ x - y)
                w = 1 / (1 + (r / (np.median(r) * 2.5 + 1e-5)) ** 2)
            E[n, c], S[n, c] = x[:KN], x[KN]
    return E, S, info


E, S, info = fit()
E0, S0 = E.copy(), S.copy()
for n, b in enumerate(BOOKS):  # 深色的书自己定不准，拿左右邻居当参考再算一遍
    w = np.array([math.exp(-((o["p"] - b["p"]) ** 2).sum() / 0.07 ** 2) if o["zone"] == b["zone"] and o is not b else 0 for o in BOOKS])[:, None] * info + 1e-12
    E0[n], S0[n] = (E * w[..., None]).sum(0) / w.sum(0)[:, None], (S * w).sum(0) / w.sum(0)
E, S, info = fit((E0, S0))
each = lambda a, b: E[:, a:b].transpose(0, 2, 1).reshape(len(BOOKS), -1)  # noqa: E731
light = np.maximum(np.concatenate([each(0, 8), S[:, :3], each(8, CH)], 1), 0)


zones, colors, out = list(dict.fromkeys(b["zone"] for b in BOOKS)), sorted({b["bg"] for b in BOOKS}), []
for b in BOOKS:
    q = Matrix((b["x"], b["u"], -b["i"])).transposed().to_quaternion()
    out.append([zones.index(b["zone"]), *nums(b["p"]), *nums((q.x, q.y, q.z, q.w)), *nums((b[k] * 1000 for k in "tdh"), 1), colors.index(b["bg"]), sets.get(tuple(b["cell"]), -1), int(b["hard"])])
(ROOT / "src/shelf.json").write_text(json.dumps(dict(
    zones=zones, colors=colors, books=out, light=b64(np.clip((light / (light + 2)) ** (1 / 2.2) * 255 + 0.5, 0, 255).astype(np.uint8)),
), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("书", len(BOOKS))
