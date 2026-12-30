"""猫娘的立绘打包成网页用的贴图。

用法: python tools/neko.py 立绘.png 名字 [图高，默认 1536] [同一个地方的其他姿势.png ...]
      python tools/neko.py 差分.png 名字 图高 --of 底图.png [底图打包时后面写的那几张 ...]
立绘是透明底的 PNG，眼眶里只画眼白。同一个地方换着用的几个姿势，画布要一样大、身子在同一个位置；把其他几张也写在后面，就会按同一个框裁，换的时候身子不会挪。
只有手不一样的（差分）用第二种写法：除了手臂，别处要和底图逐像素相同。只存换掉的那一块长方形，不用再下一整张。
表情：放一个 <立绘>.face/ 文件夹，每个零件一张小 PNG，名字就是零件名（iris.star.l、lips.smile、brow.r ……，全部名字见 src/neko-face.js），index.json 写每张的左上角在整张画里的哪儿：{"at": {"lips.smile": [x, y]}, "eye": "open", "own": "big", "k": 脸有多大, "tilt": 脸歪几度, "brow.l": [眉毛中点]}。
趴着的姿势再配一张 <立绘>-front.png（白色是手臂和袖子），网页会把这部分搭在东西上面，其余留在背后。
举在身前要动的手、挨着头发的尾巴，画成单独一层 <立绘>-hands.png（只有手，连着露出袖口的那截小臂）、<立绘>-tail.png（整条尾巴，被挡住的根也画），立绘里它们的位置补上后面的东西；不拆开的话，它们一动，挨着的头发和衣服会被一起扯歪。
输出 public/neko/：<名> 立绘，<名>-patch 差分换掉的那块，<名>-face 表情零件，<名>-front 手臂，<名>-hands 手，<名>-tail 尾巴。每张存 AVIF 和 WebP 两份：AVIF 不到一半大，浏览器不认才用 WebP。
零件在小图里的位置、差分盖在哪儿，自动写进 src/neko-art.json；最后打印的 hands、tail 是它们盖在哪儿，填进 src/neko-spots.js。要装 pillow numpy scipy
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

args = sys.argv[1:]
of = args.index("--of") if "--of" in args else None
src, name = pathlib.Path(args[0]), args[1]
H = int(args[2]) if len(args) > 2 and args[2].isdigit() else 1536
rest = [a for a in args[2:] if not a.isdigit() and a != "--of"]
root = pathlib.Path(__file__).resolve().parent.parent
out, book = root / "public/neko", root / "src/neko-art.json"
out.mkdir(parents=True, exist_ok=True)


def alpha(f):
    """整张画的透明度，去掉飘在外面的碎点；发丝和挂饰离主体很近，留着"""
    al = np.asarray(Image.open(f).convert("RGBA")).astype(np.float32)[..., 3] / 255
    lab, n = nd.label(al > 0.30)
    if n > 1:
        size = nd.sum(np.ones_like(lab), lab, range(1, n + 1))
        near = nd.binary_dilation(lab == 1 + int(np.argmax(size)), iterations=26)
        al = al * nd.binary_dilation(np.isin(lab, [i + 1 for i, s in enumerate(size) if s > 40 and near[lab == i + 1].any()]), iterations=4)
    return al


base = pathlib.Path(rest[0]) if of is not None else src      # 按谁的框裁：差分按底图的
seen = alpha(base) > 0.02
for f in [*rest, *(g for k in ("tail", "hands") if (g := base.with_name(f"{base.stem}-{k}.png")).exists())]:
    seen |= np.asarray(Image.open(f).convert("RGBA"))[..., 3] > 5
ys, xs = np.where(seen)
y0, y1, x0, x1 = max(0, ys.min() - 8), min(seen.shape[0], ys.max() + 9), max(0, xs.min() - 8), min(seen.shape[1], xs.max() + 9)
size = (round((x1 - x0) * H / (y1 - y0)), H)
KX, KY = size[0] / (x1 - x0), size[1] / (y1 - y0)
fit = lambda im: im.crop((x0, y0, x1, y1)).resize(size, Image.LANCZOS)
say = lambda b: [round(v / H, 4) for v in (b[0], b[1], b[2] - b[0], b[3] - b[1])]


def put(im, name, q=64):
    im.save(out / f"{name}.webp", quality=92, method=6, exact=True)
    im.save(out / f"{name}.avif", quality=q, subsampling="4:4:4", speed=3)


def solid(f):
    """主体压实，背后的灯不会透过来；半透明的边往里借颜色，不带底色"""
    a = np.asarray(Image.open(f).convert("RGBA")).astype(np.float32) / 255
    rgb, al = a[..., :3], np.clip((alpha(f) - 0.03) / 0.90, 0, 1)
    i = nd.distance_transform_edt(al <= 0.96, return_distances=False, return_indices=True)
    rgb = rgb * al[..., None] + rgb[i[0], i[1]] * (1 - al[..., None])
    return fit(Image.fromarray((np.dstack([rgb, al]).clip(0, 1) * 255 + 0.5).astype(np.uint8), "RGBA"))


art = {}
if of is None:
    put(solid(src), name)
else:
    a, b = [np.asarray(solid(f)).astype(np.int16) for f in (base, src)]
    ys, xs = np.where(nd.binary_opening((np.abs(a - b) * np.maximum(a[..., 3:], b[..., 3:]) // 255).max(-1) > 5, iterations=1))
    box = [max(0, xs.min() - 8), max(0, ys.min() - 8), min(size[0], xs.max() + 9), min(size[1], ys.max() + 9)]
    put(Image.fromarray(b.astype(np.uint8), "RGBA").crop(box), f"{name}-patch")
    art["patch"] = say(box)
    print("patch:", art["patch"], f"占整张的 {100 * (box[2] - box[0]) * (box[3] - box[1]) / size[0] / size[1]:.0f}%")

if (f := src.with_name(f"{src.stem}-front.png")).exists():
    put(fit(Image.open(f).convert("L")).convert("RGB"), f"{name}-front")

for k in ("tail", "hands"):
    if not (f := src.with_name(f"{src.stem}-{k}.png")).exists():
        continue
    im, pad = fit(Image.open(f).convert("RGBA")), round(H * 0.006)
    q = lambda b: (b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad)
    box = q(im.getchannel("A").getbbox())
    put(im.crop(box), f"{name}-{k}")
    lab, n = nd.label(np.asarray(im)[..., 3] > 40)
    each = sorted(q((c.start, r.start, c.stop, r.stop)) for r, c in nd.find_objects(lab) if (r.stop - r.start) > H * 0.02)
    print(f"{k}:", say(box), *(["每只:", *map(say, each)] if len(each) > 1 else []))

if (d := src.with_name(f"{src.stem}.face")).is_dir():      # 表情零件：按和立绘一样的比例缩小，拼成一张
    info = json.loads((d / "index.json").read_text(encoding="utf-8"))
    tiles = {}
    for k, (x, y) in info["at"].items():
        im = Image.open(d / f"{k}.png").convert("RGBA")
        ax, ay, bx, by = (x - x0) * KX, (y - y0) * KY, (x + im.width - x0) * KX, (y + im.height - y0) * KY
        ox, oy, w, h = int(np.floor(ax)), int(np.floor(ay)), int(np.ceil(bx)) - int(np.floor(ax)), int(np.ceil(by)) - int(np.floor(ay))
        pad = 8      # 在四周垫一圈透明的再缩，边上才不会糊进别的东西
        big = Image.new("RGBA", (im.width + pad * 2, im.height + pad * 2))
        big.paste(im, (pad, pad))
        a = np.asarray(big).astype(np.float32)
        i = nd.distance_transform_edt(a[..., 3] < 1, return_distances=False, return_indices=True)
        a[..., :3] = a[i[0], i[1], :3]      # 透明的地方也填上旁边的颜色，缩小时边上不发黑
        big = Image.fromarray(a.astype(np.uint8), "RGBA")
        tiles[k] = (big.resize((w, h), Image.LANCZOS, box=(pad + (ox - ax) / KX, pad + (oy - ay) / KY, pad + (ox + w - ax) / KX, pad + (oy + h - ay) / KY)), ox, oy)
    bx0, by0 = min(t[1] for t in tiles.values()) - 1, min(t[2] for t in tiles.values()) - 1
    bx1, by1 = max(t[1] + t[0].width for t in tiles.values()) + 1, max(t[2] + t[0].height for t in tiles.values()) + 1
    W, x, y, row, at = 1024, 2, 2, 0, {}
    for k in sorted(tiles, key=lambda k: -tiles[k][0].height):      # 高的先放，一行一行排
        w, h = tiles[k][0].size
        if x + w + 2 > W:
            x, y, row = 2, y + row + 2, 0
        at[k] = [x, y, w, h, tiles[k][1] - bx0, tiles[k][2] - by0]
        x, row = x + w + 2, max(row, h)
    sheet = Image.new("RGBA", (W, y + row + 2))
    for k, (sx, sy, *_) in at.items():
        sheet.paste(tiles[k][0], (sx, sy))
    put(sheet, f"{name}-face", 70)
    mid = {k[-1]: [round((v[0] - x0) * KX - bx0, 1), round((v[1] - y0) * KY - by0, 1)] for k, v in info.items() if k.startswith("brow.")}
    art["face"] = {"box": [round(v / H, 5) for v in (bx0, by0, bx1 - bx0, by1 - by0)], "size": [bx1 - bx0, by1 - by0], "sheet": list(sheet.size), "eye": info["eye"], "own": info["own"], "k": round(info["k"] * KX, 4), "tilt": info["tilt"], "brow": mid, "tiles": at}
    print("face:", len(at), "个零件，小图", sheet.size, "脸", art["face"]["size"])

if art:
    all_ = json.loads(book.read_text(encoding="utf-8")) if book.exists() else {}
    all_[name] = art
    text = ",\n".join(f"  {json.dumps(k)}: {json.dumps(all_[k], separators=(',', ':'))}" for k in sorted(all_))
    book.write_text("{\n" + text + "\n}\n", encoding="utf-8", newline="\n")
print(name, size, sum(f.stat().st_size for f in out.glob(f"{name}*.avif") if f.stem == name or f.stem.startswith(name + "-")) // 1024, "KB")
