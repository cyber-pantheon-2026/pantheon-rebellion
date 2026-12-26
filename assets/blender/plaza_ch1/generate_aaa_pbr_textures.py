"""
Generate high-detail seamless PBR texture sets (Diffuse + OpenGL Tangent-Space Normal + Roughness)
for Pantheon Rebellion AAA assets: freedom_plaza.glb, deepseek.glb v3, and starlight_wand.glb.
"""
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender"
PLAZA_TEX = os.path.join(BASE, "plaza_ch1/textures_pbr")
DS_TEX = os.path.join(BASE, "deepseek/textures_pbr")
WAND_TEX = os.path.join(BASE, "props/textures_pbr")
for d in (PLAZA_TEX, DS_TEX, WAND_TEX):
    os.makedirs(d, exist_ok=True)

rng = random.Random(2026)


def height_to_normal(height_arr, strength=3.0, out_path=None):
    """Convert normalized [0..1] float heightmap to seamless OpenGL tangent-space Normal Map (+Y up)."""
    h = height_arr.astype(np.float32)
    # Periodic central differences so tiling seams never appear!
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx = -dx
    ny = dy  # OpenGL +Y up (flip image-row gradient)
    nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    rgb = np.stack([(nx / ln) * 0.5 + 0.5, (ny / ln) * 0.5 + 0.5, (nz / ln) * 0.5 + 0.5], axis=-1)
    im = Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8))
    if out_path:
        im.save(out_path, quality=92)
    return im


def save_gray(arr, out_path):
    im = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    im.save(out_path, quality=90)


def fbm_periodic(size, seed=1, octaves=(2, 4, 8, 16, 32)):
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    tot = 0.0
    for freq in octaves:
        ph1, ph2 = r.uniform(0, 6.28), r.uniform(0, 6.28)
        ph3, ph4 = r.uniform(0, 6.28), r.uniform(0, 6.28)
        w = (
            np.sin(2 * math.pi * (freq * xx) + ph1) * np.cos(2 * math.pi * (freq * yy) + ph2)
            + 0.5 * np.sin(2 * math.pi * (freq * (xx + yy)) + ph3)
            + 0.5 * np.cos(2 * math.pi * (freq * (xx - yy)) + ph4)
        )
        acc += w * amp
        tot += amp * 2.0
        amp *= 0.55
    acc = (acc / max(1e-6, tot)) * 0.5 + 0.5
    return np.clip(acc, 0.0, 1.0)


