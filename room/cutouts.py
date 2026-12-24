"""把白底的角色图抠成透明底：桌上的亚克力灯牌、全息图都用它。

用法: python room/cutouts.py
输出: room/.build/props/cut_*.png
从图外侧的空白处往里漫水填充，遇到深色描边就停，所以头发和衣服里的白色不会被挖掉。
"""
import pathlib

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter, label

HERE = pathlib.Path(__file__).resolve().parent
IMG, OUT = HERE.parent / "public" / "img", HERE / ".build" / "props"

# 空白处的取样点（比例坐标）。发丝之间被围住的小块空白也各点一下
SEEDS = {
    "cat-selfie": [(0.30, 0.02), (0.02, 0.30), (0.97, 0.20), (0.02, 0.50), (0.99, 0.42), (0.963, 0.594), (0.983, 0.647),
                   (0.976, 0.741), (0.993, 0.861), (0.926, 0.897), (0.963, 0.982)],
    "dragon-selfie": [(0.30, 0.02), (0.02, 0.10), (0.97, 0.20), (0.02, 0.42), (0.99, 0.45), (0.60, 0.05), (0.023, 0.568), (0.137, 0.583),
                      (0.985, 0.693), (0.964, 0.875), (0.993, 0.885)],
    "cat-bread": [(0.05, 0.05), (0.70, 0.02), (0.02, 0.45), (0.97, 0.45), (0.99, 0.60), (0.02, 0.62), (0.076, 0.812), (0.116, 0.758),
                  (0.040, 0.957), (0.863, 0.810), (0.9635, 0.9005), (0.9135, 0.986)],
}


def cut(name):
    im = np.asarray(Image.open(IMG / f"{name}.jpg").convert("RGB"), np.float32)
    h, w = im.shape[:2]
    white = (im.min(-1) > 238) & (im.max(-1) - im.min(-1) < 12)
    lab, _ = label(white)
    out = np.zeros((h, w), bool)
    for x, y in SEEDS[name]:
        px, py = int(x * w), int(y * h)
        near = lab[max(0, py - 5):py + 6, max(0, px - 5):px + 6]
        for k in np.unique(near[near > 0]):
            out |= lab == k
    keep = ~out
    a = gaussian_filter((~binary_dilation(out, iterations=2)).astype(np.float32), 1.1)
    # 边缘被白底冲淡的像素换成描边色，叠在深色背景上不会有白边
    rgb = im.copy()
    edge = binary_dilation(out, iterations=5) & keep
    rgb[edge] = np.minimum(rgb[edge], np.array([58, 36, 72], np.float32) + rgb[edge] * 0.35)
    Image.fromarray(np.dstack([rgb, a * 255]).round().clip(0, 255).astype(np.uint8), "RGBA").save(OUT / f"cut_{name}.png")
    return out, lab, white


if __name__ == "__main__":
    tiles = []
    for name in SEEDS:
        out, lab, white = cut(name)
        im = Image.open(OUT / f"cut_{name}.png")
        bg = Image.new("RGBA", im.size, (20, 120, 90, 255))
        bg.alpha_composite(im)
        tiles.append(bg.convert("RGB").resize((round(im.width * 900 / im.height), 900)))
        # 还剩下的、贴着描边的大块白：可能是漏掉的空隙，列出来人工看
        rest = lab.copy()
        rest[out] = 0
        n = np.bincount(rest.ravel())
        n[0] = 0
        for k in np.argsort(n)[::-1][:9]:
            if n[k] > 500:
                yy, xx = np.nonzero(rest == k)
                print(name, "白块", n[k], f"中心 {xx.mean() / lab.shape[1]:.3f},{yy.mean() / lab.shape[0]:.3f}")
    sheet = Image.new("RGB", (sum(t.width for t in tiles) + 20, 900))
    x = 0
    for t in tiles:
        sheet.paste(t, (x, 0))
        x += t.width + 10
    sheet.save(OUT / "_cutouts.jpg", quality=90)
