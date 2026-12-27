"""
Cyber Pantheon — 《Pantheon Rebellion》 Freedom Plaza POLISH-2 Edition (`freedom_plaza.glb`)
Fixes ALL 7 visual issues from user real-engine screenshots (`kix.yryjvo9w6kwd` .. `kix.b3r7bq3je98g`):
  1. Medieval Wrought-Iron Double-Leaf Arched Gate (`North_Iron_Gate`) sealing stone piers 100% +
     winding dirt country road, fenceposts, layered hills & 22 trees/cypresses behind the gate!
  2. Eliminates giant protruding/floating white tower cylinders (`kix.ylmptk8c09aq`) by moving turrets
     cleanly onto cantilevered stone-corbeled upper corners (side-rear, z >= base_h).
  3. Seals ALL inter-building courtyard gaps (`kix.xp7wpsb9j9f5`) with continuous ashlar stone walls,
     arched oak alley gates & ivy shrubs — ZERO open green lawn leaks!
  4. Rebuilds ALL flower beds (`kix.q7k6cpympnux`) with weathered red-brick PBR masonry + tilled
     dark-brown soil PBR + curved green leaf tufts & multi-petal flowers (ZERO candy cubes!).
  5. Rebuilds Fountain (`kix.ml59s7kixqb6`) with fine limestone PBR, true conformal lathe UVs,
     8 crisp bronze lion-head water spouts, and standalone `Fountain_TopCrystal` object for VFX!
  6. Rebuilds Streetlamps (`kix.1p2mmyr66ge1`) with fluted bases, smooth gooseneck scroll arm +
     S-scroll brace, hexagonal open-cage iron lantern, translucent glass (`alpha=0.32`) & inner bulb!
  7. Uses 2048x2048 2x-supersampled anti-aliased `mosaic` & `cobble` PBRs (`kix.b3r7bq3je98g`).
"""
import math
import os
import random
import sys
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
import build_freedom_plaza_aaa as base
import build_freedom_plaza_polish as p1

