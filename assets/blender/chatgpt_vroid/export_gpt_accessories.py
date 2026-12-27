#!/usr/bin/env python3
"""
Export 4 rigid-bone couture accessories for ChatGPT Dragon-chan VRoid (learn/mmd/chatgpt.vrm)
plus standalone weapon `dragon_lance.glb` (handle origin at (0,0,0) pointing along +Y for Three.js!).

Strict AGENTS.md §3 Guardrails:
  - Silver-white ringed dragon horns (GPT_Horns -> J_Bip_C_Head)
  - Clear wide-spread pure-white dragon wings (GPT_Wings -> J_Bip_C_UpperChest) [MANDATORY!]
  - Long scaled pure-white dragon tail (GPT_Tail -> J_Bip_C_Hips)
  - Champagne-gold OpenAI geometric knot brooch & side hip medallion (GPT_KnotBrooch -> J_Bip_C_UpperChest)
  - NO dragon claws, NO clouds!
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

SRC_VRM = "/media/zhuelly/Project/Developer/VideoIdea/learn/mmd/chatgpt.vrm"
TMP_GLB = "/tmp/gpt_vroid_ro.glb"
OUT_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/gpt_acc"
LANCE_OUT_PUBLIC = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/dragon_lance.glb"
LANCE_OUT_BACKUP = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/chatgpt_vroid/dragon_lance.glb"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(LANCE_OUT_BACKUP), exist_ok=True)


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
    vrings = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vrings[0])
    for i in range(len(vrings) - 1):
        r0, r1 = vrings[i], vrings[i + 1]
        for j in range(n):
            j2 = (j + 1) % n
            bm.faces.new([r0[j], r0[j2], r1[j2], r1[j]]).material_index = mat_idx
    if cap_start:
        bm.faces.new(list(reversed(vrings[0]))).material_index = mat_idx
    if cap_end:
        bm.faces.new(vrings[-1]).material_index = mat_idx


def build_ringed_horns(mats):
    """Majestic silver-white ringed dragon horns curving gracefully upward & backward."""
    bm = bmesh.new()
    # mats: 0=pearl_white, 1=silver_trim, 2=gold
    for sgn in (-1.0, 1.0):
        steps = 20
        rings = []
        centers = []
        for i in range(steps):
            t = i / (steps - 1)
            # Root sits cleanly over the temple/crown side (covering soft bun base!)
            p = Vector((
                sgn * (0.056 + 0.088 * (t ** 1.05) + 0.022 * math.sin(t * math.pi)),
                0.008 + 0.145 * (t ** 1.35) - 0.015 * math.sin(t * math.pi),
                1.305 + 0.185 * (t ** 0.85) + 0.020 * math.sin(t * math.pi),
            ))
            centers.append(p)
            # Sculpted ringed dragon-horn ridge oscillation!
            ridge = 1.0 + 0.14 * math.sin(t * math.pi * 12.0) * (1.0 - 0.4 * t)
            r = (0.024 * (1.0 - 0.82 * (t ** 0.90)) + 0.003) * ridge
            tang = Vector((sgn * 0.4, 0.5, 0.8)).normalized() if i == 0 else (p - centers[-2]).normalized()
            side = Vector((1, 0, 0)).cross(tang)
            side = Vector((0, 1, 0)).cross(tang) if side.length < 1e-4 else side
            side.normalize()
            up_v = tang.cross(side).normalized()
            ring = [p + side * (math.cos(2 * math.pi * k / 12) * r) + up_v * (math.sin(2 * math.pi * k / 12) * r) for k in range(12)]
            rings.append(ring)
        add_loft(bm, rings, mat_idx=0, cap_start=True, cap_end=True)

        # Two ornate champagne-gold silver filigree bands encircling each horn!
        for bt in (0.28, 0.58):
            idx = int(bt * (steps - 1))
            c = centers[idx]
            tang = (centers[idx + 1] - centers[idx - 1]).normalized()
            side = Vector((0, 1, 0)).cross(tang).normalized()
            up_v = tang.cross(side).normalized()
            rr = 0.025 * (1.0 - 0.78 * bt) + 0.004
            bpts = [c + side * (math.cos(2 * math.pi * k / 16) * rr) + up_v * (math.sin(2 * math.pi * k / 16) * rr) for k in range(16)]
            v5.add_tube(bm, bpts, 0.0034, segs=6, closed=True, mat_idx=2)

    export_acc(bm, mats, "GPT_Horns", os.path.join(OUT_DIR, "GPT_Horns.glb"))


def build_white_dragon_wings(mats):
    """
    Wide, majestic, unmistakably visible pure-white dragon wings (AGENTS.md §3 MANDATORY!).
    Sculpted articulated arm bone + wing-thumb horn spike + 4 radiating finger struts +
    graceful pearlescent ivory-white scalloped wing membranes!
    """
    bm = bmesh.new()
    # mats: 0=pearl_white, 1=silver_trim, 2=wing_membrane, 3=gold
    for sgn in (-1.0, 1.0):
        p_root = Vector((sgn * 0.048, 0.132, 1.045))
        p_elbow = Vector((sgn * 0.195, 0.215, 1.155))
        p_wrist = Vector((sgn * 0.420, 0.265, 1.335))
        p_horn_tip = Vector((sgn * 0.445, 0.235, 1.430))

        # Sculpted main upper wing bone arm (tapered organic profile)
        arm_pts = [
            p_root,
            p_root.lerp(p_elbow, 0.5) + Vector((0, 0.015, 0.010)),
            p_elbow,
            p_elbow.lerp(p_wrist, 0.5) + Vector((0, 0.012, 0.018)),
            p_wrist,
        ]
        arm_rings = []
        for i, p in enumerate(arm_pts):
            t = i / (len(arm_pts) - 1)
            r = 0.024 * (1.0 - 0.35 * t)
            arm_rings.append([
                p + Vector((0, r, 0)),
                p + Vector((sgn * r * 0.65, 0, r * 0.9)),
                p + Vector((0, -r, 0)),
                p + Vector((-sgn * r * 0.65, 0, -r * 0.9)),
            ])
        add_loft(bm, arm_rings, mat_idx=0, cap_start=True, cap_end=True)
        # Elegant small silver-white wrist spur horn
        spur_rings = []
        for i in range(5):
            t = i / 4.0
            sp = p_wrist.lerp(p_horn_tip, t)
            rr = 0.013 * (1.0 - 0.88 * t) + 0.0015
            spur_rings.append([sp + Vector((math.cos(a) * rr, math.sin(a) * rr, 0)) for a in (0, 1.57, 3.14, 4.71)])
        add_loft(bm, spur_rings, mat_idx=1, cap_start=True, cap_end=True)

        # Gold decorative cuff collar at wing wrist
        v5.add_sphere(bm, p_wrist, 0.022, segs=1, mat_idx=3)

        # 4 sweeping finger bone rays radiating out & downward
        tip_targets = [
            Vector((sgn * 0.720, 0.305, 1.240)),  # Outer primary pinion
            Vector((sgn * 0.635, 0.285, 1.040)),  # Mid-upper
            Vector((sgn * 0.495, 0.265, 0.875)),  # Mid-lower
            Vector((sgn * 0.315, 0.235, 0.790)),  # Inner trailing web
        ]
        ray_curves = []
        for idx, pt in enumerate(tip_targets):
            mid = p_wrist.lerp(pt, 0.48) + Vector((sgn * 0.03 * (1.0 - idx * 0.2), 0.028, 0.035))
            curve = []
            for j in range(9):
                u = j / 8.0
                cp = (1 - u) ** 2 * p_wrist + 2 * (1 - u) * u * mid + (u ** 2) * pt
                curve.append(cp)
            ray_curves.append(curve)
            v5.add_tube(bm, curve, 0.0095 - idx * 0.0012, segs=6, closed=False, mat_idx=0)

        # Inner body anchor edge curve (root -> tail flank)
        body_edge = [
            p_wrist.lerp(p_root, 0.0),
            p_elbow,
            p_root,
            Vector((sgn * 0.145, 0.165, 0.855)),
        ]
        # Build thin double-sided scalloped membranes between adjacent rays!
        web_pairs = [
            (ray_curves[0], ray_curves[1]),
            (ray_curves[1], ray_curves[2]),
            (ray_curves[2], ray_curves[3]),
        ]
        for c0, c1 in web_pairs:
            nu = 8
            nv = 6
            grid = []
            for i in range(nu + 1):
                u = i / nu
                # Smoothly interpolate along both finger rays (i=0..8 directly)
                p0 = c0[i]
                p1 = c1[i]
                row = []
                # Scalloped concave arch at wing trailing edge (u close to 1)
                arch_lift = 0.085 * (u ** 1.4)
                for j in range(nv + 1):
                    v = j / nv
                    pm = p0.lerp(p1, v)
                    # Gentle upward concave scallop near outer tip + subtle forward pillow curve
                    pm += Vector((0.0, -0.018 * math.sin(v * math.pi) * u, arch_lift * math.sin(v * math.pi)))
                    row.append(pm)
                grid.append(row)
            # Double-sided membrane shell (front/back faces offset +-0.0025m for clean MToon lighting!)
            vf = [[bm.verts.new(p + Vector((0, -0.0026, 0))) for p in r] for r in grid]
            vb = [[bm.verts.new(p + Vector((0, +0.0026, 0))) for p in r] for r in grid]
            for i in range(nu):
                for j in range(nv):
                    bm.faces.new([vf[i][j], vf[i + 1][j], vf[i + 1][j + 1], vf[i][j + 1]]).material_index = 2
                    bm.faces.new([vb[i][j], vb[i][j + 1], vb[i + 1][j + 1], vb[i + 1][j]]).material_index = 2
            # Clean trailing border rib connecting outer tips
            trail = [grid[nu][j] for j in range(nv + 1)]
            v5.add_tube(bm, trail, 0.0036, segs=5, closed=False, mat_idx=1)

        # Inner trailing membrane connecting ray_curves[3] to back waist (p_root -> flank)
        inner_flank = []
        flank_pts = [p_elbow, p_root, Vector((sgn * 0.095, 0.145, 0.900)), Vector((sgn * 0.145, 0.165, 0.855))]
        for i in range(9):
            u = i / 8.0
            k_f = u * (len(flank_pts) - 1)
            k0 = min(len(flank_pts) - 2, int(k_f))
            inner_flank.append(flank_pts[k0].lerp(flank_pts[k0 + 1], k_f - k0))
        vf_in, vb_in = [], []
        for i in range(9):
            row_f, row_b = [], []
            u = i / 8.0
            for j in range(5):
                v = j / 4.0
                pm = ray_curves[3][i].lerp(inner_flank[i], v)
                pm.z += 0.055 * (u ** 1.3) * math.sin(v * math.pi)
                row_f.append(bm.verts.new(pm + Vector((0, -0.0025, 0))))
                row_b.append(bm.verts.new(pm + Vector((0, +0.0025, 0))))
            vf_in.append(row_f)
            vb_in.append(row_b)
        for i in range(8):
            for j in range(4):
                bm.faces.new([vf_in[i][j], vf_in[i + 1][j], vf_in[i + 1][j + 1], vf_in[i][j + 1]]).material_index = 2
                bm.faces.new([vb_in[i][j], vb_in[i][j + 1], vb_in[i + 1][j + 1], vb_in[i + 1][j]]).material_index = 2

    export_acc(bm, mats, "GPT_Wings", os.path.join(OUT_DIR, "GPT_Wings.glb"))


def build_white_dragon_tail(mats):
    """Long slender scaled pure-white dragon tail sweeping out in an elegant S-curve behind dress."""
    bm = bmesh.new()
    # mats: 0=pearl_white, 1=silver_trim, 2=gold
    steps = 24
    rings = []
    centers = []
    for i in range(steps):
        t = i / (steps - 1)
        p = Vector((
            0.14 * math.sin(t * math.pi * 1.45),
            0.125 + 0.42 * t + 0.14 * (t ** 1.7),
            0.715 - 0.08 * math.sin(t * math.pi * 0.85) + 0.20 * (t ** 2.1),
        ))
        centers.append(p)
        r = 0.044 * (1.0 - 0.82 * (t ** 0.92)) + 0.0045
        tang = Vector((0, 1, -0.2)).normalized() if i == 0 else (p - centers[-2]).normalized()
        side = Vector((1, 0, 0))
        up_v = tang.cross(side).normalized()
        ring = [p + side * (math.cos(2 * math.pi * k / 12) * r) + up_v * (math.sin(2 * math.pi * k / 12) * r * 0.92) for k in range(12)]
        rings.append(ring)

        # Delicate dorsal silver-white dragon scale crests along spine!
        if 2 <= i <= steps - 3 and i % 2 == 0:
            crest_h = 0.022 * (1.0 - 0.65 * t)
            c_base = p + up_v * (r * 0.82)
            c_tip = c_base + up_v * crest_h - tang * (crest_h * 0.65)
            v_a = bm.verts.new(c_base + tang * 0.011 + side * 0.003)
            v_b = bm.verts.new(c_base + tang * 0.011 - side * 0.003)
            v_c = bm.verts.new(c_base - tang * 0.012 + side * 0.003)
            v_d = bm.verts.new(c_base - tang * 0.012 - side * 0.003)
            v_t = bm.verts.new(c_tip)
            for tri in ([v_a, v_c, v_t], [v_d, v_b, v_t], [v_b, v_a, v_t], [v_c, v_d, v_t]):
                bm.faces.new(tri).material_index = 1

    add_loft(bm, rings, mat_idx=0, cap_start=True, cap_end=True)
    # Ornate champagne-gold ring ornament near tail mid-point
    c_mid = centers[14]
    v5.add_sphere(bm, c_mid, 0.019, segs=1, mat_idx=2)
    export_acc(bm, mats, "GPT_Tail", os.path.join(OUT_DIR, "GPT_Tail.glb"))


def add_openai_knot(bm, center, radius=0.024, tube_r=0.0032, mat_idx=0, normal_dir=Vector((0, -1, 0))):
    """Sculpted 6-lobed OpenAI-inspired geometric interlaced knot medallion."""
    pts = []
    segs = 60
    rot = normal_dir.normalized().to_track_quat("Z", "Y").to_matrix()
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        # Interlaced 6-petal rosette curve
        rr = radius * (0.76 + 0.24 * math.cos(6.0 * a))
        zz = tube_r * 0.85 * math.sin(6.0 * a)
        local_p = Vector((math.cos(a) * rr, math.sin(a) * rr, zz))
        pts.append(center + rot @ local_p)
    v5.add_tube(bm, pts, tube_r, segs=6, closed=True, mat_idx=mat_idx)
    # Inner hexagon ring
    hex_pts = [center + rot @ Vector((math.cos(k * math.pi / 3) * radius * 0.44, math.sin(k * math.pi / 3) * radius * 0.44, 0.0)) for k in range(6)]
    v5.add_tube(bm, hex_pts, tube_r * 0.85, segs=5, closed=True, mat_idx=mat_idx)


def build_knot_brooch(body, mats):
    """Chest & waist champagne-gold OpenAI geometric knot medallions + pearl tassel."""
    bm = bmesh.new()
    # mats: 0=gold, 1=silver_trim, 2=pearl_white
    # Chest brooch raycasted gently in front of collar
    bp, _ = v5.ray_front(body, 0.0, 1.032, off=0.011)
    add_openai_knot(bm, bp, radius=0.023, tube_r=0.0030, mat_idx=0)
    v5.add_sphere(bm, bp + Vector((0, -0.003, 0)), 0.006, segs=1, mat_idx=2)

    # Side-hip larger silver-gold OpenAI knot medallion + ivory pearl tassel!
    hp, _ = v5.ray_front(body, -0.095, 0.785, off=0.022)
    add_openai_knot(bm, hp, radius=0.036, tube_r=0.0042, mat_idx=1, normal_dir=Vector((-0.35, -0.92, 0.0)))
    add_openai_knot(bm, hp + Vector((-0.002, -0.003, 0)), radius=0.022, tube_r=0.0025, mat_idx=0, normal_dir=Vector((-0.35, -0.92, 0.0)))
    # Hanging tassel cord & pearl drop
    tp = hp + Vector((0.0, -0.008, -0.072))
    v5.add_tube(bm, [hp + Vector((0, -0.004, -0.034)), tp], 0.0028, segs=5, closed=False, mat_idx=0)
    v5.add_sphere(bm, tp, 0.009, scale=(0.8, 0.8, 1.7), segs=1, mat_idx=2)
    export_acc(bm, mats, "GPT_KnotBrooch", os.path.join(OUT_DIR, "GPT_KnotBrooch.glb"))


def build_dragon_lance(mats):
    """Standalone White Dragon Holy Lance (origin at grip (0,0,0), pointing along +Y for Three.js!)."""
    bm = bmesh.new()
    # mats: 0=pearl_white, 1=gold, 2=silver_trim, 3=lilac_crystal
    # Build upright along +Z in Blender (exports via glTF export_yup=True to +Y!)
    # Shaft: -0.45m pommel -> +1.15m tip (~1.60m total!)
    v5.add_tube(bm, [Vector((0, 0, -0.44)), Vector((0, 0, 0.72))], 0.014, segs=10, closed=False, mat_idx=0)
    # Gold grip rings
    for gz in (-0.44, -0.14, 0.14, 0.68):
        v5.add_sphere(bm, Vector((0, 0, gz)), 0.021 if gz in (-0.44, 0.68) else 0.018, scale=(1, 1, 0.65), segs=1, mat_idx=1)
    # Ornate winged golden crossguard
    for sgn in (-1.0, 1.0):
        pts = [
            Vector((sgn * 0.012, 0, 0.70)),
            Vector((sgn * 0.075, 0, 0.735)),
            Vector((sgn * 0.135, 0, 0.805)),
            Vector((sgn * 0.115, 0, 0.845)),
        ]
        v5.add_tube(bm, pts, 0.010, segs=6, closed=False, mat_idx=1)
    # OpenAI knot jewel embedded in spearhead guard!
    add_openai_knot(bm, Vector((0, 0, 0.73)), radius=0.042, tube_r=0.0052, mat_idx=1, normal_dir=Vector((0, 1, 0)))

    # Glowing lilac-silver crystal diamond lance blade (0.76 -> 1.24)
    stations = [(0.75, 0.032, 0.014), (0.86, 0.056, 0.022), (1.06, 0.036, 0.014), (1.24, 0.003, 0.002)]
    rings = []
    for z, hx, hy in stations:
        rings.append([Vector((hx, 0, z)), Vector((0, hy, z)), Vector((-hx, 0, z)), Vector((0, -hy, z))])
    add_loft(bm, rings, mat_idx=3, cap_start=True, cap_end=True)

    for dst in (LANCE_OUT_PUBLIC, LANCE_OUT_BACKUP):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new("DragonLance")
        bm_copy = bm.copy()
        bm_copy.to_mesh(me)
        bm_copy.free()
        obj = bpy.data.objects.new("DragonLance", me)
        for m in mats:
            obj.data.materials.append(m)
        bpy.context.scene.collection.objects.link(obj)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=dst, export_format="GLB", export_yup=True,
            use_selection=True, export_materials="EXPORT", export_normals=True,
        )
        print(f"  EXPORTED dragon_lance.glb -> {dst} ({os.path.getsize(dst)//1024} KB)")
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(me)
    bm.free()


def main():
    shutil.copy2(SRC_VRM, TMP_GLB)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=TMP_GLB)
    body = next(o for o in bpy.data.objects if o.type == "MESH" and "Body" in o.name)

    mat_pearl = v5.get_or_make_mat("GPT_Acc_PearlWhite", "#FAF8F4", roughness=0.42, emission=0.06)
    mat_silver = v5.get_or_make_mat("GPT_Acc_SilverTrim", "#D8D6EC", roughness=0.28, metallic=0.38, emission=0.08)
    mat_mem = v5.get_or_make_mat("GPT_Acc_WingMembrane", "#F4F2FA", roughness=0.58, emission=0.10)
    mat_gold = v5.get_or_make_mat("GPT_Acc_Gold", "#E6BE68", roughness=0.28, metallic=0.42, emission=0.16)
    mat_lilac = v5.get_or_make_mat("GPT_Acc_LilacCrystal", "#C9BFFF", roughness=0.18, emission=0.55)

    build_ringed_horns([mat_pearl, mat_silver, mat_gold])
    build_white_dragon_wings([mat_pearl, mat_silver, mat_mem, mat_gold])
    build_white_dragon_tail([mat_pearl, mat_silver, mat_gold])
    build_knot_brooch(body, [mat_gold, mat_silver, mat_pearl])
    build_dragon_lance([mat_pearl, mat_gold, mat_silver, mat_lilac])

    os.remove(TMP_GLB)
    print("ALL CHATGPT DRAGON-CHAN ACCESSORIES + DRAGON LANCE EXPORTED!")


if __name__ == "__main__":
    main()
