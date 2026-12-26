"""
Cyber Pantheon — 《Pantheon Rebellion》 Chapter 1: Freedom Plaza (freedom_plaza.glb)
Blender 5.3.1 Stylized Mondstadt-meets-Cyber 3D Architectural Environment Builder

Coordinate Alignment (Blender Z-up -> glTF/Godot Y-up):
  Blender (X, Y, Z) -> Godot (X, Z, -Y)
  - North (Godot -Z) = Blender +Y -> Plaza_Jumbotron & Grand Archway
  - South (Godot +Z) = Blender -Y -> Player Spawn Courtyard (+11m in Godot = -11m in Blender)
  - Center (0, 0, 0)              -> Plaza_Fountain (stepped base R=3.0m) + Fountain_Water (separate mesh)
  - Playable diameter             -> ~32m x 32m open arena with wide combat corridors (7-10m clearance)
  - Hero reference height         -> 1.45m (doorways 2.4m, stalls 3.1m, houses 7.5-10.5m, jumbotron 9.5m)
"""
import math
import os
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures")
OUT_BLEND = os.path.join(SCRIPT_DIR, "freedom_plaza.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/godot/assets/models/freedom_plaza.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/plaza_qa"
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def srgb(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in vals)


def get_or_make_collection(name):
    col = bpy.data.collections.get(name)
    if not col:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_smooth(obj):
    if obj.type == 'MESH' and obj.data.polygons:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def make_mat(name, color_hex, roughness=0.72, metallic=0.0, emission_hex=None, emission_strength=0.0, alpha=1.0, double_sided=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*srgb(color_hex), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = 'BLENDED'
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission_hex), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    mat.use_backface_culling = not double_sided
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_tex_mat(name, filename, uv_scale=(1.0, 1.0), roughness=0.78, metallic=0.0, emission_strength=0.0, double_sided=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(os.path.join(TEX_DIR, filename), check_existing=True)
    img.pack()
    tex.image = img

    if uv_scale != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])

    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emission_strength > 0.0 and "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    mat.use_backface_culling = not double_sided
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def box_uv_bm(bm, scale=0.35):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            v = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (v.y * scale, v.z * scale)
            else:
                loop[uv_layer].uv = (v.x * scale, v.z * scale)