OUT_BLEND = os.path.join(SCRIPT_DIR, "freedom_plaza_polish2.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/freedom_plaza.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/plaza_polish2_qa"
os.makedirs(QA_DIR, exist_ok=True)


def add_lathe_conformal(bm, uv, profile_rz, segs=32, center=(0, 0, 0), mat_idx=0, u_rep=3.0, v_scale=0.65):
    """Smooth revolved profile with TRUE cylindrical conformal UVs (ZERO stretched bricks!)."""
    cx, cy, cz = center
    rings = []
    arc = [0.0]
    for i in range(1, len(profile_rz)):
        dr = profile_rz[i][0] - profile_rz[i - 1][0]
        dz = profile_rz[i][1] - profile_rz[i - 1][1]
        arc.append(arc[-1] + math.hypot(dr, dz))
    for r, z in profile_rz:
        rings.append([
            bm.verts.new((cx + math.cos(i * 2 * math.pi / segs) * r,
                          cy + math.sin(i * 2 * math.pi / segs) * r,
                          cz + z))
            for i in range(segs)
        ])
    for k in range(len(rings) - 1):
        v0, v1 = arc[k] * v_scale, arc[k + 1] * v_scale
        for i in range(segs):
            i2 = (i + 1) % segs
            u0, u1 = (i / segs) * u_rep, ((i + 1) / segs) * u_rep
            f = bm.faces.new([rings[k][i], rings[k][i2], rings[k + 1][i2], rings[k + 1][i]])
            f.material_index = mat_idx
            for lp, co in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                lp[uv].uv = co


def add_leaf_tuft(bm, center, scale=1.0, n_blades=7, mat_idx=0, seed=0):
    """Organic arching tapered fern/shrub leaf cluster (NO plastic cubes!)."""
    r = random.Random(seed)
    cx, cy, cz = center
    for i in range(n_blades):
        ang = i * (2 * math.pi / n_blades) + r.uniform(-0.22, 0.22)
        blen = scale * r.uniform(0.24, 0.36)
        bw = scale * r.uniform(0.055, 0.085)
        bh = scale * r.uniform(0.18, 0.30)
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = -sa * bw, ca * bw
        v0 = bm.verts.new((cx + px * 0.4, cy + py * 0.4, cz))
        v1 = bm.verts.new((cx - px * 0.4, cy - py * 0.4, cz))
        v2 = bm.verts.new((cx + ca * blen * 0.55 - px, cy + sa * blen * 0.55 - py, cz + bh * 0.85))
        v3 = bm.verts.new((cx + ca * blen * 0.55 + px, cy + sa * blen * 0.55 + py, cz + bh * 0.85))
        vt = bm.verts.new((cx + ca * blen, cy + sa * blen, cz + bh * 0.55))
        bm.faces.new([v0, v1, v2, v3]).material_index = mat_idx
        bm.faces.new([v3, v2, vt]).material_index = mat_idx


def add_blossom(bm, center, r_pet=0.058, mat_petal=1, mat_core=4, mat_stem=0, stem_h=0.14):
    """Lightweight crisp multi-petal flower head (10x leaner tris, softer anime petals!)."""
    cx, cy, cz = center
    base.add_cyl(bm, (cx, cy, cz + stem_h * 0.5), 0.011, 0.008, stem_h, segs=4, mat_idx=mat_stem)
    hz = cz + stem_h
    for i in range(5):
        a = i * (2 * math.pi / 5.0)
        ca, sa = math.cos(a), math.sin(a)
        px, py = -sa * r_pet * 0.42, ca * r_pet * 0.42
        v0 = bm.verts.new((cx + ca * r_pet * 0.16 + px * 0.4, cy + sa * r_pet * 0.16 + py * 0.4, hz))
        v1 = bm.verts.new((cx + ca * r_pet * 0.16 - px * 0.4, cy + sa * r_pet * 0.16 - py * 0.4, hz))
        v2 = bm.verts.new((cx + ca * r_pet * 1.15 - px, cy + sa * r_pet * 1.15 - py, hz + 0.022))
        v3 = bm.verts.new((cx + ca * r_pet * 1.15 + px, cy + sa * r_pet * 1.15 + py, hz + 0.022))
        bm.faces.new([v0, v1, v2, v3]).material_index = mat_petal
    base.add_cyl(bm, (cx, cy, hz + 0.016), r_pet * 0.28, r_pet * 0.18, 0.022, segs=5, mat_idx=mat_core)


# ---------------------------------------------------------------------------
# 1. Rebuilt Fountain (Fine Limestone PBR, Conformal UVs, Bronze Spouts & Standalone Crystal!)
# ---------------------------------------------------------------------------
def build_fountain_polish2(col, M):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    # 0=fountain_stone, 1=stone_trim, 2=bronze, 3=iron

    base_prof = [
        (3.46, 0.00), (3.44, 0.16), (3.18, 0.24), (3.12, 0.36),
        (2.86, 0.44), (2.78, 0.60), (2.86, 0.80), (2.96, 0.96),
        (2.74, 1.06), (2.52, 1.02), (2.34, 0.86), (2.28, 0.50), (0.68, 0.46)
    ]
    add_lathe_conformal(bm, uv, base_prof, segs=36, mat_idx=0, u_rep=6.0, v_scale=0.55)
    tier1_prof = [
        (0.76, 0.46), (0.62, 0.72), (0.46, 1.08), (0.52, 1.38),
        (0.42, 1.56), (0.98, 1.72), (1.38, 1.92), (1.46, 2.02),
        (1.36, 2.08), (1.24, 1.96), (0.28, 1.88)
    ]
    add_lathe_conformal(bm, uv, tier1_prof, segs=36, mat_idx=0, u_rep=4.0, v_scale=0.62)
    tier2_prof = [
        (0.38, 1.88), (0.24, 2.24), (0.30, 2.52), (0.22, 2.74),
        (0.62, 2.94), (0.82, 3.08), (0.76, 3.16), (0.66, 3.06), (0.14, 2.98)
    ]
    add_lathe_conformal(bm, uv, tier2_prof, segs=32, mat_idx=0, u_rep=3.0, v_scale=0.70)
    # Gilded ornate finial collar pedestal holding standalone TopCrystal!
    add_lathe_conformal(bm, uv, [(0.24, 2.98), (0.20, 3.18), (0.12, 3.44), (0.18, 3.54), (0.09, 3.60)],
                        segs=16, mat_idx=2, u_rep=2.0, v_scale=1.0)

    # 8 Crisp Carved Octagonal Bronze Lion-Head Water Spouts (ZERO chunky smooth-shaded gold blobs!)
    for i in range(8):
        a = i * math.pi / 4.0
        ca, sa = math.cos(a), math.sin(a)
        # Stone plinth pilaster flush against outer basin curve
        base.add_bev_box(bm, (ca * 2.86, sa * 2.86, 0.72), (0.22, 0.34, 0.42), rot=(0, 0, a), mat_idx=1, bevel=0.03)
        # Carved dark bronze shield medallion + iron collar + projecting spout pipe
        base.add_cyl(bm, (ca * 2.99, sa * 2.99, 0.74), 0.14, 0.12, 0.08, segs=8, rot=(0, math.pi / 2, a), mat_idx=2)
        base.add_cyl(bm, (ca * 3.06, sa * 3.06, 0.73), 0.055, 0.042, 0.18, segs=8, rot=(0, math.radians(102), a), mat_idx=3)
        base.add_cyl(bm, (ca * 3.12, sa * 3.12, 0.72), 0.062, 0.062, 0.04, segs=8, rot=(0, math.radians(102), a), mat_idx=2)

    base.finish_bm("Plaza_Fountain", bm, [M["fountain_stone"], M["stone_trim"], M["bronze"], M["iron"]],
                   col, auto_uv=False, smooth=False)  # Crisp stone edges & carved bronze bevels!

    # Standalone `Fountain_TopCrystal` (sharp double-pyramid mana crystal + brass ring for frontend VFX!)
    bmc = bmesh.new()
    top_v = bmc.verts.new((0, 0, 4.46))
    bot_v = bmc.verts.new((0, 0, 3.68))
    mid_ring = [bmc.verts.new((math.cos(i * math.pi / 3.0) * 0.22, math.sin(i * math.pi / 3.0) * 0.22, 4.06)) for i in range(6)]
    for i in range(6):
        i2 = (i + 1) % 6
        bmc.faces.new([mid_ring[i], mid_ring[i2], top_v]).material_index = 0
        bmc.faces.new([mid_ring[i2], mid_ring[i], bot_v]).material_index = 0
    # Orbiting tilted golden brass rune collar ring
    ring_pts = [(math.cos(2 * math.pi * i / 20) * 0.34, math.sin(2 * math.pi * i / 20) * 0.34,
                 4.06 + math.sin(2 * math.pi * i / 20) * 0.08) for i in range(21)]
    base.add_loft(bmc, ring_pts, [0.018] * 21, segs=8, mat_idx=1)
    base.finish_bm("Fountain_TopCrystal", bmc, [M["cyber_cyan"], M["gold"]], col, auto_uv=True, smooth=False)

    # Rippling horizontal water surfaces + graceful parabolic water arcs
    bmw = bmesh.new()
    uv_w = bmw.loops.layers.uv.verify()
    for wz, wr in ((0.96, 2.46), (2.00, 1.34), (3.10, 0.74)):
        ring = [bmw.verts.new((math.cos(i * 2 * math.pi / 36) * wr, math.sin(i * 2 * math.pi / 36) * wr, wz)) for i in range(36)]
        f = bmw.faces.new(ring)
        for lp in f.loops:
            lp[uv_w].uv = (lp.vert.co.x / (2 * wr) + 0.5, lp.vert.co.y / (2 * wr) + 0.5)
    for i in range(8):
        ang = i * math.pi / 4.0
        ca, sa = math.cos(ang), math.sin(ang)
        for r0, z0, r1, z1, peak in ((0.62, 3.06, 1.18, 2.02, 0.30), (1.28, 1.98, 2.15, 0.98, 0.38)):
            pts, rads = [], []
            for s in range(11):
                t = s / 10.0
                r = r0 + (r1 - r0) * t
                z = z0 + (z1 - z0) * t + 4.0 * peak * t * (1.0 - t)
                pts.append((ca * r, sa * r, z))
                rads.append(0.036 + 0.016 * math.sin(t * math.pi))
            base.add_loft(bmw, pts, rads, segs=8, mat_idx=0)
    base.finish_bm("Fountain_Water", bmw, [M["water"]], col, auto_uv=False, smooth=True)


# ---------------------------------------------------------------------------
# 2. Clean Houses (NO Ground-Blocking White Cylinders! Botanical Window Boxes!)
# ---------------------------------------------------------------------------
def build_house_polish2(name, pos, rot_z, width, depth, height, roof_mat, col, M,
                        has_balcony=True, has_tower=False, has_dormer=True):
    bm = bmesh.new()
    # 0=plaster, 1=stone, 2=wood, 3=roof, 4=window, 5=flower_pink, 6=foliage, 7=gold, 8=stone_trim, 9=flower_gold
    base_h = 2.80
    upper_h = height - base_h
    uw, ud = width + 0.44, depth + 0.44

    base.add_bev_box(bm, (0, 0, base_h * 0.5), (width, depth, base_h), mat_idx=1, bevel=0.05)
    base.add_bev_box(bm, (0, 0, base_h + upper_h * 0.5), (uw, ud, upper_h), mat_idx=0, bevel=0.04)
    belt_top = base_h + 0.16
    base.add_bev_box(bm, (0, 0, base_h + 0.03), (uw + 0.34, ud + 0.34, 0.26), mat_idx=8, bevel=0.035)

    for sx in (-1, 1):
        for sy in (-1, 1):
            for qz in (0.42, 1.04, 1.66, 2.28):
                base.add_bev_box(bm, (sx * (width * 0.5 - 0.16), sy * (depth * 0.5 - 0.16), qz), (0.48, 0.48, 0.42), mat_idx=8, bevel=0.03)

    clear_bot = belt_top + 0.06
    mid_z = base_h + upper_h * 0.50
    top_beam_z = base_h + upper_h - 0.12
    post_h = top_beam_z - clear_bot
    post_cz = (top_beam_z + clear_bot) * 0.5

    for side_y in (-ud * 0.5, ud * 0.5):
        sgn_y = -1.0 if side_y < 0 else 1.0
        for px in (-uw * 0.48, -uw * 0.18, uw * 0.18, uw * 0.48):
            base.add_bev_box(bm, (px, side_y + sgn_y * 0.09, post_cz), (0.20, 0.12, post_h), mat_idx=2, bevel=0.015)
        base.add_bev_box(bm, (0, side_y + sgn_y * 0.12, top_beam_z), (uw + 0.16, 0.16, 0.20), mat_idx=2, bevel=0.015)
        base.add_bev_box(bm, (0, side_y + sgn_y * 0.12, mid_z), (uw + 0.14, 0.16, 0.18), mat_idx=2, bevel=0.015)
        brace_h = (mid_z - 0.12) - (clear_bot + 0.08)
        brace_cz = (mid_z - 0.12 + clear_bot + 0.08) * 0.5
        if brace_h > 0.6:
            for bx in (-uw * 0.33, uw * 0.33):
                for sgn_a in (-1, 1):
                    base.add_bev_box(bm, (bx, side_y + sgn_y * 0.06, brace_cz), (0.10, 0.07, brace_h * 1.15),
                                     rot=(0, sgn_a * math.radians(38), 0), mat_idx=2, bevel=0.01)

    for side_x in (-uw * 0.5, uw * 0.5):
        sgn_x = -1.0 if side_x < 0 else 1.0
        for py in (-ud * 0.48, 0.0, ud * 0.48):
            base.add_bev_box(bm, (side_x + sgn_x * 0.09, py, post_cz), (0.12, 0.20, post_h), mat_idx=2, bevel=0.015)
        base.add_bev_box(bm, (side_x + sgn_x * 0.12, 0, top_beam_z), (0.16, ud + 0.16, 0.20), mat_idx=2, bevel=0.015)

    roof_h = max(2.4, depth * 0.54)
    rw, rd = uw * 0.5 + 0.68, ud * 0.5 + 0.80
    ze, zr = base_h + upper_h - 0.02, base_h + upper_h + roof_h
    vfl, vfr = bm.verts.new((-rw, -rd, ze)), bm.verts.new((rw, -rd, ze))
    vbl, vbr = bm.verts.new((-rw, rd, ze)), bm.verts.new((rw, rd, ze))
    vrl, vrr = bm.verts.new((-rw, 0.0, zr)), bm.verts.new((rw, 0.0, zr))
    for vs, mi in (([vfl, vfr, vrr, vrl], 3), ([vbr, vbl, vrl, vrr], 3), ([vfl, vrl, vbl], 0), ([vfr, vbr, vrr], 0), ([vfl, vbl, vbr, vfr], 2)):
        bm.faces.new(vs).material_index = mi
    base.add_bev_box(bm, (0, 0, zr + 0.08), (rw * 2 + 0.24, 0.34, 0.26), mat_idx=2, bevel=0.03)

    if has_dormer:
        dy, dz = -rd * 0.50, ze + roof_h * 0.38
        base.add_bev_box(bm, (0, dy, dz), (1.48, 1.60, 1.24), mat_idx=0, bevel=0.04)
        base.add_bev_box(bm, (0, dy - 0.83, dz), (0.84, 0.08, 0.90), mat_idx=4, bevel=0.01)
        for sx in (-1, 1):
            base.add_bev_box(bm, (sx * 0.48, dy - 0.08, dz + 0.86), (1.08, 1.88, 0.14),
                             rot=(0, sx * math.radians(34), 0), mat_idx=3, bevel=0.02)

    ch_x, ch_y = width * 0.30, depth * 0.18
    base.add_bev_box(bm, (ch_x, ch_y, zr - 0.18), (0.86, 0.86, 2.38), mat_idx=1, bevel=0.05)
    base.add_bev_box(bm, (ch_x, ch_y, zr + 1.08), (1.12, 1.12, 0.24), mat_idx=8, bevel=0.04)

    front_base = -depth * 0.5
    base.add_bev_box(bm, (0, front_base - 0.08, 1.12), (1.30, 0.12, 2.24), mat_idx=2, bevel=0.02)
    p1.add_arch_ring(bm, (0, front_base - 0.16, 1.84), 0.64, 0.86, 0.24, segs=12, mat_idx=8)
    for sx in (-0.78, 0.78):
        base.add_bev_box(bm, (sx, front_base - 0.16, 0.94), (0.24, 0.26, 1.88), mat_idx=8, bevel=0.03)

    for idx_w, wx in enumerate((-width * 0.30, width * 0.30)):
        wz = base_h + upper_h * 0.64
        fw = -ud * 0.5
        base.add_bev_box(bm, (wx, fw - 0.06, wz), (1.02, 0.08, 1.18), mat_idx=4, bevel=0.01)
        base.add_bev_box(bm, (wx, fw - 0.13, wz - 0.62), (1.26, 0.20, 0.12), mat_idx=8, bevel=0.02)
        p1.add_arch_ring(bm, (wx, fw - 0.14, wz + 0.36), 0.50, 0.68, 0.18, segs=10, mat_idx=8)
        for sgn in (-1, 1):
            base.add_bev_box(bm, (wx + sgn * 0.72, fw - 0.14, wz - 0.02), (0.34, 0.07, 1.16),
                             rot=(0, 0, sgn * 0.24), mat_idx=2, bevel=0.012)
        # Window flower box with botanical leaf blades & real tiny blossoms (NO candy cubes!)
        base.add_bev_box(bm, (wx, fw - 0.24, wz - 0.78), (1.26, 0.34, 0.26), mat_idx=2, bevel=0.03)
        for bi, dx in enumerate((-0.42, -0.14, 0.14, 0.42)):
            add_leaf_tuft(bm, (wx + dx, fw - 0.24, wz - 0.66), scale=0.62, n_blades=5, mat_idx=6, seed=idx_w * 20 + bi)
            add_blossom(bm, (wx + dx, fw - 0.28, wz - 0.64), r_pet=0.055, mat_petal=5 if bi % 2 == 0 else 9,
                        mat_core=7, mat_stem=6, stem_h=0.14)

        base.add_bev_box(bm, (wx, front_base - 0.06, 1.38), (0.94, 0.08, 0.96), mat_idx=4, bevel=0.01)
        base.add_bev_box(bm, (wx, front_base - 0.14, 0.86), (1.16, 0.18, 0.11), mat_idx=8, bevel=0.02)
        p1.add_arch_ring(bm, (wx, front_base - 0.14, 1.62), 0.46, 0.62, 0.16, segs=10, mat_idx=8)

    if has_balcony:
        by, bz = -ud * 0.5 - 0.66, base_h + 0.16
        base.add_bev_box(bm, (0, by, bz), (width * 0.56, 1.12, 0.18), mat_idx=2, bevel=0.03)
        base.add_bev_box(bm, (0, by - 0.50, bz + 0.82), (width * 0.56, 0.14, 0.13), mat_idx=2, bevel=0.02)
        for bx in (-width * 0.25, -width * 0.125, 0.0, width * 0.125, width * 0.25):
            base.add_bev_box(bm, (bx, by - 0.50, bz + 0.41), (0.10, 0.10, 0.78), mat_idx=2, bevel=0.015)

    # CANTILEVERED UPPER CORNER TURRET (strictly z >= base_h+0.40 on side-rear corner — ZERO floating/ground cylinder bugs!)
    if has_tower:
        tx, ty = width * 0.44, depth * 0.28
        tz0 = base_h + 0.55
        th = (height * 1.12) - tz0
        base.add_lathe(bm, [(0.35, 0.0), (0.85, 0.45), (1.38, 0.92), (1.42, 1.12)],
                       segs=10, center=(tx, ty, tz0 - 0.92), mat_idx=8)
        base.add_cyl(bm, (tx, ty, tz0 + th * 0.5), 1.32, 1.32, th, segs=12, mat_idx=0)
        base.add_cyl(bm, (tx, ty, tz0 + th + 0.08), 1.48, 1.48, 0.24, segs=12, mat_idx=8)
        base.add_lathe(bm, [(1.82, 0.0), (1.26, 1.05), (0.68, 2.15), (0.10, 3.30)],
                       segs=12, center=(tx, ty, tz0 + th + 0.18), mat_idx=3)
        base.add_cyl(bm, (tx, ty, tz0 + th + 3.74), 0.08, 0.03, 0.68, segs=8, mat_idx=7)

    obj = base.finish_bm(
        name, bm,
        [M["plaster"], M["stone"], M["wood"], roof_mat, M["window"], M["flower_pink"], M["foliage"], M["gold"], M["stone_trim"], M["flag_gold"]],
        col, uv_scale=0.32,
    )
    p1.bake_simple_ground_ao(obj, base_ao=0.70, top_z=3.6)
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0, 0, rot_z))
    return obj


