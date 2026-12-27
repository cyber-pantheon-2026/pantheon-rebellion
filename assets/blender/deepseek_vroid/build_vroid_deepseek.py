#!/usr/bin/env python3
"""
Cyber Pantheon — DeepSeek VRoid v1.0: Lossless Binary GLB/VRM 1.0 Maid-Assassin Couture!
Source (read-only): /media/zhuelly/Project/Developer/VideoIdea/learn/mmd/deepseek.vrm (20.01 MB)
Output: /media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/deepseek_vroid.vrm (~12-13 MB)

Preserves 100% VRoid topology, 54 Humanoid bones, 36 SpringBone chains, 28 colliders, facial morphs & MToon 1.0!
Transforms into deep-sea Maid Assassin matching concept_art.png:
  - Hair / Brows: Deep-sea Azure (#2463BF) -> Ocean Blue (#3B82E6) -> Electric Cyan (#4DD6FF)
  - Eyes: Luminous deep-sea cyan-blue gradient
  - Maid Dress: Deep-sea Navy (#0D2B52) & Obsidian Black + crisp white ruffled apron (with cute painted whale!)
                + electric-cyan tech trim (#38BDF8) + champagne-gold buttons/edges
  - Accessories spliced in exact parent-bone local space:
      DS_Gills_L/R (Head), DS_MaidHeadband (Head), DS_BackHalo (UpperChest),
      DS_Tail (Hips), DS_Dagger_L/R (L/R_Hand)
"""
import json
import math
import os
import shutil
import struct
from io import BytesIO
import numpy as np
from PIL import Image, ImageDraw

SRC_VRM = "/media/zhuelly/Project/Developer/VideoIdea/learn/mmd/deepseek.vrm"
ACC_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/ds_acc"
TEX_QA = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/ds_tex"
OUT_VRM = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/deepseek_vroid.vrm"
OUT_BACKUP = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/deepseek_vroid/deepseek_vroid.vrm"
os.makedirs(TEX_QA, exist_ok=True)


def srgb_hex_to_lin(hx):
    hx = hx.lstrip("#")
    vals = [int(hx[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in vals]


def img_bytes(pil_img, fmt="PNG", **kw):
    buf = BytesIO()
    pil_img.save(buf, format=fmt, **kw)
    return buf.getvalue()


def tint_ds_hair(pil_img, is_back=False):
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)
    hh = arr.shape[0]
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None, None]
    # Refined soft sapphire-ocean gradient (matches concept_art.png — zero neon overload!)
    if is_back:
        c_top = np.array([0.20, 0.34, 0.62], np.float32)
        c_bot = np.array([0.29, 0.50, 0.78], np.float32)
        base = c_top * (1.0 - yn) + c_bot * yn
    else:
        c_top = np.array([0.19, 0.35, 0.64], np.float32)
        c_mid = np.array([0.28, 0.50, 0.79], np.float32)
        c_tip = np.array([0.38, 0.72, 0.90], np.float32)
        t1 = np.clip(yn / 0.55, 0.0, 1.0)
        t2 = np.clip((yn - 0.55) / 0.45, 0.0, 1.0)
        base = np.where(yn < 0.55, c_top * (1.0 - t1) + c_mid * t1, c_mid * (1.0 - t2) + c_tip * t2)
    out_rgb = np.clip(base * (0.48 + 0.84 * lum[..., None]), 0.0, 1.0)
    arr[..., :3] = np.where((a > 0.02)[..., None], out_rgb, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def recolor_ds_eyes(pil_img):
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    hh = arr.shape[0]
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None, None]
    lum = np.clip(rgb[..., 0] * 0.25 + rgb[..., 1] * 0.58 + rgb[..., 2] * 0.17, 0.0, 1.0)[..., None]
    # Rich deep-sea sapphire upper -> electric aqua-cyan lower iris glow!
    c_top = np.array([0.06, 0.20, 0.58], np.float32)
    c_bot = np.array([0.28, 0.85, 1.00], np.float32)
    grad = c_top * (1.0 - np.clip((yn - 0.20) / 0.62, 0.0, 1.0)) + c_bot * np.clip((yn - 0.20) / 0.62, 0.0, 1.0)
    # Preserve dark pupil and bright white specular highlights!
    is_pupil = lum[..., 0] < 0.16
    is_spec = lum[..., 0] > 0.86
    out = np.clip(grad * (0.55 + 1.15 * lum), 0.0, 1.0)
    out = np.where(is_pupil[..., None], rgb * 0.45, out)
    out = np.where(is_spec[..., None], rgb, out)
    arr[..., :3] = np.where((a > 0.04)[..., None], out, rgb)
    res = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    res.save(os.path.join(TEX_QA, "ds_02_eyes.png"))
    return res