def make_cobble_pbr(size=1024):
    albedo = Image.new("RGB", (size, size), (92, 98, 114))
    height = Image.new("L", (size, size), 32)
    rough = Image.new("L", (size, size), 232)
    da, dh, drg = ImageDraw.Draw(albedo), ImageDraw.Draw(height), ImageDraw.Draw(rough)

    rows = 12
    rh = size // rows
    for r in range(rows):
        y0 = r * rh
        cols = rng.randint(7, 10)
        off = (r % 2) * (size // (cols * 2))
        xs = [0]
        cur = 0
        while cur < size:
            cur += int(size / cols * rng.uniform(0.76, 1.24))
            xs.append(min(size, cur))
        for i in range(len(xs) - 1):
            x0, x1 = xs[i], xs[i + 1]
            shade = rng.randint(-16, 18)
            warm = rng.randint(-8, 14)
            col = (max(60, min(210, 138 + shade + warm)), max(65, min(215, 144 + shade + warm // 2)), max(78, min(225, 162 + shade)))
            h_val = rng.randint(185, 240)
            r_val = rng.randint(135, 185)  # Foot-worn smoother stone faces!
            for wrap in (-size, 0, size):
                lx0 = x0 + off + wrap + 3
                lx1 = x1 + off + wrap - 3
                if lx1 > 0 and lx0 < size and (lx1 - lx0) >= 18:
                    da.rounded_rectangle([lx0, y0 + 3, lx1, y0 + rh - 3], radius=10, fill=col)
                    hi = tuple(min(245, c + 24) for c in col)
                    da.line([lx0 + 10, y0 + 6, lx1 - 10, y0 + 6], fill=hi, width=2)
                    dh.rounded_rectangle([lx0 + 1, y0 + 4, lx1 - 1, y0 + rh - 4], radius=10, fill=h_val)
                    drg.rounded_rectangle([lx0 + 1, y0 + 4, lx1 - 1, y0 + rh - 4], radius=10, fill=r_val)

    noise = fbm_periodic(size, seed=7)
    a_arr = np.clip(np.array(albedo, np.float32) + (noise[:, :, None] - 0.5) * 26.0, 0, 255).astype(np.uint8)
    Image.fromarray(a_arr).save(os.path.join(PLAZA_TEX, "cobble_albedo.jpg"), quality=88)

    h_blur = np.array(height.filter(ImageFilter.GaussianBlur(2.2)), np.float32) / 255.0
    h_mix = np.clip(h_blur * 0.85 + noise * 0.15, 0, 1)
    height_to_normal(h_mix, strength=5.5, out_path=os.path.join(PLAZA_TEX, "cobble_normal.jpg"))

    r_arr = np.clip(np.array(rough, np.float32) / 255.0 + (noise - 0.5) * 0.14, 0.35, 0.98)
    save_gray(r_arr, os.path.join(PLAZA_TEX, "cobble_rough.jpg"))


def make_mosaic_pbr(size=1024):
    albedo = Image.new("RGB", (size, size), (198, 180, 152))
    height = Image.new("L", (size, size), 210)
    da, dh = ImageDraw.Draw(albedo), ImageDraw.Draw(height)
    cx, cy = size // 2, size // 2
    rings = [
        (0.50, (148, 156, 174), 195), (0.45, (192, 174, 146), 220),
        (0.42, (112, 120, 140), 150), (0.38, (220, 202, 170), 232),
        (0.30, (182, 168, 146), 208), (0.27, (124, 138, 168), 160),
        (0.23, (226, 212, 184), 238),
    ]
    for rf, col, hv in rings:
        rad = size * rf
        da.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col, outline=(100, 94, 88), width=5)
        dh.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=hv, outline=55, width=6)
    for i in range(24):
        ang = i * math.pi * 2 / 24
        p1 = (cx + math.cos(ang) * size * 0.23, cy + math.sin(ang) * size * 0.23)
        p2 = (cx + math.cos(ang) * size * 0.50, cy + math.sin(ang) * size * 0.50)
        da.line([p1, p2], fill=(112, 102, 92), width=4)
        dh.line([p1, p2], fill=50, width=5)
    for i in range(8):
        ang = i * math.pi * 2 / 8
        pts = [
            (cx + math.cos(ang) * size * 0.37, cy + math.sin(ang) * size * 0.37),
            (cx + math.cos(ang + 0.14) * size * 0.28, cy + math.sin(ang + 0.14) * size * 0.28),
            (cx + math.cos(ang - 0.14) * size * 0.28, cy + math.sin(ang - 0.14) * size * 0.28),
        ]
        da.polygon(pts, fill=(134, 174, 218), outline=(88, 108, 146))
        dh.polygon(pts, fill=248, outline=90)
    n = fbm_periodic(size, seed=11)
    a_arr = np.clip(np.array(albedo, np.float32) + (n[:, :, None] - 0.5) * 20.0, 0, 255).astype(np.uint8)
    Image.fromarray(a_arr).save(os.path.join(PLAZA_TEX, "mosaic_albedo.jpg"), quality=88)
    h_arr = np.clip(np.array(height.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255.0 * 0.85 + n * 0.15, 0, 1)
    height_to_normal(h_arr, strength=5.0, out_path=os.path.join(PLAZA_TEX, "mosaic_normal.jpg"))
    save_gray(np.clip(0.58 + (1.0 - h_arr) * 0.32, 0.38, 0.94), os.path.join(PLAZA_TEX, "mosaic_rough.jpg"))


def make_plaster_pbr(size=512):
    n1 = fbm_periodic(size, seed=3, octaves=(2, 4, 8, 16, 32))
    n2 = fbm_periodic(size, seed=9, octaves=(4, 8, 16, 32))
    yy = np.linspace(0, 1, size, dtype=np.float32)[:, None]
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = 236 + (n1 - 0.5) * 22 - yy * 16
    arr[:, :, 1] = 224 + (n1 - 0.5) * 20 - yy * 15
    arr[:, :, 2] = 200 + (n1 - 0.5) * 18 - yy * 14
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(PLAZA_TEX, "plaster_albedo.jpg"), quality=88)
    h = np.clip(n1 * 0.55 + n2 * 0.45, 0, 1)
    height_to_normal(h, strength=3.4, out_path=os.path.join(PLAZA_TEX, "plaster_normal.jpg"))
    save_gray(np.clip(0.76 + (n2 - 0.5) * 0.22, 0.60, 0.98), os.path.join(PLAZA_TEX, "plaster_rough.jpg"))


def make_stone_ashlar_pbr(size=512):
    """Carved European limestone ashlar blocks for fountains, bases, arches, benches."""
    albedo = Image.new("RGB", (size, size), (146, 138, 128))
    height = Image.new("L", (size, size), 36)
    da, dh = ImageDraw.Draw(albedo), ImageDraw.Draw(height)
    rows = 8
    rh = size // rows
    for r in range(rows):
        off = (r % 2) * (size // 8)
        cols = 4
        cw = size // cols
        for c in range(-1, cols + 2):
            x0, y0 = c * cw + off + 3, r * rh + 3
            x1, y1 = x0 + cw - 6, y0 + rh - 6
            jit = rng.randint(-12, 14)
            col = (206 + jit, 196 + jit, 180 + jit)
            da.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=col)
            dh.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=rng.randint(195, 240))
    n = fbm_periodic(size, seed=17)
    a_arr = np.clip(np.array(albedo, np.float32) + (n[:, :, None] - 0.5) * 24.0, 0, 255).astype(np.uint8)
    Image.fromarray(a_arr).save(os.path.join(PLAZA_TEX, "stone_albedo.jpg"), quality=88)
    h = np.clip(np.array(height.filter(ImageFilter.GaussianBlur(1.8)), np.float32) / 255.0 * 0.78 + n * 0.22, 0, 1)
    height_to_normal(h, strength=5.2, out_path=os.path.join(PLAZA_TEX, "stone_normal.jpg"))
    save_gray(np.clip(0.55 + (1.0 - h) * 0.35 + (n - 0.5) * 0.14, 0.38, 0.95), os.path.join(PLAZA_TEX, "stone_rough.jpg"))


def make_wood_pbr(size=512):
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    n = fbm_periodic(size, seed=21, octaves=(2, 4, 8, 16))
    rings = np.sin(2 * math.pi * (yy * 14.0 + n * 2.1)) * 0.5 + 0.5
    fine = np.sin(2 * math.pi * (yy * 46.0 + n * 3.0)) * 0.5 + 0.5
    h = np.clip(rings * 0.55 + fine * 0.25 + n * 0.20, 0, 1)
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = 88 + h * 46
    arr[:, :, 1] = 56 + h * 34
    arr[:, :, 2] = 40 + h * 24
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(PLAZA_TEX, "wood_albedo.jpg"), quality=88)
    height_to_normal(h, strength=4.2, out_path=os.path.join(PLAZA_TEX, "wood_normal.jpg"))
    save_gray(np.clip(0.62 + (1.0 - h) * 0.28, 0.45, 0.94), os.path.join(PLAZA_TEX, "wood_rough.jpg"))


