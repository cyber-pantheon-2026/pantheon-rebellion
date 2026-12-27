#!/usr/bin/env python3
"""
Export 7 sculpted rigid-bone couture accessories for DeepSeek VRoid (learn/mmd/deepseek.vrm).
Each accessory is built in exact Blender world rest space aligned to DeepSeek's 1.363m skeleton,
exported as GLB in glTF Y-up world space, then matrix-inverted into its exact parent bone local
space by build_vroid_deepseek.py.

Accessories:
  1. DS_Gills_L / DS_Gills_R  (J_Bip_C_Head)       - Deep-sea whale fin/gill ear ornaments + cyan ribbons!
  2. DS_MaidHeadband          (J_Bip_C_Head)       - Crisp white ruffled maid headband + ahoge!
  3. DS_BackHalo              (J_Bip_C_UpperChest) - Deep-sea MoE gilded cyan energy halo (8-pt star spikes)!
  4. DS_Tail                  (J_Bip_C_Hips)       - Curved deep-sea whale tail with dual fluke!
  5. DS_Dagger_L / DS_Dagger_R(J_Bip_L/R_Hand)     - Dual glowing cyan rune assassin daggers!
"""
import math
import os
import sys
import shutil
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

GEMINI_DIR = "/media/zhuelly/Project/Developer/VideoIdea/website/cyber-pantheon-vtuber/assets/blender/gemini"
sys.path.insert(0, GEMINI_DIR)
import upgrade_gemini_vrm_v5 as v5

SRC_VRM = "/media/zhuelly/Project/Developer/VideoIdea/learn/mmd/deepseek.vrm"
TMP_GLB = "/tmp/ds_vroid_ro.glb"
OUT_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/ds_acc"
os.makedirs(OUT_DIR, exist_ok=True)


def export_acc(bm, mats, name, out_glb):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=out_glb, export_format="GLB", export_yup=True,
        use_selection=True, export_materials="EXPORT", export_normals=True, export_texcoords=False,
    )
    print(f"  EXPORTED {name:20s} -> {os.path.getsize(out_glb)//1024:3d} KB")
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me)


def add_loft(bm, rings, mat_idx=0, cap_start=True, cap_end=True):
    """Loft a list of vertex rings (same length) into a closed smooth shell."""
    vrings = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vrings[0])
    for i in range(len(vrings) - 1):
        r0, r1 = vrings[i], vrings[i + 1]
        for j in range(n):
            j2 = (j + 1) % n
            f = bm.faces.new([r0[j], r0[j2], r1[j2], r1[j]])
            f.material_index = mat_idx
    if cap_start:
        bm.faces.new(list(reversed(vrings[0]))).material_index = mat_idx
    if cap_end:
        bm.faces.new(vrings[-1]).material_index = mat_idx


def add_blade_prism(bm, p_base, dir_len, dir_width, dir_thick, length, width, thick, mat_idx=0):
    """Diamond-section dagger blade tapering sharply to a glowing tip."""
    d_l = dir_len.normalized()
    d_w = dir_width.normalized()
    d_t = dir_thick.normalized()
    stations = [
        (0.00, 0.85, 0.85),
        (0.16, 1.00, 1.00),
        (0.65, 0.72, 0.75),
        (1.00, 0.04, 0.06),
    ]
    rings = []
    for t, ws, ts in stations:
        c = p_base + d_l * (length * t)
        hw = width * 0.5 * ws
        ht = thick * 0.5 * ts
        rings.append([
            c + d_w * hw,
            c + d_t * ht,
            c - d_w * hw,
            c - d_t * ht,
        ])
    add_loft(bm, rings, mat_idx=mat_idx, cap_start=True, cap_end=True)