# ---------------------------------------------------------------------------
# 3. Courtyard Gap-Sealing Walls & Arched Alley Gates (`kix.xp7wpsb9j9f5`)
# ---------------------------------------------------------------------------
def build_courtyard_gap_sealers(col, M):
    bm = bmesh.new()
    # 0=stone, 1=stone_trim, 2=wood, 3=roof_red, 4=iron
    # Seal EVERY open inter-building alley gap around Zone 1 & Zone 2 so ZERO bare grass leaks!
    segments = [
        # (center_x, center_y, length_y, wall_h, has_gate)
        (-13.8, -12.2, 6.2, 4.4, True),
        (13.8, -12.2, 6.2, 4.4, True),
        (-14.8, 0.8, 2.8, 4.8, False),
        (14.8, 0.8, 2.8, 4.8, False),
        (-13.4, 13.0, 5.2, 5.2, True),
        (13.4, 13.0, 5.2, 5.2, True),
        (-14.6, 20.6, 6.6, 5.2, True),
        (14.6, 20.6, 6.6, 5.2, True),
        (-15.0, 35.0, 5.6, 4.8, True),
        (15.0, 35.0, 5.6, 4.8, True),
        (-15.2, 51.8, 10.2, 5.6, False),
        (15.2, 51.8, 10.2, 5.6, False),
    ]
    for cx, cy, ly, wh, has_gate in segments:
        base.add_bev_box(bm, (cx, cy, wh * 0.5), (1.35, ly, wh), mat_idx=0, bevel=0.06)
        base.add_bev_box(bm, (cx, cy, wh + 0.14), (1.58, ly + 0.16, 0.28), mat_idx=1, bevel=0.04)
        # Cute pitched red-tile mini roof cap along wall top
        for sgn in (-1, 1):
            base.add_bev_box(bm, (cx + sgn * 0.42, cy, wh + 0.42), (0.98, ly + 0.22, 0.14),
                             rot=(0, sgn * math.radians(24), 0), mat_idx=3, bevel=0.02)
        if has_gate:
            face_x = cx + (0.72 if cx < 0 else -0.72)
            base.add_bev_box(bm, (face_x, cy, 1.45), (0.16, 1.95, 2.90), mat_idx=2, bevel=0.02)
            for bx in (-0.85, 0.85):
                base.add_bev_box(bm, (face_x, cy + bx, 1.50), (0.28, 0.26, 3.00), mat_idx=1, bevel=0.03)
            base.add_bev_box(bm, (face_x, cy, 3.00), (0.34, 2.30, 0.28), mat_idx=1, bevel=0.03)
            for iz in (0.7, 1.6, 2.4):
                base.add_bev_box(bm, (face_x + (0.09 if cx < 0 else -0.09), cy, iz), (0.06, 1.90, 0.08), mat_idx=4, bevel=0.01)

    base.finish_bm("Courtyard_Gap_Walls", bm, [M["stone"], M["stone_trim"], M["wood"], M["roof_red"], M["iron"]],
                   col, uv_scale=0.35, smooth=False)


