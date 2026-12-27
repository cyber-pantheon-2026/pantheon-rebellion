"""
Cyber Pantheon — 《Pantheon Rebellion》 Polish 2 High-Res Anti-Aliased PBR Generator
Fixes jagged pixelated plaza mosaic (`kix.b3r7bq3je98g`), overly clean sterile stone/wood,
and adds dedicated Red Brick, Garden Soil, Fine Fountain Limestone, Country Dirt Road & Hazard Stripe PBRs!
"""
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PLAZA_TEX = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/plaza_ch1/textures_pbr"
ENEMY_TEX = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/enemies/textures_pbr"
os.makedirs(PLAZA_TEX, exist_ok=True)
os.makedirs(ENEMY_TEX, exist_ok=True)


def value_fbm(size, seed=1, freqs=(4, 8, 16, 32)):
    """Organic isotropic value-noise fBM (zero checkerboard / sinusoidal periodicity!)."""
    r = np.random.default_rng(seed)
    acc = np.zeros((size, size), np.float32)
    amp, tot = 0.5, 0.0
    for f in freqs:
        g = max(4, int(f))
        grid = r.random((g, g), dtype=np.float32)
        tile = np.array(
            Image.fromarray((grid * 255).astype(np.uint8)).resize((size, size), Image.Resampling.BICUBIC),
            np.float32,
        ) / 255.0
        acc += tile * amp
        tot += amp
        amp *= 0.55
    return np.clip(acc / max(1e-6, tot), 0.0, 1.0)


def h2n(h, strength=2.6, out_path=None):
    h = h.astype(np.float32)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx, ny, nz = -dx, dy, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    rgb = np.stack([(nx / ln) * 0.5 + 0.5, (ny / ln) * 0.5 + 0.5, (nz / ln) * 0.5 + 0.5], axis=-1)
    im = Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8))
    if out_path:
        im.save(out_path, quality=92)


def save_rgb(a, p, q=92):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(p, quality=q)


def save_gray(a, p, q=90):
    Image.fromarray(np.clip(a * 255.0, 0, 255).astype(np.uint8)).save(p, quality=q)


