"""
Cyber Pantheon — Pantheon Rebellion (Wave 3-3a Pipeline Test)
Blender 5.3 Automated Character Assembly, Restyling, Rigging & Animation Pipeline
Subject: DeepSeek Assassin AI-chan (青花瓷深海藍刺客 + 雙短刃／算籌飛刃)

Base Mesh Attribution (100% CC0 Public Domain):
- Vita.vrm (VRoid Studio Official Beta Sample, CC0) — Assassin body, face & 54-bone humanoid rig
- Sendagaya_Shino.vrm (VRoid Studio Official Beta Sample, CC0) — Long flowing hair & clean face texture
Restyled textures, DeepSeek whale-fin ears, left ribbon bow, ahoge, 4-bone rigged whale tail,
twin rune-etched short daggers, hip counting-rod throwing blades & 3 DMC3-style action clips.

Run:
  /media/zhuelly/Project/BlenderProject/engine_linux/blender --background \
      --python build_deepseek_assassin.py
"""
import os
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler, Quaternion

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SCRATCH = "/home/zhuelly/.gemini/antigravity/brain/b70398a6-265d-4a19-9746-384722bf4441/scratch"
VRM_DIR = os.path.join(SCRATCH, "vrm_inspect")
TEX_DIR = os.path.join(SCRATCH, "ds_tex_2k")

VITA_VRM = os.path.join(VRM_DIR, "Vita.vrm")
SHINO_VRM = os.path.join(VRM_DIR, "Sendagaya_Shino.vrm")