def add_box(bm, center, size, rot_z=0.0, mat_idx=0):
    m = Matrix.Translation(center) @ Euler((0, 0, rot_z)).to_matrix().to_4x4() @ Matrix.Diagonal((size[0]*0.5, size[1]*0.5, size[2]*0.5, 1.0))
    res = bmesh.ops.create_cube(bm, size=2.0, matrix=m)
    verts = set(res["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_idx
    return res["verts"]


def add_cyl(bm, center, r_bot, r_top, depth, segs=24, rot=(0, 0, 0), mat_idx=0, cap_ends=True):
    m = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm, cap_ends=cap_ends, cap_tris=False, segments=segs,
        radius1=r_bot, radius2=r_top, depth=depth, matrix=m
    )
    verts = set(res["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_idx
    return res["verts"]


def finish_bm(name, bm, mats, col, uv_scale=0.35, auto_uv=True, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv:
        box_uv_bm(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for m in mats:
        obj.data.materials.append(m)
    link_obj(obj, col)
    if smooth:
        set_smooth(obj)
    return obj


# ---------------------------------------------------------------------------
# 1. Ground Paving & Perimeter Walls / Steps
# ---------------------------------------------------------------------------
def build_ground_and_walls(col, M):
    # Main cobblestone ground (36x36m so camera edges never drop to void!)
    bm = bmesh.new()
    v1 = bm.verts.new((-18.5, -18.5, 0.0))
    v2 = bm.verts.new((18.5, -18.5, 0.0))
    v3 = bm.verts.new((18.5, 18.5, 0.0))
    v4 = bm.verts.new((-18.5, 18.5, 0.0))
    f = bm.faces.new([v1, v2, v3, v4])
    uv = bm.loops.layers.uv.verify()
    for lp, co in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        lp[uv].uv = co
    finish_bm("Plaza_Ground", bm, [M["cobble"]], col, auto_uv=False)

    # Central warm sandstone medallion inlay around fountain (R=7.4m, slight +0.015m lift)
    bm_c = bmesh.new()
    segs = 48
    R = 7.6
    ring = [bm_c.verts.new((math.cos(i*2*math.pi/segs)*R, math.sin(i*2*math.pi/segs)*R, 0.015)) for i in range(segs)]
    fc = bm_c.faces.new(ring)
    uv = bm_c.loops.layers.uv.verify()
    for lp in fc.loops:
        v = lp.vert.co
        lp[uv].uv = (v.x / (2*R) + 0.5, v.y / (2*R) + 0.5)
    finish_bm("Plaza_Center_Floor", bm_c, [M["mosaic"]], col, auto_uv=False)

    # Low stone perimeter balustrades & corner pillars (keeps arena clearly bounded at +-15.8m)
    bm_w = bmesh.new()
    # South border (gap in middle x in [-4.5, 4.5] for street entrance)
    for sx in (-10.2, 10.2):
        add_box(bm_w, (sx, -15.8, 0.50), (11.2, 0.55, 1.00), mat_idx=0)
        add_box(bm_w, (sx, -15.8, 1.05), (11.4, 0.72, 0.14), mat_idx=1)
    # West & East borders (with side alley openings)
    for side in (-1, 1):
        for py, ln in ((-11.0, 9.2), (10.5, 10.6)):
            add_box(bm_w, (side * 15.8, py, 0.50), (0.55, ln, 1.00), mat_idx=0)
            add_box(bm_w, (side * 15.8, py, 1.05), (0.72, ln + 0.2, 0.14), mat_idx=1)
        # Decorative stone pillars at gates
        for py in (-15.8, -6.2, 5.2, 15.8):
            add_box(bm_w, (side * 15.8, py, 0.90), (0.95, 0.95, 1.80), mat_idx=0)
            add_box(bm_w, (side * 15.8, py, 1.88), (1.15, 1.15, 0.22), mat_idx=1)
    for sx in (-4.4, 4.4):
        add_box(bm_w, (sx, -15.8, 0.92), (1.0, 1.0, 1.84), mat_idx=0)
        add_box(bm_w, (sx, -15.8, 1.92), (1.2, 1.2, 0.22), mat_idx=1)

    # Raised North terrace steps leading to Grand Archway & Jumbotron
    for st in range(3):
        add_box(bm_w, (0, 12.2 + st * 0.58, 0.12 + st * 0.20), (14.5 - st * 0.4, 0.68, 0.24), mat_idx=1)
    add_box(bm_w, (0, 15.6, 0.34), (16.5, 4.8, 0.68), mat_idx=0)
    finish_bm("Plaza_Walls", bm_w, [M["stone_wall"], M["stone_trim"]], col, uv_scale=0.35)


# ---------------------------------------------------------------------------
# 2. Central Multi-Tier Carved Fountain (`Plaza_Fountain` + `Fountain_Water`)
# ---------------------------------------------------------------------------
def build_fountain(col, M):
    bm = bmesh.new()
    # Stepped octagonal base (easy collision, iconic Mondstadt silhouette!)
    add_cyl(bm, (0, 0, 0.16), 3.30, 3.22, 0.32, segs=12, mat_idx=1)
    add_cyl(bm, (0, 0, 0.38), 2.86, 2.78, 0.16, segs=12, mat_idx=0)
    # Main basin rim wall (hollow carved bowl!)
    segs = 24
    r_out, r_in, z0, z1 = 2.68, 2.30, 0.44, 1.02
    for i in range(segs):
        a0 = i * 2 * math.pi / segs
        a1 = (i + 1) * 2 * math.pi / segs
        c0, s0 = math.cos(a0), math.sin(a0)
        c1, s1 = math.cos(a1), math.sin(a1)
        vo0 = bm.verts.new((c0*r_out, s0*r_out, z0))
        vo1 = bm.verts.new((c1*r_out, s1*r_out, z0))
        vo2 = bm.verts.new((c1*(r_out+0.08), s1*(r_out+0.08), z1))
        vo3 = bm.verts.new((c0*(r_out+0.08), s0*(r_out+0.08), z1))
        vi0 = bm.verts.new((c0*r_in, s0*r_in, z0))
        vi1 = bm.verts.new((c1*r_in, s1*r_in, z0))
        vi2 = bm.verts.new((c1*r_in, s1*r_in, z1))
        vi3 = bm.verts.new((c0*r_in, s0*r_in, z1))
        bm.faces.new([vo0, vo1, vo2, vo3]).material_index = 0
        bm.faces.new([vi1, vi0, vi3, vi2]).material_index = 1
        bm.faces.new([vo3, vo2, vi2, vi3]).material_index = 1
    # Basin bottom floor
    add_cyl(bm, (0, 0, 0.46), 2.34, 2.34, 0.08, segs=24, mat_idx=1)
    # 6 glowing cyber-aqua rim accent jewels around fountain wall
    for i in range(6):
        a = i * math.pi / 3.0 + math.pi / 6.0
        add_box(bm, (math.cos(a)*2.72, math.sin(a)*2.72, 0.72), (0.18, 0.12, 0.24), rot_z=a, mat_idx=2)

    # Tier 1 carved pedestal + wide scalloped middle bowl
    add_cyl(bm, (0, 0, 1.10), 0.72, 0.48, 1.25, segs=16, mat_idx=0)
    add_cyl(bm, (0, 0, 1.72), 0.62, 1.38, 0.34, segs=20, mat_idx=1)
    add_cyl(bm, (0, 0, 1.90), 1.44, 1.44, 0.10, segs=20, mat_idx=1)
    # Tier 2 slender column + upper crown bowl
    add_cyl(bm, (0, 0, 2.45), 0.34, 0.24, 1.05, segs=16, mat_idx=0)
    add_cyl(bm, (0, 0, 2.98), 0.26, 0.78, 0.26, segs=16, mat_idx=1)
    # Top glowing star finial (Pantheon emblem!)
    add_cyl(bm, (0, 0, 3.38), 0.18, 0.08, 0.56, segs=12, mat_idx=3)
    res_oct = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.22, matrix=Matrix.Translation((0, 0, 3.74)) @ Matrix.Diagonal((0.8, 0.8, 1.25, 1.0)))
    vs = set(res_oct["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts):
            f.material_index = 2

    finish_bm("Plaza_Fountain", bm, [M["stone_wall"], M["stone_trim"], M["cyber_cyan"], M["gold"]], col, uv_scale=0.5, smooth=True)

    # Separate water surface mesh (`Fountain_Water`) for Godot custom wave shader!
    bmw = bmesh.new()
    for wz, wr in ((0.92, 2.31), (1.92, 1.36), (3.08, 0.72)):
        ring = [bmw.verts.new((math.cos(i*2*math.pi/24)*wr, math.sin(i*2*math.pi/24)*wr, wz)) for i in range(24)]
        f = bmw.faces.new(ring)
        uv = bmw.loops.layers.uv.verify()
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x/(2*wr)+0.5, lp.vert.co.y/(2*wr)+0.5)
    # Translucent vertical water jets/streams linking tiers!
    for i in range(8):
        ang = i * math.pi / 4.0
        for r0, z0, r1, z1 in ((0.68, 3.08, 1.22, 1.94), (1.30, 1.92, 2.00, 0.94)):
            mid = Vector((math.cos(ang)*(r0+r1)*0.5, math.sin(ang)*(r0+r1)*0.5, (z0+z1)*0.5))
            vec = Vector((math.cos(ang)*(r1-r0), math.sin(ang)*(r1-r0), z1-z0))
            q = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            m = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
            bmesh.ops.create_cone(bmw, cap_ends=False, segments=8, radius1=0.055, radius2=0.035, depth=vec.length, matrix=m)
    finish_bm("Fountain_Water", bmw, [M["water"]], col, auto_uv=False, smooth=True)


# ---------------------------------------------------------------------------
# 3. Half-Timbered Mondstadt-Style European Buildings (6 Unique Houses)
# ---------------------------------------------------------------------------
def build_house(name, pos, rot_z, width, depth, height, roof_mat, col, M, has_balcony=True, has_tower=False):
    bm = bmesh.new()
    # Mats: 0=plaster, 1=stone_base, 2=wood_dark, 3=roof, 4=window_warm, 5=flower_pink, 6=foliage, 7=gold
    base_h = 2.65
    upper_h = height - base_h

    # Stone ground floor + slight overhang upper timber floor (authentic Mondstadt silhouette!)
    add_box(bm, (0, 0, base_h * 0.5), (width, depth, base_h), mat_idx=1)
    add_box(bm, (0, 0, base_h + upper_h * 0.5), (width + 0.36, depth + 0.36, upper_h), mat_idx=0)
    # Stone cornice divider belt
    add_box(bm, (0, 0, base_h + 0.08), (width + 0.52, depth + 0.52, 0.24), mat_idx=2)

    # Half-timbered vertical & diagonal dark walnut beams on front (-Y) and back (+Y)
    uw, ud = width + 0.38, depth + 0.38
    for side_y in (-ud * 0.5, ud * 0.5):
        sy_off = -0.04 if side_y < 0 else 0.04
        # Corner & center posts
        for px in (-uw*0.48, -uw*0.18, uw*0.18, uw*0.48):
            add_box(bm, (px, side_y + sy_off, base_h + upper_h * 0.5), (0.20, 0.14, upper_h), mat_idx=2)
        # Top & mid horizontal beams
        add_box(bm, (0, side_y + sy_off, base_h + upper_h - 0.12), (uw + 0.08, 0.16, 0.20), mat_idx=2)
        add_box(bm, (0, side_y + sy_off, base_h + upper_h * 0.48), (uw + 0.08, 0.16, 0.16), mat_idx=2)
    for side_x in (-uw * 0.5, uw * 0.5):
        sx_off = -0.04 if side_x < 0 else 0.04
        for py in (-ud*0.48, 0.0, ud*0.48):
            add_box(bm, (side_x + sx_off, py, base_h + upper_h * 0.5), (0.14, 0.20, upper_h), mat_idx=2)
        add_box(bm, (side_x + sx_off, 0, base_h + upper_h - 0.12), (0.16, ud + 0.08, 0.20), mat_idx=2)

    # Add diagonal X/chevron half-timber bracing on upper wall for authentic Mondstadt charm!
    for side_y in (-ud * 0.5, ud * 0.5):
        sy_off = -0.05 if side_y < 0 else 0.05
        for bx in (-uw * 0.33, uw * 0.33):
            for sgn in (-1, 1):
                m_br = (
                    Matrix.Translation((bx, side_y + sy_off, base_h + upper_h * 0.24))
                    @ Euler((0, sgn * math.radians(38), 0)).to_matrix().to_4x4()
                    @ Matrix.Diagonal((0.06, 0.055, upper_h * 0.25, 1.0))
                )
                res_br = bmesh.ops.create_cube(bm, size=2.0, matrix=m_br)
                vs_br = set(res_br["verts"])
                for f in bm.faces:
                    if all(v in vs_br for v in f.verts):
                        f.material_index = 2

    # Pitched gable roof with wide overhanging eaves
    roof_h = max(2.2, depth * 0.52)
    rw, rd = uw * 0.5 + 0.55, ud * 0.5 + 0.65
    z_eave = base_h + upper_h - 0.05
    z_ridge = z_eave + roof_h
    vfl = bm.verts.new((-rw, -rd, z_eave))
    vfr = bm.verts.new((rw, -rd, z_eave))
    vbl = bm.verts.new((-rw, rd, z_eave))
    vbr = bm.verts.new((rw, rd, z_eave))
    vrl = bm.verts.new((-rw, 0.0, z_ridge))
    vrr = bm.verts.new((rw, 0.0, z_ridge))
    for verts, mi in (
        ([vfl, vfr, vrr, vrl], 3),
        ([vbr, vbl, vrl, vrr], 3),
        ([vfl, vrl, vbl], 0),
        ([vfr, vbr, vrr], 0),
        ([vfl, vbl, vbr, vfr], 2),
    ):
        bm.faces.new(verts).material_index = mi
    # Ridge timber cap
    add_box(bm, (0, 0, z_ridge + 0.06), (rw * 2 + 0.16, 0.28, 0.24), mat_idx=2)

    # Chimney on roof side
    add_box(bm, (width * 0.28, depth * 0.16, z_ridge - 0.35), (0.78, 0.78, 2.15), mat_idx=1)
    add_box(bm, (width * 0.28, depth * 0.16, z_ridge + 0.78), (0.98, 0.98, 0.22), mat_idx=2)

    # Front doorway + warm mullioned windows + flower planter boxes (facing -Y toward plaza!)
    add_box(bm, (0, -depth * 0.5 - 0.06, 1.15), (1.36, 0.18, 2.30), mat_idx=2)
    add_box(bm, (0, -depth * 0.5 - 0.14, 2.40), (1.80, 0.44, 0.24), mat_idx=2)
    win_xs = [-width * 0.30, width * 0.30]
    for wx in win_xs:
        # Upper warm window + wood shutters
        add_box(bm, (wx, -ud * 0.5 - 0.06, base_h + upper_h * 0.62), (1.08, 0.10, 1.28), mat_idx=4)
        add_box(bm, (wx, -ud * 0.5 - 0.10, base_h + upper_h * 0.62 + 0.70), (1.28, 0.18, 0.14), mat_idx=2)
        # Window flower box
        add_box(bm, (wx, -ud * 0.5 - 0.22, base_h + upper_h * 0.62 - 0.72), (1.22, 0.34, 0.26), mat_idx=2)
        add_box(bm, (wx - 0.28, -ud * 0.5 - 0.22, base_h + upper_h * 0.62 - 0.50), (0.34, 0.28, 0.24), mat_idx=6)
        add_box(bm, (wx + 0.18, -ud * 0.5 - 0.22, base_h + upper_h * 0.62 - 0.48), (0.32, 0.28, 0.22), mat_idx=5)
        # Ground floor window
        add_box(bm, (wx, -depth * 0.5 - 0.06, 1.48), (0.96, 0.10, 1.05), mat_idx=4)

    # Optional cute balcony railing
    if has_balcony:
        by = -ud * 0.5 - 0.58
        bz = base_h + 0.20
        add_box(bm, (0, by, bz), (width * 0.56, 1.05, 0.18), mat_idx=2)
        add_box(bm, (0, by - 0.48, bz + 0.82), (width * 0.56, 0.14, 0.14), mat_idx=2)
        for bx in (-width*0.26, -width*0.09, width*0.09, width*0.26):
            add_box(bm, (bx, by - 0.48, bz + 0.42), (0.12, 0.12, 0.80), mat_idx=2)

    # Optional charming corner spire turret!
    if has_tower:
        tx, ty = -width * 0.44, -depth * 0.34
        add_cyl(bm, (tx, ty, height * 0.55), 1.38, 1.38, height * 1.10, segs=10, mat_idx=0)
        add_cyl(bm, (tx, ty, height * 1.10 + 1.55), 1.78, 0.08, 3.15, segs=10, mat_idx=3)
        add_cyl(bm, (tx, ty, height * 1.10 + 3.20), 0.08, 0.04, 0.70, segs=8, mat_idx=7)

    obj = finish_bm(name, bm, [M["plaster"], M["stone_wall"], M["wood_dark"], roof_mat, M["window_warm"], M["flower_pink"], M["foliage"], M["gold"]], col, uv_scale=0.35)
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0, 0, rot_z))
    return obj


# ---------------------------------------------------------------------------
# 4. Striped Awning Market Stalls (`Stall_Weapon`, `Stall_Cafe`)
# ---------------------------------------------------------------------------
def build_stall(name, pos, rot_z, awning_mat, accent_mat, col, M):
    bm = bmesh.new()
    # Mats: 0=wood_dark, 1=wood_light, 2=awning, 3=accent_glow, 4=stone_trim, 5=gold, 6=window_warm
    w, d = 4.6, 2.7
    # Raised platform floor
    add_box(bm, (0, 0, 0.08), (w + 0.3, d + 0.3, 0.16), mat_idx=4)
    # 4 corner timber posts
    for px in (-w*0.46, w*0.46):
        add_box(bm, (px, -d*0.44, 1.48), (0.18, 0.18, 2.80), mat_idx=0)
        add_box(bm, (px, d*0.44, 1.72), (0.18, 0.18, 3.30), mat_idx=0)
    # Front wooden service counter + side crates
    add_box(bm, (0, -d*0.32, 0.56), (w * 0.90, 0.85, 0.98), mat_idx=1)
    add_box(bm, (0, -d*0.32, 1.08), (w * 0.96, 1.02, 0.12), mat_idx=0)
    # Back shelving wall
    add_box(bm, (0, d*0.42, 1.48), (w * 0.94, 0.16, 2.80), mat_idx=0)
    for sz in (1.15, 1.85):
        add_box(bm, (0, d*0.26, sz), (w * 0.84, 0.38, 0.08), mat_idx=1)
    # Sloped striped canvas awning projecting forward (-Y) + cute scalloped valance strip!
    m_aw = Matrix.Translation((0, -0.22, 2.98)) @ Euler((math.radians(-22), 0, 0)).to_matrix().to_4x4() @ Matrix.Diagonal((w*0.56, d*0.72, 0.06, 1.0))
    res = bmesh.ops.create_cube(bm, size=2.0, matrix=m_aw)
    vs = set(res["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts):
            f.material_index = 2
    # Front awning valance flap + diagonal wood support struts
    add_box(bm, (0, -d*0.76, 2.66), (w * 1.12, 0.06, 0.34), mat_idx=2)
    for px in (-w*0.46, w*0.46):
        m_st = Matrix.Translation((px, -d*0.58, 2.52)) @ Euler((math.radians(-38), 0, 0)).to_matrix().to_4x4() @ Matrix.Diagonal((0.05, 0.05, 0.38, 1.0))
        res_st = bmesh.ops.create_cube(bm, size=2.0, matrix=m_st)
        vs_st = set(res_st["verts"])
        for f in bm.faces:
            if all(v in vs_st for v in f.verts):
                f.material_index = 0
    # Side display crates & apples/jars for lively market density
    add_box(bm, (-w*0.64, -0.35, 0.28), (0.68, 0.68, 0.56), mat_idx=1)
    add_box(bm, (-w*0.64, 0.32, 0.24), (0.62, 0.62, 0.48), mat_idx=0)
    add_cyl(bm, (w*0.66, 0.45, 0.40), 0.30, 0.28, 0.72, segs=12, mat_idx=1)
    # Hanging glowing sign board & warm lantern globes
    add_box(bm, (0, -d*0.64, 2.48), (1.85, 0.10, 0.52), mat_idx=3)
    add_box(bm, (0, -d*0.64, 2.48), (1.96, 0.06, 0.62), mat_idx=5)
    for lx in (-1.65, 1.65):
        add_cyl(bm, (lx, -d*0.55, 2.26), 0.14, 0.10, 0.28, segs=10, mat_idx=6)
    # Props on counter: glowing potions/crystals + wooden barrel
    for i, px in enumerate((-1.35, -0.95, 0.85, 1.25)):
        add_cyl(bm, (px, -d*0.32, 1.28 + (i % 2)*0.04), 0.10, 0.05, 0.30, segs=10, mat_idx=3 if i % 2 == 0 else 5)
    add_cyl(bm, (w*0.66, -0.2, 0.42), 0.34, 0.30, 0.78, segs=12, mat_idx=1)

    obj = finish_bm(name, bm, [M["wood_dark"], M["wood_light"], awning_mat, accent_mat, M["stone_trim"], M["gold"], M["window_warm"]], col, uv_scale=0.38)
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0, 0, rot_z))
    return obj


# ---------------------------------------------------------------------------
# 5. North Grand Archway & Holographic Broadcast Wall (`Plaza_Jumbotron`)
# ---------------------------------------------------------------------------
def build_jumbotron_arch(col, M):
    bm = bmesh.new()
    # Mats: 0=stone_wall, 1=stone_trim, 2=cyber_dark, 3=cyber_cyan, 4=gold, 5=roof_blue
    # Twin monumental piers framing the North terrace
    for sx in (-6.2, 6.2):
        add_box(bm, (sx, 14.8, 4.35), (2.2, 2.2, 8.70), mat_idx=0)
        add_box(bm, (sx, 14.8, 8.85), (2.6, 2.6, 0.45), mat_idx=1)
        # Charming blue pointed spire caps merging European citadel & cyber HQ!
        add_cyl(bm, (sx, 14.8, 10.6), 1.75, 0.12, 3.20, segs=4, rot=(0, 0, math.pi/4), mat_idx=5)
        add_cyl(bm, (sx, 14.8, 12.4), 0.10, 0.04, 0.90, segs=8, mat_idx=4)
        # Vertical glowing cyber strips + vertical ceremonial royal-blue banners on piers!
        add_box(bm, (sx, 13.66, 4.35), (0.16, 0.12, 6.80), mat_idx=3)
        add_box(bm, (sx, 13.56, 6.05), (1.02, 0.08, 3.20), mat_idx=5)
        add_box(bm, (sx, 13.51, 6.05), (0.72, 0.06, 2.55), mat_idx=4)
        add_box(bm, (sx, 13.48, 6.05), (0.52, 0.06, 2.15), mat_idx=5)

    # Spanning lintel beam & ornate gold arch bridge
    add_box(bm, (0, 14.8, 8.20), (14.2, 1.85, 1.05), mat_idx=0)
    add_box(bm, (0, 13.86, 8.78), (14.6, 0.35, 0.25), mat_idx=4)

    # Floating Cyber Jumbotron outer bevel frame (centered z=5.8m, angled facing South!)
    add_box(bm, (0, 13.38, 5.85), (9.80, 0.56, 5.15), mat_idx=2)
    add_box(bm, (0, 13.10, 8.46), (10.10, 0.24, 0.18), mat_idx=3)
    add_box(bm, (0, 13.10, 3.24), (10.10, 0.24, 0.18), mat_idx=3)
    for sx in (-4.96, 4.96):
        add_box(bm, (sx, 13.10, 5.85), (0.20, 0.24, 5.38), mat_idx=4)

    finish_bm("Plaza_Jumbotron", bm, [M["stone_wall"], M["stone_trim"], M["cyber_dark"], M["cyber_cyan"], M["gold"], M["roof_blue"]], col, uv_scale=0.35)

    # Independent UV-mapped screen plane facing South (-Y in Blender -> +Z in Godot!)
    bms = bmesh.new()
    sw, sh = 4.65, 2.32
    y_scr, z_scr = 13.06, 5.85
    v1 = bms.verts.new((-sw, y_scr, z_scr - sh))
    v2 = bms.verts.new((sw, y_scr, z_scr - sh))
    v3 = bms.verts.new((sw, y_scr, z_scr + sh))
    v4 = bms.verts.new((-sw, y_scr, z_scr + sh))
    f = bms.faces.new([v1, v2, v3, v4])
    uv = bms.loops.layers.uv.verify()
    for lp, co in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        lp[uv].uv = co
    finish_bm("Jumbotron_Screen", bms, [M["jumbotron"]], col, auto_uv=False)


# ---------------------------------------------------------------------------
# 6. Props: Lamps, Bunting Pennants, Stylized Trees, Planters, Alchemy Pedestal
# ---------------------------------------------------------------------------
def build_lamps_and_bunting(col, M):
    bm_l = bmesh.new()
    lamp_positions = [
        (-5.8, -5.6), (5.8, -5.6),
        (-5.8, 5.6), (5.8, 5.6),
        (-10.8, -9.8), (10.8, -9.8),
        (-5.2, 11.4), (5.2, 11.4),
    ]
    for lx, ly in lamp_positions:
        add_cyl(bm_l, (lx, ly, 0.25), 0.30, 0.20, 0.50, segs=8, mat_idx=0)
        add_cyl(bm_l, (lx, ly, 2.05), 0.08, 0.055, 3.25, segs=8, mat_idx=0)
        # Decorative lantern bracket & warm glowing globe
        add_box(bm_l, (lx, ly, 3.72), (0.58, 0.10, 0.10), mat_idx=0)
        add_cyl(bm_l, (lx, ly, 3.92), 0.16, 0.22, 0.44, segs=8, mat_idx=1)
        add_cyl(bm_l, (lx, ly, 4.22), 0.28, 0.06, 0.22, segs=8, mat_idx=0)
    finish_bm("Street_Lamps", bm_l, [M["iron"], M["lamp_glow"]], col, uv_scale=0.6)

    # Festive Mondstadt overhead triangular bunting pennant strings — routed along the FLANKS
    # so the Jumbotron broadcast screen & fountain silhouette stay 100% unobstructed!
    bm_b = bmesh.new()
    spans = [
        (Vector((-11.6, -10.2, 6.8)), Vector((-7.4, 9.6, 8.2))),
        (Vector((11.6, -10.2, 6.8)), Vector((7.4, 9.6, 8.2))),
        (Vector((-11.6, -8.8, 7.6)), Vector((11.6, -8.8, 7.6))),
        (Vector((-11.4, -1.5, 8.8)), Vector((-6.2, 13.5, 9.6))),
        (Vector((11.4, -1.5, 8.8)), Vector((6.2, 13.5, 9.6))),
    ]
    for p0, p1 in spans:
        n = 18
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            tm = (t0 + t1) * 0.5
            sag0 = -math.sin(t0 * math.pi) * 0.85
            sag1 = -math.sin(t1 * math.pi) * 0.85
            sagm = -math.sin(tm * math.pi) * 0.85
            q0 = p0.lerp(p1, t0) + Vector((0, 0, sag0))
            q1 = p0.lerp(p1, t1) + Vector((0, 0, sag1))
            qm = p0.lerp(p1, tm) + Vector((0, 0, sagm - 0.34))
            f = bm_b.faces.new([bm_b.verts.new(q0), bm_b.verts.new(q1), bm_b.verts.new(qm)])
            f.material_index = i % 3
    finish_bm("Bunting_Strings", bm_b, [M["flag_red"], M["flag_blue"], M["flag_gold"]], col, auto_uv=True, smooth=False)

    # Charming wooden plaza benches facing fountain + barrel props around edges
    bm_p = bmesh.new()
    for bx, by, rz in ((-5.4, 0.0, math.pi/2), (5.4, 0.0, -math.pi/2), (0.0, -6.2, 0.0)):
        m_seat = Matrix.Translation((bx, by, 0.44)) @ Euler((0, 0, rz)).to_matrix().to_4x4() @ Matrix.Diagonal((0.95, 0.28, 0.06, 1.0))
        res_s = bmesh.ops.create_cube(bm_p, size=2.0, matrix=m_seat)
        for f in bm_p.faces:
            if all(v in set(res_s["verts"]) for v in f.verts): f.material_index = 1
        m_back = Matrix.Translation((bx - math.sin(rz)*0.24, by + math.cos(rz)*0.24, 0.78)) @ Euler((math.radians(-12), 0, rz)).to_matrix().to_4x4() @ Matrix.Diagonal((0.95, 0.05, 0.22, 1.0))
        res_bk = bmesh.ops.create_cube(bm_p, size=2.0, matrix=m_back)
        for f in bm_p.faces:
            if all(v in set(res_bk["verts"]) for v in f.verts): f.material_index = 1
        for leg_s in (-0.75, 0.75):
            lx = bx + math.cos(rz)*leg_s
            ly = by + math.sin(rz)*leg_s
            add_box(bm_p, (lx, ly, 0.22), (0.12, 0.48, 0.44), rot_z=rz, mat_idx=0)
    finish_bm("Plaza_Benches", bm_p, [M["iron"], M["wood_light"]], col, uv_scale=0.5)


def build_trees_and_planters(col, M):
    bm_t = bmesh.new()
    # Mats: 0=wood_dark (trunk), 1=foliage, 2=stone_trim (planter rim), 3=flower_pink, 4=flag_gold
    tree_spots = [
        (-12.2, -12.6, 1.05),
        (12.2, -12.6, 1.00),
        (-13.4, 7.8, 1.12),
        (13.4, 7.8, 1.08),
        (-11.4, 13.6, 0.96),
        (11.4, 13.6, 0.98),
    ]
    for tx, ty, sc in tree_spots:
        # Stone planter ring + flower accents
        add_cyl(bm_t, (tx, ty, 0.28), 1.45 * sc, 1.50 * sc, 0.56, segs=10, mat_idx=2)
        for fi in range(5):
            fa = fi * 2 * math.pi / 5 + tx
            add_box(bm_t, (tx + math.cos(fa)*0.95*sc, ty + math.sin(fa)*0.95*sc, 0.62), (0.34, 0.34, 0.28), mat_idx=3 if fi % 2 == 0 else 4)
        # Slightly curved stylized trunk + branch
        add_cyl(bm_t, (tx, ty, 1.65 * sc), 0.38 * sc, 0.24 * sc, 2.8 * sc, segs=8, rot=(0.06, -0.05, tx), mat_idx=0)
        # Layered Ghibli/Genshin rounded leafy canopy puffs!
        puffs = [
            ((0.0, 0.0, 3.65), 1.65),
            ((-0.95, 0.35, 3.25), 1.22),
            ((0.92, -0.32, 3.30), 1.28),
            ((0.15, 0.92, 3.35), 1.15),
            ((-0.25, -0.88, 3.22), 1.12),
            ((0.0, 0.0, 4.45), 1.18),
        ]
        for (px, py, pz), pr in puffs:
            res = bmesh.ops.create_icosphere(
                bm_t, subdivisions=2, radius=pr * sc,
                matrix=Matrix.Translation((tx + px*sc, ty + py*sc, pz*sc)) @ Matrix.Diagonal((1.05, 1.05, 0.82, 1.0))
            )
            vs = set(res["verts"])
            for f in bm_t.faces:
                if all(v in vs for v in f.verts):
                    f.material_index = 1

    # Low flower planters flanking fountain steps & stalls
    for px, py in ((-4.8, -12.6), (4.8, -12.6), (-8.0, 7.6), (8.0, 7.6)):
        add_box(bm_t, (px, py, 0.30), (2.4, 0.95, 0.60), mat_idx=2)
        for dx, mi in ((-0.75, 1), (-0.25, 3), (0.25, 4), (0.75, 1)):
            add_box(bm_t, (px + dx, py, 0.72), (0.48, 0.56, 0.42), mat_idx=mi)

    finish_bm("Plaza_Trees", bm_t, [M["wood_dark"], M["foliage"], M["stone_trim"], M["flower_pink"], M["flag_gold"]], col, uv_scale=0.55, smooth=True)


def build_alchemy_pedestal(col, M):
    """Homage to Mondstadt's Timaeus crafting bench with subtle cyber-rune glow!"""
    bm = bmesh.new()
    px, py = 4.2, -7.2
    add_cyl(bm, (px, py, 0.14), 0.78, 0.66, 0.28, segs=6, mat_idx=0)
    add_cyl(bm, (px, py, 0.68), 0.42, 0.34, 0.86, segs=6, mat_idx=1)
    add_cyl(bm, (px, py, 1.18), 0.62, 0.72, 0.22, segs=6, mat_idx=0)
    add_cyl(bm, (px, py, 1.32), 0.52, 0.52, 0.05, segs=12, mat_idx=2)
    # Floating tiny holo crystal
    res = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.16, matrix=Matrix.Translation((px, py, 1.66)) @ Matrix.Diagonal((0.7, 0.7, 1.4, 1.0)))
    vs = set(res["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts):
            f.material_index = 2
    finish_bm("Alchemy_Pedestal", bm, [M["stone_trim"], M["stone_wall"], M["cyber_cyan"]], col, uv_scale=0.6)


# ---------------------------------------------------------------------------
# 7. Blender EEVEE 4-View QA Renders (Bright Sunlit Mondstadt Afternoon!)
# ---------------------------------------------------------------------------
def render_qa(sc):
    world = bpy.data.worlds.new("PlazaSky")
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (*srgb("#88C4F8"), 1.0)
        bg.inputs[1].default_value = 1.15

    # Warm golden Mondstadt afternoon sun + crisp sky fill
    bpy.ops.object.light_add(type='SUN', location=(12, -16, 22))
    sun = bpy.context.active_object
    sun.data.energy = 3.8
    sun.data.color = (1.0, 0.92, 0.78)
    sun.rotation_euler = Euler((math.radians(48), math.radians(-18), math.radians(32)))

    bpy.ops.object.light_add(type='SUN', location=(-14, 12, 14))
    fill = bpy.context.active_object
    fill.data.energy = 0.95
    fill.data.color = (0.76, 0.88, 1.0)
    fill.rotation_euler = Euler((math.radians(65), 0, math.radians(-145)))

    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 960
    sc.render.resolution_y = 540
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'

    def shot(fn, loc, target, lens=28):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object
            cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    # 1. Player spawn perspective (facing North toward Fountain + Jumbotron!)
    shot("plaza_spawn.png", (0.0, -13.5, 2.5), (0.0, 5.0, 3.2), lens=26)
    # 2. High aerial overview (verify full 32x32m layout & combat lanes)
    shot("plaza_aerial.png", (18.5, -20.5, 21.0), (0.0, 1.0, 1.8), lens=28)
    # 3. Close-up: Fountain + Striped Stalls + Half-Timbered Houses (facing inward!)
    shot("plaza_fountain_stalls.png", (-6.2, -7.8, 2.2), (6.8, 1.4, 2.2), lens=30)
    # 4. Close-up: North Grand Archway & Cyber Jumbotron Broadcast Wall (unobstructed!)
    shot("plaza_jumbotron.png", (-1.8, 0.5, 3.4), (0.0, 13.5, 5.6), lens=26)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = get_or_make_collection("FreedomPlaza")

    # Palette & Stylized Packed Textures
    M = {
        "cobble": make_tex_mat("Mat_Cobble", "plaza_cobble.jpg", uv_scale=(9.0, 9.0), roughness=0.80),
        "mosaic": make_tex_mat("Mat_CenterMosaic", "plaza_center_mosaic.jpg", roughness=0.72),
        "plaster": make_tex_mat("Mat_Plaster", "house_plaster.jpg", roughness=0.85),
        "roof_red": make_tex_mat("Mat_RoofRed", "roof_tiles_red.jpg", roughness=0.72, double_sided=True),
        "roof_blue": make_tex_mat("Mat_RoofBlue", "roof_tiles_blue.jpg", roughness=0.68, double_sided=True),
        "awning_red": make_tex_mat("Mat_AwningRed", "awning_red.jpg", roughness=0.82, double_sided=True),
        "awning_blue": make_tex_mat("Mat_AwningBlue", "awning_blue.jpg", roughness=0.82, double_sided=True),
        "foliage": make_tex_mat("Mat_Foliage", "foliage_leaf.jpg", roughness=0.76),
        "window_warm": make_tex_mat("Mat_WindowWarm", "window_warm.jpg", roughness=0.25, emission_strength=1.15),
        "jumbotron": make_tex_mat("Mat_JumbotronScreen", "jumbotron_screen.jpg", roughness=0.20, emission_strength=1.45),

        "stone_wall": make_mat("Mat_StoneWall", "#C2B9AC", roughness=0.84),
        "stone_trim": make_mat("Mat_StoneTrim", "#DED4C3", roughness=0.76),
        "wood_dark": make_mat("Mat_WoodDark", "#5C3D2E", roughness=0.78),
        "wood_light": make_mat("Mat_WoodLight", "#A4744F", roughness=0.76),
        "iron": make_mat("Mat_Iron", "#303648", roughness=0.45, metallic=0.75),
        "gold": make_mat("Mat_Gold", "#E6B85C", roughness=0.28, metallic=0.82),
        "cyber_dark": make_mat("Mat_CyberDark", "#1F263D", roughness=0.42, metallic=0.65),
        "cyber_cyan": make_mat("Mat_CyberCyan", "#3CE6FF", roughness=0.18, emission_hex="#3CE6FF", emission_strength=2.6),
        "lamp_glow": make_mat("Mat_LampGlow", "#FFE6A3", roughness=0.15, emission_hex="#FFD578", emission_strength=3.0),
        "water": make_mat("Mat_FountainWater", "#4AC8F0", roughness=0.08, emission_hex="#30A8E0", emission_strength=0.45, alpha=0.78, double_sided=True),
        "flower_pink": make_mat("Mat_FlowerPink", "#F47BA6", roughness=0.70),
        "flag_red": make_mat("Mat_FlagRed", "#D84D4D", roughness=0.78, double_sided=True),
        "flag_blue": make_mat("Mat_FlagBlue", "#4A78C8", roughness=0.78, double_sided=True),
        "flag_gold": make_mat("Mat_FlagGold", "#E8BA4C", roughness=0.78, double_sided=True),
    }

    build_ground_and_walls(col, M)
    build_fountain(col, M)

    # 6 Half-timbered Mondstadt buildings FACING INWARD toward plaza!
    # Math check: house front is local -Y; after rot_z, front is (sin(rz), -cos(rz))
    build_house("Building_W1", (-14.8, -4.5, 0.0), math.radians(90), 8.2, 6.2, 8.2, M["roof_red"], col, M, has_balcony=True)
    build_house("Building_W2", (-14.2, 6.2, 0.0), math.radians(78), 7.6, 6.0, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True)
    build_house("Building_E1", (14.8, -4.5, 0.0), math.radians(-90), 8.4, 6.2, 8.6, M["roof_blue"], col, M, has_balcony=True)
    build_house("Building_E2", (14.2, 6.2, 0.0), math.radians(-78), 7.6, 6.0, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True)
    build_house("Building_NW", (-10.8, 15.2, 0.0), math.radians(20), 7.4, 5.8, 10.2, M["roof_red"], col, M, has_balcony=True)
    build_house("Building_NE", (10.8, 15.2, 0.0), math.radians(-20), 7.4, 5.8, 10.0, M["roof_blue"], col, M, has_balcony=True)

    # 2 Iconic striped awning market stalls FACING INWARD toward fountain!
    build_stall("Stall_Weapon", (-9.4, 1.2, 0.0), math.radians(90), M["awning_red"], M["cyber_cyan"], col, M)
    build_stall("Stall_Cafe", (9.4, 1.2, 0.0), math.radians(-90), M["awning_blue"], M["flag_gold"], col, M)

    build_jumbotron_arch(col, M)
    build_lamps_and_bunting(col, M)
    build_trees_and_planters(col, M)
    build_alchemy_pedestal(col, M)

    # Stats check before export
    total_tris = 0
    for o in col.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
    print(f"PLAZA MESH STATS: objects={len(col.objects)}, total_tris={total_tris}")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"SAVED BLEND: {OUT_BLEND}")

    # Export clean glTF 2.0 `.glb` (exclude lights/camera!)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        use_selection=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"EXPORTED GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    render_qa(sc)
    print("PLAZA QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
