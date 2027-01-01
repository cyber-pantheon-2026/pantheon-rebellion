#!/usr/bin/env python3
"""
Cyber Pantheon — 《Pantheon Rebellion》 CH.1 Boss Arena: Capitol Forecourt Courtyard (`ch1_boss_courtyard.glb`)
Completely enclosed, ZERO clipping / ZERO holes circular European marble amphitheatre arena for `Optimus Vanguard`!

Coordinate System (Blender Z-up -> glTF/Three.js Y-up: x=bx, y=bz, z=-by):
  - Playable inner marble fighting floor: R = 20.0m (40m diameter!)
  - Closed 360° fluted colonnade + solid outer ashlar enclosure wall: R = 20.6m..24.8m, H = 10.6m
  - North Grand Capitol Facade (Three.js z = -20..-32): wide marble stairs + 6 giant Corinthian columns
    + sculpted pediment + sealed Capitol wrought-iron double gate + massive distant Capitol Dome!
  - South Entrance Archway (Three.js z = +20..+24): sealed iron gate preventing out-of-bounds backup.
  - 8 Warm Golden Braziers (R=16.5m) + 4 Cyber Suppression Pylons (R=13.5m, glowing cyan).
  - Exports exact `boss_colliders.json` for Game Dev!
"""
import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