# ---------------------------------------------------------------------------
# 1. `mosaic` — 2048x2048 Analytical Anti-Aliased Circular Plaza Mandala!
#    Rendered via crisp 4096->2048 Lanczos supersampling + weathered sandstone grain!
# ---------------------------------------------------------------------------
def make_mosaic_2k():
    SS = 4096
    OUT = 2048
    cx = cy = SS // 2
    img = Image.new("RGB", (SS, SS), (218, 206, 184))
    h_img = Image.new("L", (SS, SS), 215)
    dr = ImageDraw.Draw(img)
    dh = ImageDraw.Draw(h_img)

    # Outer concentric carved stone bands
    rings = [
        (2040, (148, 152, 162), 205),
        (1960, (216, 204, 180), 222),
        (1780, (124, 146, 184), 210),
        (1700, (226, 214, 190), 226),
        (1480, (192, 182, 164), 218),
        (1420, (118, 142, 182), 208),
        (1320, (224, 214, 192), 226),
        (1060, (146, 164, 194), 212),
        (980,  (230, 220, 198), 228),
        (760,  (118, 140, 178), 208),
        (700,  (212, 196, 166), 220),
    ]
    for rad, col, hv in rings:
        dr.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=col, outline=(96, 92, 86), width=14)
        dh.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=hv, outline=70, width=16)

    # 16 Radial flagstone mortar lines
    for i in range(16):
        ang = i * (2 * math.pi / 16)
        x0, y0 = cx + math.cos(ang) * 700, cy + math.sin(ang) * 700
        x1, y1 = cx + math.cos(ang) * 2040, cy + math.sin(ang) * 2040
        dr.line([x0, y0, x1, y1], fill=(104, 98, 90), width=12)
        dh.line([x0, y0, x1, y1], fill=68, width=14)

    # 8-point Mondstadt/Pantheon compass rose star inlays (crisp supersampled polygons!)
    for i in range(8):
        ang = i * (math.pi / 4.0)
        tip = (cx + math.cos(ang) * 1690, cy + math.sin(ang) * 1690)
        lpt = (cx + math.cos(ang - 0.14) * 1020, cy + math.sin(ang - 0.14) * 1020)
        rpt = (cx + math.cos(ang + 0.14) * 1020, cy + math.sin(ang + 0.14) * 1020)
        mid = (cx + math.cos(ang) * 1160, cy + math.sin(ang) * 1160)
        dr.polygon([tip, lpt, mid], fill=(138, 174, 212), outline=(92, 92, 102))
        dr.polygon([tip, mid, rpt], fill=(208, 198, 178), outline=(92, 92, 102))
        dh.polygon([tip, lpt, rpt], fill=232, outline=76)

    # Downsample 4096 -> 2048 via Lanczos for razor-smooth zero-jagged edges!
    img = img.resize((OUT, OUT), Image.Resampling.LANCZOS)
    h_img = h_img.resize((OUT, OUT), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.8))

    # Add authentic weathered sandstone variation, subtle foot-traffic dust & micro-pitting
    n_macro = value_fbm(OUT, seed=101, freqs=(6, 12, 24))
    n_fine = value_fbm(OUT, seed=102, freqs=(48, 96, 192))
    alb = np.array(img, np.float32)
    h_arr = np.array(h_img, np.float32) / 255.0
    # Slight damp ring AO right around fountain edge & outer plaza seam
    yy, xx = np.mgrid[0:OUT, 0:OUT] / float(OUT)
    rr = np.sqrt((xx - 0.5) ** 2 + (yy - 0.5) ** 2) * 2.0
    grime = np.clip(0.88 + n_macro * 0.16 - 0.08 * np.exp(-((rr - 0.44) / 0.10) ** 2), 0.72, 1.05)
    # Warm ochre dust micro-variation + fine stone speckle
    alb[:, :, 0] = alb[:, :, 0] * grime + (n_fine - 0.5) * 18.0 + (n_macro - 0.5) * 14.0
    alb[:, :, 1] = alb[:, :, 1] * grime + (n_fine - 0.5) * 16.0 + (n_macro - 0.5) * 10.0
    alb[:, :, 2] = alb[:, :, 2] * (grime * 0.98) + (n_fine - 0.5) * 14.0 + (n_macro - 0.5) * 6.0

    # Strong crevice AO + bevel edge highlight + warm sandstone grain for dusk oblique light!
    groove = np.clip((0.58 - h_arr) / 0.34, 0.0, 1.0)
    ao = np.clip(1.0 - groove * 0.48, 0.48, 1.0)
    edge_hi = np.clip(1.0 - np.abs(h_arr - 0.68) / 0.14, 0.0, 1.0) * 14.0
    alb[:, :, 0] = alb[:, :, 0] * grime * ao + edge_hi + (n_fine - 0.5) * 18.0 + (n_macro - 0.5) * 14.0
    alb[:, :, 1] = alb[:, :, 1] * grime * ao + edge_hi * 0.94 + (n_fine - 0.5) * 16.0 + (n_macro - 0.5) * 10.0
    alb[:, :, 2] = alb[:, :, 2] * (grime * 0.98) * ao + edge_hi * 0.86 + (n_fine - 0.5) * 14.0 + (n_macro - 0.5) * 6.0

    alb[:, :, 0] -= groove * 20.0
    alb[:, :, 1] -= groove * 12.0
    alb[:, :, 2] -= groove * 24.0

    h_tot = np.clip(h_arr * 0.82 + n_fine * 0.13 + n_macro * 0.05, 0.0, 1.0)
    save_rgb(alb, os.path.join(PLAZA_TEX, "mosaic_albedo.jpg"), q=93)
    h2n(h_tot, strength=5.2, out_path=os.path.join(PLAZA_TEX, "mosaic_normal.jpg"))
    # Polished foot-worn stone roughness 0.44..0.82 (matte mortar grooves = 0.84+)
    m_rough = np.clip(0.45 + (1.0 - n_macro) * 0.18 + (1.0 - n_fine) * 0.08 + groove * 0.34, 0.44, 0.88)
    save_gray(m_rough, os.path.join(PLAZA_TEX, "mosaic_rough.jpg"))
    print("MADE 2048x2048 AA MOSAIC (STRONG AO + NORMAL + SPEC 0.44-0.88)!")