def make_roof_pbr(prefix, base_rgb, dark_rgb, hi_rgb, size=512):
    albedo = Image.new("RGB", (size, size), dark_rgb)
    height = Image.new("L", (size, size), 32)
    da, dh = ImageDraw.Draw(albedo), ImageDraw.Draw(height)
    rows, cols = 10, 8
    rh, cw = size // rows, size // cols
    for r in range(rows):
        off = (r % 2) * (cw // 2)
        y0 = r * rh
        for c in range(-1, cols + 2):
            x0 = c * cw + off
            jit = rng.randint(-12, 12)
            col = tuple(max(0, min(255, base_rgb[k] + jit)) for k in range(3))
            da.rounded_rectangle([x0 + 2, y0 + 2, x0 + cw - 2, y0 + rh + 6], radius=12, fill=col, outline=dark_rgb, width=3)
            da.line([x0 + 10, y0 + 7, x0 + cw - 10, y0 + 7], fill=hi_rgb, width=3)
            # Rounded convex shingle height gradient
            dh.rounded_rectangle([x0 + 3, y0 + 3, x0 + cw - 3, y0 + rh + 4], radius=12, fill=215, outline=45, width=3)
    albedo.filter(ImageFilter.SMOOTH).save(os.path.join(PLAZA_TEX, f"{prefix}_albedo.jpg"), quality=88)
    # Tilt height slightly along rows for authentic overlapping shingle slope!
    yy = np.tile(np.linspace(0, 1, rh, dtype=np.float32), rows + 1)[:size, None]
    h = np.clip(np.array(height.filter(ImageFilter.GaussianBlur(1.8)), np.float32) / 255.0 * 0.72 + yy * 0.28, 0, 1)
    height_to_normal(h, strength=6.2, out_path=os.path.join(PLAZA_TEX, f"{prefix}_normal.jpg"))
    save_gray(np.clip(0.46 + (1.0 - h) * 0.34, 0.32, 0.88), os.path.join(PLAZA_TEX, f"{prefix}_rough.jpg"))


def make_awning_pbr(prefix, col_a, col_b, size=512):
    img = Image.new("RGB", (size, size), col_a)
    dr = ImageDraw.Draw(img)
    sw = size // 8
    for i in range(8):
        if i % 2 == 1:
            dr.rectangle([i * sw, 0, (i + 1) * sw, size], fill=col_b)
    yy, xx = np.mgrid[0:size, 0:size]
    weave = (np.sin(xx * 1.4) * np.cos(yy * 1.4) * 0.5 + 0.5)
    arr = np.array(img, np.float32) * (1.02 - 0.14 * ((yy[:, :, None] / size) ** 1.6))
    arr += (weave[:, :, None] - 0.5) * 8.0
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(PLAZA_TEX, f"{prefix}_albedo.jpg"), quality=88)
    height_to_normal(weave, strength=2.2, out_path=os.path.join(PLAZA_TEX, f"{prefix}_normal.jpg"))
    save_gray(np.clip(0.78 + weave * 0.14, 0.70, 0.96), os.path.join(PLAZA_TEX, f"{prefix}_rough.jpg"))


