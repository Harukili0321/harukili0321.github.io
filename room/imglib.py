"""读 EXR、调色、做光晕的小工具（普通 Python，不进 Blender）。"""
import pathlib

import numpy as np
import OpenEXR
from PIL import Image
from scipy.ndimage import gaussian_filter

HERE = pathlib.Path(__file__).resolve().parent
BUILD = HERE / ".build"


def read_exr(path):
    """返回 {通道组名: HxWxC float32}。"""
    out = {}
    for name, ch in OpenEXR.File(str(path)).channels().items():
        px = np.asarray(ch.pixels, dtype=np.float32)
        out[name] = px
    return out


def image_size(path):
    """只读文件头里的宽高。"""
    a, b = OpenEXR.File(str(path), header_only=True).header()["dataWindow"]
    return int(b[0] - a[0] + 1), int(b[1] - a[1] + 1)


def grab(ch, key):
    """按关键字取一组通道；兼容合并存放和逐通道存放两种写法。"""
    for name, px in ch.items():
        if key in name and px.ndim == 3:
            return px[..., :3] if px.shape[2] >= 3 else px
    parts = {n.rsplit(".", 1)[-1]: p for n, p in ch.items() if key in n and p.ndim == 2}
    if {"R", "G", "B"} <= parts.keys():
        return np.stack([parts["R"], parts["G"], parts["B"]], -1)
    if len(parts) == 1:
        return next(iter(parts.values()))
    raise KeyError(f"{key} not in {list(ch)}")


def blur(rgb, sigma):
    return np.stack([gaussian_filter(rgb[..., i], sigma) for i in range(rgb.shape[2])], -1)


def glow(rgb, scale=1.0, layers=((3, 0.10), (10, 0.07), (34, 0.05))):
    out = rgb.copy()
    for s, k in layers:
        out += blur(np.minimum(rgb, 12), s * scale) * k
    return out


def tonemap(x, exposure=1.0):
    """带高光去饱和的胶片曲线（和网页着色器里的同一条）。"""
    x = np.maximum(x * exposure, 0)
    peak = x.max(-1, keepdims=True)
    k = np.clip((peak - 0.9) / 7.0, 0, 0.75)
    x = x * (1 - k) + peak * k
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


def to_srgb8(x):
    x = np.clip(x, 0, 1)
    y = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)
    return Image.fromarray((y * 255 + 0.5).astype(np.uint8))
