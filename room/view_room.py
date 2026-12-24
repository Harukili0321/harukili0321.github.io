"""把房间预览调成能看的图。用法: python room/view_room.py 曝光 名字 [名字...]"""
import sys

from imglib import BUILD, glow, grab, read_exr, to_srgb8, tonemap

exp = float(sys.argv[1])
for name in sys.argv[2:]:
    rgb = grab(read_exr(BUILD / f"room/pv_{name}.exr"), "Combined") * exp
    to_srgb8(tonemap(glow(rgb, rgb.shape[1] / 1600))).save(BUILD / f"room/_{name}.jpg", quality=93)