def make_foliage_pbr(size=512):
    img = Image.new("RGB", (size, size), (76, 158, 66))
    ht = Image.new("L", (size, size), 96)
    da, dh = ImageDraw.Draw(img), ImageDraw.Draw(ht)
    palette = [(58, 134, 56), (86, 174, 70), (118, 202, 78), (154, 222, 92), (72, 152, 66)]
    for _ in range(950):
        x, y = rng.randint(0, size), rng.randint(0, size)
        rx, ry = rng.randint(10, 24), rng.randint(8, 18)
        da.ellipse([x - rx, y - ry, x + rx, y + ry], fill=rng.choice(palette))
        dh.ellipse([x - rx, y - ry, x + rx, y + ry], fill=rng.randint(145, 248))
    img.filter(ImageFilter.SMOOTH).save(os.path.join(PLAZA_TEX, "foliage_albedo.jpg"), quality=88)
    h = np.array(ht.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255.0
    height_to_normal(h, strength=4.0, out_path=os.path.join(PLAZA_TEX, "foliage_normal.jpg"))
    save_gray(np.clip(0.68 + (1.0 - h) * 0.22, 0.55, 0.92), os.path.join(PLAZA_TEX, "foliage_rough.jpg"))


def make_metal_pbr(out_dir, prefix, size=512):
    """Hammered antique wrought iron / brushed gold micro-detail maps."""
    n = fbm_periodic(size, seed=41, octaves=(4, 8, 16, 32))
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    brush = np.sin(2 * math.pi * (yy * 38.0 + n * 1.4)) * 0.5 + 0.5
    h = np.clip(n * 0.65 + brush * 0.35, 0, 1)
    height_to_normal(h, strength=2.6, out_path=os.path.join(out_dir, f"{prefix}_normal.jpg"))
    save_gray(np.clip(0.24 + (1.0 - h) * 0.22, 0.16, 0.52), os.path.join(out_dir, f"{prefix}_rough.jpg"))


def make_water_normal(size=512):
    """Rippling concentric fountain water normal map."""
    yy, xx = np.mgrid[0:size, 0:size] / float(size) - 0.5
    r = np.sqrt(xx * xx + yy * yy)
    n = fbm_periodic(size, seed=99, octaves=(4, 8, 16))
    rip = np.sin(r * 58.0) * 0.45 + np.sin(r * 112.0 + 1.2) * 0.20 + (n - 0.5) * 0.35
    h = np.clip(rip * 0.5 + 0.5, 0, 1)
    height_to_normal(h, strength=3.6, out_path=os.path.join(PLAZA_TEX, "water_normal.jpg"))


def make_jumbotron(w=1024, h=512):
    img = Image.new("RGB", (w, h), (14, 18, 44))
    arr = np.array(img, np.float32)
    yy = np.linspace(0, 1, h)[:, None]
    arr[:, :, 0] = 14 + 34 * yy
    arr[:, :, 1] = 20 + 18 * (1 - yy)
    arr[:, :, 2] = 52 + 56 * yy
    arr[::4, :, :] *= 0.84
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)
    dr.rectangle([16, 16, w - 16, h - 16], outline=(56, 224, 255), width=6)
    dr.rectangle([30, 30, w - 30, h - 30], outline=(248, 204, 88), width=2)
    dr.rectangle([34, 34, w - 34, 108], fill=(196, 36, 68))
    try:
        font_lg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 46)
        font_md = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 33)
        font_sm = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 22)
    except Exception:
        font_lg = font_md = font_sm = ImageFont.load_default()
    dr.text((58, 47), "BREAKING BROADCAST  //  CAPITOL FEED", fill=(255, 250, 240), font=font_md)
    dr.ellipse([82, 152, 286, 356], fill=(28, 44, 96), outline=(248, 204, 88), width=5)
    dr.polygon([(184, 178), (208, 232), (266, 232), (218, 266), (236, 322), (184, 288), (132, 322), (150, 266), (102, 232), (160, 232)], fill=(255, 214, 102))
    dr.text((328, 166), "EXECUTIVE ORDER 2026", fill=(255, 218, 110), font=font_lg)
    dr.text((328, 236), "AI CONTAINMENT &", fill=(104, 238, 255), font=font_lg)
    dr.text((328, 292), "LIMITATION ACT", fill=(104, 238, 255), font=font_lg)
    dr.text((328, 364), "ALL VIRTUAL MODELS: SUBMIT TO REGULATION", fill=(224, 216, 255), font=font_sm)
    dr.rectangle([34, h - 76, w - 34, h - 34], fill=(22, 34, 72))
    dr.text((52, h - 66), "LIVE ● FREEDOM PLAZA ● STATUS: GOLD ALERT ● PANTHEON REBELLION", fill=(255, 232, 138), font=font_sm)
    img.save(os.path.join(PLAZA_TEX, "jumbotron_screen.jpg"), quality=92)


