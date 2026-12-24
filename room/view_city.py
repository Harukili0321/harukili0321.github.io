"""把城市渲染结果调成能看的预览图。用法: python room/view_city.py [preview|final] [曝光]"""
import sys

from imglib import BUILD, glow, grab, read_exr, to_srgb8, tonemap

which = sys.argv[1] if len(sys.argv) > 1 else "preview"
exp = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
rgb = grab(read_exr(BUILD / f"city/city_{which}.exr"), "Combined") * exp
to_srgb8(tonemap(glow(rgb, rgb.shape[1] / 1600))).save(BUILD / f"city/_{which}.jpg", quality=92)
print("mean", rgb.mean((0, 1)))