OUT_BLEND = os.path.join(SCRIPT_DIR, "deepseek.blend")
OUT_GLB = os.path.join(SCRIPT_DIR, "deepseek.glb")
OUT_4VIEW = os.path.join(SCRIPT_DIR, "preview_4view.png")
OUT_FACE = os.path.join(SCRIPT_DIR, "preview_face.png")
TMP_RENDER_DIR = os.path.join(SCRATCH, "ds_renders")
os.makedirs(TMP_RENDER_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Material helpers (glTF 2.0 clean Principled BSDF — NPR left to Godot/WebGL)
# ---------------------------------------------------------------------------
def make_image_mat(name, img_path, roughness=0.65, metallic=0.0, alpha_mode='OPAQUE', emission_strength=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 0)
    img = bpy.data.images.load(img_path, check_existing=True)
    img.pack()
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_mode != 'OPAQUE':
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = alpha_mode if hasattr(mat, "blend_method") else 'CLIP'
        if alpha_mode == 'CLIP':
            mat.alpha_threshold = 0.45 if hasattr(mat, "alpha_threshold") else 0.5
    if emission_strength > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_pbr_mat(name, color, roughness=0.45, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def replace_material_image(mat, img_path, roughness=None, metallic=None, alpha_clip=False, emission_boost=0.0):
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    img = bpy.data.images.load(img_path, check_existing=True)
    img.pack()
    tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        tex = None
    if tex is None:
        tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_clip:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        # Disconnect Alpha only if solid skin/hair shouldn't become cutout unexpectedly
        for link in list(nt.links):
            if link.to_socket == bsdf.inputs["Alpha"]:
                nt.links.remove(link)
        bsdf.inputs["Alpha"].default_value = 1.0
    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    if metallic is not None:
        bsdf.inputs["Metallic"].default_value = metallic
    if emission_boost > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_boost


# ---------------------------------------------------------------------------
# Smooth mesh utility helpers
# ---------------------------------------------------------------------------
def set_smooth(obj):
    if obj.type == 'MESH' and obj.data.polygons:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def parent_to_bone_static(obj, arm_obj, bone_name):
    """Attach a rigid prop directly to a bone using vertex group skinning (glTF-safe!)."""
    # Ensure armature modifier + 100% weight to bone_name
    obj.parent = arm_obj
    obj.matrix_parent_inverse = Matrix.Identity(4)
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_obj


def loft_tube_mesh(name, spine_pts, radii_xy, segs=16, mat=None, cap_start=True, cap_end=True):
    """Loft a smooth organic tube along 3D spine points using parallel-transport frames (zero twist kinks!)."""
    bm = bmesh.new()
    rings = []
    n = len(spine_pts)
    prev_tan = None
    prev_side = None
    for i, p in enumerate(spine_pts):
        p = Vector(p)
        if i == 0:
            tan = (Vector(spine_pts[1]) - p).normalized()
        elif i == n - 1:
            tan = (p - Vector(spine_pts[-2])).normalized()
        else:
            tan = (Vector(spine_pts[i + 1]) - Vector(spine_pts[i - 1])).normalized()
        if prev_side is None:
            ref_up = Vector((0, 1, 0)) if abs(tan.dot(Vector((0, 0, 1)))) > 0.85 else Vector((0, 0, 1))
            side = tan.cross(ref_up).normalized()
        else:
            rot_q = prev_tan.rotation_difference(tan)
            side = (rot_q @ prev_side)
            side = (side - tan * side.dot(tan)).normalized()
        ortho_up = side.cross(tan).normalized()
        prev_tan, prev_side = tan, side
        rx, ry = radii_xy[i]
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            offset = side * (math.cos(ang) * rx) + ortho_up * (math.sin(ang) * ry)
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new([r0[s], r0[s2], r1[s2], r1[s]])
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


# ---------------------------------------------------------------------------
# DeepSeek Signature Assets (Whale Ears, Bow, Ahoge, Whale Tail, Daggers, Knives)
# ---------------------------------------------------------------------------
def _catmull_rom(pts, samples_per_seg=4):
    """Smooth Catmull-Rom spline resampling for silky organic hair/tail curves."""
    vs = [Vector(p) for p in pts]
    ext = [vs[0]] + vs + [vs[-1]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            pt = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(pt)
    out.append(vs[-1])
    return out


def build_ahoge(head_pos, mat_hair_mid):
    """Silky smooth curved ocean-blue ahoge perched on crown of head."""
    hx, hy, hz = head_pos
    ctrl = [
        (hx + 0.000, hy + 0.024, hz + 0.205),
        (hx + 0.008, hy + 0.032, hz + 0.262),
        (hx + 0.044, hy + 0.024, hz + 0.308),
        (hx + 0.095, hy + 0.008, hz + 0.302),
        (hx + 0.116, hy - 0.006, hz + 0.256),
        (hx + 0.094, hy - 0.012, hz + 0.214),
    ]
    pts = _catmull_rom(ctrl, samples_per_seg=5)
    n = len(pts)
    rads = []
    for i in range(n):
        u = i / (n - 1)
        w = (0.013 * math.sin(max(0.06, u) * math.pi * 0.92) + 0.004 * (1 - u)) * (1.0 - 0.85 * (u ** 3.0))
        rads.append((max(w, 0.0012), max(w * 0.52, 0.0008)))
    return loft_tube_mesh("DS_Ahoge", pts, rads, segs=12, mat=mat_hair_mid)


def build_whale_ear(name, side_sign, head_pos, mat_navy, mat_cream):
    """Sleek arched whale-fin ear (side_sign: -1 = character Left (-X), +1 = character Right (+X))."""
    hx, hy, hz = head_pos
    bm = bmesh.new()
    # Build two-material curved fin blade (top=navy=0, bottom=cream=1)
    segs_u = 10
    segs_v = 8
    grid_top = []
    grid_bot = []
    base = Vector((hx + side_sign * 0.092, hy + 0.008, hz + 0.118))
    for i in range(segs_u + 1):
        u = i / segs_u
        # Span outward & gracefully downward-back like DeepSeek turnaround
        cx = base.x + side_sign * (0.145 * u)
        cy = base.y - 0.032 * (u ** 1.35) - 0.012 * math.sin(u * math.pi)
        cz = base.z + 0.018 * math.sin(u * math.pi * 0.85) - 0.056 * (u ** 1.65)
        chord = 0.068 * math.sin(math.pow(max(u, 0.001), 0.55) * math.pi * 0.92) + 0.008 * (1 - u)
        thick = 0.011 * (1.0 - 0.78 * u)
        row_t, row_b = [], []
        for j in range(segs_v + 1):
            v = (j / segs_v) - 0.5  # -0.5 back .. +0.5 front
            py = cy + v * chord
            # Airfoil camber
            cam = math.cos(v * math.pi)
            row_t.append(bm.verts.new((cx, py, cz + thick * cam)))
            row_b.append(bm.verts.new((cx, py, cz - thick * 0.55 * cam)))
        grid_top.append(row_t)
        grid_bot.append(row_b)

    for i in range(segs_u):
        for j in range(segs_v):
            ft = bm.faces.new([grid_top[i][j], grid_top[i+1][j], grid_top[i+1][j+1], grid_top[i][j+1]])
            ft.material_index = 0
            fb = bm.faces.new([grid_bot[i][j+1], grid_bot[i+1][j+1], grid_bot[i+1][j], grid_bot[i][j]])
            fb.material_index = 1
    # Stitch front & back edges
    for i in range(segs_u):
        f1 = bm.faces.new([grid_top[i][0], grid_bot[i][0], grid_bot[i+1][0], grid_top[i+1][0]])
        f1.material_index = 0
        f2 = bm.faces.new([grid_top[i+1][-1], grid_bot[i+1][-1], grid_bot[i][-1], grid_top[i][-1]])
        f2.material_index = 0
    for j in range(segs_v):
        f0 = bm.faces.new([grid_top[0][j+1], grid_bot[0][j+1], grid_bot[0][j], grid_top[0][j]])
        f0.material_index = 0
        f1 = bm.faces.new([grid_top[-1][j], grid_bot[-1][j], grid_bot[-1][j+1], grid_top[-1][j+1]])
        f1.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_navy)
    obj.data.materials.append(mat_cream)
    set_smooth(obj)
    return obj


def build_left_ear_bow(head_pos, mat_bow):
    """Cute light-blue ribbon bow anchored at base of DeepSeek's LEFT whale-fin ear (-X)."""
    hx, hy, hz = head_pos
    origin = Vector((hx - 0.112, hy + 0.032, hz + 0.146))
    bm = bmesh.new()
    # Center knot
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.011, matrix=Matrix.Translation(origin) @ Matrix.Diagonal((0.9, 0.7, 1.0, 1.0)))
    # Two bow loops tilted stylishly along ear base
    for sgn in (-1, 1):
        m = (
            Matrix.Translation(origin + Vector((sgn * 0.021, 0.004, sgn * 0.006)))
            @ Euler((0.15, sgn * 0.35, -0.25)).to_matrix().to_4x4()
            @ Matrix.Diagonal((0.023, 0.009, 0.014, 1.0))
        )
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=m)
    # Two hanging ribbon tails
    for sgn in (-1, 1):
        m = (
            Matrix.Translation(origin + Vector((sgn * 0.015, 0.005, -0.028)))
            @ Euler((0.08, sgn * -0.28, 0.0)).to_matrix().to_4x4()
            @ Matrix.Diagonal((0.007, 0.003, 0.026, 1.0))
        )
        bmesh.ops.create_cube(bm, size=2.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("DS_LeftEarBow")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("DS_LeftEarBow", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_bow)
    set_smooth(obj)
    return obj


def build_whale_tail_and_fluke(hip_pos, mat_navy, mat_cream):
    """Silky smooth curved whale tail + navy dual-lobe fluke emerging from lower back."""
    hx, hy, hz = hip_pos
    ctrl = [
        (hx, hy - 0.055, hz + 0.008),
        (hx, hy - 0.145, hz - 0.068),
        (hx, hy - 0.265, hz - 0.185),
        (hx, hy - 0.405, hz - 0.285),
        (hx, hy - 0.540, hz - 0.318),
        (hx, hy - 0.665, hz - 0.278),
        (hx, hy - 0.745, hz - 0.205),
    ]
    spine = _catmull_rom(ctrl, samples_per_seg=4)
    n = len(spine)
    rads = []
    for i in range(n):
        u = i / (n - 1)
        rx = 0.068 * ((1.0 - 0.74 * u) ** 1.08)
        rz = rx * 0.90
        rads.append((max(rx, 0.017), max(rz, 0.015)))
    tail_obj = loft_tube_mesh("DS_WhaleTail", spine, rads, segs=20, mat=mat_navy)

    # Wide graceful dual-lobe fluke at tip of spine (solid rich whale-navy matching turnaround!)
    bm = bmesh.new()
    tip = Vector(spine[-1])
    segs_x = 22
    segs_y = 10
    top_grid, bot_grid = [], []
    for i in range(segs_x + 1):
        u = (i / segs_x) * 2.0 - 1.0
        au = abs(u)
        fx = tip.x + u * 0.255
        center_notch = 0.052 * (1.0 - min(au * 2.3, 1.0))
        sweep_y = -0.105 * (au ** 1.25) + center_notch
        sweep_z = 0.072 * (au ** 1.1) - 0.022 * center_notch
        chord = 0.125 * math.sin(max(1.0 - au * 0.90, 0.02) * math.pi * 0.60) * (0.48 + 0.68 * (1.0 - au))
        chord = max(chord, 0.018)
        thick = 0.019 * (1.0 - 0.74 * au)
        rt, rb = [], []
        for j in range(segs_y + 1):
            v = (j / segs_y) - 0.5
            py = tip.y + sweep_y + v * chord - 0.032
            pz = tip.z + sweep_z + v * chord * 0.58
            cam = math.cos(v * math.pi)
            rt.append(bm.verts.new((fx, py, pz + thick * cam)))
            rb.append(bm.verts.new((fx, py, pz - thick * 0.70 * cam)))
        top_grid.append(rt)
        bot_grid.append(rb)
    for i in range(segs_x):
        for j in range(segs_y):
            ft = bm.faces.new([top_grid[i][j], top_grid[i+1][j], top_grid[i+1][j+1], top_grid[i][j+1]])
            ft.material_index = 0
            fb = bm.faces.new([bot_grid[i][j+1], bot_grid[i+1][j+1], bot_grid[i+1][j], bot_grid[i][j]])
            fb.material_index = 0
    for i in range(segs_x):
        bm.faces.new([top_grid[i][0], bot_grid[i][0], bot_grid[i+1][0], top_grid[i+1][0]]).material_index = 0
        bm.faces.new([top_grid[i+1][-1], bot_grid[i+1][-1], bot_grid[i][-1], top_grid[i][-1]]).material_index = 0
    for j in range(segs_y):
        bm.faces.new([top_grid[0][j+1], bot_grid[0][j+1], bot_grid[0][j], top_grid[0][j]]).material_index = 0
        bm.faces.new([top_grid[-1][j], bot_grid[-1][j], bot_grid[-1][j+1], top_grid[-1][j+1]]).material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    fluke_mesh = bpy.data.meshes.new("DS_WhaleFluke")
    bm.to_mesh(fluke_mesh)
    bm.free()
    fluke_obj = bpy.data.objects.new("DS_WhaleFluke", fluke_mesh)
    bpy.context.scene.collection.objects.link(fluke_obj)
    fluke_obj.data.materials.append(mat_navy)
    fluke_obj.data.materials.append(mat_cream)
    set_smooth(fluke_obj)

    bpy.ops.object.select_all(action='DESELECT')
    tail_obj.select_set(True)
    fluke_obj.select_set(True)
    bpy.context.view_layer.objects.active = tail_obj
    bpy.ops.object.join()
    tail_obj.name = "DS_WhaleTail"
    set_smooth(tail_obj)
    return tail_obj, ctrl


def build_dagger(name, hand_pos, side_sign, reverse_grip, mat_steel, mat_rune, mat_silver, mat_grip):
    """Build sleek curved DeepSeek Assassin short blade with glowing icy-blue rune fuller."""
    bm = bmesh.new()
    # Local coords: grip centered at origin, blade extends along +Y (forward) or -Y (reverse)
    dir_y = -1.0 if reverse_grip else 1.0

    # 1. Grip (porcelain-wrapped handle) — mat 3
    m_grip = Matrix.Translation((0, -0.025 * dir_y, 0)) @ Euler((math.pi/2, 0, 0)).to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.012, radius2=0.013, depth=0.135, matrix=m_grip)
    for f in bm.faces:
        f.material_index = 3

    # 2. Silver pommel cap — mat 2
    fcount = len(bm.faces)
    m_pom = Matrix.Translation((0, -0.098 * dir_y, 0)) @ Matrix.Diagonal((0.015, 0.017, 0.015, 1.0))
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=m_pom)
    for f in list(bm.faces)[fcount:]:
        f.material_index = 2

    # 3. Sleek tapered curved silver whale-fin crossguard — mat 2
    fcount = len(bm.faces)
    for xs in (-1, 1):
        m_g = (
            Matrix.Translation((0.0, 0.046 * dir_y, xs * 0.025))
            @ Euler((xs * 0.55 * dir_y, 0, 0)).to_matrix().to_4x4()
            @ Matrix.Diagonal((0.0085, 0.010, 0.028, 1.0))
        )
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=1.0, radius2=0.18, depth=2.0, matrix=m_g)
    for f in list(bm.faces)[fcount:]:
        f.material_index = 2

    # 4. Curved gunmetal steel blade — mat 0
    blade_len = 0.42
    segs = 10
    rings = []
    for i in range(segs + 1):
        t = i / segs
        by = (0.052 + t * blade_len) * dir_y
        # Subtle graceful assassin curve upward (+Z)
        curve_z = 0.038 * (t ** 2.0)
        width = 0.034 * (1.0 - 0.52 * (t ** 1.6)) * (0.85 + 0.35 * math.sin(t * math.pi))
        if i == segs:
            width = 0.002
        thick = 0.0075 * (1.0 - 0.72 * t)
        # Diamond-ish cross section with crisp cutting edge on -Z
        v_top = bm.verts.new((0, by, curve_z + width * 0.58))
        v_bot = bm.verts.new((0, by, curve_z - width * 0.42))
        v_l = bm.verts.new((-thick, by, curve_z + width * 0.12))
        v_r = bm.verts.new((+thick, by, curve_z + width * 0.12))
        rings.append([v_top, v_r, v_bot, v_l])
    fcount = len(bm.faces)
    for i in range(segs):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new([a[k], a[k2], b[k2], b[k]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    for f in list(bm.faces)[fcount:]:
        f.material_index = 0

    # 5. Glowing icy sky-blue rune fuller strip along both blade flanks — mat 1
    fcount = len(bm.faces)
    for xs in (-1, 1):
        m_r = (
            Matrix.Translation((xs * 0.0068, 0.215 * dir_y, 0.011))
            @ Euler((0.055 * dir_y, 0, 0)).to_matrix().to_4x4()
            @ Matrix.Diagonal((0.002, 0.125, 0.0045, 1.0))
        )
        bmesh.ops.create_cube(bm, size=2.0, matrix=m_r)
    for f in list(bm.faces)[fcount:]:
        f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in (mat_steel, mat_rune, mat_silver, mat_grip):
        obj.data.materials.append(m)
    # Position cleanly right in palm of hand bone
    obj.location = Vector(hand_pos) + Vector((side_sign * 0.048, 0.010, -0.012))
    # Rotate blade slightly outward & forward relative to A/T-pose hand
    obj.rotation_euler = Euler((0.0, 0.0, side_sign * math.radians(-12 if not reverse_grip else 18)))
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def build_hip_throwing_blades(hip_pos, mat_navy, mat_silver, mat_rune):
    """Navy hip pouch holding 3 fanned silver counting-rod throwing blades (算籌飛刃) on left hip (-X)."""
    hx, hy, hz = hip_pos
    bm = bmesh.new()
    anchor = Vector((hx - 0.145, hy + 0.025, hz - 0.035))
    # Pouch body (mat 0)
    m_p = Matrix.Translation(anchor) @ Euler((0.18, 0.28, 0.1)).to_matrix().to_4x4() @ Matrix.Diagonal((0.026, 0.048, 0.056, 1.0))
    bmesh.ops.create_cube(bm, size=2.0, matrix=m_p)
    for f in bm.faces:
        f.material_index = 0
    # 3 fanned throwing blades sticking neatly out of pouch (mat 1 + cyan notch mat 2)
    for idx, ang in enumerate((-0.26, 0.0, 0.26)):
        fcount = len(bm.faces)
        off = Vector((0.008 * idx - 0.008, (idx - 1) * 0.022, 0.068))
        m_b = (
            Matrix.Translation(anchor + off)
            @ Euler((ang + 0.15, 0.25, 0.0)).to_matrix().to_4x4()
            @ Matrix.Diagonal((0.004, 0.011, 0.072, 1.0))
        )
        bmesh.ops.create_cube(bm, size=2.0, matrix=m_b)
        for f in list(bm.faces)[fcount:]:
            f.material_index = 1
        # Tiny ring pommel on top
        fcount = len(bm.faces)
        m_k = Matrix.Translation(anchor + off + Vector((-0.016, 0.010, 0.068))) @ Matrix.Diagonal((0.008, 0.008, 0.008, 1.0))
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=m_k)
        for f in list(bm.faces)[fcount:]:
            f.material_index = 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("DS_ThrowingBlades")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("DS_ThrowingBlades", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in (mat_navy, mat_silver, mat_rune):
        obj.data.materials.append(m)
    set_smooth(obj)
    return obj


# ---------------------------------------------------------------------------
# Animation helpers (world-space delta rotation -> immune to bone roll quirks!)
# ---------------------------------------------------------------------------
def world_rot_bone(arm_obj, pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0, rest_cache=None):
    """Apply XYZ world-space Euler offset relative to bone rest orientation."""
    q_rest_w = rest_cache[pb.name]  # Quaternion of bone rest in armature/world space
    q_delta_w = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ').to_quaternion()
    # Current parent pose orientation in world space
    if pb.parent:
        parent_w = pb.parent.matrix.to_quaternion()
        # Parent rest orientation
        parent_rest_w = rest_cache[pb.parent.name]
        # Desired bone world orientation = q_delta_w @ (parent_w @ parent_rest_w^-1 @ q_rest_w)
        inherited_w = parent_w @ parent_rest_w.inverted() @ q_rest_w
    else:
        inherited_w = q_rest_w
    target_w = q_delta_w @ inherited_w
    # Convert target world quaternion to pose bone local rotation_quaternion
    q_local = inherited_w.inverted() @ target_w
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = q_local
    bpy.context.view_layer.update()


def set_pose_frame(arm_obj, rest_cache, frame, pose_dict, hip_offset=(0.0, 0.0, 0.0), action=None):
    """Apply dictionary of {bone_name: (rx, ry, rz)} world degrees & keyframe it."""
    bpy.context.scene.frame_set(frame)
    # Reset all touched bones first
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = (0, 0, 0)
    bpy.context.view_layer.update()

    # Apply hip translation in world space (converted to Hips local bone space)
    hips = arm_obj.pose.bones.get("J_Bip_C_Hips")
    if hips:
        hips_rest_m = arm_obj.data.bones["J_Bip_C_Hips"].matrix_local.to_3x3().inverted()
        hips.location = hips_rest_m @ Vector(hip_offset)
        bpy.context.view_layer.update()
        hips.keyframe_insert(data_path="location", frame=frame)

    # Apply rotations top-down (hierarchy order)
    ordered = [
        "J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest",
        "J_Bip_C_Neck", "J_Bip_C_Head",
        "DS_Tail_01", "DS_Tail_02", "DS_Tail_03", "DS_Tail_04",
        "J_Bip_L_Shoulder", "J_Bip_L_UpperArm", "J_Bip_L_LowerArm", "J_Bip_L_Hand",
        "J_Bip_R_Shoulder", "J_Bip_R_UpperArm", "J_Bip_R_LowerArm", "J_Bip_R_Hand",
        "J_Bip_L_UpperLeg", "J_Bip_L_LowerLeg", "J_Bip_L_Foot",
        "J_Bip_R_UpperLeg", "J_Bip_R_LowerLeg", "J_Bip_R_Foot",
    ]
    for bn in ordered:
        pb = arm_obj.pose.bones.get(bn)
        if not pb:
            continue
        rx, ry, rz = pose_dict.get(bn, (0.0, 0.0, 0.0))
        if abs(rx) + abs(ry) + abs(rz) > 1e-4:
            world_rot_bone(arm_obj, pb, rx, ry, rz, rest_cache)
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)

    # Gently curl fingers around dagger grips AFTER hand orientation is set!
    finger_bones = sorted(
        b.name for b in arm_obj.data.bones
        if any(fn in b.name for fn in ("Index", "Middle", "Ring", "Little")) and ("_L_" in b.name or "_R_" in b.name)
    )
    for bn in finger_bones:
        pb = arm_obj.pose.bones.get(bn)
        if not pb:
            continue
        sgn = -1.0 if "_L_" in bn else 1.0
        # Curl finger slightly in local bone X axis (wraps inward toward palm!)
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Euler((math.radians(42.0), 0.0, 0.0)).to_quaternion()
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def create_nla_action(arm_obj, rest_cache, name, keyframes, frame_end):
    """Build an Action with smooth keyframes and push it onto an NLA track for glTF export."""
    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = act
    for fr, hip_off, pdict in keyframes:
        set_pose_frame(arm_obj, rest_cache, fr, pdict, hip_offset=hip_off, action=act)
    # Set smooth Bezier interpolation where available
    if hasattr(act, "fcurves"):
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'BEZIER'
    # Push onto its own NLA strip
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    arm_obj.animation_data.action = None
    return act


# ---------------------------------------------------------------------------
# Main Build
# ---------------------------------------------------------------------------
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30

    # 1. Import Vita.vrm (CC0 Assassin Body + Face + 54-bone Humanoid Rig)
    bpy.ops.import_scene.gltf(filepath=VITA_VRM)
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')
    vita_body = bpy.data.objects.get("Body")
    vita_face = bpy.data.objects.get("Face")
    vita_hair = bpy.data.objects.get("Hair001")
    vita_ico = bpy.data.objects.get("Icosphere")

    # Remove Vita's short hair + dummy Icosphere bone display object
    for junk in (vita_hair, vita_ico):
        if junk:
            bpy.data.objects.remove(junk, do_unlink=True)
    # Also hide custom bone shapes so armature stays clean
    for pb in arm.pose.bones:
        pb.custom_shape = None

    vita_head_pos = (arm.matrix_world @ arm.data.bones["J_Bip_C_Head"].head_local).copy()
    vita_hip_pos = (arm.matrix_world @ arm.data.bones["J_Bip_C_Hips"].head_local).copy()
    vita_l_hand = (arm.matrix_world @ arm.data.bones["J_Bip_L_Hand"].head_local).copy()
    vita_r_hand = (arm.matrix_world @ arm.data.bones["J_Bip_R_Hand"].head_local).copy()

    # 2. Import Sendagaya_Shino.vrm strictly to grab her CC0 long flowing Hair001 mesh!
    before_objs = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=SHINO_VRM)
    new_objs = set(sc.objects) - before_objs
    shino_arm = next(o for o in new_objs if o.type == 'ARMATURE')
    shino_head_pos = (shino_arm.matrix_world @ shino_arm.data.bones["J_Bip_C_Head"].head_local).copy()
    shino_hair = next(o for o in new_objs if o.type == 'MESH' and "Hair" in o.name)

    # Detach Shino hair, align exactly to Vita head bone, clear old weights/modifiers
    delta_head = vita_head_pos - shino_head_pos
    shino_hair_world = shino_hair.matrix_world.copy()
    shino_hair.parent = None
    shino_hair.matrix_world = Matrix.Translation(delta_head + Vector((0.0, 0.004, 0.006))) @ shino_hair_world
    shino_hair.name = "DS_LongHair"
    for mod in list(shino_hair.modifiers):
        shino_hair.modifiers.remove(mod)
    shino_hair.vertex_groups.clear()

    # Remove all other Shino imported objects
    for obj in new_objs:
        if obj != shino_hair:
            bpy.data.objects.remove(obj, do_unlink=True)

    # Apply Shino hair transform cleanly
    bpy.ops.object.select_all(action='DESELECT')
    shino_hair.select_set(True)
    bpy.context.view_layer.objects.active = shino_hair
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Weight Shino long hair cleanly: crown/upper strands -> Head, lower draping strands -> blend Head + UpperChest
    vg_head = shino_hair.vertex_groups.new(name="J_Bip_C_Head")
    vg_chest = shino_hair.vertex_groups.new(name="J_Bip_C_UpperChest")
    head_z = vita_head_pos.z
    for v in shino_hair.data.vertices:
        vz = v.co.z
        # Smoothly blend strands below shoulder line slightly into UpperChest so hair drapes gracefully
        if vz >= head_z - 0.08:
            vg_head.add([v.index], 1.0, 'REPLACE')
        elif vz <= head_z - 0.34:
            vg_head.add([v.index], 0.35, 'REPLACE')
            vg_chest.add([v.index], 0.65, 'REPLACE')
        else:
            t = (head_z - 0.08 - vz) / 0.26
            vg_head.add([v.index], 1.0 - 0.65 * t, 'REPLACE')
            vg_chest.add([v.index], 0.65 * t, 'REPLACE')
    shino_hair.parent = arm
    shino_hair.matrix_parent_inverse = Matrix.Identity(4)
    mod_h = shino_hair.modifiers.new("Armature", 'ARMATURE')
    mod_h.object = arm

    # 3. Restyle ALL Vita + Hair materials to DeepSeek Blue-and-White Porcelain Assassin!
    for mat in bpy.data.materials:
        mn = mat.name
        if "EyeIris" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_EyeIris.png"), roughness=0.25, alpha_clip=False)
        elif "Face_00_SKIN" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_FaceSkin.png"), roughness=0.78, alpha_clip=False)
        elif "FaceBrow" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_FaceBrow.png"), roughness=0.75, alpha_clip=True)
        elif "Tops_01_CLOTH" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_Tops.png"), roughness=0.58, alpha_clip=True)
        elif "Body_00_SKIN" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_BodySkin.png"), roughness=0.72, alpha_clip=False)
        elif "Shoes_01_CLOTH" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_Shoes.png"), roughness=0.48, alpha_clip=True)
        elif "HairBack_00_HAIR" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_HairBack.png"), roughness=0.42, alpha_clip=True)
        elif "Hair_00_HAIR_01" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_Hair01.png"), roughness=0.40, alpha_clip=True)
        elif "Hair_00_HAIR_02" in mn:
            replace_material_image(mat, os.path.join(TEX_DIR, "ds_Hair02.png"), roughness=0.40, alpha_clip=True)
        else:
            # Make sure existing BSDF isn't overly glossy
            if mat.use_nodes:
                bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                if bsdf:
                    bsdf.inputs["Roughness"].default_value = 0.65
                    if "Specular IOR Level" in bsdf.inputs:
                        bsdf.inputs["Specular IOR Level"].default_value = 0.2

    # Clean PBR materials for custom DeepSeek Assassin accessories
    mat_whale_navy = make_pbr_mat("DS_WhaleNavy", (0.10, 0.16, 0.34), roughness=0.46, metallic=0.05)
    mat_whale_cream = make_pbr_mat("DS_WhaleCream", (0.87, 0.90, 0.95), roughness=0.58, metallic=0.0)
    mat_bow_sky = make_pbr_mat("DS_EarBowSky", (0.28, 0.62, 0.92), roughness=0.48, metallic=0.0)
    mat_ahoge_blue = make_pbr_mat("DS_AhogeBlue", (0.19, 0.38, 0.72), roughness=0.42, metallic=0.05)
    mat_steel = make_pbr_mat("DS_BladeSteel", (0.16, 0.21, 0.29), roughness=0.22, metallic=0.92)
    mat_rune = make_pbr_mat("DS_BladeRuneCyan", (0.45, 0.88, 1.0), roughness=0.18, metallic=0.1, emission=(0.35, 0.84, 1.0), emission_strength=3.2)
    mat_silver = make_pbr_mat("DS_AntiqueSilver", (0.76, 0.82, 0.90), roughness=0.28, metallic=0.88)
    mat_porcelain_grip = make_pbr_mat("DS_PorcelainGrip", (0.90, 0.93, 0.98), roughness=0.32, metallic=0.05)

    # 4. Build custom DeepSeek Assassin accessories
    ahoge = build_ahoge(vita_head_pos, mat_ahoge_blue)
    ear_l = build_whale_ear("DS_WhaleEar_L", -1, vita_head_pos, mat_whale_navy, mat_whale_cream)
    ear_r = build_whale_ear("DS_WhaleEar_R", +1, vita_head_pos, mat_whale_navy, mat_whale_cream)
    bow_l = build_left_ear_bow(vita_head_pos, mat_bow_sky)
    tail_obj, tail_spine = build_whale_tail_and_fluke(vita_hip_pos, mat_whale_navy, mat_whale_cream)
    dagger_r = build_dagger("DS_Dagger_R", vita_r_hand, +1, reverse_grip=False,
                            mat_steel=mat_steel, mat_rune=mat_rune, mat_silver=mat_silver, mat_grip=mat_porcelain_grip)
    dagger_l = build_dagger("DS_Dagger_L", vita_l_hand, -1, reverse_grip=True,
                            mat_steel=mat_steel, mat_rune=mat_rune, mat_silver=mat_silver, mat_grip=mat_porcelain_grip)
    throw_knives = build_hip_throwing_blades(vita_hip_pos, mat_whale_navy, mat_silver, mat_rune)

    # 5. Add 4-bone articulated Whale Tail chain (`DS_Tail_01..04`) to Armature in Edit Mode
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    hip_eb = eb["J_Bip_C_Hips"]
    tail_pts_world = [
        Vector(tail_spine[0]),
        Vector(tail_spine[2]),
        Vector(tail_spine[4]),
        Vector(tail_spine[5]),
        Vector(tail_spine[6]) + Vector((0, -0.10, 0.04)),
    ]
    prev_b = hip_eb
    tail_bone_names = []
    for i in range(4):
        bn = f"DS_Tail_0{i+1}"
        tail_bone_names.append(bn)
        nb = eb.new(bn)
        nb.head = arm.matrix_world.inverted() @ tail_pts_world[i]
        nb.tail = arm.matrix_world.inverted() @ tail_pts_world[i + 1]
        nb.parent = prev_b
        nb.use_connect = (i > 0)
        prev_b = nb
    bpy.ops.object.mode_set(mode='OBJECT')

    # Bind static accessories to their bones (glTF-friendly skinning!)
    for obj in (ahoge, ear_l, ear_r, bow_l):
        parent_to_bone_static(obj, arm, "J_Bip_C_Head")
    parent_to_bone_static(dagger_r, arm, "J_Bip_R_Hand")
    parent_to_bone_static(dagger_l, arm, "J_Bip_L_Hand")
    parent_to_bone_static(throw_knives, arm, "J_Bip_C_Hips")

    # Smoothly weight DS_WhaleTail along its 4 tail bones (`DS_Tail_01..04`) by -Y distance
    tail_obj.parent = arm
    tail_obj.matrix_parent_inverse = Matrix.Identity(4)
    vgs = [tail_obj.vertex_groups.new(name=bn) for bn in tail_bone_names]
    y_start = tail_pts_world[0].y
    y_end = tail_pts_world[-1].y
    for v in tail_obj.data.vertices:
        t = (v.co.y - y_start) / (y_end - y_start + 1e-6)
        t = max(0.0, min(0.999, t))
        fidx = t * 3.0
        i0 = int(fidx)
        i1 = min(i0 + 1, 3)
        w1 = fidx - i0
        w0 = 1.0 - w1
        vgs[i0].add([v.index], w0, 'REPLACE')
        if i1 != i0 and w1 > 1e-4:
            vgs[i1].add([v.index], w1, 'REPLACE')
    mod_t = tail_obj.modifiers.new("Armature", 'ARMATURE')
    mod_t.object = arm

    # 6. Cache rest orientations in world space for rock-solid animation poses
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    rest_cache = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}

    # --- Clip 1: Idle (60f @ 30fps, 2.0s looping dual-dagger assassin guard) ---
    # Verified World Axes (character faces +Y, L=-X, R=+X, Up=+Z):
    #   UpperArm L (-X): ry < 0 brings arm DOWN to side!  UpperArm R (+X): ry > 0 brings arm DOWN to side!
    #   UpperLeg: rx > 0 swings leg FORWARD (+Y); rx < 0 swings BACK (-Y)!
    #   LowerLeg: rx < 0 bends knee BACK naturally!
    #   Spine/Chest: rx > 0 leans BACK, rx < 0 leans FORWARD (+Y)!
    base_idle = {
        "J_Bip_C_Hips": (0, 0, -6),
        "J_Bip_C_Spine": (-3, 0, 3),
        "J_Bip_C_Chest": (-2, 0, 4),
        "J_Bip_C_Head": (3, 0, -4),
        # Arms DOWN & slightly bent in poised dual-dagger assassin guard!
        "J_Bip_L_UpperArm": (-16, -68, 12),
        "J_Bip_L_LowerArm": (-36, -6, 26),
        "J_Bip_L_Hand": (6, 0, -8),
        "J_Bip_R_UpperArm": (-18, 66, -14),
        "J_Bip_R_LowerArm": (-44, 6, -24),
        "J_Bip_R_Hand": (-6, 0, 10),
        # Stance legs slightly apart & grounded
        "J_Bip_L_UpperLeg": (6, 4, -5),
        "J_Bip_L_LowerLeg": (-10, 0, 0),
        "J_Bip_L_Foot": (4, 0, 0),
        "J_Bip_R_UpperLeg": (-6, -4, 6),
        "J_Bip_R_LowerLeg": (-8, 0, 0),
        "J_Bip_R_Foot": (12, 0, 0),
        "DS_Tail_01": (0, 0, -5),
        "DS_Tail_02": (0, 0, -7),
        "DS_Tail_03": (3, 0, -8),
        "DS_Tail_04": (4, 0, -6),
    }
    mid_idle = dict(base_idle)
    mid_idle.update({
        "J_Bip_C_Spine": (-1, 0, 5),
        "J_Bip_C_Chest": (0, 0, 6),
        "J_Bip_C_Head": (2, 2, -5),
        "J_Bip_L_UpperArm": (-19, -65, 16),
        "J_Bip_R_UpperArm": (-21, 63, -18),
        "DS_Tail_01": (0, 0, 6),
        "DS_Tail_02": (0, 0, 9),
        "DS_Tail_03": (-2, 0, 10),
        "DS_Tail_04": (-3, 0, 8),
    })
    idle_keys = [
        (1, (0, 0, -0.015), base_idle),
        (30, (0, 0, -0.002), mid_idle),
        (60, (0, 0, -0.015), base_idle),
    ]
    create_nla_action(arm, rest_cache, "Idle", idle_keys, 60)

    # --- Clip 2: Run (24f @ 30fps, 0.8s DMC3 aggressive ninja dash-run) ---
    run_a = {
        "J_Bip_C_Hips": (-16, 0, -12),
        "J_Bip_C_Spine": (-12, 0, 8),
        "J_Bip_C_Chest": (-8, 0, 10),
        "J_Bip_C_Head": (24, 0, -6),
        "J_Bip_L_UpperArm": (30, -62, -24),
        "J_Bip_L_LowerArm": (-26, 0, 18),
        "J_Bip_R_UpperArm": (-36, 58, 20),
        "J_Bip_R_LowerArm": (-52, 0, -24),
        "J_Bip_L_UpperLeg": (42, 0, 0),
        "J_Bip_L_LowerLeg": (-46, 0, 0),
        "J_Bip_L_Foot": (12, 0, 0),
        "J_Bip_R_UpperLeg": (-38, 0, 0),
        "J_Bip_R_LowerLeg": (-62, 0, 0),
        "J_Bip_R_Foot": (22, 0, 0),
        "DS_Tail_01": (-10, 0, -8),
        "DS_Tail_02": (-6, 0, -11),
        "DS_Tail_03": (0, 0, -10),
        "DS_Tail_04": (4, 0, -8),
    }
    run_b = {
        "J_Bip_C_Hips": (-16, 0, 12),
        "J_Bip_C_Spine": (-12, 0, -8),
        "J_Bip_C_Chest": (-8, 0, -10),
        "J_Bip_C_Head": (24, 0, 6),
        "J_Bip_R_UpperArm": (30, 62, 24),
        "J_Bip_R_LowerArm": (-26, 0, -18),
        "J_Bip_L_UpperArm": (-36, -58, -20),
        "J_Bip_L_LowerArm": (-52, 0, 24),
        "J_Bip_R_UpperLeg": (42, 0, 0),
        "J_Bip_R_LowerLeg": (-46, 0, 0),
        "J_Bip_R_Foot": (12, 0, 0),
        "J_Bip_L_UpperLeg": (-38, 0, 0),
        "J_Bip_L_LowerLeg": (-62, 0, 0),
        "J_Bip_L_Foot": (22, 0, 0),
        "DS_Tail_01": (-10, 0, 8),
        "DS_Tail_02": (-6, 0, 11),
        "DS_Tail_03": (0, 0, 10),
        "DS_Tail_04": (4, 0, 8),
    }
    run_keys = [
        (1, (0, 0, -0.045), run_a),
        (7, (0, 0, 0.015), run_a),
        (13, (0, 0, -0.045), run_b),
        (19, (0, 0, 0.015), run_b),
        (24, (0, 0, -0.045), run_a),
    ]
    create_nla_action(arm, rest_cache, "Run", run_keys, 24)

    # --- Clip 3: Dash (16f @ 30fps, 0.53s ultra-fast low ninja shadow dash!) ---
    dash_a = {
        "J_Bip_C_Hips": (-26, 0, -10),
        "J_Bip_C_Spine": (-18, 0, 8),
        "J_Bip_C_Chest": (-14, 0, 10),
        "J_Bip_C_Head": (38, 0, -8),
        "J_Bip_L_UpperArm": (38, -58, -32),
        "J_Bip_L_LowerArm": (-22, 0, 18),
        "J_Bip_R_UpperArm": (32, 58, 28),
        "J_Bip_R_LowerArm": (-24, 0, -18),
        "J_Bip_L_UpperLeg": (48, 0, 0),
        "J_Bip_L_LowerLeg": (-58, 0, 0),
        "J_Bip_R_UpperLeg": (-46, 0, 0),
        "J_Bip_R_LowerLeg": (-48, 0, 0),
        "DS_Tail_01": (-16, 0, -6),
        "DS_Tail_02": (-10, 0, -8),
        "DS_Tail_03": (0, 0, -8),
        "DS_Tail_04": (4, 0, -6),
    }
    dash_keys = [
        (1, (0, 0, -0.02), base_idle),
        (5, (0, 0.08, -0.095), dash_a),
        (11, (0, 0.14, -0.085), dash_a),
        (16, (0, 0, -0.015), base_idle),
    ]
    create_nla_action(arm, rest_cache, "Dash", dash_keys, 16)

    # --- Clip 4: Attack_Slash_1 (32f @ 30fps, 1.07s DMC3 Diagonal Right-Hand Opener Slash!) ---
    slash1_windup = {
        "J_Bip_C_Hips": (-10, 0, 24),
        "J_Bip_C_Spine": (-8, 0, 18),
        "J_Bip_C_Chest": (-6, 0, 22),
        "J_Bip_C_Head": (10, 0, -40),
        "J_Bip_R_UpperArm": (-32, 32, -40),
        "J_Bip_R_LowerArm": (-30, 0, -28),
        "J_Bip_L_UpperArm": (-34, -46, 26),
        "J_Bip_L_LowerArm": (-48, 0, 26),
        "J_Bip_L_UpperLeg": (28, 0, -10),
        "J_Bip_L_LowerLeg": (-38, 0, 0),
        "J_Bip_R_UpperLeg": (-22, 0, 12),
        "J_Bip_R_LowerLeg": (-28, 0, 0),
        "DS_Tail_01": (-5, 0, 12),
        "DS_Tail_02": (0, 0, 14),
        "DS_Tail_03": (4, 0, 12),
        "DS_Tail_04": (6, 0, 10),
    }
    slash1_hit = {
        "J_Bip_C_Hips": (-14, 0, -26),
        "J_Bip_C_Spine": (-12, 0, -18),
        "J_Bip_C_Chest": (-10, 0, -20),
        "J_Bip_C_Head": (14, 0, 44),
        "J_Bip_R_UpperArm": (-56, 32, 50),
        "J_Bip_R_LowerArm": (-18, 0, -14),
        "J_Bip_R_Hand": (-8, 0, -16),
        "J_Bip_L_UpperArm": (16, -42, -32),
        "J_Bip_L_LowerArm": (-26, 0, 24),
        "J_Bip_L_UpperLeg": (-24, 0, -12),
        "J_Bip_L_LowerLeg": (-24, 0, 0),
        "J_Bip_R_UpperLeg": (38, 0, 12),
        "J_Bip_R_LowerLeg": (-46, 0, 0),
        "J_Bip_R_Foot": (10, 0, 0),
        "DS_Tail_01": (-6, 0, -14),
        "DS_Tail_02": (-3, 0, -16),
        "DS_Tail_03": (4, 0, -14),
        "DS_Tail_04": (6, 0, -10),
    }
    slash1_keys = [
        (1, (0, 0, -0.015), base_idle),
        (8, (0, -0.06, -0.088), slash1_windup),
        (15, (0, 0.14, -0.105), slash1_hit),
        (22, (0, 0.10, -0.085), slash1_hit),
        (32, (0, 0, -0.015), base_idle),
    ]
    create_nla_action(arm, rest_cache, "Attack_Slash_1", slash1_keys, 32)

    # --- Clip 5: Attack_Slash_2 (36f @ 30fps, 1.2s Reverse-Grip Spinning Cross-Slash Finisher!) ---
    slash2_hit = {
        "J_Bip_C_Hips": (-12, 0, 26),
        "J_Bip_C_Spine": (-10, 0, 16),
        "J_Bip_C_Chest": (-10, 0, 22),
        "J_Bip_C_Head": (12, 0, -38),
        "J_Bip_L_UpperArm": (-52, -32, -50),
        "J_Bip_L_LowerArm": (-20, 0, 18),
        "J_Bip_R_UpperArm": (18, 42, 34),
        "J_Bip_R_LowerArm": (-26, 0, -24),
        "J_Bip_L_UpperLeg": (34, 0, -12),
        "J_Bip_L_LowerLeg": (-42, 0, 0),
        "J_Bip_R_UpperLeg": (-26, 0, 12),
        "J_Bip_R_LowerLeg": (-28, 0, 0),
        "DS_Tail_01": (-5, 0, 16),
        "DS_Tail_02": (0, 0, 18),
        "DS_Tail_03": (5, 0, 14),
        "DS_Tail_04": (6, 0, 10),
    }
    slash2_keys = [
        (1, (0, 0.04, -0.06), slash1_hit),
        (10, (0, -0.04, -0.08), slash1_windup),
        (18, (0, 0.16, -0.10), slash2_hit),
        (25, (0, 0.12, -0.075), slash2_hit),
        (36, (0, 0, -0.015), base_idle),
    ]
    create_nla_action(arm, rest_cache, "Attack_Slash_2", slash2_keys, 36)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Parent Armature under `DeepSeek_Root` rotated 180° around Z so Blender forward = `-Y`
    # (exports to glTF Y-up `+Z`, matching Godot `CombatArena3D.gd` `rotation_degrees.y = 180.0` -> `-Z` forward!)
    # Check: using a parent Empty keeps NLA animation tracks untouched and NEVER gets reset by `frame_set()`!
    root_empty = bpy.data.objects.new("DeepSeek_Root", None)
    bpy.context.scene.collection.objects.link(root_empty)
    root_empty.rotation_euler = Euler((0.0, 0.0, math.pi), 'XYZ')
    arm.parent = root_empty
    arm.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()

    # Save clean .blend with packed textures
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"SAVED BLEND: {OUT_BLEND}")

    # Export clean glTF 2.0 (.glb) containing Armature + ALL 3 NLA Animation Clips!
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_apply=False,
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_materials='EXPORT',
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    # 7. Render crisp 4-View Eevee QA Contact Sheet + Face Close-Up!
    setup_studio_lighting(sc)

    def render_shot(name, action_name, frame, cam_loc, look_at, lens=50, w=800, h=600):
        # Activate requested action cleanly for rendering
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        arm.animation_data.action = bpy.data.actions[action_name]
        sc.frame_set(frame)
        bpy.context.view_layer.update()
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object
            cam.name = "QA_Cam"
        cam.location = Vector(cam_loc)
        cam.rotation_euler = (Vector(look_at) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.camera = cam
        sc.render.engine = 'BLENDER_EEVEE'
        sc.render.resolution_x = w
        sc.render.resolution_y = h
        sc.render.image_settings.file_format = 'PNG'
        outp = os.path.join(TMP_RENDER_DIR, f"{name}.png")
        sc.render.filepath = outp
        bpy.ops.render.render(write_still=True)
        return outp

    # 4 studio views (character now faces `-Y` in Blender!)
    p_front = render_shot("front", "Idle", 1, (0.0, -3.65, 1.00), (0.0, 0.0, 0.92), lens=48, w=800, h=680)
    p_side = render_shot("side", "Idle", 1, (-3.65, 0.26, 1.00), (0.0, 0.24, 0.88), lens=48, w=800, h=680)
    p_back = render_shot("back", "Idle", 1, (0.0, 3.70, 1.02), (0.0, 0.14, 0.88), lens=48, w=800, h=680)
    p_action = render_shot("action", "Attack_Slash_1", 15, (-2.25, -2.75, 1.20), (0.0, -0.05, 0.86), lens=44, w=800, h=680)
    p_face = render_shot("face", "Idle", 1, (0.0, -1.18, 1.56), (0.0, -0.02, 1.56), lens=66, w=768, h=768)

    # 4-view stitching handled by system python3 (PIL) after Blender exits
    print("RAW RENDERS READY:", p_front, p_side, p_back, p_action, p_face)


def setup_studio_lighting(sc):
    world = bpy.data.worlds.new("StudioWorld")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.18, 0.27, 1.0)
        bg.inputs[1].default_value = 0.85

    # Floor disc for grounded spatial reading
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=2.6, depth=0.04, location=(0, 0, -0.02))
    floor = bpy.context.active_object
    floor.name = "QA_StudioFloor"
    floor_mat = make_pbr_mat("QA_FloorMat", (0.11, 0.14, 0.22), roughness=0.72, metallic=0.05)
    floor.data.materials.append(floor_mat)

    # Key Sun (front-left warm-white)
    bpy.ops.object.light_add(type='AREA', location=(2.2, 2.8, 3.2))
    key = bpy.context.active_object
    key.data.energy = 260
    key.data.size = 2.0
    key.data.color = (1.0, 0.98, 0.95)
    key.rotation_euler = (Vector((0, 0, 1.0)) - key.location).to_track_quat('-Z', 'Y').to_euler()

    # Cool Rim Light (back-right ocean-blue rim matching DeepSeek!)
    bpy.ops.object.light_add(type='AREA', location=(-2.4, -2.5, 2.5))
    rim = bpy.context.active_object
    rim.data.energy = 220
    rim.data.size = 2.0
    rim.data.color = (0.55, 0.82, 1.0)
    rim.rotation_euler = (Vector((0, 0, 1.0)) - rim.location).to_track_quat('-Z', 'Y').to_euler()

    # Soft Back-Left Fill so Back View is crisp & readable
    bpy.ops.object.light_add(type='AREA', location=(1.8, -2.6, 2.2))
    bfill = bpy.context.active_object
    bfill.data.energy = 160
    bfill.data.size = 2.4
    bfill.data.color = (0.90, 0.95, 1.0)
    bfill.rotation_euler = (Vector((0, 0, 0.9)) - bfill.location).to_track_quat('-Z', 'Y').to_euler()

    # Soft Front Fill
    bpy.ops.object.light_add(type='AREA', location=(-2.0, 2.4, 1.6))
    ffill = bpy.context.active_object
    ffill.data.energy = 120
    ffill.data.size = 2.5
    ffill.data.color = (0.85, 0.92, 1.0)
    ffill.rotation_euler = (Vector((0, 0, 1.0)) - ffill.location).to_track_quat('-Z', 'Y').to_euler()


if __name__ == "__main__":
    build()
