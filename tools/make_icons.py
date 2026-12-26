# -*- coding: utf-8 -*-
"""Генератор иконок Blur Shield (PNG разных размеров + SVG)."""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, "icons")
os.makedirs(ICONS, exist_ok=True)

S = 8                      # суперсэмплинг: рисуем в 1024x1024
W = 128 * S


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def cubic(p0, p1, p2, p3, n=28):
    pts = []
    for i in range(n):
        t = i / n
        mt = 1 - t
        x = mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0]
        y = mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((x, y))
    return pts


def shield_points(scale=1.0, cx=64.0, cy=64.0):
    def tr(p):
        return ((p[0] - cx) * scale + cx, (p[1] - cy) * scale + cy)

    segs = [
        ((64, 17), (75, 17), (89, 22), (99, 28)),
        ((99, 28), (101, 42), (101, 54), (99, 67)),
        ((99, 67), (96, 87), (82, 103), (64, 114)),
        ((64, 114), (46, 103), (32, 87), (29, 67)),
        ((29, 67), (27, 54), (27, 42), (29, 28)),
        ((29, 28), (39, 22), (53, 17), (64, 17)),
    ]
    pts = []
    for p0, p1, p2, p3 in segs:
        pts.extend(tr(p) for p in cubic(p0, p1, p2, p3))
    return pts


def sc(points):
    return [(x * S, y * S) for x, y in points]


# ---------------- фон ----------------
yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
tx = xx / (W - 1)
ty = yy / (W - 1)

bg_a = np.array(rgb("#15243d"), dtype=np.float32)
bg_b = np.array(rgb("#060a12"), dtype=np.float32)
t = np.clip(0.38 * tx + 0.62 * ty, 0, 1)[..., None]
bg = bg_a * (1 - t) + bg_b * t

# мягкое свечение в правом верхнем углу
gx, gy = 0.82, 0.10
d = np.sqrt(((tx - gx) * 1.15) ** 2 + ((ty - gy) * 0.95) ** 2)
glow = np.clip(1 - d / 0.72, 0, 1) ** 2.2 * 0.34
teal = np.array(rgb("#3ff0cf"), dtype=np.float32)
bg = bg * (1 - glow[..., None]) + teal * glow[..., None]

# лёгкое фиолетовое свечение снизу слева
d2 = np.sqrt(((tx - 0.05) * 1.1) ** 2 + ((ty - 0.95) * 0.9) ** 2)
glow2 = np.clip(1 - d2 / 0.7, 0, 1) ** 2.4 * 0.20
purple = np.array(rgb("#8b7cff"), dtype=np.float32)
bg = bg * (1 - glow2[..., None]) + purple * glow2[..., None]

bg_img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

# маска скруглённого квадрата
round_mask = Image.new("L", (W, W), 0)
ImageDraw.Draw(round_mask).rounded_rectangle([0, 0, W - 1, W - 1], radius=28 * S, fill=255)

icon = Image.new("RGBA", (W, W), (0, 0, 0, 0))
icon.paste(bg_img, (0, 0), round_mask)

# ---------------- щит ----------------
outer = Image.new("L", (W, W), 0)
ImageDraw.Draw(outer).polygon(sc(shield_points(1.0)), fill=255)
inner_pts = shield_points(0.78, 64, 63)
inner = Image.new("L", (W, W), 0)
ImageDraw.Draw(inner).polygon(sc(inner_pts), fill=255)

ring_mask = Image.fromarray(np.clip(np.array(outer, dtype=np.int16) - np.array(inner, dtype=np.int16), 0, 255).astype(np.uint8), "L")

# градиент обводки: бирюза -> фиолет
acc_a = np.array(rgb("#43f5d2"), dtype=np.float32)
acc_b = np.array(rgb("#8b7cff"), dtype=np.float32)
ta = np.clip(0.55 * tx + 0.45 * ty, 0, 1)[..., None]
acc = acc_a * (1 - ta) + acc_b * ta
acc_img = Image.fromarray(np.clip(acc, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

# лёгкое свечение обводки
glow_mask = ring_mask.filter(ImageFilter.GaussianBlur(7 * S))
glow_layer = Image.new("RGBA", (W, W), (63, 240, 207, 0))
glow_layer.putalpha(glow_mask.point(lambda v: int(v * 0.35)))
icon = Image.alpha_composite(icon, glow_layer)

ring_layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
ring_layer.paste(acc_img, (0, 0), ring_mask)
icon = Image.alpha_composite(icon, ring_layer)

# внутренняя заливка щита
inner_fill = Image.new("RGBA", (W, W), (12, 21, 36, 242))
inner_layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
inner_layer.paste(inner_fill, (0, 0), inner)
icon = Image.alpha_composite(icon, inner_layer)

# блик внутри щита
inner_mask_soft = inner.filter(ImageFilter.GaussianBlur(0))
highlight = Image.new("RGBA", (W, W), (0, 0, 0, 0))
hd = ImageDraw.Draw(highlight)
hd.ellipse([18 * S, 6 * S, 112 * S, 74 * S], fill=(255, 255, 255, 14))
hl_mask = Image.fromarray(np.clip(np.array(inner, dtype=np.int16) - 0, 0, 255).astype(np.uint8), "L")
hl_layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
hl_layer.paste(highlight, (0, 0), hl_mask)
icon = Image.alpha_composite(icon, hl_layer)

# ---------------- «текст» внутри щита ----------------
d = ImageDraw.Draw(icon)


def rrect(x0, y0, x1, y1, r, fill):
    d.rounded_rectangle([int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S)], radius=int(r * S), fill=fill)


# верхняя строка — чёткая
rrect(43, 46, 85, 50.6, 2.3, (223, 234, 249, 235))
# нижняя строка — чёткая, короче
rrect(47, 71.5, 81, 76.1, 2.3, (150, 168, 196, 225))

# средняя строка — размытая (собственно blur)
blur_layer = Image.new("RGBA", (W, W), (0, 0, 0, 0))
bd = ImageDraw.Draw(blur_layer)
bd.rounded_rectangle([int(38 * S), int(56.4 * S), int(90 * S), int(64.4 * S)], radius=int(4 * S), fill=(63, 240, 207, 245))
bd.rounded_rectangle([int(70 * S), int(56.4 * S), int(90 * S), int(64.4 * S)], radius=int(4 * S), fill=(139, 124, 255, 230))
blur_layer = blur_layer.filter(ImageFilter.GaussianBlur(2.0 * S))
blur_clip = Image.new("RGBA", (W, W), (0, 0, 0, 0))
blur_clip.paste(blur_layer, (0, 0), inner)
icon = Image.alpha_composite(icon, blur_clip)

# обрезаем всё по скруглённому квадрату
final_mask = round_mask
out = Image.new("RGBA", (W, W), (0, 0, 0, 0))
out.paste(icon, (0, 0), final_mask)

# ---------------- сохранение PNG ----------------
for size in (16, 32, 48, 96, 128, 256, 512):
    resized = out.resize((size, size), Image.LANCZOS)
    path = os.path.join(ICONS, f"icon-{size}.png")
    resized.save(path, "PNG", optimize=True)
    print("saved", path, resized.size)

# отдельно 128 для магазина (без изменений)
print("done")