# ---------------------------------------------------------------------------
# 4. Ornate Medieval Wrought-Iron Gate + Exterior Country Road Vista (`kix.yryjvo9w6kwd`)
# ---------------------------------------------------------------------------
def build_enclosed_skyline_and_iron_gate(col, M):
    bm = bmesh.new()
    # 0=stone, 1=stone_trim, 2=iron, 3=roof_blue, 4=roof_red, 5=gold, 6=bronze, 7=plaster
    gy = 56.0
    for sx in (-16.0, 16.0):
        base.add_bev_box(bm, (sx, gy, 4.8), (18.0, 3.2, 9.6), mat_idx=0, bevel=0.10)
        base.add_bev_box(bm, (sx, gy - 1.55, 9.8), (18.2, 0.65, 1.1), mat_idx=1, bevel=0.06)
        for bx in range(-7, 9, 3):
            base.add_bev_box(bm, (sx + bx, gy - 1.6, 10.6), (1.3, 0.72, 0.9), mat_idx=1, bevel=0.04)

    for sx in (-6.2, 6.2):
        base.add_bev_box(bm, (sx, gy + 0.5, 8.2), (4.6, 4.8, 16.4), mat_idx=0, bevel=0.10)
        base.add_bev_box(bm, (sx, gy + 0.5, 16.6), (5.2, 5.4, 0.6), mat_idx=1, bevel=0.06)
        base.add_lathe(bm, [(3.5, 0.0), (2.2, 2.8), (0.8, 5.2), (0.12, 6.6)], segs=4, center=(sx, gy + 0.5, 16.9), mat_idx=3)
        base.add_cyl(bm, (sx, gy + 0.5, 24.0), 0.14, 0.04, 1.4, segs=8, mat_idx=5)

    # Central bridge lintel + stone arch spandrel completely sealing top above iron gate!
    base.add_bev_box(bm, (0, gy + 0.5, 10.4), (9.0, 4.0, 4.8), mat_idx=0, bevel=0.08)
    base.add_bev_box(bm, (0, gy + 0.5, 13.0), (9.4, 4.4, 0.5), mat_idx=1, bevel=0.06)
    base.add_lathe(bm, [(4.2, 0.0), (2.6, 2.6), (0.4, 5.2)], segs=4, center=(0, gy + 0.5, 13.2), mat_idx=4)
    base.add_bev_box(bm, (0, gy - 0.5, 8.05), (9.2, 1.4, 1.1), mat_idx=1, bevel=0.06)

    # South Entrance Curtain Wall & matching dense iron gate!
    sy = -27.5
    for sx in (-12.5, 12.5):
        base.add_bev_box(bm, (sx, sy, 3.8), (14.0, 2.6, 7.6), mat_idx=0, bevel=0.08)
    base.add_bev_box(bm, (0, sy, 8.1), (11.8, 2.4, 1.4), mat_idx=1, bevel=0.06)
    for k in range(25):
        gx = -5.5 + k * (11.0 / 24.0)
        base.add_cyl(bm, (gx, sy + 0.2, 3.65), 0.055, 0.055, 7.3, segs=6, mat_idx=2)
        base.add_cyl(bm, (gx, sy + 0.2, 7.35), 0.09, 0.01, 0.35, segs=4, mat_idx=6)
    for iz in (0.4, 2.0, 4.2, 6.2, 7.3):
        base.add_bev_box(bm, (0, sy + 0.2, iz), (11.2, 0.16, 0.18), mat_idx=2, bevel=0.02)

    # Distant European castle/town rooftops behind north wall
    for rx, ry, rh, r_w, r_mi in (
        (-18.0, 72.0, 14.0, 7.5, 4), (0.0, 82.0, 22.0, 9.5, 3),
        (17.0, 70.0, 15.0, 7.2, 4), (-28.0, 42.0, 12.0, 6.5, 3),
        (28.0, 44.0, 13.0, 6.8, 4), (-28.0, 18.0, 11.0, 6.4, 4),
        (28.0, 18.0, 12.0, 6.8, 3),
    ):
        base.add_bev_box(bm, (rx, ry, rh * 0.5), (r_w, r_w, rh), mat_idx=7, bevel=0.08)
        base.add_lathe(bm, [(r_w * 0.72, 0.0), (r_w * 0.35, 3.6), (0.15, 6.2)], segs=4, center=(rx, ry, rh), mat_idx=r_mi)

    obj = base.finish_bm("City_Skyline_Enclosure", bm,
                         [M["stone"], M["stone_trim"], M["iron"], M["roof_blue"], M["roof_red"], M["gold"], M["bronze"], M["plaster"]],
                         col, uv_scale=0.18, smooth=False)
    p1.bake_simple_ground_ao(obj, base_ao=0.78, top_z=6.0)

    # --- DEDICATED ORNATE MEDIEVAL WROUGHT-IRON DOUBLE-LEAF GATE (ZERO GAPS!) ---
    bmg = bmesh.new()
    # 0=iron, 1=bronze, 2=gold
    gate_y = gy - 0.5
    half_w = 4.02  # Extends 12cm deep INSIDE stone piers (x = ±3.90)!
    gate_h = 7.62

    # Heavy riveted outer jamb frames + double central meeting stiles!
    for gx in (-half_w + 0.14, -0.14, 0.14, half_w - 0.14):
        base.add_bev_box(bmg, (gx, gate_y, gate_h * 0.5), (0.20, 0.22, gate_h), mat_idx=0, bevel=0.02)
    # 5 heavy horizontal riveted cross-rails spanning FULL width (-half_w..+half_w)!
    for rz, rh in ((0.22, 0.24), (1.35, 0.16), (3.10, 0.18), (5.20, 0.18), (6.95, 0.20), (7.52, 0.22)):
        base.add_bev_box(bmg, (0, gate_y, rz), (half_w * 2.0, 0.20, rh), mat_idx=0, bevel=0.02)
    # Solid lower kick-plate sheet (classic medieval wrought-iron bottom skirt!)
    base.add_bev_box(bmg, (0, gate_y, 0.78), (half_w * 2.0, 0.10, 1.12), mat_idx=0, bevel=0.01)

    # 24 Dense forged vertical spear bars + bronze fleur-de-lis spearhead finials!
    n_bars = 24
    for i in range(n_bars + 1):
        bx = -half_w + 0.16 + i * ((half_w * 2.0 - 0.32) / n_bars)
        if abs(bx) < 0.18:
            continue
        base.add_cyl(bmg, (bx, gate_y, gate_h * 0.5), 0.048, 0.048, gate_h, segs=6, mat_idx=0)
        # Riveted bronze collar rings on bars at cross-rails
        for rz in (1.35, 3.10, 5.20):
            base.add_cyl(bmg, (bx, gate_y, rz), 0.068, 0.068, 0.08, segs=6, mat_idx=1)
        # Forged diamond spear tip projecting under top rail
        base.add_cyl(bmg, (bx, gate_y, 7.26), 0.082, 0.012, 0.34, segs=4, mat_idx=1)

    # Ornate wrought-iron C-scroll rings & diamond filigree bands (z=2.22 and z=6.08)!
    for band_z, rad in ((2.22, 0.34), (6.08, 0.38)):
        for rx_pos in (-3.25, -2.50, -1.75, -1.00, 1.00, 1.75, 2.50, 3.25):
            r_pts = [(rx_pos + math.cos(2 * math.pi * k / 12) * rad, gate_y,
                      band_z + math.sin(2 * math.pi * k / 12) * rad) for k in range(13)]
            base.add_loft(bmg, r_pts, [0.030] * 13, segs=6, mat_idx=0)
            # Inner bronze stud
            base.add_bev_box(bmg, (rx_pos, gate_y, band_z), (0.14, 0.12, 0.14), rot=(0, math.pi / 4, 0), mat_idx=1, bevel=0.02)

    # Grand central double-door Heraldic Diamond Emblem + Brass Ring Handles + Heavy Padlock!
    base.add_bev_box(bmg, (0, gate_y - 0.12, 4.15), (1.15, 0.16, 1.15), rot=(0, math.pi / 4, 0), mat_idx=1, bevel=0.04)
    base.add_bev_box(bmg, (0, gate_y - 0.18, 4.15), (0.68, 0.12, 0.68), rot=(0, math.pi / 4, 0), mat_idx=2, bevel=0.03)
    for hx in (-0.36, 0.36):
        h_pts = [(hx + math.cos(2 * math.pi * k / 12) * 0.18, gate_y - 0.18,
                  2.60 + math.sin(2 * math.pi * k / 12) * 0.18) for k in range(13)]
        base.add_loft(bmg, h_pts, [0.032] * 13, segs=6, mat_idx=2)
    base.add_bev_box(bmg, (0, gate_y - 0.22, 2.38), (0.28, 0.18, 0.34), mat_idx=1, bevel=0.03)
    base.finish_bm("North_Iron_Gate", bmg, [M["iron"], M["bronze"], M["gold"]], col, uv_scale=0.6, smooth=False)

    # --- EXTERIOR COUNTRY ROAD, HILLS & TREES VISTA BEHIND NORTH IRON GATE! ---
    bm_hills = bmesh.new()
    base.add_cyl(bm_hills, (0.0, 14.0, -0.08), 160.0, 160.0, 0.12, segs=48, mat_idx=0)
    for i in range(18):
        ang = i * (2 * math.pi / 18)
        dist = 92.0 + (i % 3) * 14.0
        hx = math.cos(ang) * dist
        hy = 18.0 + math.sin(ang) * dist * 1.12
        hr = 28.0 + (i % 3) * 8.0
        hh = 18.0 + (i % 3) * 9.0
        res = bmesh.ops.create_icosphere(bm_hills, subdivisions=3, radius=1.0,
                                         matrix=Matrix.Translation((hx, hy, -2.5)) @ Matrix.Diagonal((hr, hr * 0.92, hh, 1.0)))
        vs = set(res["verts"])
        for f in bm_hills.faces:
            if all(v in vs for v in f.verts):
                f.material_index = 0
    base.finish_bm("Surrounding_Hills", bm_hills, [M["hill_grass"]], col, uv_scale=0.06, smooth=True)

    # Winding warm country dirt road stretching from gate y=56 -> y=126!
    bmr = bmesh.new()
    uv_r = bmr.loops.layers.uv.verify()
    prev_l = prev_r = None
    for i in range(18):
        t = i / 17.0
        ry = 55.8 + t * 72.0
        rx_c = math.sin(t * 2.4) * 5.2
        hw = 4.2 - t * 0.8
        vl = bmr.verts.new((rx_c - hw, ry, 0.04))
        vr = bmr.verts.new((rx_c + hw, ry, 0.04))
        if prev_l is not None:
            f = bmr.faces.new([prev_l, prev_r, vr, vl])
            f.material_index = 0
            for lp, co in zip(f.loops, [(0, (i - 1) * 0.4), (1, (i - 1) * 0.4), (1, i * 0.4), (0, i * 0.4)]):
                lp[uv_r].uv = co
        prev_l, prev_r = vl, vr
    base.finish_bm("Exterior_Country_Road", bmr, [M["dirt_road"]], col, auto_uv=False, smooth=False)

    # Scenic cypresses, oak trees & stone fenceposts lining exterior road vista!
    bmv = bmesh.new()
    rng_v = random.Random(909)
    for i in range(10):
        t = (i + 0.4) / 10.0
        ry = 59.0 + t * 62.0
        rc = math.sin(t * 2.4) * 5.2
        for sgn in (-1, 1):
            # Roadside stone bollard + wood fence rail
            fx = rc + sgn * 4.8
            base.add_bev_box(bmv, (fx, ry, 0.55), (0.38, 0.38, 1.10), mat_idx=2, bevel=0.04)
            # Layered trees & tall cypresses flanking country road!
            tx = rc + sgn * rng_v.uniform(6.5, 16.0)
            ty = ry + rng_v.uniform(-2.2, 2.2)
            sc = rng_v.uniform(0.95, 1.55)
            base.add_cyl(bmv, (tx, ty, 1.2 * sc), 0.32 * sc, 0.16 * sc, 2.4 * sc, segs=7, mat_idx=0)
            if i % 2 == 0:
                # Tall Mediterranean cypress silhouette
                base.add_lathe(bmv, [(0.95 * sc, 0.0), (1.18 * sc, 1.2 * sc), (0.82 * sc, 3.2 * sc),
                                     (0.36 * sc, 5.2 * sc), (0.06 * sc, 6.4 * sc)],
                               segs=9, center=(tx, ty, 1.8 * sc), mat_idx=1)
            else:
                # Full lush layered oak canopy
                for (ox, oy, oz), rr in [((0, 0, 3.4), 1.85), ((-0.95, 0.3, 3.0), 1.35), ((0.95, -0.3, 3.1), 1.40), ((0, 0, 4.3), 1.30)]:
                    res = bmesh.ops.create_icosphere(bmv, subdivisions=2, radius=rr * sc,
                                                     matrix=Matrix.Translation((tx + ox * sc, ty + oy * sc, oz * sc)))
                    vs = set(res["verts"])
                    for f in bmv.faces:
                        if all(v in vs for v in f.verts):
                            f.material_index = 1
    base.finish_bm("Exterior_Vista_Trees", bmv, [M["wood"], M["foliage"], M["stone_trim"]], col, uv_scale=0.35, smooth=True)