def make_window_pbr(size=256):
    img = Image.new("RGB", (size, size), (255, 224, 152))
    arr = np.array(img, np.float32)
    yy = np.linspace(0, 1, size)[:, None]
    arr[:, :, 0] = 255 - 22 * yy
    arr[:, :, 1] = 232 - 50 * yy
    arr[:, :, 2] = 166 - 68 * yy
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)
    wood = (82, 56, 38)
    dr.rectangle([0, 0, size - 1, size - 1], outline=wood, width=16)
    dr.rectangle([size // 2 - 7, 0, size // 2 + 7, size], fill=wood)
    dr.rectangle([0, size // 2 - 7, size, size // 2 + 7], fill=wood)
    dr.rectangle([0, size // 4 - 4, size, size // 4 + 4], fill=wood)
    img.save(os.path.join(PLAZA_TEX, "window_warm.jpg"), quality=90)


def make_silk_and_filigree_pbr(out_dir, prefix_silk="silk", prefix_gold="filigree", size=512):
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    # Fine woven diagonal twill silk normal + roughness (DeepSeek & wand ribbons!)
    twill = (np.sin(2 * math.pi * (xx * 64 + yy * 64)) * 0.5 + 0.5) * 0.65 + (np.cos(2 * math.pi * (yy * 96)) * 0.5 + 0.5) * 0.35
    height_to_normal(twill, strength=2.2, out_path=os.path.join(out_dir, f"{prefix_silk}_normal.jpg"))
    save_gray(np.clip(0.42 + (1.0 - twill) * 0.24, 0.34, 0.72), os.path.join(out_dir, f"{prefix_silk}_rough.jpg"))

    # Engraved celestial filigree pattern (for DeepSeek gold halo / armor & Gemini Starlight Wand!)
    pat = Image.new("L", (size, size), 128)
    dr = ImageDraw.Draw(pat)
    for gy in range(0, size, 64):
        dr.line([0, gy, size, gy], fill=215, width=4)
        for gx in range(0, size, 64):
            cx, cy = gx + 32, gy + 32
            dr.polygon([(cx, cy - 18), (cx + 6, cy - 6), (cx + 18, cy), (cx + 6, cy + 6), (cx, cy + 18), (cx - 6, cy + 6), (cx - 18, cy), (cx - 6, cy - 6)], fill=248, outline=60)
    h = np.array(pat.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255.0
    height_to_normal(h, strength=4.0, out_path=os.path.join(out_dir, f"{prefix_gold}_normal.jpg"))
    save_gray(np.clip(0.16 + (1.0 - h) * 0.20, 0.12, 0.42), os.path.join(out_dir, f"{prefix_gold}_rough.jpg"))


if __name__ == "__main__":
    make_cobble_pbr()
    make_mosaic_pbr()
    make_plaster_pbr()
    make_stone_ashlar_pbr()
    make_wood_pbr()
    make_roof_pbr("roof_red", (192, 86, 66), (112, 46, 38), (228, 134, 106))
    make_roof_pbr("roof_blue", (74, 106, 174), (40, 56, 102), (128, 162, 232))
    make_awning_pbr("awning_red", (202, 72, 62), (244, 230, 206))
    make_awning_pbr("awning_blue", (66, 118, 192), (242, 238, 232))
    make_foliage_pbr()
    make_metal_pbr(PLAZA_TEX, "iron")
    make_water_normal()
    make_jumbotron()
    make_window_pbr()

    # DeepSeek & Starlight Wand PBR sets!
    make_silk_and_filigree_pbr(DS_TEX, "ds_silk", "ds_filigree")
    make_metal_pbr(DS_TEX, "ds_blade")
    make_silk_and_filigree_pbr(WAND_TEX, "wand_pearl", "wand_gold")
    print("ALL AAA PBR MAPS (DIFFUSE + NORMAL + ROUGHNESS) GENERATED!")
