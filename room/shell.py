"""屋子的壳：地面、地毯、天花板，还有挡光的外墙。四面墙的里子各自在 front / right / back / left 里。"""
import math

import kit as K
from kit import EYE, M, TOP, X0, X1, Y0, Y1, PROPS, Mat, Vector, area, bbox, cyl, droop, glow, group, mesh_from, ring, rod, rot, slab, tube


def build():
    # 外壳比内壁大一圈，窗以外不漏光；后墙往后让出一米多，床龛嵌在里面
    w, d, cx, cy = X1 - X0 + 0.6, Y1 - Y0 + 1.9, (X0 + X1) / 2, (Y0 - 1.5 + Y1 + 0.24) / 2
    bbox("outer_floor", (w, d, 0.06), (cx, cy, -0.075), M["wall"], 0)
    bbox("outer_top", (w, d, 0.06), (cx, cy, TOP + 0.02), M["wall"], 0)
    bbox("outer_l", (0.06, d, TOP + 0.1), (X0 - 0.10, cy, -0.05), M["wall"], 0)
    bbox("outer_r", (0.06, d, TOP + 0.1), (X1 + 0.10, cy, -0.05), M["wall"], 0)
    bbox("outer_b", (w, 0.06, TOP + 0.1), (cx, Y0 - 1.42, -0.05), M["wall"], 0)

    nx, ny = 4, 6
    tw, td = (X1 - X0 + 0.1) / nx, (Y1 - Y0 + 0.1) / ny
    for i in range(nx):
        for j in range(ny):
            bbox("tile", (tw - 0.004, td - 0.004, 0.02), (X0 - 0.05 + tw * (i + 0.5), Y0 - 0.05 + td * (j + 0.5), -0.02), M["floor"], 0.0015, 1)
    rug()
    ceiling()


def rug():
    """圆地毯：四角星和爪印，图案在 prop_textures.py 里画。"""
    m = Mat("rug")
    uv = m.node("ShaderNodeTexCoord").outputs["Generated"]
    m.pbr(base=m.image(PROPS / "rug.png", uv=uv).outputs[0], rough=0.95, spec=0.15, sheen=0.5)
    m.bump(m.noise(300, 3), 0.9, 0.006)
    ob = cyl("rug", 0.98, 0.016, (0.10, -2.08, 0.0), m, n=128, bevel=0.006, seg=3)
    ob.matrix_world = ob.matrix_world @ rot(rz=180)  # 地毯在镜头身后，转过身来看才是正的


def ceiling():
    nx, ny = 3, 5
    tw, td = (X1 - X0) / nx, (Y1 - Y0) / ny
    for i in range(nx):
        for j in range(ny):
            bbox("ceil", (tw - 0.012, td - 0.012, 0.02), (X0 + tw * (i + 0.5), Y0 + td * (j + 0.5), TOP), M["wall"], 0.003, 2)
    # 吊着的一圈灯带
    cx, cy, w, d, z = 0.10, -1.95, 1.50, 2.30, TOP - 0.16
    pts = []
    r, n = 0.26, 5 if K.LOW else 16
    for sx, sy, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cy + sy * (d / 2 - r) + r * math.sin(a), z))
    pts.append(pts[0])
    tube("loop_body", [(x, y, z + 0.022) for x, y, _ in pts], 0.020, M["graphite"], smooth=False)
    group(tube("loop_lamp", pts, 0.0125, glow("loop_lamp", "#9a86ff", 5.0), smooth=False), "city")
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod("loop_wire", (cx + sx * (w / 2 - 0.02), cy + sy * 0.62, z + 0.03), (cx + sx * (w / 2 - 0.02), cy + sy * 0.62, TOP), 0.0016, M["steel"], n=8)
    # 风管和线槽
    x = X0 + 0.20
    cyl("duct", 0.105, Y1 - Y0 - 0.1, (x, Y0 + 0.05, TOP - 0.13), M["steel"], (0, 1, 0), n=48, bevel=0)
    for i in range(13):
        cyl("duct_rib", 0.112, 0.014, (x, Y0 + 0.2 + i * 0.40, TOP - 0.13), M["gun"], (0, 1, 0), n=48, bevel=0.003)
    bbox("tray", (0.16, Y1 - Y0 - 0.1, 0.012), (X1 - 0.24, (Y0 + Y1) / 2, TOP - 0.10), M["gun"], 0.002)
    for sx in (-1, 1):
        bbox("tray_side", (0.006, Y1 - Y0 - 0.1, 0.045), (X1 - 0.24 + sx * 0.08, (Y0 + Y1) / 2, TOP - 0.10), M["gun"], 0.002)
    for i, (mat, rad) in enumerate((("rubber", 0.011), ("rubber", 0.008), ("violet", 0.005), ("rubber", 0.012), ("teal", 0.005))):
        tube("tray_wire", droop((X1 - 0.30 + i * 0.03, Y0 + 0.1, TOP - 0.075), (X1 - 0.30 + i * 0.03, Y1 - 0.1, TOP - 0.075), 0.0, 9, 0.010, 40 + i), rad, M[mat])


def lights():
    """屋子后半截的环境光：偏紫，和窗那头的青、红分开。"""
    area("loop_light", (0.10, -1.95, TOP - 0.20), (0.10, -1.95, 0), 1.3, "#8a74ff", 9.0, "city", 170)