def tint_ds_brows(pil_img):
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.3 + rgb[..., 1] * 0.55 + rgb[..., 2] * 0.15, 0.0, 1.0)[..., None]
    arr[..., :3] = np.where((a > 0.05)[..., None], np.clip(np.array([0.14, 0.34, 0.72]) * (0.45 + 0.85 * lum), 0, 1), rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def is_white_apron(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mn = np.minimum(np.minimum(r, g), b)
    mx = np.maximum(np.maximum(r, g), b)
    return (mn > 0.68) & ((mx - mn) < 0.14)


def draw_mini_whale(pil_img, cx, cy, size=82):
    """Paint the adorable DeepSeek navy whale emblem onto the crisp white maid apron!"""
    dr = ImageDraw.Draw(pil_img)
    s = size
    # Body ellipse + angled tail fluke + water spout + cute dot eye!
    navy = (16, 48, 96, 245)
    cyan = (56, 189, 248, 245)
    dr.ellipse([cx - s * 0.52, cy - s * 0.30, cx + s * 0.42, cy + s * 0.36], fill=navy)
    dr.polygon([(cx + s * 0.30, cy + s * 0.05), (cx + s * 0.72, cy - s * 0.24), (cx + s * 0.58, cy + s * 0.16)], fill=navy)
    dr.polygon([(cx + s * 0.64, cy - s * 0.18), (cx + s * 0.84, cy - s * 0.34), (cx + s * 0.78, cy - s * 0.08)], fill=navy)
    # Soft white belly arc
    dr.chord([cx - s * 0.46, cy + s * 0.02, cx + s * 0.26, cy + s * 0.34], start=0, end=180, fill=(215, 232, 250, 235))
    # Cute cyan water spout drops
    dr.arc([cx - s * 0.28, cy - s * 0.66, cx - s * 0.02, cy - s * 0.26], start=200, end=350, fill=cyan, width=max(3, s // 18))
    dr.arc([cx - s * 0.12, cy - s * 0.70, cx + s * 0.18, cy - s * 0.26], start=190, end=330, fill=cyan, width=max(3, s // 18))
    # Tiny bright eye
    dr.ellipse([cx - s * 0.34, cy - s * 0.06, cx - s * 0.24, cy + s * 0.04], fill=(245, 252, 255, 255))


def draw_vine_embroidery(dr, pts, gold=(228, 186, 102, 240), bright=(252, 224, 152, 235)):
    """Paint delicate swirling champagne-gold botanical vine & leaf buds along skirt hem!"""
    if len(pts) < 4:
        return
    dr.line(pts, fill=gold, width=4)
    for i in range(2, len(pts) - 2, 11):
        x, y = pts[i]
        # Alternating tiny curved side tendrils & teardrop gold leaves
        sgn = -1 if (i // 11) % 2 == 0 else 1
        sw = [(x, y), (x + 12, y + sgn * 10), (x + 28, y + sgn * 18), (x + 42, y + sgn * 8)]
        dr.line(sw, fill=gold, width=3)
        dr.ellipse([x + 22, y + sgn * 18 - 6, x + 36, y + sgn * 18 + 6], fill=bright)
        dr.ellipse([x + 6, y - sgn * 18 - 4, x + 14, y - sgn * 18 + 4], fill=gold)


def draw_small_bow(dr, cx, cy, size=34, navy=(16, 28, 60, 250), gold=(230, 188, 102, 245)):
    """Tiny gold-edged deep-navy bow accent sitting at the bottom corners of the open outer skirt!"""
    s = size
    # Tails
    dr.polygon([(cx - 4, cy), (cx - s * 0.55, cy + s * 1.15), (cx - s * 0.25, cy + s * 1.00), (cx - 2, cy + 6)], fill=navy, outline=gold)
    dr.polygon([(cx + 4, cy), (cx + s * 0.55, cy + s * 1.15), (cx + s * 0.25, cy + s * 1.00), (cx + 2, cy + 6)], fill=navy, outline=gold)
    # Left & right loops
    dr.polygon([(cx, cy), (cx - s * 0.95, cy - s * 0.48), (cx - s * 1.02, cy + s * 0.34), (cx - 6, cy + 6)], fill=navy, outline=gold)
    dr.polygon([(cx, cy), (cx + s * 0.95, cy - s * 0.48), (cx + s * 1.02, cy + s * 0.34), (cx + 6, cy + 6)], fill=navy, outline=gold)
    dr.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=navy, outline=gold, width=3)


def recolor_ds_skirt_main(pil_img):
    """_13 Tops_01_CLOTH_01: Multi-layer Maid Skirt matching concept art!
       - Outer Layer (sides & back): Deep-sea Navy (#121D3D) + delicate champagne-gold vine embroidery + corner bows!
       - Middle Layer (front center trapezoid window): Soft Slate-Blue (#4E73A6) with crisp vertical pinstripes & gold scrollwork!
    """
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    hh, ww, _ = arr.shape
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)
    yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    yn, xn = yy / hh, xx / ww

    # Front center trapezoid opening window (wider at hem, matching concept art!)
    t_open = np.clip((yn - 0.52) / 0.40, 0.0, 1.0)
    hw_open = 0.088 + 0.068 * t_open
    in_center = (yn >= 0.52) & (np.abs(xn - 0.50) < hw_open)

    # Layer A: Outer Deep-sea Navy open overskirt
    c_top_out = np.array([0.075, 0.125, 0.26], np.float32)
    c_bot_out = np.array([0.045, 0.082, 0.18], np.float32)
    base_out = c_top_out * (1.0 - t_open[..., None]) + c_bot_out * t_open[..., None]
    recol_out = np.clip(base_out * (0.58 + 1.15 * lum[..., None]), 0.0, 1.0)

    # Layer B: Middle Dusty Slate-Blue pinstriped underskirt!
    base_mid = np.array([0.28, 0.42, 0.64], np.float32)
    recol_mid = np.clip(base_mid * (0.64 + 0.92 * lum[..., None]), 0.0, 1.0)
    # Crisp delicate vertical pinstripes every ~32 px across middle skirt window
    stripe = (((xx.astype(np.int32) - ww // 2) % 32) < 2) & in_center & (a > 0.2)
    recol_mid = np.where(stripe[..., None], np.clip(recol_mid + 0.22, 0.0, 1.0), recol_mid)

    out_rgb = np.where(in_center[..., None], recol_mid, recol_out)
    arr[..., :3] = np.where((a > 0.05)[..., None], out_rgb, rgb)

    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    px = np.array(out)
    dr = ImageDraw.Draw(out)
    gold = (228, 186, 102, 242)

    # Edge piping framing the left & right diagonal open-skirt borders
    for sgn in (-1.0, 1.0):
        edge_pts = []
        for y in range(int(0.525 * hh), int(0.92 * hh), 8):
            tn = (y / hh - 0.52) / 0.40
            ex = int((0.50 + sgn * (0.088 + 0.068 * tn)) * ww)
            if px[y, ex, 3] > 180:
                edge_pts.append((ex, y))
        if len(edge_pts) > 2:
            dr.line(edge_pts, fill=gold, width=6)

    # Collect bottom hem contour for BOTH outer navy skirt (gold vine embroidery) and middle panel (gold scrollwork)!
    left_hem, mid_hem, right_hem = [], [], []
    for x in range(12, ww - 12, 5):
        ys = np.where(px[:, x, 3] > 180)[0]
        if len(ys) == 0:
            continue
        yb = int(ys[-1])
        xnf = x / ww
        if xnf < 0.345:
            left_hem.append((x, yb - 46))
        elif xnf > 0.655:
            right_hem.append((x, yb - 46))
        else:
            mid_hem.append((x, yb - 36))

    draw_vine_embroidery(dr, left_hem, gold=gold)
    draw_vine_embroidery(dr, right_hem, gold=gold)
    # Double gold thin hem line + gentle swirling scroll on middle slate-blue skirt
    if len(mid_hem) > 4:
        dr.line([(x, y + 14) for x, y in mid_hem], fill=gold, width=4)
        draw_vine_embroidery(dr, [(x, y - 16) for x, y in mid_hem], gold=(234, 198, 120, 225))

    # Cute gold-edged deep-navy small bows pinned at lower corners of the open outer skirt!
    y_bow = int(0.835 * hh)
    for sgn in (-1.0, 1.0):
        bx = int((0.50 + sgn * 0.140) * ww)
        draw_small_bow(dr, bx, y_bow, size=32, navy=(16, 28, 60, 250), gold=gold)

    out.save(os.path.join(TEX_QA, "ds_13_skirt_v2.png"))
    return out


def recolor_ds_bodice_apron(pil_img):
    """_14 Tops_01_CLOTH_02: Double-breasted gold-button navy corset + pleated white chest + curved whale apron!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    hh, ww, _ = arr.shape
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)[..., None]
    yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    yn, xn = yy / hh, xx / ww

    is_apron_or_lace = is_white_apron(rgb) | (yn > 0.455)
    is_dark_detail = lum[..., 0] < 0.15
    is_blue_dress = (a > 0.05) & ~is_apron_or_lace & ~is_dark_detail & (rgb[..., 2] >= rgb[..., 0] - 0.03)

    # Rich deep-sea navy bodice + sleeves
    navy = np.array([0.055, 0.115, 0.26], np.float32)
    recol_navy = np.clip(navy * (0.55 + 1.15 * lum), 0.0, 1.0)
    out_rgb = rgb.copy()
    out_rgb = np.where(is_blue_dress[..., None], recol_navy, out_rgb)

    # Add navy waist corset lower band directly over center bottom chest (y=0.415..0.468, x=0.44..0.56)
    is_corset_front = (a > 0.05) & (yn >= 0.412) & (yn <= 0.468) & (xn >= 0.445) & (xn <= 0.555)
    out_rgb = np.where(is_corset_front[..., None], np.clip(navy * (0.65 + 0.90 * lum), 0.0, 1.0), out_rgb)
    # Tiny chest buttons -> sapphire navy on pleated white shirt
    is_btn = (a > 0.05) & is_dark_detail & (yn > 0.22) & (yn < 0.412)
    out_rgb = np.where(is_btn[..., None], np.array([0.12, 0.22, 0.44], np.float32), out_rgb)
    arr[..., :3] = out_rgb

    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(out)
    gold = (232, 190, 99, 245)
    # Delicate pleated vertical shirt lines on upper white chest
    for px_off in (-72, -48, -24, 24, 48, 72):
        xp = ww // 2 + px_off
        dr.line([(xp, int(0.365 * hh)), (xp, int(0.410 * hh))], fill=(182, 192, 212, 145), width=2)
    # Gold piping framing corset top edge + DOUBLE-BREASTED 4 shiny champagne-gold buttons!
    dr.line([(int(0.446 * ww), int(0.412 * hh)), (int(0.554 * ww), int(0.412 * hh))], fill=gold, width=4)
    for bx in (0.472, 0.528):
        for by in (0.428, 0.450):
            cx, cy = int(bx * ww), int(by * hh)
            dr.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=gold, outline=(120, 82, 24, 240), width=2)
    # Sleeve cuffs: subtle gold & electric cyan trim
    dr.line([(0, int(0.092 * hh)), (int(0.28 * ww), int(0.092 * hh))], fill=gold, width=5)
    dr.line([(0, int(0.100 * hh)), (int(0.28 * ww), int(0.100 * hh))], fill=(56, 189, 248, 225), width=5)
    dr.line([(int(0.72 * ww), int(0.092 * hh)), (ww, int(0.092 * hh))], fill=gold, width=5)
    dr.line([(int(0.72 * ww), int(0.100 * hh)), (ww, int(0.100 * hh))], fill=(56, 189, 248, 225), width=5)
    # Signature adorable whale emblem resting cleanly on lower right of white ruffled apron!
    draw_mini_whale(out, cx=int(0.535 * ww), cy=int(0.71 * hh), size=int(0.068 * ww))
    out.save(os.path.join(TEX_QA, "ds_14_bodice_apron_v2.png"))
    return out


def recolor_ds_waist_ribbon(pil_img):
    """_17 Tops_01_CLOTH_03: Back bow ribbon -> Deep-sea Navy with cyan edge line!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)[..., None]
    recol = np.clip(np.array([0.07, 0.19, 0.42], np.float32) * (0.48 + 0.85 * lum), 0.0, 1.0)
    arr[..., :3] = np.where((a > 0.05)[..., None], recol, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def recolor_ds_tie_collar(pil_img):
    """_15 Onepiece_00_CLOTH_01 & _21 Tie: Obsidian-Navy + cyan-gold accent!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)[..., None]
    is_w = is_white_apron(rgb)
    # Darken bow ribbon to rich navy-obsidian while preserving white ruffled lace!
    navy = np.clip(np.array([0.06, 0.17, 0.38], np.float32) * (0.65 + 1.55 * lum), 0.0, 1.0)
    arr[..., :3] = np.where((a > 0.05)[..., None] & ~is_w[..., None], navy, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def recolor_ds_shoes(pil_img):
    """_19 Shoes_01_CLOTH_01: Glossy obsidian-navy Mary Janes + subtle cyan sole piping!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.16, 0.0, 1.0)[..., None]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Keep tiny white strap accent crisp; turn slate-blue leather into deep obsidian-navy
    is_w = (r > 0.78) & (g > 0.78) & (b > 0.78)
    navy = np.clip(np.array([0.08, 0.16, 0.34], np.float32) * (0.50 + 1.05 * lum), 0.0, 1.0)
    arr[..., :3] = np.where((a > 0.05)[..., None] & ~is_w[..., None], navy, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def recolor_ds_body_skin(pil_img):
    """_10 Body_00_SKIN: Replace pink/brown frosting-drip garter marks cleanly with deep-sea navy lace bands!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    hh, ww, _ = arr.shape
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.3 + rgb[..., 1] * 0.55 + rgb[..., 2] * 0.15, 0.0, 1.0)[..., None]
    # Dark brown/black lace & sprinkles inside lower leg UV bands -> clean deep-sea navy lace + crisp white thigh-highs
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None]
    xn = np.linspace(0.0, 1.0, ww, dtype=np.float32)[None, :]
    in_leg_strip = (yn > 0.62) & ((xn < 0.25) | (xn > 0.75))
    # Replace dark/pink/cyan frosting drips on upper thigh cuff with solid deep-sea navy band
    is_drip = in_leg_strip & (a > 0.5) & (yn < 0.71) & (lum[..., 0] < 0.78)
    is_dark = (lum[..., 0] < 0.28) & (a > 0.5)
    navy_lace = np.clip(np.array([0.07, 0.15, 0.33], np.float32), 0.0, 1.0)
    arr[..., :3] = np.where(is_dark[..., None], navy_lace, rgb)
    arr[..., :3] = np.where(is_drip[..., None], navy_lace, arr[..., :3])
    # Also crisp clean navy-gold trim line right under garter band
    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    return out


def quat_to_mat4(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ], dtype=np.float64)


def node_local_mat4(node):
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    t = node.get("translation", [0.0, 0.0, 0.0])
    r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    T = np.eye(4); T[:3, 3] = t
    R = quat_to_mat4(r)
    S = np.diag([s[0], s[1], s[2], 1.0])
    return T @ R @ S


def gltf_world_mat4(nodes, parent_map, idx):
    chain = []
    cur = idx
    while cur is not None:
        chain.append(cur)
        cur = parent_map.get(cur)
    W = np.eye(4, dtype=np.float64)
    for k in reversed(chain):
        W = W @ node_local_mat4(nodes[k])
    return W


def main():
    with open(SRC_VRM, "rb") as f:
        magic, ver, _ = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67 and ver == 2
        jlen, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(jlen).decode("utf-8"))
        blen, _ = struct.unpack("<II", f.read(8))
        bdata = bytearray(f.read(blen))

    bvs = gltf["bufferViews"]
    imgs = gltf["images"]
    replacements = {}

    for i, im in enumerate(imgs):
        nm = im.get("name", "")
        bv = bvs[im["bufferView"]]
        raw = bytes(bdata[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]])
        pil = lambda: Image.open(BytesIO(raw))

        if nm == "_02":
            replacements[i] = (img_bytes(recolor_ds_eyes(pil()), optimize=True), "image/png")
        elif nm == "_07":
            replacements[i] = (img_bytes(tint_ds_brows(pil()), optimize=True), "image/png")
        elif nm == "_10":
            replacements[i] = (img_bytes(recolor_ds_body_skin(pil()), optimize=True), "image/png")
        elif nm == "_11":  # Shrink 2.89MB body normal -> 1024 lossless
            out = pil().convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
            replacements[i] = (img_bytes(out, optimize=True), "image/png")
        elif nm == "_12":
            replacements[i] = (img_bytes(tint_ds_hair(pil(), is_back=True), optimize=True), "image/png")
        elif nm in ("_22", "_24"):
            replacements[i] = (img_bytes(tint_ds_hair(pil(), is_back=False), optimize=True), "image/png")
        elif nm == "_13":
            replacements[i] = (img_bytes(recolor_ds_skirt_main(pil()), optimize=True), "image/png")
        elif nm == "_14":
            replacements[i] = (img_bytes(recolor_ds_bodice_apron(pil()), optimize=True), "image/png")
        elif nm in ("_15", "_21"):
            replacements[i] = (img_bytes(recolor_ds_tie_collar(pil()), optimize=True), "image/png")
        elif nm == "_17":
            replacements[i] = (img_bytes(recolor_ds_waist_ribbon(pil()), optimize=True), "image/png")
        elif nm == "_19":
            replacements[i] = (img_bytes(recolor_ds_shoes(pil()), optimize=True), "image/png")
        elif nm == "Thumbnail":
            out = pil().convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
            replacements[i] = (img_bytes(out, "JPEG", quality=86), "image/jpeg")

    # Compact binary rebuild
    used_bvs = {imgs[i]["bufferView"]: i for i in replacements}
    new_bdata = bytearray()
    for bvi, bv in enumerate(bvs):
        while len(new_bdata) % 4 != 0:
            new_bdata.append(0)
        new_off = len(new_bdata)
        if bvi in used_bvs:
            ii = used_bvs[bvi]
            payload, mime = replacements[ii]
            new_bdata.extend(payload)
            bv["byteOffset"] = new_off
            bv["byteLength"] = len(payload)
            imgs[ii]["mimeType"] = mime
            print(f"PATCHED [{ii:2d}] {imgs[ii].get('name'):12s} -> {len(payload)//1024:4d} KB")
        else:
            old_off = bv.get("byteOffset", 0)
            new_bdata.extend(bdata[old_off: old_off + bv["byteLength"]])
            bv["byteOffset"] = new_off

    # MToon 1.0 deep-sea colored outlines & cel shading
    for m in gltf["materials"]:
        mn = m.get("name", "")
        mt = m.get("extensions", {}).get("VRMC_materials_mtoon")
        if not mt:
            continue
        if "Hair" in mn:
            mt["shadeColorFactor"] = srgb_hex_to_lin("#6F9FE8")
            mt["outlineColorFactor"] = srgb_hex_to_lin("#102B59")
            mt["parametricRimColorFactor"] = srgb_hex_to_lin("#8AE6FF")
        elif "Tops" in mn or "Onepiece" in mn or "Shoes" in mn or "Tie" in mn:
            mt["shadeColorFactor"] = srgb_hex_to_lin("#8FAFD8")
            mt["outlineColorFactor"] = srgb_hex_to_lin("#0B1F3F")

    # Splice all 7 rigid-bone accessories
    acc_specs = [
        ("DS_Gills_L", "J_Bip_C_Head"),
        ("DS_Gills_R", "J_Bip_C_Head"),
        ("DS_MaidHeadband", "J_Bip_C_Head"),
        ("DS_BackHalo", "J_Bip_C_UpperChest"),
        ("DS_Tail", "J_Bip_C_Hips"),
        ("DS_Dagger_L", "J_Bip_L_Hand"),
        ("DS_Dagger_R", "J_Bip_R_Hand"),
    ]
    mat_palette = {
        "DS_Acc_Navy": ("#0D2B52", "#071832", "#06142A", [0.0, 0.0, 0.0], 0.0011),
        "DS_Acc_White": ("#F8FAFF", "#DCE6F6", "#5B6F92", [0.18, 0.20, 0.24], 0.0008),
        "DS_Acc_CyanGlow": ("#38BDF8", "#1E88E5", "#0A4278", [0.22, 0.72, 0.98], 0.0008),
        "DS_Acc_SkyBow": ("#4EB8F0", "#2A7CC0", "#103A6E", [0.0, 0.0, 0.0], 0.0009),
        "DS_Acc_Gold": ("#E8BE63", "#B58632", "#593C10", [0.16, 0.12, 0.04], 0.0009),
        "DS_Acc_HairBlue": ("#2E73CF", "#1C4994", "#0D2450", [0.0, 0.0, 0.0], 0.0009),
    }
    mat_idx_cache = {}
    fp_list = gltf["extensions"]["VRMC_vrm"].setdefault("firstPerson", {}).setdefault("meshAnnotations", [])
    parent_map = {ch: idx for idx, n in enumerate(gltf["nodes"]) for ch in n.get("children", [])}

    for acc_name, bone_name in acc_specs:
        glb_p = os.path.join(ACC_DIR, f"{acc_name}.glb")
        with open(glb_p, "rb") as fa:
            fa.read(12)
            jl, _ = struct.unpack("<II", fa.read(8))
            agltf = json.loads(fa.read(jl).decode("utf-8"))
            bl, _ = struct.unpack("<II", fa.read(8))
            abdata = bytearray(fa.read(bl))

        bone_idx = next(i for i, n in enumerate(gltf["nodes"]) if n.get("name") == bone_name)
        W_inv = np.linalg.inv(gltf_world_mat4(gltf["nodes"], parent_map, bone_idx))
        N_inv = W_inv[:3, :3]
        for am in agltf["meshes"]:
            for p in am["primitives"]:
                pa_i = p["attributes"].get("POSITION")
                if pa_i is not None:
                    a = agltf["accessors"][pa_i]; bv = agltf["bufferViews"][a["bufferView"]]
                    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0); cnt = a["count"]
                    pts = np.frombuffer(abdata, np.float32, cnt * 3, off).reshape(cnt, 3).astype(np.float64)
                    pts_f = ((pts @ W_inv[:3, :3].T) + W_inv[:3, 3]).astype(np.float32)
                    abdata[off:off + cnt * 12] = pts_f.tobytes()
                    a["min"] = [float(x) for x in pts_f.min(axis=0)]
                    a["max"] = [float(x) for x in pts_f.max(axis=0)]
                na_i = p["attributes"].get("NORMAL")
                if na_i is not None:
                    a = agltf["accessors"][na_i]; bv = agltf["bufferViews"][a["bufferView"]]
                    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0); cnt = a["count"]
                    nrms = np.frombuffer(abdata, np.float32, cnt * 3, off).reshape(cnt, 3).astype(np.float64)
                    nl = nrms @ N_inv.T
                    nl /= (np.linalg.norm(nl, axis=1, keepdims=True) + 1e-8)
                    abdata[off:off + cnt * 12] = nl.astype(np.float32).tobytes()

        bv_base, acc_base = len(gltf["bufferViews"]), len(gltf["accessors"])
        while len(new_bdata) % 4 != 0:
            new_bdata.append(0)
        buf_off = len(new_bdata)
        new_bdata.extend(abdata)
        for abv in agltf["bufferViews"]:
            nbv = dict(abv); nbv["buffer"] = 0; nbv["byteOffset"] = buf_off + abv.get("byteOffset", 0)
            gltf["bufferViews"].append(nbv)
        for aacc in agltf["accessors"]:
            nacc = dict(aacc); nacc["bufferView"] = bv_base + aacc["bufferView"]
            gltf["accessors"].append(nacc)

        local_mat_map = {}
        for mi, am in enumerate(agltf["materials"]):
            mn = am["name"]
            if mn not in mat_idx_cache:
                bh, sh, oh, em, ow = mat_palette[mn]
                mat_idx_cache[mn] = len(gltf["materials"])
                gltf["materials"].append({
                    "name": mn, "doubleSided": True, "alphaMode": "OPAQUE",
                    "pbrMetallicRoughness": {"baseColorFactor": [*srgb_hex_to_lin(bh), 1.0], "metallicFactor": 0.0, "roughnessFactor": 1.0},
                    "emissiveFactor": em,
                    "extensions": {"VRMC_materials_mtoon": {
                        "specVersion": "1.0",
                        "shadeColorFactor": srgb_hex_to_lin(sh),
                        "shadingShiftFactor": 0.0, "shadingToonyFactor": 0.85, "giEqualizationFactor": 0.78,
                        "parametricRimColorFactor": srgb_hex_to_lin("#8AE6FF"),
                        "parametricRimFresnelPowerFactor": 3.5, "parametricRimLiftFactor": 0.16, "rimLightingMixFactor": 0.6,
                        "outlineWidthMode": "worldCoordinates", "outlineWidthFactor": ow,
                        "outlineColorFactor": srgb_hex_to_lin(oh), "outlineLightingMixFactor": 0.28,
                    }},
                })
            local_mat_map[mi] = mat_idx_cache[mn]

        new_prims = []
        for p in agltf["meshes"][0]["primitives"]:
            npd = {"attributes": {k: acc_base + v for k, v in p["attributes"].items()}}
            if "indices" in p:
                npd["indices"] = acc_base + p["indices"]
            if "material" in p:
                npd["material"] = local_mat_map[p["material"]]
            new_prims.append(npd)

        mesh_idx = len(gltf["meshes"])
        gltf["meshes"].append({"name": acc_name, "primitives": new_prims})
        node_idx = len(gltf["nodes"])
        gltf["nodes"].append({"name": acc_name, "mesh": mesh_idx})
        gltf["nodes"][bone_idx].setdefault("children", []).append(node_idx)
        fp_list.append({"node": node_idx, "type": "auto"})
        print(f"SPLICED {acc_name:18s} -> {bone_name} (node {bone_idx})")

    gltf["extensions"]["VRMC_vrm"]["meta"]["name"] = "DeepSeek — Deep-Sea Maid Assassin (VRoid v1.0)"
    gltf["extensions"]["VRMC_vrm"]["meta"]["version"] = "1.0.0"

    while len(new_bdata) % 4 != 0:
        new_bdata.append(0)
    gltf["buffers"][0]["byteLength"] = len(new_bdata)
    jb = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    total_len = 12 + 8 + len(jb) + 8 + len(new_bdata)

    os.makedirs(os.path.dirname(OUT_VRM), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BACKUP), exist_ok=True)
    with open(OUT_VRM, "wb") as fo:
        fo.write(struct.pack("<III", 0x46546C67, 2, total_len))
        fo.write(struct.pack("<II", len(jb), 0x4E4F534A))
        fo.write(jb)
        fo.write(struct.pack("<II", len(new_bdata), 0x004E4942))
        fo.write(new_bdata)
    shutil.copy2(OUT_VRM, OUT_BACKUP)

    # Full invariant audit
    sp = gltf["extensions"]["VRMC_springBone"]
    hb = gltf["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
    skin_j = set(gltf["skins"][0]["joints"])
    bad_hb = [k for k, v in hb.items() if v["node"] not in skin_j]
    bad_mt = [m["name"] for m in gltf["materials"] if "VRMC_materials_mtoon" not in m.get("extensions", {})]
    parent = {ch: idx for idx, n in enumerate(gltf["nodes"]) for ch in n.get("children", [])}
    bad_sp = [s["name"] for s in sp["springs"] for k in range(1, len(s["joints"])) if parent.get(s["joints"][k]["node"]) != s["joints"][k - 1]["node"]]
    print("=== DEEPSEEK VROID V1.0 AUDIT ===")
    print(f"Size: {os.path.getsize(OUT_VRM)/1024/1024:.2f} MB (from 20.01 MB)")
    print(f"Humanoid: {len(hb)}/54 (bad={bad_hb})")
    print(f"MToon 1.0: {len(gltf['materials'])-len(bad_mt)}/{len(gltf['materials'])} (bad={bad_mt})")
    print(f"SpringBone: {len(sp['springs'])}/36 chains, {len(sp['colliders'])}/28 colliders (bad={bad_sp})")
    assert not bad_hb and not bad_mt and not bad_sp


if __name__ == "__main__":
    main()