def build_gill_fin(side, sgn, mats):
    """
    Signature DeepSeek side-head whale fin / gill ear ornament!
    Sculpted wide & unmistakably visible from front/back/gameplay camera!
    """
    bm = bmesh.new()
    # mats: 0=navy, 1=white_fin, 2=cyan_glow, 3=sky_bow
    base = Vector((sgn * 0.086, 0.028, 1.256))
    u_steps = 12
    v_steps = 10
    top_rings = []
    for i in range(u_steps):
        u = i / (u_steps - 1)
        # Curve wider & slightly higher/swept out so clearly readable past hair!
        cx = base.x + sgn * (0.155 * u + 0.018 * math.sin(u * math.pi))
        cy = base.y + 0.032 * (u ** 1.25)
        cz = base.z - 0.042 * (u ** 1.25) + 0.022 * math.sin(u * math.pi)
        chord = 0.088 * math.sin(max(0.10, u) * math.pi * 0.88) * (1.0 - 0.18 * u) + 0.014
        thick = 0.020 * (1.0 - 0.68 * u) + 0.004
        ring = []
        for k in range(v_steps):
            a = 2.0 * math.pi * k / v_steps
            ly = math.cos(a) * chord * 0.55
            lz = math.sin(a) * thick * 0.5
            # Slight downward roll facing forward-outward for strong front silhouette!
            ring.append(Vector((cx + sgn * lz * 0.25, cy + ly, cz + lz * 0.96)))
        top_rings.append(ring)
    add_loft(bm, top_rings, mat_idx=0, cap_start=True, cap_end=True)

    # Thick crisp pale scalloped underside edge
    edge_pts = []
    for i in range(13):
        u = 0.10 + 0.84 * (i / 12.0)
        cx = base.x + sgn * (0.155 * u + 0.018 * math.sin(u * math.pi))
        cy = base.y + 0.032 * (u ** 1.25)
        cz = base.z - 0.042 * (u ** 1.25) + 0.022 * math.sin(u * math.pi) - 0.011 * (1.0 - 0.25 * u)
        scallop = 0.0055 * abs(math.sin(i * 1.15))
        edge_pts.append(Vector((cx, cy - 0.006 * (i / 12.0), cz - scallop)))
    v5.add_tube(bm, edge_pts, 0.0062, segs=6, closed=False, mat_idx=1)

    # 3 clearly readable glowing cyan gill slits on the outer/front edge
    for gi in range(3):
        gu = 0.18 + gi * 0.15
        gx = base.x + sgn * (0.155 * gu + 0.008)
        gy_c = base.y + 0.032 * (gu ** 1.25)
        gz = base.z - 0.042 * (gu ** 1.25) + 0.022 * math.sin(gu * math.pi)
        g_pts = [
            Vector((gx, gy_c - 0.024, gz + 0.006)),
            Vector((gx + sgn * 0.006, gy_c, gz + 0.010)),
            Vector((gx, gy_c + 0.020, gz + 0.005)),
        ]
        v5.add_tube(bm, g_pts, 0.0028, segs=5, closed=False, mat_idx=2)

    # Cute sky-cyan ribbon bow tucked on the upper temple base
    bow_p = base + Vector((sgn * 0.018, -0.024, 0.022))
    v5.add_ribbon_bow(
        bm, bow_p, width=0.060, height=0.035, depth=0.015,
        rot_euler=(math.radians(8), sgn * math.radians(48), sgn * math.radians(-16)),
        mat_ribbon=3, mat_knot=3, tail_len=0.034, tail_spread=0.018,
    )
    export_acc(bm, mats, f"DS_Gills_{side}", os.path.join(OUT_DIR, f"DS_Gills_{side}.glb"))


