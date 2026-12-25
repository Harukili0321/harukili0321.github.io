"""猫娘的立绘 → 网页要的文件。

用法: python tools/neko.py 立绘.png 名字 [图高，默认 1536] [同一个地方的其他姿势.png ...]
立绘是透明底的 PNG，眼眶里只画眼白。同目录里再放几张和它一样大的透明图，上面只画会变的那一块：
<立绘>-shut.png 闭眼，-happy.png 眯眼笑，-idle.png 小猫嘴，-iris.png 眼珠（要画完整，被眼皮挡住的部分也画），-hole.png 眼眶（不透明的地方才看得见眼珠）。
睡着的姿势不用这些。同一个地方换着用的几个姿势，画布要一样大、身子在同一个位置；把其他几张也写在后面，就会按同一个框裁，换的时候身子不会挪。
趴着的姿势再配一张 <立绘>-front.png（白色是手臂和袖子），网页会把这部分搭在东西上面，其余留在背后。
举在身前要动的手、挨着头发的尾巴，画成单独一层 <立绘>-hands.png（只有手，连着露出袖口的那截小臂）、<立绘>-tail.png（整条尾巴，被挡住的根也画），立绘里它们的位置补上后面的东西；不拆开的话，它们一动，挨着的头发和衣服会被一起扯歪。
输出 public/neko/：<名> 立绘，<名>-face 脸（从上到下就是上面那五格），<名>-front 手臂，<名>-hands 手，<名>-tail 尾巴。每张存 AVIF 和 WebP 两份：AVIF 不到一半大，浏览器不认才用 WebP。
最后打印的 face、hands、tail 是它们盖在哪儿，填进 src/neko-spots.js。要装 pillow numpy scipy
"""
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, name = pathlib.Path(sys.argv[1]), sys.argv[2]
H = int(sys.argv[3]) if len(sys.argv) > 3 else 1536
out = pathlib.Path(__file__).resolve().parent.parent / "public/neko"
out.mkdir(parents=True, exist_ok=True)

a = np.asarray(Image.open(src).convert("RGBA")).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3]
lab, n = nd.label(al > 0.30)
if n > 1:  # 去掉飘在外面的碎点；发丝和挂饰离主体很近，留着
    size = nd.sum(np.ones_like(lab), lab, range(1, n + 1))
    near = nd.binary_dilation(lab == 1 + int(np.argmax(size)), iterations=26)
    al = al * nd.binary_dilation(np.isin(lab, [i + 1 for i, s in enumerate(size) if s > 40 and near[lab == i + 1].any()]), iterations=4)
seen = al > 0.02
for f in [*sys.argv[4:], *(g for k in ("tail", "hands") if (g := src.with_name(f"{src.stem}-{k}.png")).exists())]:
    seen |= np.asarray(Image.open(f).convert("RGBA"))[..., 3] > 5
ys, xs = np.where(seen)
y0, y1, x0, x1 = max(0, ys.min() - 8), min(al.shape[0], ys.max() + 9), max(0, xs.min() - 8), min(al.shape[1], xs.max() + 9)
size = (round((x1 - x0) * H / (y1 - y0)), H)
fit = lambda im: im.crop((x0, y0, x1, y1)).resize(size, Image.LANCZOS)


def put(im, name):
    im.save(out / f"{name}.webp", quality=92, method=6, exact=True)
    im.save(out / f"{name}.avif", quality=64, subsampling="4:4:4", speed=3)



al = np.clip((al - 0.03) / 0.90, 0, 1)                                                # 主体压实，背后的灯不会透过来
i = nd.distance_transform_edt(al <= 0.96, return_distances=False, return_indices=True)
rgb = rgb * al[..., None] + rgb[i[0], i[1]] * (1 - al[..., None])                     # 半透明的边往里借颜色，不带底色
put(fit(Image.fromarray((np.dstack([rgb, al]).clip(0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")), name)

if (f := src.with_name(f"{src.stem}-front.png")).exists():
    put(fit(Image.open(f).convert("L")).convert("RGB"), f"{name}-front")

for k in ("tail", "hands"):
    if not (f := src.with_name(f"{src.stem}-{k}.png")).exists():
        continue
    im, pad = fit(Image.open(f).convert("RGBA")), round(H * 0.006)
    q = lambda b: (b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad)
    say = lambda b: [round(v / H, 4) for v in (b[0], b[1], b[2] - b[0], b[3] - b[1])]
    box = q(im.getchannel("A").getbbox())
    put(im.crop(box), f"{name}-{k}")
    lab, n = nd.label(np.asarray(im)[..., 3] > 40)
    each = sorted(q((c.start, r.start, c.stop, r.stop)) for r, c in nd.find_objects(lab) if (r.stop - r.start) > H * 0.02)
    print(f"{k}:", say(box), *(["每只:", *map(say, each)] if len(each) > 1 else []))

faces = [src.with_name(f"{src.stem}-{k}.png") for k in ("shut", "happy", "idle", "iris", "hole")]
if any(f.exists() for f in faces):
    ims = [fit(Image.open(f).convert("RGBA")) if f.exists() else Image.new("RGBA", size) for f in faces]
    b = [im.getchannel("A").getbbox() for im in ims]
    b = [q for q in b if q]
    pad = round(H * 0.012)   # 四周留一圈透明，缩小时上下两格不会串色
    box = (min(q[0] for q in b) - pad, min(q[1] for q in b) - pad, max(q[2] for q in b) + pad, max(q[3] for q in b) + pad)
    sheet = Image.new("RGBA", (box[2] - box[0], (box[3] - box[1]) * len(ims)))
    for k, im in enumerate(ims):
        sheet.paste(im.crop(box), (0, k * (box[3] - box[1])))
    put(sheet, f"{name}-face")
    print("face:", [round(v / H, 4) for v in (box[0], box[1], box[2] - box[0], box[3] - box[1])])
print(name, size, sum(f.stat().st_size for f in out.glob(f"{name}*.avif")) // 1024, "KB")