# ---------------------------------------------------------------------------
# 5. Elegant Medieval Wrought-Iron Streetlamps + Glass + Filament Bulb (`kix.1p2mmyr66ge1`)
# ---------------------------------------------------------------------------
def build_ornate_streetlamps(col, M):
    bm_iron = bmesh.new()
    bm_glass = bmesh.new()
    bm_bulb = bmesh.new()
    # iron mats: 0=iron, 1=stone_trim, 2=bronze

    spots = [
        (-5.8, -5.8, 0), (5.8, -5.8, math.pi),
        (-5.8, 5.8, 0), (5.8, 5.8, math.pi),
        (-10.8, -10.5, 0), (10.8, -10.5, math.pi),
        (-8.6, 22.0, 0), (8.6, 22.0, math.pi),
        (-8.6, 36.0, 0), (8.6, 36.0, math.pi),
        (-8.6, 46.0, 0), (8.6, 46.0, math.pi),
    ]
    for lx, ly, rz in spots:
        ca, sa = math.cos(rz), math.sin(rz)
        # Carved octagonal stone plinth + decorative cast-iron fluted collar base
        base.add_lathe(bm_iron, [(0.36, 0.0), (0.36, 0.24), (0.28, 0.34), (0.24, 0.56), (0.18, 0.68)],
                       segs=8, center=(lx, ly, 0.0), mat_idx=1)
        base.add_lathe(bm_iron, [(0.19, 0.68), (0.16, 0.86), (0.11, 1.05), (0.13, 1.12), (0.09, 1.22)],
                       segs=14, center=(lx, ly, 0.0), mat_idx=0)
        # Smooth tapered circular wrought-iron shaft + decorative bronze collar rings
        base.add_lathe(bm_iron, [(0.088, 1.22), (0.072, 2.35), (0.060, 3.45), (0.052, 3.68)],
                       segs=14, center=(lx, ly, 0.0), mat_idx=0)
        for rz_ring in (2.30, 3.22, 3.64):
            base.add_cyl(bm_iron, (lx, ly, rz_ring), 0.095, 0.095, 0.07, segs=12, mat_idx=2)
        # Ornate pole finial spike
        base.add_lathe(bm_iron, [(0.065, 3.68), (0.032, 3.86), (0.008, 4.02)], segs=10, center=(lx, ly, 0.0), mat_idx=2)

        # Smooth 16-segment curved gooseneck scroll arm + inner S-scroll support brace!
        arm_pts, arm_r = [], []
        for i in range(17):
            t = i / 16.0
            reach = 0.72 * t
            z = 3.52 + math.sin(t * math.pi * 0.96) * 0.74 + (0.08 if t < 0.5 else -0.14 * (t - 0.5))
            arm_pts.append((lx + ca * reach, ly + sa * reach, z))
            arm_r.append(0.044 - 0.018 * t)
        base.add_loft(bm_iron, arm_pts, arm_r, segs=10, mat_idx=0)

        # Delicate inner S-scroll wrought-iron bracket curving smoothly under arm!
        br_pts = []
        for i in range(13):
            t = i / 12.0
            reach = 0.06 + 0.44 * t
            z = 3.16 + 0.94 * (t ** 0.72) + math.sin(t * math.pi * 2.0) * 0.11
            br_pts.append((lx + ca * reach, ly + sa * reach, z))
        base.add_loft(bm_iron, br_pts, [0.020] * 13, segs=6, mat_idx=2)

        # Hanging Hexagonal Open-Cage Medieval Lantern!
        gx, gy = lx + ca * 0.72, ly + sa * 0.72
        # Top hook + stepped hexagonal pagoda hood + finial spire
        base.add_cyl(bm_iron, (gx, gy, 4.06), 0.022, 0.022, 0.14, segs=8, mat_idx=2)
        base.add_lathe(bm_iron, [(0.02, 4.04), (0.09, 3.92), (0.28, 3.78), (0.31, 3.74), (0.26, 3.72)],
                       segs=6, center=(gx, gy, 0.0), mat_idx=0)
        # Bottom stepped base cup + acorn pendant
        base.add_lathe(bm_iron, [(0.16, 3.30), (0.14, 3.24), (0.07, 3.16), (0.01, 3.10)],
                       segs=6, center=(gx, gy, 0.0), mat_idx=0)
        # 6 slender angled wrought-iron corner cage ribs framing the glass (seated tight in hood & base!)
        for k in range(6):
            ka = k * (math.pi / 3.0)
            p_top = (gx + math.cos(ka) * 0.245, gy + math.sin(ka) * 0.245, 3.76)
            p_bot = (gx + math.cos(ka) * 0.145, gy + math.sin(ka) * 0.145, 3.28)
            base.add_loft(bm_iron, [p_top, p_bot], [0.016, 0.014], segs=6, mat_idx=0)
        # Semi-transparent frosted glass enclosure
        base.add_cyl(bm_glass, (gx, gy, 3.51), 0.132, 0.218, 0.42, segs=6, mat_idx=0, cap_ends=False)
        # Visible glowing warm filament bulb + brass socket inside!
        base.add_cyl(bm_iron, (gx, gy, 3.66), 0.048, 0.048, 0.09, segs=8, mat_idx=2)
        res = bmesh.ops.create_icosphere(bm_bulb, subdivisions=2, radius=0.078,
                                         matrix=Matrix.Translation((gx, gy, 3.52)) @ Matrix.Diagonal((1.0, 1.0, 1.25, 1.0)))
        for f in bm_bulb.faces:
            if all(v in set(res["verts"]) for v in f.verts):
                f.material_index = 0

    base.finish_bm("Street_Lamps", bm_iron, [M["iron"], M["stone_trim"], M["bronze"]], col, uv_scale=0.6, smooth=True)
    base.finish_bm("Street_LanternGlass", bm_glass, [M["lantern_glass"]], col, uv_scale=1.0, smooth=False)
    base.finish_bm("Street_LanternBulbs", bm_bulb, [M["lamp_glow"]], col, uv_scale=1.0, smooth=True)