def build_maid_headband(mats):
    """Crisp white ruffled maid headdress band + navy piping + expressive ahoge curl."""
    bm = bmesh.new()
    # mats: 0=white_lace, 1=navy, 2=hair_blue, 3=cyan_glow
    segs = 32
    rx, rz = 0.098, 0.088
    cx, cy, cz_base = 0.0, 0.028, 1.278
    # Inner navy arch band hugging head top cleanly
    band_pts = []
    for i in range(segs):
        t = -0.82 + 1.64 * (i / (segs - 1))
        ang = t * math.pi * 0.52
        band_pts.append(Vector((cx + math.sin(ang) * rx, cy, cz_base + math.cos(ang) * rz)))
    v5.add_tube(bm, band_pts, 0.0062, segs=8, closed=False, mat_idx=1)

    # Fluffy scalloped white lace ruffle crown rising up along the headband arch
    frill_n = 29
    inner_row, outer_row = [], []
    for i in range(frill_n):
        t = -0.80 + 1.60 * (i / (frill_n - 1))
        ang = t * math.pi * 0.52
        nx, nz = math.sin(ang), math.cos(ang)
        h_frill = 0.026 * (1.0 - 0.35 * t * t)
        wave_y = 0.0065 * math.sin(i * 1.45)
        pi = Vector((cx + nx * (rx + 0.003), cy - 0.003, cz_base + nz * (rz + 0.003)))
        po = Vector((cx + nx * (rx + h_frill), cy - 0.008 + wave_y, cz_base + nz * (rz + h_frill)))
        inner_row.append(pi)
        outer_row.append(po)
    # Thick ribbon loft for double-sided ruffled maid cap
    v_in_f = [bm.verts.new(p + Vector((0, -0.003, 0))) for p in inner_row]
    v_in_b = [bm.verts.new(p + Vector((0, +0.003, 0))) for p in inner_row]
    v_out = [bm.verts.new(p) for p in outer_row]
    for i in range(frill_n - 1):
        bm.faces.new([v_in_f[i], v_in_f[i + 1], v_out[i + 1], v_out[i]]).material_index = 0
        bm.faces.new([v_in_b[i + 1], v_in_b[i], v_out[i], v_out[i + 1]]).material_index = 0
    v5.add_tube(bm, outer_row, 0.0022, segs=5, closed=False, mat_idx=0)

    # Signature curving ahoge cowlick on top of head (deep-sea blue!)
    ah_pts = []
    for i in range(15):
        t = i / 14.0
        ax = 0.004 + 0.056 * math.sin(t * math.pi * 1.05) - 0.028 * (t ** 2)
        ay = 0.002 + 0.014 * t
        az = 1.356 + 0.072 * math.sin(t * math.pi * 0.72) + 0.010 * t
        ah_pts.append(Vector((ax, ay, az)))
    ah_rings = []
    for i, p in enumerate(ah_pts):
        t = i / (len(ah_pts) - 1)
        r = 0.0068 * (1.0 - 0.85 * t) + 0.0010
        ah_rings.append([p + Vector((0, r, 0)), p + Vector((r, 0, 0)), p + Vector((0, -r, 0)), p + Vector((-r, 0, 0))])
    add_loft(bm, ah_rings, mat_idx=2, cap_start=True, cap_end=True)

    export_acc(bm, mats, "DS_MaidHeadband", os.path.join(OUT_DIR, "DS_MaidHeadband.glb"))