PLAZA_DIR = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/plaza_ch1"
sys.path.insert(0, PLAZA_DIR)
import build_freedom_plaza_aaa as base
import build_freedom_plaza_polish as p1

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_BLEND = os.path.join(SCRIPT_DIR, "ch1_boss_courtyard.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/ch1_boss_courtyard.glb"
OUT_COLLIDERS = os.path.join(SCRIPT_DIR, "boss_colliders.json")
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/pbr_orm_qa/boss"
os.makedirs(SCRIPT_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def add_fluted_column(bm, x, y, z0, r_bot, r_top, height, mat_marble=0, mat_gold=2, segs=16):
    # Square plinth + torus molded base
    base.add_bev_box(bm, (x, y, z0 + 0.28), (r_bot * 2.55, r_bot * 2.55, 0.56), mat_idx=mat_marble, bevel=0.04)
    base.add_lathe(bm, [(r_bot * 1.28, 0.0), (r_bot * 1.18, 0.16), (r_bot * 1.24, 0.30), (r_bot, 0.44)],
                   segs=segs, center=(x, y, z0 + 0.56), mat_idx=mat_marble)
    # Tapered shaft with subtle entasis!
    sh_h = height - 1.56
    base.add_lathe(bm, [(r_bot, 0.0), (r_bot * 0.99, sh_h * 0.35), (r_top * 1.03, sh_h * 0.72), (r_top, sh_h)],
                   segs=segs, center=(x, y, z0 + 1.00), mat_idx=mat_marble)
    # Gilded collar ring + flared Corinthian capital + square abacus!
    zc = z0 + 1.00 + sh_h
    base.add_cyl(bm, (x, y, zc), r_top * 1.15, r_top * 1.15, 0.12, segs=segs, mat_idx=mat_gold)
    base.add_lathe(bm, [(r_top, 0.0), (r_top * 1.16, 0.22), (r_top * 1.48, 0.42), (r_top * 1.50, 0.50)],
                   segs=segs, center=(x, y, zc + 0.06), mat_idx=mat_marble)
    base.add_bev_box(bm, (x, y, zc + 0.56), (r_top * 3.1, r_top * 3.1, 0.22), mat_idx=mat_marble, bevel=0.03)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = base.get_col("BossCourtyardCH1")

    # Substance PBR Vol. 2 calibrated materials + single packed glTF 2.0 ORM (R=AO, G=Rough, B=Metal)!
    M = {
        "marble": base.make_pbr_mat("Mat_CapitolMarble", "fountain_stone_albedo.jpg", color_hex="#F0EBE1",
                                    nrm_file="fountain_stone_normal.jpg", orm_file="fountain_stone_orm.jpg", nrm_strength=0.65),
        "stone": base.make_pbr_mat("Mat_CapitolStone", "stone_albedo.jpg", color_hex="#E2DACD",
                                   nrm_file="stone_normal.jpg", orm_file="stone_orm.jpg", nrm_strength=1.10),
        "cobble": base.make_pbr_mat("Mat_ArenaCobble", "cobble_albedo.jpg",
                                    nrm_file="cobble_normal.jpg", orm_file="cobble_orm.jpg", nrm_strength=1.65),
        "mosaic": base.make_pbr_mat("Mat_ArenaMosaic", "mosaic_albedo.jpg",
                                    nrm_file="mosaic_normal.jpg", orm_file="mosaic_orm.jpg", nrm_strength=1.40),
        "gold": base.make_pbr_mat("Mat_BrassGold", color_hex="#F2CA6E", nrm_file="iron_normal.jpg",
                                  orm_file="metal_pure_orm.jpg", nrm_strength=0.18),
        # Calibrated Substance Vol. 2 dark painted forged iron (dielectric paint #383F4E + worn metallic edges in ORM!)
        "iron": base.make_pbr_mat("Mat_CapitolIron", color_hex="#383F4E", nrm_file="iron_normal.jpg",
                                  orm_file="iron_painted_orm.jpg", nrm_strength=0.24),
        "roof_blue": base.make_pbr_mat("Mat_DomeSlate", "roof_blue_albedo.jpg", color_hex="#4A6488",
                                       nrm_file="roof_blue_normal.jpg", orm_file="roof_blue_orm.jpg", nrm_strength=0.85),
        "fire_core": base.make_pbr_mat("Mat_FlameCore", color_hex="#FFF4A8", emission_hex="#FFE055", emission_strength=6.5, roughness=0.10),
        "fire_mid": base.make_pbr_mat("Mat_FlameMid", color_hex="#FF9D1C", emission_hex="#FF8008", emission_strength=4.8, roughness=0.15),
        "fire_outer": base.make_pbr_mat("Mat_FlameOuter", color_hex="#D9380C", emission_hex="#E63B08", emission_strength=2.8, roughness=0.22),
        "coal": base.make_pbr_mat("Mat_EmberCoal", color_hex="#261412", emission_hex="#C83812", emission_strength=1.4, roughness=0.88),
        "cyan_glow": base.make_pbr_mat("Mat_SuppressCyan", color_hex="#5CEEFF", emission_hex="#2AD6FF", emission_strength=4.6, roughness=0.12),
        # Calibrated Substance Vol. 2 painted cyber armor coating (dielectric #343E52 + subtle worn metallic ORM!)
        "dark_metal": base.make_pbr_mat("Mat_PylonDark", color_hex="#343E52", nrm_file="iron_normal.jpg",
                                        orm_file="iron_painted_orm.jpg", nrm_strength=0.22),
        "banner_red": base.make_pbr_mat("Mat_CapitolBanner", color_hex="#9E2430", roughness=0.76, double_sided=True),
        "window_dark": base.make_pbr_mat("Mat_DrumWindow", color_hex="#242C3E", roughness=0.26, metallic=0.18),
    }

    # 1. Oversized Zero-Leak Solid Floor (R=34m disc cobble + R=11.5m central mosaic + golden brass inlay rings!)
    bm_f = bmesh.new()
    uv = bm_f.loops.layers.uv.verify()
    segs = 64
    R_out = 34.0
    ring = [bm_f.verts.new((math.cos(2 * math.pi * i / segs) * R_out, math.sin(2 * math.pi * i / segs) * R_out, 0.0)) for i in range(segs)]
    f_cob = bm_f.faces.new(ring); f_cob.material_index = 0
    for lp in f_cob.loops:
        lp[uv].uv = (lp.vert.co.x * 0.24, lp.vert.co.y * 0.24)
    # Central marble mandala inlay (lifted 0.040m above cobble to guarantee ZERO Z-fighting at all distances!)
    R_in = 11.4
    ring_m = [bm_f.verts.new((math.cos(2 * math.pi * i / segs) * R_in, math.sin(2 * math.pi * i / segs) * R_in, 0.040)) for i in range(segs)]
    f_mos = bm_f.faces.new(ring_m); f_mos.material_index = 1
    for lp in f_mos.loops:
        lp[uv].uv = (lp.vert.co.x / (2 * R_in) + 0.5, lp.vert.co.y / (2 * R_in) + 0.5)
    # Raised golden inlay boundary rings framing both the mosaic (R=11.4) and arena ring (R=19.6)
    for rr, rw in ((11.4, 0.28), (19.6, 0.36)):
        base.add_lathe(bm_f, [(rr - rw, 0.0), (rr - rw * 0.5, 0.055), (rr + rw * 0.5, 0.055), (rr + rw, 0.0)],
                       segs=64, center=(0, 0, 0.025), mat_idx=2)
    # Thick solid floor slab skirt sunk strictly BELOW cobble (top at Z=-0.08m, ZERO coplanar overlap with Z=0.0!)
    base.add_cyl(bm_f, (0, 0, -0.68), R_out, R_out, 1.20, segs=48, mat_idx=3)
    base.finish_bm("Arena_Floor", bm_f, [M["cobble"], M["mosaic"], M["gold"], M["stone"]], col, auto_uv=False, smooth=False)

    # 2. 360° Enclosed Marble Colonnade + Outer Solid Ashlar Perimeter Wall (ZERO clipping/holes!)
    bm_c = bmesh.new()
    # 0=marble, 1=stone, 2=gold, 3=banner_red
    n_cols = 24
    R_col = 20.6
    R_wall = 24.4
    col_h = 7.4
    for i in range(n_cols):
        ang = 2 * math.pi * i / n_cols
        deg = math.degrees(ang)
        # Skip inner openings directly facing North Capitol Steps (ang near +90 deg) & South Entry (-90 deg)
        if 64 <= deg <= 116 or 244 <= deg <= 296:
            continue
        cx, cy = math.cos(ang) * R_col, math.sin(ang) * R_col
        add_fluted_column(bm_c, cx, cy, 0.0, 0.62, 0.50, col_h, mat_marble=0, mat_gold=2, segs=14)
        # Outer wall marble pilaster aligning radially with every column bay (breaks up flat brick wall!)
        px_w, py_w = math.cos(ang) * (R_wall - 0.52), math.sin(ang) * (R_wall - 0.52)
        base.add_bev_box(bm_c, (px_w, py_w, 4.3), (0.62, 0.92, 8.6), rot=(0, 0, ang), mat_idx=0, bevel=0.04)
        base.add_bev_box(bm_c, (px_w, py_w, 7.18), (0.76, 1.12, 0.22), rot=(0, 0, ang), mat_idx=2, bevel=0.02)
        # Rich heraldic crimson senate banners with gold rod, chains, central diamond crest & swallowtail hem!
        if i % 3 == 0:
            ba = ang + (math.pi / n_cols)
            bx, by = math.cos(ba) * (R_wall - 0.92), math.sin(ba) * (R_wall - 0.92)
            base.add_bev_box(bm_c, (bx, by, 5.10), (0.07, 1.24, 3.65), rot=(0, 0, ba), mat_idx=3, bevel=0.01)
            # Gold vertical center border & side trims + diamond emblem
            base.add_bev_box(bm_c, (bx - math.cos(ba) * 0.04, by - math.sin(ba) * 0.04, 5.10), (0.03, 0.14, 3.55), rot=(0, 0, ba), mat_idx=2, bevel=0.005)
            for sgn in (-0.58, 0.58):
                tx = bx + math.sin(ba) * sgn - math.cos(ba) * 0.04
                ty = by - math.cos(ba) * sgn - math.sin(ba) * 0.04
                base.add_bev_box(bm_c, (tx, ty, 5.10), (0.03, 0.07, 3.62), rot=(0, 0, ba), mat_idx=2, bevel=0.005)
            base.add_bev_box(bm_c, (bx - math.cos(ba) * 0.055, by - math.sin(ba) * 0.055, 5.25), (0.04, 0.52, 0.52), rot=(math.pi / 4, 0, ba), mat_idx=2, bevel=0.01)
            # Top crossbar + finial spheres + bottom gold bar & swallowtail gold tips
            base.add_bev_box(bm_c, (bx, by, 6.96), (0.14, 1.54, 0.14), rot=(0, 0, ba), mat_idx=2, bevel=0.02)
            base.add_bev_box(bm_c, (bx, by, 3.24), (0.10, 1.32, 0.10), rot=(0, 0, ba), mat_idx=2, bevel=0.015)
            for sgn in (-0.38, 0.38):
                tx = bx + math.sin(ba) * sgn
                ty = by - math.cos(ba) * sgn
                base.add_bev_box(bm_c, (tx, ty, 7.24), (0.05, 0.05, 0.55), rot=(0, 0, ba), mat_idx=2, bevel=0.005)
                base.add_bev_box(bm_c, (tx, ty, 2.95), (0.05, 0.42, 0.48), rot=(0, 0, ba), mat_idx=3, bevel=0.008)

    # Continuous solid curved colonnade entablature + cornice ring (R=19.8..25.0, z=7.4..9.4)!
    ent_segs = 48
    ent_prof = [
        (R_col - 0.85, 7.40), (R_col - 0.85, 8.20), (R_col - 1.15, 8.55),
        (R_wall + 0.65, 8.55), (R_wall + 0.65, 9.65), (R_col - 0.85, 9.65), (R_col - 0.85, 7.40),
    ]
    base.add_lathe(bm_c, ent_prof, segs=ent_segs, center=(0, 0, 0.0), mat_idx=0)
    # Completely sealed outer curved ashlar perimeter wall (R=24.0..25.4, z=0..10.8m — 360° solid!)
    wall_prof = [
        (R_wall - 0.35, -0.2), (R_wall - 0.35, 10.6), (R_wall + 1.05, 10.6),
        (R_wall + 1.05, -0.2), (R_wall - 0.35, -0.2),
    ]
    base.add_lathe(bm_c, wall_prof, segs=ent_segs, center=(0, 0, 0.0), mat_idx=1)
    # Cream marble plinth baseboard + upper molding frieze wrapping inside of brick wall (eliminates flat wall look!)
    base.add_lathe(bm_c, [(R_wall - 0.72, 0.0), (R_wall - 0.72, 1.05), (R_wall - 0.46, 1.25), (R_wall - 0.32, 1.25), (R_wall - 0.32, 0.0)],
                   segs=ent_segs, center=(0, 0, 0.0), mat_idx=0)
    base.add_lathe(bm_c, [(R_wall - 0.68, 7.10), (R_wall - 0.68, 7.55), (R_wall - 0.32, 7.55), (R_wall - 0.32, 7.10)],
                   segs=ent_segs, center=(0, 0, 0.0), mat_idx=0)
    # Upper ornate balustrade rim ring around parapet
    base.add_lathe(bm_c, [(R_col - 0.5, 9.65), (R_col - 0.5, 10.35), (R_col + 0.15, 10.35), (R_col + 0.15, 9.65)],
                   segs=ent_segs, center=(0, 0, 0.0), mat_idx=0)
    base.finish_bm("Colonnade_Enclosure", bm_c, [M["marble"], M["stone"], M["gold"], M["banner_red"]], col, uv_scale=0.35, smooth=False)

    # 3. North Grand Capitol Facade, Wide Steps, Pediment & Distant Iconic Capitol Dome! (y = +19.5 .. +42)
    bm_cap = bmesh.new()
    # 0=marble, 1=stone, 2=gold, 3=roof_blue, 4=iron, 5=window_dark
    # Grand 4-step wide marble podium stair
    for s in range(4):
        sz = 0.28 * (s + 1)
        sy_pos = 19.6 + s * 0.85
        base.add_bev_box(bm_cap, (0.0, sy_pos + 3.2, sz * 0.5), (19.0 - s * 0.4, 7.6 - s * 0.5, sz), mat_idx=0, bevel=0.03)
    # Massive solid Capitol temple backing facade sealing North gap 100% (cream marble above portico so no brick ears!)
    base.add_bev_box(bm_cap, (0.0, 26.8, 5.4), (24.4, 4.8, 10.8), mat_idx=1, bevel=0.08)
    base.add_bev_box(bm_cap, (0.0, 26.8, 12.2), (24.8, 5.0, 3.2), mat_idx=0, bevel=0.08)
    base.add_bev_box(bm_cap, (0.0, 26.8, 13.85), (25.4, 5.4, 0.45), mat_idx=0, bevel=0.04)
    # 6 Heroic Giant Corinthian Columns across the Capitol portico!
    for cx in (-7.8, -4.7, -1.65, 1.65, 4.7, 7.8):
        add_fluted_column(bm_cap, cx, 21.8, 1.12, 0.72, 0.58, 9.6, mat_marble=0, mat_gold=2, segs=16)
    # Grand triangular classical Pediment over the portico with overhanging raking cornices & gold frieze!
    base.add_bev_box(bm_cap, (0.0, 23.0, 11.15), (19.4, 4.5, 1.10), mat_idx=0, bevel=0.06)
    base.add_bev_box(bm_cap, (0.0, 20.68, 11.68), (19.6, 0.24, 0.20), mat_idx=2, bevel=0.02)
    p_fl = bm_cap.verts.new((-9.8, 20.95, 11.78))
    p_fr = bm_cap.verts.new((9.8, 20.95, 11.78))
    p_ft = bm_cap.verts.new((0.0, 20.95, 15.75))
    p_bl = bm_cap.verts.new((-9.8, 25.4, 11.78))
    p_br = bm_cap.verts.new((9.8, 25.4, 11.78))
    p_bt = bm_cap.verts.new((0.0, 25.4, 15.75))
    for vs in ([p_fl, p_fr, p_ft], [p_br, p_bl, p_bt], [p_fl, p_ft, p_bt, p_bl], [p_fr, p_br, p_bt, p_ft]):
        bm_cap.faces.new(vs).material_index = 0
    # Crisp protruding raking cornice rafters framing the triangular pediment!
    rake_ang = math.atan2(15.75 - 11.78, 9.8)
    rake_len = math.hypot(9.8, 15.75 - 11.78) + 0.85
    base.add_bev_box(bm_cap, (-4.9, 20.68, 13.85), (rake_len, 0.65, 0.42), rot=(0, -rake_ang, 0), mat_idx=0, bevel=0.04)
    base.add_bev_box(bm_cap, (4.9, 20.68, 13.85), (rake_len, 0.65, 0.42), rot=(0, rake_ang, 0), mat_idx=0, bevel=0.04)
    # Sculpted Gilded 8-Ray Pantheon Starburst Seal inside pediment!
    base.add_cyl(bm_cap, (0.0, 20.76, 13.15), 1.10, 1.10, 0.18, segs=20, rot=(math.pi / 2, 0, 0), mat_idx=2)
    base.add_cyl(bm_cap, (0.0, 20.65, 13.15), 0.72, 0.72, 0.18, segs=16, rot=(math.pi / 2, 0, 0), mat_idx=0)
    for rk in range(8):
        ra = rk * (math.pi / 4.0)
        base.add_bev_box(bm_cap, (math.cos(ra) * 0.96, 20.62, 13.15 + math.sin(ra) * 0.96),
                         (0.82, 0.16, 0.14 if rk % 2 == 0 else 0.10), rot=(0, -ra, 0), mat_idx=2, bevel=0.015)

    # Massive Sealed Wrought-Iron Capitol Doors at y=24.3
    base.add_bev_box(bm_cap, (0.0, 24.35, 5.2), (6.4, 0.35, 8.2), mat_idx=4, bevel=0.04)
    for gx in (-2.8, -1.9, -1.0, 0.0, 1.0, 1.9, 2.8):
        base.add_cyl(bm_cap, (gx, 24.12, 5.2), 0.08, 0.08, 8.0, segs=6, mat_idx=2)
    for gz in (2.2, 4.8, 7.6):
        base.add_bev_box(bm_cap, (0.0, 24.12, gz), (6.4, 0.22, 0.22), mat_idx=2, bevel=0.02)

    # Iconic Towering Capitol Dome with SOLID INNER MARBLE DRUM, arched windows & gilded dome ribs!
    dy = 36.0
    # Lower podium drum + wide molded cornice base
    base.add_cyl(bm_cap, (0.0, dy, 10.6), 11.4, 11.4, 10.4, segs=32, mat_idx=0)
    base.add_cyl(bm_cap, (0.0, dy, 15.65), 11.85, 11.65, 0.95, segs=32, mat_idx=0)
    # SOLID recessed inner marble drum core behind the 16 colonnade pillars (fixes hollow sky-leak bug!)
    base.add_cyl(bm_cap, (0.0, dy, 18.85), 9.25, 9.25, 6.8, segs=32, mat_idx=0)
    # Dark classical drum windows between pillars
    for k in range(16):
        ka = 2 * math.pi * k / 16
        kwa = ka + (math.pi / 16)
        wx, wy = math.cos(kwa) * 9.28, dy + math.sin(kwa) * 9.28
        base.add_bev_box(bm_cap, (wx, wy, 18.9), (0.28, 1.38, 3.35), rot=(0, 0, kwa), mat_idx=5, bevel=0.02)
        base.add_bev_box(bm_cap, (wx, wy, 20.68), (0.38, 1.62, 0.28), rot=(0, 0, kwa), mat_idx=2, bevel=0.02)
        # Drum peristyle columns seated solidly on base ring
        add_fluted_column(bm_cap, math.cos(ka) * 10.85, dy + math.sin(ka) * 10.85, 16.05, 0.42, 0.36, 5.7, mat_marble=0, mat_gold=2, segs=12)
    # Upper drum entablature collar sealing dome rim 100%!
    base.add_cyl(bm_cap, (0.0, dy, 21.95), 11.55, 11.75, 1.15, segs=32, mat_idx=0)
    base.add_cyl(bm_cap, (0.0, dy, 22.58), 11.20, 11.20, 0.24, segs=32, mat_idx=2)
    # Smooth high-segment slate-blue dome with 12 gilded meridian ribs!
    dome_prof = [(10.75, 22.55), (10.55, 24.4), (9.65, 26.8), (8.10, 29.3), (5.95, 31.4), (3.45, 32.9), (1.75, 33.45)]
    base.add_lathe(bm_cap, dome_prof, segs=36, center=(0, dy, 0.0), mat_idx=3)
    for r in range(12):
        ra = 2 * math.pi * r / 12
        pts = [(math.cos(ra) * (pr + 0.10), dy + math.sin(ra) * (pr + 0.10), pz) for pr, pz in dome_prof]
        base.add_loft(bm_cap, pts, [0.13] * len(pts), segs=6, mat_idx=2)
    # Ornate lantern cupola + gilded spire finial
    base.add_cyl(bm_cap, (0.0, dy, 35.15), 1.65, 1.50, 3.6, segs=16, mat_idx=0)
    base.add_cyl(bm_cap, (0.0, dy, 36.95), 1.85, 1.85, 0.35, segs=16, mat_idx=2)
    base.add_lathe(bm_cap, [(1.55, 0.0), (0.85, 1.25), (0.14, 3.9)], segs=16, center=(0, dy, 37.10), mat_idx=2)

    # South Entry Sealed Gate & Wall (y = -20.5 .. -24.8 — ZERO escape / out-of-bounds void!)
    base.add_bev_box(bm_cap, (-9.8, -21.8, 5.2), (10.2, 3.4, 10.4), mat_idx=1, bevel=0.08)
    base.add_bev_box(bm_cap, (9.8, -21.8, 5.2), (10.2, 3.4, 10.4), mat_idx=1, bevel=0.08)
    base.add_bev_box(bm_cap, (0.0, -21.8, 9.2), (10.4, 3.4, 2.8), mat_idx=0, bevel=0.06)
    base.add_bev_box(bm_cap, (0.0, -21.6, 4.0), (9.4, 0.28, 7.8), mat_idx=4, bevel=0.02)
    for k in range(19):
        gx = -4.5 + k * 0.5
        base.add_cyl(bm_cap, (gx, -21.35, 4.0), 0.06, 0.06, 7.8, segs=6, mat_idx=4)
    for gz in (1.4, 3.8, 6.4):
        base.add_bev_box(bm_cap, (0.0, -21.35, gz), (9.4, 0.18, 0.18), mat_idx=2, bevel=0.02)
    base.finish_bm("Capitol_Facade_And_Gates", bm_cap, [M["marble"], M["stone"], M["gold"], M["roof_blue"], M["iron"], M["window_dark"]], col, uv_scale=0.30, smooth=False)

    # 4. 8 Warm Golden Classical Braziers (R=16.4m, sculpted multi-tongue flame!) + 4 Sleek Cyber Suppression Pylons (R=13.0m)
    bm_br = bmesh.new()   # 0=marble, 1=gold, 2=coal, 3=fire_outer, 4=fire_mid, 5=fire_core, 6=dark_metal, 7=cyan_glow
    braziers = []
    for i in range(8):
        ang = math.radians(22.5 + i * 45.0)
        bx, by = math.cos(ang) * 16.4, math.sin(ang) * 16.4
        base.add_lathe(bm_br, [(0.66, 0.0), (0.60, 0.30), (0.36, 0.58), (0.30, 1.44), (0.64, 1.78), (0.82, 2.00), (0.66, 2.06), (0.50, 1.88)],
                       segs=12, center=(bx, by, 0.0), mat_idx=0)
        # Bronze-gold bowl rim + glowing charcoal ember bed
        base.add_cyl(bm_br, (bx, by, 1.98), 0.78, 0.70, 0.14, segs=12, mat_idx=1)
        base.add_cyl(bm_br, (bx, by, 1.96), 0.58, 0.54, 0.16, segs=10, mat_idx=2)
        # Stylized multi-tongue flickering flame cluster (NO smooth peach egg!)
        for ft in range(5):
            fa = ang + ft * (2 * math.pi / 5.0)
            rad_f = 0.22 if ft < 4 else 0.0
            fh = 0.78 if ft % 2 == 0 else 0.58
            fx, fy = bx + math.cos(fa) * rad_f, by + math.sin(fa) * rad_f
            tilt = (math.sin(fa) * 0.16, -math.cos(fa) * 0.16, 0.0)
            base.add_loft(bm_br,
                          [(fx, fy, 2.00), (fx + tilt[0] * 0.3, fy + tilt[1] * 0.3, 2.00 + fh * 0.42),
                           (fx + tilt[0] * 0.8, fy + tilt[1] * 0.8, 2.00 + fh)],
                          [0.24 if ft == 4 else 0.16, 0.13 if ft == 4 else 0.09, 0.015], segs=6, mat_idx=3)
        # Inner bright amber & hot white-gold flame tongues
        base.add_loft(bm_br, [(bx, by, 2.02), (bx + 0.03, by - 0.02, 2.34), (bx - 0.02, by + 0.02, 2.74)],
                      [0.26, 0.15, 0.02], segs=6, mat_idx=4)
        base.add_loft(bm_br, [(bx, by, 2.04), (bx, by, 2.26), (bx, by, 2.52)],
                      [0.16, 0.09, 0.015], segs=6, mat_idx=5)
        braziers.append({"name": f"Brazier_{i+1}", "x": round(bx, 3), "z": round(-by, 3), "radius": 0.68, "topY": 2.02})

    pylons = []
    for i, deg in enumerate((45, 135, 225, 315)):
        ang = math.radians(deg)
        px, py = math.cos(ang) * 13.0, math.sin(ang) * 13.0
        # Sleek hexagonal armored pedestal + tapered obelisk core (NO chunky chess rook!)
        base.add_cyl(bm_br, (px, py, 0.18), 0.92, 0.78, 0.36, segs=6, mat_idx=6)
        base.add_cyl(bm_br, (px, py, 2.05), 0.36, 0.22, 3.45, segs=6, mat_idx=6)
        # 4 sharp chamfered cyber armor fins + vertical glowing cyan containment conduits!
        for k in range(4):
            ka = ang + k * (math.pi / 2.0) + math.pi / 4.0
            ca, sa = math.cos(ka), math.sin(ka)
            base.add_bev_box(bm_br, (px + ca * 0.44, py + sa * 0.44, 1.95), (0.48, 0.14, 3.25),
                             rot=(0, math.radians(-5.5), ka), mat_idx=6, bevel=0.025)
            # Glowing cyan vertical blade light inlaid proudly on outer fin edge (protrudes cleanly outside fin!)
            base.add_bev_box(bm_br, (px + ca * 0.67, py + sa * 0.67, 2.02), (0.11, 0.085, 2.75),
                             rot=(0, math.radians(-5.5), ka), mat_idx=7, bevel=0.01)
        # 2 crisp thin tilted halo emitter rings + floating sharp octahedron crystal core
        for rz, rr, rx in ((3.95, 0.62, 0.22), (4.22, 0.48, -0.24)):
            rm = Euler((rx, 0.12, ang)).to_matrix()
            pts = [Vector((px, py, rz)) + rm @ Vector((math.cos(2 * math.pi * k / 18) * rr, math.sin(2 * math.pi * k / 18) * rr, 0.0)) for k in range(19)]
            base.add_loft(bm_br, pts, [0.045] * 19, segs=6, mat_idx=7)
        # Sharp diamond octahedron crystal (4-sided pyramid pair)
        c_pts_top = [bm_br.verts.new((px + math.cos(ang + k * math.pi / 2) * 0.24, py + math.sin(ang + k * math.pi / 2) * 0.24, 4.35)) for k in range(4)]
        vt = bm_br.verts.new((px, py, 4.92)); vb = bm_br.verts.new((px, py, 3.82))
        for k in range(4):
            nk = (k + 1) % 4
            bm_br.faces.new([c_pts_top[k], c_pts_top[nk], vt]).material_index = 7
            bm_br.faces.new([c_pts_top[nk], c_pts_top[k], vb]).material_index = 7
        pylons.append({"name": f"SuppressPylon_{i+1}", "x": round(px, 3), "z": round(-py, 3), "radius": 0.86, "topY": 4.45})

    base.finish_bm("Braziers_And_Pylons", bm_br,
                   [M["marble"], M["gold"], M["coal"], M["fire_outer"], M["fire_mid"], M["fire_core"], M["dark_metal"], M["cyan_glow"]],
                   col, uv_scale=0.55, smooth=False)

    # Save exact Boss Arena Colliders JSON (glTF Y-up!)
    colliders = {
        "coordinate_system": "glTF / Three.js Y-up (x = bx, y = bz, z = -by)",
        "arena_center": [0.0, 0.0],
        "playable_radius": 19.4,
        "north_stairs_z": -19.2,
        "south_gate_z": 20.8,
        "braziers": braziers,
        "suppression_pylons": pylons,
        "spawn_player": {"x": 0.0, "y": 0.0, "z": 13.5},
        "spawn_boss": {"x": 0.0, "y": 0.0, "z": -6.5},
    }
    with open(OUT_COLLIDERS, "w", encoding="utf-8") as fj:
        json.dump(colliders, fj, indent=2)

    # Dramatic Golden Dusk Sky Gradient for QA (indigo zenith -> warm rose-apricot horizon!)
    world = bpy.data.worlds.new("BossDusk")
    sc.world = world; world.use_nodes = True
    wnt = world.node_tree; wnt.nodes.clear()
    wo = wnt.nodes.new("ShaderNodeOutputWorld")
    bg = wnt.nodes.new("ShaderNodeBackground"); bg.inputs["Strength"].default_value = 0.95
    tc = wnt.nodes.new("ShaderNodeTexCoord")
    sep = wnt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = wnt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.02
    ramp.color_ramp.elements[0].color = (*base.srgb("#DF855D"), 1.0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = (*base.srgb("#2C3B66"), 1.0)
    e_mid = ramp.color_ramp.elements.new(0.22)
    e_mid.color = (*base.srgb("#8C5E7B"), 1.0)
    wnt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    wnt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    wnt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    wnt.links.new(bg.outputs["Background"], wo.inputs["Surface"])
    bpy.ops.object.light_add(type="SUN", location=(24, -18, 20))
    s = bpy.context.active_object; s.data.energy = 4.4; s.data.color = (1.0, 0.78, 0.56)
    s.rotation_euler = Euler((math.radians(62), math.radians(-16), math.radians(38)))
    bpy.ops.object.light_add(type="SUN", location=(-20, 18, 16))
    f = bpy.context.active_object; f.data.energy = 1.3; f.data.color = (0.64, 0.76, 1.0)
    f.rotation_euler = Euler((math.radians(54), 0, math.radians(-140)))

    # Triangulate all mesh N-gons (like 64-vert floor discs) cleanly so MikkTSpace exports 100% TANGENTs!
    for o in col.objects:
        if o.type == "MESH":
            bmt = bmesh.new(); bmt.from_mesh(o.data)
            bmesh.ops.triangulate(bmt, faces=bmt.faces[:])
            bmt.to_mesh(o.data); bmt.free(); o.data.update()

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=False,
        export_materials="EXPORT", export_texcoords=True, export_normals=True, export_tangents=True,
        export_image_format="JPEG", export_image_quality=88,
        export_cameras=False, export_lights=False,
    )
    print(f"EXPORTED ch1_boss_courtyard.glb -> {os.path.getsize(OUT_GLB)/1024/1024:.2f} MB")

    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 960; sc.render.resolution_y = 540
    sc.view_settings.view_transform = "AgX"
    def shot(fn, loc, tgt, lens=24):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam: bpy.ops.object.camera_add(); cam = bpy.context.active_object; cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens; sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    shot("_warm.png", (0, -14, 4), (0, 20, 6), 24)
    shot("boss_1_capitol_hero.png", (0.0, -16.8, 3.6), (0.0, 24.0, 8.5), 22)
    shot("boss_2_overview.png", (14.5, -14.5, 16.5), (0.0, 6.0, 2.5), 22)
    shot("boss_3_south_sealed.png", (0.0, 8.0, 3.2), (0.0, -23.0, 4.0), 24)
    shot("boss_4_colonnade_side.png", (-8.0, -4.0, 2.8), (18.0, 4.0, 3.5), 24)
    print("ALL CH1 BOSS COURTYARD QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