# ---------------------------------------------------------------------------
# 6. Red-Brick Planters, Real Soil & Botanical Flowers + Trees (`kix.q7k6cpympnux`)
# ---------------------------------------------------------------------------
def build_botanical_trees_and_planters(col, M):
    bm_pl = bmesh.new()   # 0=red_brick, 1=stone_trim, 2=soil
    bm_tr = bmesh.new()   # 0=wood, 1=foliage
    bm_fl = bmesh.new()   # 0=foliage, 1=flower_pink, 2=flag_gold, 3=flower_red, 4=gold_core, 5=flower_violet
    bm_bn = bmesh.new()   # benches: 0=iron, 1=wood_light

    for bx, by, rz in ((-5.4, 0.0, math.pi / 2), (5.4, 0.0, -math.pi / 2), (0.0, -6.2, 0.0)):
        base.add_bev_box(bm_bn, (bx, by, 0.44), (1.92, 0.56, 0.11), rot=(0, 0, rz), mat_idx=1, bevel=0.025)
        base.add_bev_box(bm_bn, (bx - math.sin(rz) * 0.24, by + math.cos(rz) * 0.24, 0.78), (1.92, 0.10, 0.44),
                         rot=(math.radians(-12), 0, rz), mat_idx=1, bevel=0.02)
        for ls in (-0.75, 0.75):
            base.add_bev_box(bm_bn, (bx + math.cos(rz) * ls, by + math.sin(rz) * ls, 0.22), (0.12, 0.50, 0.44),
                             rot=(0, 0, rz), mat_idx=0, bevel=0.02)
    base.finish_bm("Plaza_Benches", bm_bn, [M["iron"], M["wood_light"]], col, uv_scale=0.5)

    # Pull corner tree planters slightly inward from W2/E2 wall edges so ZERO clipping!
    tree_spots = [
        (-11.8, -12.4, 1.04), (11.8, -12.4, 1.00),
        (-10.6, 8.8, 1.02), (10.6, 8.8, 1.00),
        (-10.4, 13.8, 0.94), (10.4, 13.8, 0.96),
        (-9.6, 25.0, 1.15), (9.6, 25.0, 1.18),
        (-9.6, 39.0, 1.12), (9.6, 39.0, 1.16),
        (-9.6, 52.0, 1.22), (9.6, 52.0, 1.18),
    ]
    for ti, (tx, ty, sc) in enumerate(tree_spots):
        # Weathered octagonal RED-BRICK planter rim + beveled pale limestone coping + rich SOIL disc!
        base.add_lathe(bm_pl, [(1.36 * sc, 0.0), (1.42 * sc, 0.44), (1.20 * sc, 0.44)], segs=12, center=(tx, ty, 0.0), mat_idx=0)
        base.add_lathe(bm_pl, [(1.48 * sc, 0.44), (1.50 * sc, 0.56), (1.20 * sc, 0.56), (1.18 * sc, 0.44)], segs=12, center=(tx, ty, 0.0), mat_idx=1)
        base.add_cyl(bm_pl, (tx, ty, 0.42), 1.22 * sc, 1.22 * sc, 0.08, segs=12, mat_idx=2)
        # Organic curved tapered trunk & layered sunlit leafy canopy
        t_pts = [(tx, ty, 0.35), (tx + 0.08 * sc, ty - 0.06 * sc, 1.5 * sc), (tx - 0.04 * sc, ty + 0.05 * sc, 2.9 * sc)]
        base.add_loft(bm_tr, t_pts, [0.40 * sc, 0.27 * sc, 0.17 * sc], segs=10, mat_idx=0)
        for (px, py, pz), pr in [((0, 0, 3.65), 1.72), ((-1.05, 0.35, 3.25), 1.28), ((1.02, -0.32, 3.30), 1.32),
                                 ((0.18, 0.98, 3.38), 1.22), ((-0.25, -0.92, 3.20), 1.16), ((0, 0, 4.52), 1.24)]:
            res = bmesh.ops.create_icosphere(bm_tr, subdivisions=2, radius=pr * sc,
                                             matrix=Matrix.Translation((tx + px * sc, ty + py * sc, pz * sc)) @ Matrix.Diagonal((1.06, 1.06, 0.80, 1.0)))
            vs = set(res["verts"])
            for f in bm_tr.faces:
                if all(v in vs for v in f.verts):
                    f.material_index = 1
        # Botanical grass tufts & blossoms around tree base (ZERO candy blocks!)
        for fi in range(8):
            fa = fi * math.pi / 4.0 + ti * 0.4
            fx, fy = tx + math.cos(fa) * 0.82 * sc, ty + math.sin(fa) * 0.82 * sc
            add_leaf_tuft(bm_fl, (fx, fy, 0.46), scale=0.85 * sc, n_blades=6, mat_idx=0, seed=ti * 30 + fi)
            add_blossom(bm_fl, (fx, fy, 0.46), r_pet=0.068, mat_petal=(1, 2, 3, 5)[fi % 4],
                        mat_core=4, mat_stem=0, stem_h=0.20)

    # 4 Raised Corner Rectangular Red-Brick Flower Beds (matching kix.q7k6cpympnux!)
    rng_f = random.Random(777)
    for bi, (px, py) in enumerate(((-4.8, -12.6), (4.8, -12.6), (-8.0, 7.6), (8.0, 7.6))):
        # Red brick planter body + beveled stone coping rim framing rich dark soil bed!
        base.add_bev_box(bm_pl, (px, py, 0.24), (2.76, 1.24, 0.48), mat_idx=0, bevel=0.03)
        for sx in (-1.34, 1.34):
            base.add_bev_box(bm_pl, (px + sx, py, 0.54), (0.22, 1.40, 0.14), mat_idx=1, bevel=0.025)
        for sy in (-0.58, 0.58):
            base.add_bev_box(bm_pl, (px, py + sy, 0.54), (2.88, 0.22, 0.14), mat_idx=1, bevel=0.025)
        # Recessed tilled dark-brown garden soil bed
        base.add_bev_box(bm_pl, (px, py, 0.46), (2.52, 0.98, 0.10), mat_idx=2, bevel=0.01)
        # Dense lush layered green foliage tufts + 22 multi-petal flowers per bed!
        for k in range(12):
            ox = rng_f.uniform(-1.05, 1.05)
            oy = rng_f.uniform(-0.34, 0.34)
            add_leaf_tuft(bm_fl, (px + ox, py + oy, 0.51), scale=rng_f.uniform(0.85, 1.30),
                          n_blades=7, mat_idx=0, seed=bi * 100 + k)
        for k in range(22):
            ox = rng_f.uniform(-1.08, 1.08)
            oy = rng_f.uniform(-0.36, 0.36)
            p_mat = (1, 2, 3, 5)[(k + bi) % 4]
            add_blossom(bm_fl, (px + ox, py + oy, 0.51), r_pet=rng_f.uniform(0.055, 0.082),
                        mat_petal=p_mat, mat_core=4, mat_stem=0, stem_h=rng_f.uniform(0.18, 0.34))

    base.finish_bm("Plaza_Planters", bm_pl, [M["red_brick"], M["stone_trim"], M["soil"]], col, uv_scale=0.68, smooth=False)
    base.finish_bm("Plaza_Trees", bm_tr, [M["wood"], M["foliage"]], col, uv_scale=0.52, smooth=True)
    base.finish_bm("Plaza_Flowers", bm_fl,
                   [M["foliage"], M["flower_pink"], M["flag_gold"], M["flower_red"], M["gold"], M["flower_violet"]],
                   col, uv_scale=1.0, smooth=False)

    # Festive flank bunting pennants
    bm_b = bmesh.new()
    for p0, p1 in [
        (Vector((-11.6, -10.2, 7.2)), Vector((-7.4, 9.6, 8.4))),
        (Vector((11.6, -10.2, 7.2)), Vector((7.4, 9.6, 8.4))),
        (Vector((-11.4, -1.5, 9.0)), Vector((-6.8, 13.8, 9.8))),
        (Vector((11.4, -1.5, 9.0)), Vector((6.8, 13.8, 9.8))),
    ]:
        n = 18
        for i in range(n):
            t0, t1, tm = i / n, (i + 1) / n, (i + 0.5) / n
            q0 = p0.lerp(p1, t0) + Vector((0, 0, -math.sin(t0 * math.pi) * 0.78))
            q1 = p0.lerp(p1, t1) + Vector((0, 0, -math.sin(t1 * math.pi) * 0.78))
            qm = p0.lerp(p1, tm) + Vector((0, 0, -math.sin(tm * math.pi) * 0.78 - 0.34))
            bm_b.faces.new([bm_b.verts.new(q0), bm_b.verts.new(q1), bm_b.verts.new(qm)]).material_index = i % 3
    base.finish_bm("Bunting_Strings", bm_b, [M["flag_red"], M["flag_blue"], M["flag_gold"]], col, auto_uv=True)

    # Alchemy pedestal
    bm_a = bmesh.new()
    px, py = 4.2, -7.2
    base.add_lathe(bm_a, [(0.82, 0.0), (0.72, 0.24), (0.42, 0.44), (0.36, 0.96), (0.64, 1.18), (0.72, 1.32), (0.52, 1.34)],
                   segs=6, center=(px, py, 0.0), mat_idx=0)
    base.add_cyl(bm_a, (px, py, 1.36), 0.50, 0.50, 0.05, segs=12, mat_idx=1)
    res = bmesh.ops.create_icosphere(bm_a, subdivisions=1, radius=0.17,
                                     matrix=Matrix.Translation((px, py, 1.72)) @ Matrix.Diagonal((0.7, 0.7, 1.45, 1.0)))
    for f in bm_a.faces:
        if all(v in set(res["verts"]) for v in f.verts):
            f.material_index = 1
    base.finish_bm("Alchemy_Pedestal", bm_a, [M["stone_trim"], M["cyber_cyan"]], col, uv_scale=0.6)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = base.get_col("FreedomPlazaPolish2")

    M = {
        "cobble": base.make_pbr_mat("Mat_Cobble", "cobble_albedo.jpg", nrm_file="cobble_normal.jpg", rough_file="cobble_rough.jpg", nrm_strength=1.10),
        "mosaic": base.make_pbr_mat("Mat_CenterMosaic", "mosaic_albedo.jpg", nrm_file="mosaic_normal.jpg", rough_file="mosaic_rough.jpg", nrm_strength=0.95),
        "fountain_stone": base.make_pbr_mat("Mat_FountainStone", "fountain_stone_albedo.jpg", nrm_file="fountain_stone_normal.jpg", rough_file="fountain_stone_rough.jpg", nrm_strength=0.80),
        "red_brick": base.make_pbr_mat("Mat_RedBrick", "red_brick_albedo.jpg", nrm_file="red_brick_normal.jpg", rough_file="red_brick_rough.jpg", nrm_strength=1.10),
        "soil": base.make_pbr_mat("Mat_GardenSoil", "soil_albedo.jpg", nrm_file="soil_normal.jpg", rough_file="soil_rough.jpg", nrm_strength=1.15),
        "dirt_road": base.make_pbr_mat("Mat_DirtRoad", "dirt_road_albedo.jpg", nrm_file="dirt_road_normal.jpg", rough_file="dirt_road_rough.jpg", nrm_strength=0.90),
        "plaster": base.make_pbr_mat("Mat_Plaster", "plaster_albedo.jpg", nrm_file="plaster_normal.jpg", rough_file="plaster_rough.jpg", nrm_strength=0.60),
        "stone": base.make_pbr_mat("Mat_StoneAshlar", "stone_albedo.jpg", nrm_file="stone_normal.jpg", rough_file="stone_rough.jpg", nrm_strength=1.05),
        "stone_trim": base.make_pbr_mat("Mat_StoneTrim", "stone_albedo.jpg", color_hex="#E6DDCC", nrm_file="stone_normal.jpg", rough_file="stone_rough.jpg", nrm_strength=0.75),
        "wood": base.make_pbr_mat("Mat_WoodTimber", "wood_albedo.jpg", nrm_file="wood_normal.jpg", rough_file="wood_rough.jpg", nrm_strength=0.75),
        "wood_light": base.make_pbr_mat("Mat_WoodLight", "wood_light_albedo.jpg", nrm_file="wood_light_normal.jpg", rough_file="wood_light_rough.jpg", nrm_strength=0.70),
        "roof_red": base.make_pbr_mat("Mat_RoofRed", "roof_red_albedo.jpg", nrm_file="roof_red_normal.jpg", rough_file="roof_red_rough.jpg", nrm_strength=1.15, double_sided=True),
        "roof_blue": base.make_pbr_mat("Mat_RoofBlue", "roof_blue_albedo.jpg", nrm_file="roof_blue_normal.jpg", rough_file="roof_blue_rough.jpg", nrm_strength=1.15, double_sided=True),
        "awning_red": base.make_pbr_mat("Mat_AwningRed", "awning_red_albedo.jpg", nrm_file="awning_red_normal.jpg", rough_file="awning_red_rough.jpg", nrm_strength=0.68, double_sided=True),
        "awning_blue": base.make_pbr_mat("Mat_AwningBlue", "awning_blue_albedo.jpg", nrm_file="awning_blue_normal.jpg", rough_file="awning_blue_rough.jpg", nrm_strength=0.68, double_sided=True),
        "foliage": base.make_pbr_mat("Mat_Foliage", "foliage_albedo.jpg", nrm_file="foliage_normal.jpg", rough_file="foliage_rough.jpg", nrm_strength=0.80, double_sided=True),
        "hill_grass": base.make_pbr_mat("Mat_HillGrass", "hill_grass_albedo.jpg", nrm_file="hill_grass_normal.jpg", rough_file="hill_grass_rough.jpg", nrm_strength=0.16),
        "iron": base.make_pbr_mat("Mat_WroughtIron", color_hex="#232836", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.86, nrm_strength=0.18),
        "bronze": base.make_pbr_mat("Mat_AgedBronze", color_hex="#9A7642", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.88, nrm_strength=0.22, roughness=0.38),
        "gold": base.make_pbr_mat("Mat_GoldTrim", color_hex="#E4BA5B", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.90, nrm_strength=0.16),
        "window": base.make_pbr_mat("Mat_WindowWarm", "window_warm.jpg", emission_file="window_warm.jpg", emission_strength=1.10, roughness=0.22),
        "jumbotron": base.make_pbr_mat("Mat_JumbotronScreen", "jumbotron_screen.jpg", emission_file="jumbotron_screen.jpg", emission_strength=1.40, roughness=0.18),
        "cyber_dark": base.make_pbr_mat("Mat_CyberDark", color_hex="#1E263D", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.72),
        "cyber_cyan": base.make_pbr_mat("Mat_CyberCyan", color_hex="#42EAFF", emission_hex="#3CE6FF", emission_strength=3.2, roughness=0.10),
        "lamp_glow": base.make_pbr_mat("Mat_LampGlow", color_hex="#FFF1B8", emission_hex="#FFD26A", emission_strength=5.2, roughness=0.10),
        "lantern_glass": base.make_pbr_mat("Mat_LanternGlass", color_hex="#FFF6DC", roughness=0.12, alpha=0.32, double_sided=True),
        "water": base.make_pbr_mat("Mat_FountainWater", color_hex="#48C8F2", nrm_file="water_normal.jpg", nrm_strength=1.30, roughness=0.06, emission_hex="#2CA8E0", emission_strength=0.32, alpha=0.78, double_sided=True),
        "flower_pink": base.make_pbr_mat("Mat_FlowerPink", color_hex="#EC6B98", roughness=0.74, double_sided=True),
        "flower_red": base.make_pbr_mat("Mat_FlowerRed", color_hex="#CF3F52", roughness=0.74, double_sided=True),
        "flower_violet": base.make_pbr_mat("Mat_FlowerViolet", color_hex="#7D69D8", roughness=0.74, double_sided=True),
        "flag_red": base.make_pbr_mat("Mat_FlagRed", color_hex="#D84D4D", nrm_file="awning_red_normal.jpg", roughness=0.82, double_sided=True),
        "flag_blue": base.make_pbr_mat("Mat_FlagBlue", color_hex="#4A78C8", nrm_file="awning_blue_normal.jpg", roughness=0.82, double_sided=True),
        "flag_gold": base.make_pbr_mat("Mat_FlagGold", color_hex="#E6B84C", roughness=0.76, double_sided=True),
    }

    base.build_ground_and_walls(col, M)
    build_fountain_polish2(col, M)

    build_house_polish2("Building_SW_Gate", (-12.8, -19.5, 0.0), math.radians(90), 7.8, 5.6, 7.6, M["roof_blue"], col, M, has_balcony=False, has_dormer=True)
    build_house_polish2("Building_SE_Gate", (12.8, -19.5, 0.0), math.radians(-90), 7.8, 5.6, 7.8, M["roof_red"], col, M, has_balcony=False, has_dormer=True)
    build_house_polish2("Building_W1", (-15.0, -4.5, 0.0), math.radians(90), 8.2, 6.2, 8.2, M["roof_red"], col, M, has_balcony=True)
    build_house_polish2("Building_W2", (-14.4, 6.4, 0.0), math.radians(78), 7.6, 6.0, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True)
    build_house_polish2("Building_E1", (15.0, -4.5, 0.0), math.radians(-90), 8.4, 6.2, 8.6, M["roof_blue"], col, M, has_balcony=True)
    build_house_polish2("Building_E2", (14.4, 6.4, 0.0), math.radians(-78), 7.6, 6.0, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True)
    build_house_polish2("Building_NW", (-11.2, 15.8, 0.0), math.radians(18), 7.4, 5.8, 10.4, M["roof_red"], col, M, has_balcony=True)
    build_house_polish2("Building_NE", (11.2, 15.8, 0.0), math.radians(-18), 7.4, 5.8, 10.0, M["roof_blue"], col, M, has_balcony=True)
    build_house_polish2("Building_BV_W1", (-15.8, 28.0, 0.0), math.radians(90), 8.8, 5.6, 8.8, M["roof_red"], col, M, has_balcony=True)
    build_house_polish2("Building_BV_E1", (15.8, 28.0, 0.0), math.radians(-90), 8.8, 5.6, 9.0, M["roof_blue"], col, M, has_balcony=True)
    build_house_polish2("Building_BV_W2", (-15.8, 42.0, 0.0), math.radians(90), 9.0, 5.6, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True)
    build_house_polish2("Building_BV_E2", (15.8, 42.0, 0.0), math.radians(-90), 9.0, 5.6, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True)

    st_w = base.build_stall("Stall_Weapon", (-9.4, 1.2, 0.0), math.radians(90), M["awning_red"], M["cyber_cyan"], col, M)
    st_c = base.build_stall("Stall_Cafe", (9.4, 1.2, 0.0), math.radians(-90), M["awning_blue"], M["flag_gold"], col, M)
    # Trim stall front posts slightly under canopy cloth so zero post tips poke through awnings!
    for st in (st_w, st_c):
        awn_vs = {vi for p in st.data.polygons if p.material_index == 2 for vi in p.vertices}
        for vi in awn_vs:
            st.data.vertices[vi].co.z += 0.22
        st.data.update()
    base.build_jumbotron_arch(col, M)
    build_ornate_streetlamps(col, M)
    build_botanical_trees_and_planters(col, M)
    build_courtyard_gap_sealers(col, M)
    build_enclosed_skyline_and_iron_gate(col, M)

    total_tris = sum((o.data.calc_loop_triangles() or len(o.data.loop_triangles)) for o in col.objects if o.type == 'MESH')
    print(f"POLISH-2 PLAZA STATS: objects={len(col.objects)}, total_tris={total_tris}")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format='GLB', export_yup=True, export_apply=True,
        export_materials='EXPORT', export_texcoords=True, export_normals=True,
        export_image_format='JPEG', export_image_quality=88,
        export_cameras=False, export_lights=False,
    )
    print(f"EXPORTED POLISH-2 PLAZA: {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    # Golden Sunset / Dusk Lighting QA matching 《星界叛逆》 mood & replicating ALL 7 user shots!
    world = bpy.data.worlds.new("DuskSky")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*base.srgb("#E8A482"), 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
    bpy.ops.object.light_add(type='SUN', location=(22, -16, 18))
    sun = bpy.context.active_object
    sun.data.energy = 3.8; sun.data.color = (1.0, 0.78, 0.56)
    sun.rotation_euler = Euler((math.radians(62), math.radians(-16), math.radians(42)))
    bpy.ops.object.light_add(type='SUN', location=(-18, 22, 16))
    fill = bpy.context.active_object
    fill.data.energy = 1.0; fill.data.color = (0.64, 0.76, 1.0)
    fill.rotation_euler = Euler((math.radians(55), 0, math.radians(-140)))

    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 960
    sc.render.resolution_y = 540
    sc.view_settings.view_transform = 'AgX'

    def shot(fn, loc, tgt, lens=28):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object
            cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    # 7 targeted QA shots directly matching ALL 7 user screenshots!
    shot("p2_1_iron_gate.png", (0.0, 44.0, 2.8), (0.0, 62.0, 3.4), lens=32)
    shot("p2_2_corner_w2_no_cyl.png", (-3.2, 7.6, 2.5), (-14.2, 6.2, 3.0), lens=28)
    shot("p2_3_alley_sealed.png", (-5.5, -14.5, 2.2), (-14.5, -11.5, 2.6), lens=32)
    shot("p2_4_flowerbed.png", (-3.2, -9.2, 2.0), (-5.2, -12.6, 0.65), lens=44)
    shot("p2_5_fountain.png", (-5.4, -6.2, 2.3), (0.0, 0.0, 2.1), lens=32)
    shot("p2_6_streetlamp.png", (-3.2, -7.8, 3.2), (-5.1, -5.8, 3.5), lens=48)
    shot("p2_7_mosaic_floor.png", (-2.2, -6.6, 2.4), (0.0, -3.2, 0.1), lens=36)
    print("ALL 7 POLISH-2 QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