def build_back_halo(mats):
    """Deep-sea MoE gilded halo floating cleanly behind UpperChest hair layer."""
    bm = bmesh.new()
    # mats: 0=gold, 1=navy, 2=cyan_glow
    c = Vector((0.0, 0.165, 1.065))
    segs = 48
    # Outer champagne gold ring + inner dark navy bevel + glowing electric cyan core ring
    for rad, tr, mi in ((0.228, 0.0085, 0), (0.208, 0.012, 1), (0.168, 0.0075, 2)):
        pts = [Vector((c.x + math.cos(2 * math.pi * i / segs) * rad, c.y, c.z + math.sin(2 * math.pi * i / segs) * rad)) for i in range(segs)]
        v5.add_tube(bm, pts, tr, segs=8, closed=True, mat_idx=mi)
    # 8 radial cyber spikes (long cardinal cyan blades + short diagonal gold finials)
    for k in range(8):
        ang = k * (math.pi / 4.0)
        dr = Vector((math.cos(ang), 0.0, math.sin(ang)))
        dt = Vector((-math.sin(ang), 0.0, math.cos(ang)))
        dn = Vector((0.0, 1.0, 0.0))
        is_card = (k % 2 == 0)
        length = 0.115 if is_card else 0.068
        base = c + dr * 0.222
        add_blade_prism(bm, base, dr, dt, dn, length=length, width=0.024 if is_card else 0.016,
                        thick=0.010, mat_idx=2 if is_card else 0)
    # Small decorative 4-pt diamond crown node at top apex
    v5.add_4pt_star(bm, c + Vector((0, -0.004, 0.208)), r_outer=0.026, thickness=0.008,
                    rot_euler=(math.pi * 0.5, 0, 0), mat_idx=0)
    export_acc(bm, mats, "DS_BackHalo", os.path.join(OUT_DIR, "DS_BackHalo.glb"))


def build_whale_tail(mats):
    """Graceful sweeping deep-sea whale tail with FULL sculpted heart-shaped fluke (zero thin lines!)."""
    bm = bmesh.new()
    # mats: 0=navy, 1=white_fin, 2=cyan_glow
    steps = 18
    rings = []
    for i in range(steps):
        t = i / (steps - 1)
        # Sweep gently out & to side (+X) so it frames silhouette cleanly below the back halo!
        p = Vector((
            0.095 * math.sin(t * math.pi * 0.85),
            0.118 + 0.36 * t + 0.05 * (t ** 2),
            0.700 - 0.14 * math.sin(t * math.pi * 0.82) + 0.14 * (t ** 2.2),
        ))
        r = 0.036 * (1.0 - 0.56 * t) + 0.011
        tangent = Vector((0, 1, -0.2)).normalized() if i == 0 else (p - prev_p).normalized()
        prev_p = p
        side_v = Vector((1, 0, 0))
        up_v = tangent.cross(side_v).normalized()
        ring = [p + side_v * (math.cos(2 * math.pi * k / 12) * r * 1.05) + up_v * (math.sin(2 * math.pi * k / 12) * r * 0.92) for k in range(12)]
        rings.append(ring)
    add_loft(bm, rings, mat_idx=0, cap_start=True, cap_end=True)

    # Full, chunky, tilted heart-shaped dual whale fluke facing BACK/UP (clearly visible from back & front!)
    tip = prev_p
    for sgn in (-1.0, 1.0):
        fl_rings = []
        for j in range(11):
            u = j / 10.0
            cx = tip.x + sgn * (0.010 + 0.185 * u)
            cy = tip.y + 0.022 * u + 0.028 * (u ** 1.6)
            cz = tip.z + 0.072 * math.sin(u * math.pi * 0.72) + 0.018 * u
            # Wide vertical/oblique chord (Z!) so back view sees full broad whale fluke silhouette!
            chord_z = 0.128 * math.sin(max(0.14, u) * math.pi * 0.88) + 0.014
            thick_y = 0.024 * (1.0 - 0.65 * u) + 0.005
            r_pts = []
            for k in range(10):
                a = 2.0 * math.pi * k / 10
                r_pts.append(Vector((cx, cy + math.sin(a) * thick_y * 0.5, cz + math.cos(a) * chord_z * 0.5)))
            fl_rings.append(r_pts)
        add_loft(bm, fl_rings, mat_idx=0, cap_start=True, cap_end=True)
        # Subtle glowing cyan accent curve across inner fluke spine
        ridge = [Vector((tip.x + sgn * (0.015 + 0.135 * u), tip.y + 0.028 * u + 0.010, tip.z + 0.068 * math.sin(u * 2.1))) for u in (0.0, 0.35, 0.7, 1.0)]
        v5.add_tube(bm, ridge, 0.0038, segs=6, closed=False, mat_idx=2)

    export_acc(bm, mats, "DS_Tail", os.path.join(OUT_DIR, "DS_Tail.glb"))


