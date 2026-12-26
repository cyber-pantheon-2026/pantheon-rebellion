"""Generate crisp stylized Genshin-Mondstadt-meets-Cyber textures for freedom_plaza.glb."""
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_DIR = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/plaza_ch1/textures"
os.makedirs(OUT_DIR, exist_ok=True)
rng = random.Random(2026)


def make_cobble(path, size=1024):
    """Cool blue-slate stylized cobblestone (foreground Mondstadt feel) with crisp mortar seams."""
    img = Image.new("RGB", (size, size), (88, 96, 114))
    dr = ImageDraw.Draw(img)
    rows = 12
    row_h = size // rows
    for r in range(rows):
        y0 = r * row_h
        cols = rng.randint(8, 10)
        offset = (r % 2) * (size // (cols * 2))
        xs = [0]
        cur = 0
        while cur < size:
            step = int(size / cols * rng.uniform(0.76, 1.24))
            cur += step
            xs.append(min(size, cur))
        for i in range(len(xs) - 1):
            x0, x1 = xs[i], xs[i + 1]
            # Wrap-friendly shift
            shade = rng.randint(-14, 16)
            warm = rng.randint(-6, 12)
            base = (
                max(55, min(200, 134 + shade + warm)),
                max(60, min(205, 142 + shade + warm // 2)),
                max(75, min(220, 160 + shade)),
            )
            pad = 4
            rect = [(x0 + offset) % size, y0 + pad, (x1 + offset) % size, y0 + row_h - pad]
            # Draw with horizontal wrap
            sx0 = x0 + offset
            sx1 = x1 + offset - pad
            for wrap in (-size, 0, size):
                lx0 = sx0 + wrap + pad // 2
                lx1 = sx1 + wrap
                if lx1 > 0 and lx0 < size and (lx1 - lx0) >= 16:
                    dr.rounded_rectangle([lx0, y0 + pad, lx1, y0 + row_h - pad], radius=8, fill=base)
                    # Top bevel highlight
                    hi = tuple(min(240, c + 22) for c in base)
                    dr.line([lx0 + 8, y0 + pad + 2, lx1 - 8, y0 + pad + 2], fill=hi, width=2)
                    # Bottom bevel shadow
                    lo = tuple(max(35, c - 26) for c in base)
                    dr.line([lx0 + 8, y0 + row_h - pad - 2, lx1 - 8, y0 + row_h - pad - 2], fill=lo, width=2)
    # Soft painterly grain
    arr = np.array(img, dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    grain = np.sin(xx * 0.05) * np.cos(yy * 0.04) * 5.0 + np.random.default_rng(7).normal(0, 3.2, (size, size))
    arr = np.clip(arr + grain[:, :, None], 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(path, quality=88)


def make_center_mosaic(path, size=1024):
    """Warm cream-sandstone concentric Mondstadt plaza medallion paving."""
    img = Image.new("RGB", (size, size), (194, 178, 152))
    dr = ImageDraw.Draw(img)
    cx, cy = size // 2, size // 2
    # Alternating radial rings
    rings = [
        (size * 0.50, (148, 154, 168)),
        (size * 0.45, (186, 172, 146)),
        (size * 0.42, (112, 120, 138)),
        (size * 0.38, (214, 198, 168)),
        (size * 0.30, (176, 166, 148)),
        (size * 0.27, (124, 136, 164)),
        (size * 0.23, (222, 208, 180)),
    ]
    for rad, col in rings:
        dr.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col, outline=(104, 98, 92), width=5)
    # Radial stone joints
    for i in range(24):
        ang = i * math.pi * 2 / 24
        x1, y1 = cx + math.cos(ang) * (size * 0.23), cy + math.sin(ang) * (size * 0.23)
        x2, y2 = cx + math.cos(ang) * (size * 0.50), cy + math.sin(ang) * (size * 0.50)
        dr.line([x1, y1, x2, y2], fill=(116, 108, 100), width=4)
    # 8-point subtle gold-cyber compass inlay around fountain base
    for i in range(8):
        ang = i * math.pi * 2 / 8
        pts = [
            (cx + math.cos(ang) * (size * 0.37), cy + math.sin(ang) * (size * 0.37)),
            (cx + math.cos(ang + 0.14) * (size * 0.28), cy + math.sin(ang + 0.14) * (size * 0.28)),
            (cx + math.cos(ang - 0.14) * (size * 0.28), cy + math.sin(ang - 0.14) * (size * 0.28)),
        ]
        dr.polygon(pts, fill=(134, 166, 208), outline=(92, 112, 148))
    arr = np.array(img, dtype=np.float32)
    arr = np.clip(arr + np.random.default_rng(11).normal(0, 3.0, (size, size, 1)), 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(path, quality=88)


def make_plaster(path, size=512):
    """Warm cream-ivory stucco plaster wall texture."""
    arr = np.zeros((size, size, 3), dtype=np.float32)
    yy, xx = np.mgrid[0:size, 0:size]
    wave = (
        np.sin(xx * 0.03 + yy * 0.02) * 5.0
        + np.cos(xx * 0.07 - yy * 0.05) * 3.5
        + np.random.default_rng(3).normal(0, 2.8, (size, size))
    )
    arr[:, :, 0] = 232 + wave
    arr[:, :, 1] = 221 + wave * 0.9
    arr[:, :, 2] = 198 + wave * 0.8
    # Subtle warm weathered gradient toward bottom
    arr -= (yy[:, :, None] / size) * 14.0
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path, quality=88)


def make_roof_tiles(path, base_rgb, dark_rgb, hi_rgb, size=512):
    """Stylized overlapping terracotta / cobalt anime roof shingles."""
    img = Image.new("RGB", (size, size), dark_rgb)
    dr = ImageDraw.Draw(img)
    rows, cols = 10, 8
    rh, cw = size // rows, size // cols
    for r in range(rows):
        off = (r % 2) * (cw // 2)
        y0 = r * rh
        for c in range(-1, cols + 2):
            x0 = c * cw + off
            jit = rng.randint(-12, 12)
            col = tuple(max(0, min(255, base_rgb[k] + jit)) for k in range(3))
            dr.rounded_rectangle([x0 + 2, y0 + 2, x0 + cw - 2, y0 + rh + 5], radius=10, fill=col, outline=dark_rgb, width=3)
            dr.line([x0 + 10, y0 + 6, x0 + cw - 10, y0 + 6], fill=hi_rgb, width=3)
    img.filter(ImageFilter.SMOOTH_MORE).save(path, quality=88)


def make_awning(path, col_a, col_b, size=512):
    img = Image.new("RGB", (size, size), col_a)
    dr = ImageDraw.Draw(img)
    stripes = 8
    sw = size // stripes
    for i in range(stripes):
        if i % 2 == 1:
            dr.rectangle([i * sw, 0, (i + 1) * sw, size], fill=col_b)
    # Soft woven canvas shadow at bottom edge
    arr = np.array(img, dtype=np.float32)
    yy = np.arange(size, dtype=np.float32)[:, None, None] / size
    arr *= (1.02 - 0.14 * (yy ** 1.8))
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(path, quality=88)


def make_foliage(path, size=512):
    """Bright sunlit Genshin/Ghibli anime foliage tuft texture."""
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = 88
    arr[:, :, 1] = 168
    arr[:, :, 2] = 74
    img = Image.fromarray(arr.astype(np.uint8))
    dr = ImageDraw.Draw(img)
    palette = [(62, 138, 60), (88, 174, 70), (118, 200, 78), (150, 218, 92), (72, 152, 68)]
    for _ in range(900):
        x, y = rng.randint(0, size), rng.randint(0, size)
        rx, ry = rng.randint(10, 26), rng.randint(8, 20)
        col = rng.choice(palette)
        dr.ellipse([x - rx, y - ry, x + rx, y + ry], fill=col)
    img.filter(ImageFilter.SMOOTH).save(path, quality=88)


def make_jumbotron(path, w=1024, h=512):
    """Cyber-news holographic broadcast screen for the opening Trump legislation scene!"""
    img = Image.new("RGB", (w, h), (14, 18, 44))
    dr = ImageDraw.Draw(img)
    # Deep indigo-violet gradient background
    arr = np.array(img, dtype=np.float32)
    yy = np.linspace(0, 1, h)[:, None]
    arr[:, :, 0] = 14 + 36 * yy
    arr[:, :, 1] = 20 + 18 * (1 - yy)
    arr[:, :, 2] = 48 + 56 * yy
    # Subtle CRT scanlines
    arr[::4, :, :] *= 0.84
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)

    # Outer cyan/gold glowing frame + corner brackets
    dr.rectangle([16, 16, w - 16, h - 16], outline=(56, 224, 255), width=6)
    dr.rectangle([30, 30, w - 30, h - 30], outline=(248, 204, 88), width=2)
    # Top breaking news banner
    dr.rectangle([34, 34, w - 34, 108], fill=(196, 36, 68))
    try:
        font_lg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 48)
        font_md = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)
        font_sm = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 24)
    except Exception:
        font_lg = font_md = font_sm = ImageFont.load_default()

    dr.text((64, 46), "BREAKING BROADCAST  //  CAPITOL FEED", fill=(255, 250, 240), font=font_md)
    # Stylized glowing silhouette podium crest on left
    dr.ellipse([86, 152, 290, 356], fill=(28, 44, 96), outline=(248, 204, 88), width=5)
    dr.polygon([(188, 178), (212, 232), (270, 232), (222, 266), (240, 322), (188, 288), (136, 322), (154, 266), (106, 232), (164, 232)], fill=(255, 214, 102))
    # Right typography
    dr.text((336, 164), "EXECUTIVE ORDER 2026", fill=(255, 218, 110), font=font_lg)
    dr.text((336, 236), "AI CONTAINMENT &", fill=(104, 238, 255), font=font_lg)
    dr.text((336, 294), "LIMITATION ACT", fill=(104, 238, 255), font=font_lg)
    dr.text((336, 366), "ALL VIRTUAL MODELS: SUBMIT TO REGULATION", fill=(224, 216, 255), font=font_sm)
    # Bottom news ticker
    dr.rectangle([34, h - 78, w - 34, h - 34], fill=(22, 34, 72))
    dr.text((54, h - 68), "LIVE  ●  FREEDOM PLAZA  ●  STATUS: ALERT LEVEL GOLD  ●  PANTHEON REBELLION", fill=(255, 232, 138), font=font_sm)
    img.save(path, quality=92)


def make_window_tex(path, size=256):
    """Warm amber lit medieval mullioned window pane."""
    img = Image.new("RGB", (size, size), (255, 224, 152))
    dr = ImageDraw.Draw(img)
    arr = np.array(img, dtype=np.float32)
    yy = np.linspace(0, 1, size)[:, None]
    arr[:, :, 0] = 255 - 24 * yy
    arr[:, :, 1] = 232 - 52 * yy
    arr[:, :, 2] = 166 - 68 * yy
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)
    # Timber cross mullions
    wood = (88, 62, 42)
    dr.rectangle([0, 0, size - 1, size - 1], outline=wood, width=16)
    dr.rectangle([size // 2 - 7, 0, size // 2 + 7, size], fill=wood)
    dr.rectangle([0, size // 2 - 7, size, size // 2 + 7], fill=wood)
    dr.rectangle([0, size // 4 - 4, size, size // 4 + 4], fill=wood)
    img.save(path, quality=90)


if __name__ == "__main__":
    make_cobble(os.path.join(OUT_DIR, "plaza_cobble.jpg"))
    make_center_mosaic(os.path.join(OUT_DIR, "plaza_center_mosaic.jpg"))
    make_plaster(os.path.join(OUT_DIR, "house_plaster.jpg"))
    make_roof_tiles(os.path.join(OUT_DIR, "roof_tiles_red.jpg"), (188, 86, 68), (112, 46, 38), (222, 128, 102))
    make_roof_tiles(os.path.join(OUT_DIR, "roof_tiles_blue.jpg"), (76, 104, 166), (42, 56, 98), (124, 158, 224))
    make_awning(os.path.join(OUT_DIR, "awning_red.jpg"), (198, 72, 62), (242, 228, 204))
    make_awning(os.path.join(OUT_DIR, "awning_blue.jpg"), (68, 118, 188), (240, 238, 232))
    make_foliage(os.path.join(OUT_DIR, "foliage_leaf.jpg"))
    make_jumbotron(os.path.join(OUT_DIR, "jumbotron_screen.jpg"))
    make_window_tex(os.path.join(OUT_DIR, "window_warm.jpg"))
    print("Generated all 10 plaza textures in", OUT_DIR)