# ---------------------------------------------------------------------------
# 2. `cobble` — 2048x2048 Anti-Aliased Weathered Warm European Flagstone
# ---------------------------------------------------------------------------
def make_cobble_2k():
    SS = 2048
    img = Image.new("RGB", (SS, SS), (92, 88, 82))
    h_img = Image.new("L", (SS, SS), 55)
    dr = ImageDraw.Draw(img)
    dh = ImageDraw.Draw(h_img)
    rng = random.Random(2026)

    rows, cols = 16, 8
    rh, cw = SS // rows, SS // cols
    for ry in range(rows):
        off = (cw // 2) if (ry % 2 == 1) else 0
        for cx in range(-1, cols + 1):
            x0 = cx * cw + off + 8
            y0 = ry * rh + 8
            x1 = x0 + cw - 16
            y1 = y0 + rh - 16
            # Warm sunlit slate-beige stone palette variance (never sterile monochrome!)
            v = rng.randint(-18, 22)
            warm = rng.randint(-8, 12)
            col = (
                max(0, min(255, 168 + v + warm)),
                max(0, min(255, 170 + v)),
                max(0, min(255, 176 + v - warm // 2)),
            )
            hv = rng.randint(195, 240)
            rad = rng.randint(14, 24)
            dr.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=col)
            dh.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=hv)

    h_img = h_img.filter(ImageFilter.GaussianBlur(2.2))
    n_macro = value_fbm(SS, seed=201, freqs=(4, 8, 16))
    n_fine = value_fbm(SS, seed=202, freqs=(32, 64, 128))
    alb = np.array(img, np.float32)
    h_arr = np.array(h_img, np.float32) / 255.0

    # Strong stone crevice AO + subtle worn top bevel rim + per-stone gloss variation!
    groove = np.clip((0.58 - h_arr) / 0.34, 0.0, 1.0)
    ao = np.clip(1.0 - groove * 0.52, 0.46, 1.0)
    bevel_hi = np.clip(1.0 - np.abs(h_arr - 0.72) / 0.12, 0.0, 1.0) * 16.0
    dirt = value_fbm(SS, seed=203, freqs=(6, 14))
    alb = alb * ao[:, :, None]
    alb[:, :, 0] += bevel_hi + (n_macro - 0.5) * 26.0 + (n_fine - 0.5) * 18.0 - groove * 26.0 + dirt * 8.0
    alb[:, :, 1] += bevel_hi * 0.96 + (n_macro - 0.5) * 22.0 + (n_fine - 0.5) * 16.0 - groove * 16.0 + dirt * 5.0
    alb[:, :, 2] += bevel_hi * 0.92 + (n_macro - 0.5) * 20.0 + (n_fine - 0.5) * 14.0 - groove * 28.0 - dirt * 4.0

    # Per-flagstone specular wear map (0.42..0.60 worn stone faces -> 0.82..0.90 matte mortar dust!)
    stone_wear = value_fbm(SS, seed=209, freqs=(8, 16, 32))
    c_rough = np.clip(0.42 + stone_wear * 0.22 + (1.0 - n_fine) * 0.10 + groove * 0.36, 0.42, 0.88)

    h_tot = np.clip(h_arr * 0.82 + n_fine * 0.14 + n_macro * 0.04, 0.0, 1.0)
    save_rgb(alb, os.path.join(PLAZA_TEX, "cobble_albedo.jpg"), q=92)
    h2n(h_tot, strength=6.5, out_path=os.path.join(PLAZA_TEX, "cobble_normal.jpg"))
    save_gray(c_rough, os.path.join(PLAZA_TEX, "cobble_rough.jpg"))
    print("MADE 2048x2048 AA COBBLE (STRONG AO + NORMAL + SPEC 0.42-0.88)!")


# ---------------------------------------------------------------------------
# 3. `fountain_stone` — Fine Carved Weathered Limestone (NO stretched brick grid!)
# ---------------------------------------------------------------------------
def make_fountain_stone():
    S = 1024
    n1 = value_fbm(S, seed=301, freqs=(4, 8, 16))
    n2 = value_fbm(S, seed=302, freqs=(24, 48, 96))
    yy = np.linspace(0, 1, S, np.float32)[:, None]
    # Subtle soft water dampness & pale moss tint toward bottom
    damp = np.clip((yy - 0.55) / 0.45, 0.0, 1.0) * (0.65 + n1 * 0.35)
    alb = np.zeros((S, S, 3), np.float32)
    alb[:, :, 0] = 220 + (n1 - 0.5) * 26 + (n2 - 0.5) * 16 - damp * 38
    alb[:, :, 1] = 216 + (n1 - 0.5) * 24 + (n2 - 0.5) * 16 - damp * 22
    alb[:, :, 2] = 204 + (n1 - 0.5) * 20 + (n2 - 0.5) * 14 - damp * 44
    h = np.clip(0.5 + (n2 - 0.5) * 0.55 + (n1 - 0.5) * 0.25, 0.0, 1.0)
    save_rgb(alb, os.path.join(PLAZA_TEX, "fountain_stone_albedo.jpg"))
    h2n(h, strength=2.2, out_path=os.path.join(PLAZA_TEX, "fountain_stone_normal.jpg"))
    save_gray(np.clip(0.68 - damp * 0.22 + (1.0 - n2) * 0.14, 0.35, 0.90), os.path.join(PLAZA_TEX, "fountain_stone_rough.jpg"))
    print("MADE 1024x1024 FOUNTAIN LIMESTONE!")


# ---------------------------------------------------------------------------
# 4. `red_brick` — Weathered Terracotta Masonry for Planter Beds!
# ---------------------------------------------------------------------------
def make_red_brick():
    S = 1024
    img = Image.new("RGB", (S, S), (126, 114, 102))
    h_img = Image.new("L", (S, S), 62)
    dr = ImageDraw.Draw(img)
    dh = ImageDraw.Draw(h_img)
    rng = random.Random(404)
    rows, cols = 16, 8
    rh, cw = S // rows, S // cols
    for ry in range(rows):
        off = (cw // 2) if (ry % 2 == 1) else 0
        for cx in range(-1, cols + 1):
            x0, y0 = cx * cw + off + 5, ry * rh + 5
            x1, y1 = x0 + cw - 10, y0 + rh - 10
            vr = rng.randint(-20, 22)
            col = (
                max(0, min(255, 168 + vr)),
                max(0, min(255, 84 + vr // 2 + rng.randint(-8, 8))),
                max(0, min(255, 66 + vr // 3 + rng.randint(-8, 8))),
            )
            dr.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=col)
            dh.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=rng.randint(195, 240))
    h_img = h_img.filter(ImageFilter.GaussianBlur(1.4))
    n1 = value_fbm(S, seed=401, freqs=(6, 16))
    n2 = value_fbm(S, seed=402, freqs=(32, 64))
    alb = np.array(img, np.float32) + (n1[:, :, None] - 0.5) * 26 + (n2[:, :, None] - 0.5) * 18
    h_arr = np.clip(np.array(h_img, np.float32) / 255.0 * 0.8 + n2 * 0.2, 0.0, 1.0)
    save_rgb(alb, os.path.join(PLAZA_TEX, "red_brick_albedo.jpg"))
    h2n(h_arr, strength=3.6, out_path=os.path.join(PLAZA_TEX, "red_brick_normal.jpg"))
    save_gray(np.clip(0.84 + (1.0 - h_arr) * 0.14, 0.72, 0.98), os.path.join(PLAZA_TEX, "red_brick_rough.jpg"))
    print("MADE 1024x1024 RED BRICK!")


# ---------------------------------------------------------------------------
# 5. `soil` — Deep Rich Tilled Dark-Brown Garden Soil!
# ---------------------------------------------------------------------------
def make_soil():
    S = 1024
    n1 = value_fbm(S, seed=501, freqs=(6, 14, 32))
    n2 = value_fbm(S, seed=502, freqs=(48, 96, 192))
    r = np.random.default_rng(503)
    pebbles = (r.random((S, S)) > 0.996).astype(np.float32)
    pebbles = np.array(Image.fromarray((pebbles * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255.0
    alb = np.zeros((S, S, 3), np.float32)
    alb[:, :, 0] = 66 + n1 * 34 + n2 * 18 + pebbles * 70
    alb[:, :, 1] = 46 + n1 * 24 + n2 * 14 + pebbles * 62
    alb[:, :, 2] = 30 + n1 * 18 + n2 * 10 + pebbles * 52
    h = np.clip(n1 * 0.45 + n2 * 0.45 + pebbles * 0.35, 0.0, 1.0)
    save_rgb(alb, os.path.join(PLAZA_TEX, "soil_albedo.jpg"))
    h2n(h, strength=4.2, out_path=os.path.join(PLAZA_TEX, "soil_normal.jpg"))
    save_gray(np.clip(0.88 + (1.0 - n2) * 0.10, 0.80, 0.99), os.path.join(PLAZA_TEX, "soil_rough.jpg"))
    print("MADE 1024x1024 GARDEN SOIL!")


# ---------------------------------------------------------------------------
# 6. `dirt_road` — Warm Country Road Vista Behind North Iron Gate!
# ---------------------------------------------------------------------------
def make_dirt_road():
    S = 1024
    n1 = value_fbm(S, seed=601, freqs=(4, 12, 24))
    n2 = value_fbm(S, seed=602, freqs=(32, 64))
    xx = np.linspace(-1, 1, S, np.float32)[None, :]
    edge_grass = np.clip((np.abs(xx) - 0.62) / 0.38, 0.0, 1.0)[:, :, None]
    dirt = np.stack([168 + n1 * 26 + n2 * 14, 138 + n1 * 22 + n2 * 12, 96 + n1 * 18 + n2 * 10], axis=-1)
    grass = np.stack([88 + n1 * 28, 138 + n1 * 28, 68 + n1 * 18], axis=-1)
    alb = dirt * (1.0 - edge_grass) + grass * edge_grass
    save_rgb(alb, os.path.join(PLAZA_TEX, "dirt_road_albedo.jpg"))
    h2n(np.clip(n1 * 0.5 + n2 * 0.5, 0, 1), strength=2.4, out_path=os.path.join(PLAZA_TEX, "dirt_road_normal.jpg"))
    save_gray(np.clip(0.88 + (1.0 - n2) * 0.10, 0.78, 0.98), os.path.join(PLAZA_TEX, "dirt_road_rough.jpg"))
    print("MADE 1024x1024 COUNTRY DIRT ROAD!")


# ---------------------------------------------------------------------------
# 7. Weathered Patina Refresh on `wood` / `wood_light` + `hazard_stripe` for Generator!
# ---------------------------------------------------------------------------
def refresh_aged_wood_and_hazard():
    for fn, dark_fac in (("wood_albedo.jpg", 0.88), ("wood_light_albedo.jpg", 0.86)):
        p = os.path.join(PLAZA_TEX, fn)
        if not os.path.exists(p):
            continue
        arr = np.array(Image.open(p).convert("RGB"), np.float32)
        S = arr.shape[0]
        n = value_fbm(S, seed=707 if "light" in fn else 708, freqs=(4, 10, 20))
        yy = np.linspace(0, 1, S, np.float32)[:, None]
        # Subtle bottom weathering grime & warm variation (no sterile brand-new wood!)
        patina = np.clip(dark_fac + (n - 0.5) * 0.22 - yy * 0.10, 0.62, 1.05)[:, :, None]
        save_rgb(arr * patina, p, q=92)
    # Aged oak copy for crate/barrel
    p_crate = os.path.join(ENEMY_TEX, "crate_wood_albedo.jpg")
    if os.path.exists(p_crate):
        arr = np.array(Image.open(p_crate).convert("RGB"), np.float32)
        S = arr.shape[0]
        n = value_fbm(S, seed=709, freqs=(4, 10, 20))
        yy = np.linspace(0, 1, S, np.float32)[:, None]
        save_rgb(arr * np.clip(0.84 + (n - 0.5) * 0.24 - yy * 0.12, 0.58, 1.02)[:, :, None], p_crate, q=92)

    # Warning hazard stripes for Zone 2 Laser Gate Generator (`prop_gate_generator.glb`)
    S = 512
    hz = Image.new("RGB", (S, S), (226, 178, 42))
    dr = ImageDraw.Draw(hz)
    for k in range(-S, S * 2, 64):
        dr.polygon([(k, 0), (k + 30, 0), (k + 30 - S // 2, S), (k - S // 2, S)], fill=(30, 32, 40))
    n = value_fbm(S, seed=808, freqs=(8, 24))
    save_rgb(np.array(hz, np.float32) * (0.86 + n[:, :, None] * 0.20), os.path.join(ENEMY_TEX, "hazard_stripe_albedo.jpg"))
    print("AGED WOOD & HAZARD STRIPE READY!")


if __name__ == "__main__":
    make_mosaic_2k()
    make_cobble_2k()
    make_fountain_stone()
    make_red_brick()
    make_soil()
    make_dirt_road()
    refresh_aged_wood_and_hazard()
    print("ALL POLISH-2 PBR TEXTURES COMPLETE!")