def build_dagger(side, sgn, hand_pos, mats):
    """Reverse-grip cyber-cyan rune assassin dagger snugly seated in palm."""
    bm = bmesh.new()
    # mats: 0=navy, 1=gold, 2=cyan_glow
    # Palm center slightly below hand bone head
    palm = hand_pos + Vector((sgn * 0.036, -0.004, -0.014))
    # Handle runs along Y (vertical-ish front-back relative to outstretched T-pose hand)
    d_len = Vector((0.0, -1.0, -0.10)).normalized()  # forward blade!
    d_w = Vector((0.0, -0.10, 1.0)).normalized()
    d_t = Vector((1.0, 0.0, 0.0))

    # Grip handle + gold pommel ring
    v5.add_tube(bm, [palm - d_len * 0.068, palm + d_len * 0.038], 0.0105, segs=8, closed=False, mat_idx=0)
    v5.add_sphere(bm, palm - d_len * 0.072, 0.014, segs=1, mat_idx=1)
    # Ornate champagne-gold curved guard
    g_pts = [palm + d_len * 0.042 + d_w * (0.044 * t) - d_len * (0.014 * t * t) for t in (-1.0, -0.5, 0.0, 0.5, 1.0)]
    v5.add_tube(bm, g_pts, 0.0068, segs=6, closed=False, mat_idx=1)
    # Glowing cyan double-edged assassin blade
    add_blade_prism(bm, palm + d_len * 0.044, d_len, d_w, d_t, length=0.255, width=0.036, thick=0.010, mat_idx=2)
    # Central dark-navy fuller spine strip
    add_blade_prism(bm, palm + d_len * 0.044, d_len, d_w, d_t, length=0.145, width=0.014, thick=0.0125, mat_idx=0)

    export_acc(bm, mats, f"DS_Dagger_{side}", os.path.join(OUT_DIR, f"DS_Dagger_{side}.glb"))


def main():
    shutil.copy2(SRC_VRM, TMP_GLB)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=TMP_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    hl = arm.matrix_world @ arm.data.bones["J_Bip_L_Hand"].head_local
    hr = arm.matrix_world @ arm.data.bones["J_Bip_R_Hand"].head_local

    mat_navy = v5.get_or_make_mat("DS_Acc_Navy", "#0D2B52", roughness=0.55)
    mat_white = v5.get_or_make_mat("DS_Acc_White", "#F4F8FF", roughness=0.72)
    mat_cyan = v5.get_or_make_mat("DS_Acc_CyanGlow", "#38BDF8", roughness=0.25, emission=0.85)
    mat_bow = v5.get_or_make_mat("DS_Acc_SkyBow", "#4EB8F0", roughness=0.65)
    mat_gold = v5.get_or_make_mat("DS_Acc_Gold", "#E8BE63", roughness=0.32, metallic=0.45, emission=0.18)
    mat_hair = v5.get_or_make_mat("DS_Acc_HairBlue", "#2E73CF", roughness=0.65)

    build_gill_fin("L", +1.0, [mat_navy, mat_white, mat_cyan, mat_bow])
    build_gill_fin("R", -1.0, [mat_navy, mat_white, mat_cyan, mat_bow])
    build_maid_headband([mat_white, mat_navy, mat_hair, mat_cyan])
    build_back_halo([mat_gold, mat_navy, mat_cyan])
    build_whale_tail([mat_navy, mat_white, mat_cyan])
    build_dagger("L", +1.0, hl, [mat_navy, mat_gold, mat_cyan])
    build_dagger("R", -1.0, hr, [mat_navy, mat_gold, mat_cyan])

    os.remove(TMP_GLB)
    print("ALL 7 DEEPSEEK COUTURE ACCESSORIES EXPORTED!")


if __name__ == "__main__":
    main()
