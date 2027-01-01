"""
Cyber Pantheon — 《Pantheon Rebellion》 Chapter 1: Freedom Plaza AAA Remaster (`freedom_plaza.glb`)
Blender 5.3.1 — True PBR (Diffuse + Normal + Roughness packed in GLB), Beveled Non-Boxy Architecture,
Lathe-Carved Curved Fountain, Dormer Windows, Arched Shutters, S-Curve Iron Lamps, and Extended 80m Boulevard!

Coordinate Alignment (Blender Z-up -> glTF/Three.js Y-up: (X, Y, Z) -> (X, Z, -Y)):
  - South Entrance Street (Three.js z = +14 .. +26 -> Blender y = -14 .. -26)
  - Zone 1 Main Fountain Plaza (Three.js z = -15 .. +14 -> Blender y = +15 .. -14, width +-16m)
  - North Grand Archway + Cyber Jumbotron (Three.js z = -15.2 -> Blender y = +15.2, open pass-through underneath!)
  - Zone 2 Extended Tree-Lined Stone Boulevard (Three.js z = -15 .. -54 -> Blender y = +15 .. +54, width +-11.5m)
"""
import math
import os
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures_pbr")
OUT_BLEND = os.path.join(SCRIPT_DIR, "freedom_plaza_aaa.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/freedom_plaza.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/plaza_aaa_qa"
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def srgb(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in vals)


def get_col(name):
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


def ensure_gltf_output_group():
    """Creates the standard 'glTF Material Output' node group recognized by Blender 5.3 glTF 2.0 exporter."""
    name = "glTF Material Output"
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def make_pbr_mat(name, albedo_file=None, color_hex="#FFFFFF", nrm_file=None, rough_file=None,
                 orm_file=None, nrm_strength=1.0, roughness=0.72, metallic=0.0, uv_scale=(1.0, 1.0),
                 emission_hex=None, emission_file=None, emission_strength=0.0,
                 alpha=1.0, double_sided=False):
    """True glTF 2.0 PBR material packing Albedo + OpenGL Normal + Single ORM (R=AO, G=Rough, B=Metal)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*srgb(color_hex), 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = 'BLENDED'

    vec_out = None
    if uv_scale != (1.0, 1.0):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        vec_out = mp.outputs["Vector"]

    def add_img(fn, non_color=False):
        t = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(TEX_DIR, fn), check_existing=True)
        if non_color:
            img.colorspace_settings.name = 'Non-Color'
        img.pack()
        t.image = img
        if vec_out:
            nt.links.new(vec_out, t.inputs["Vector"])
        return t

    if albedo_file:
        ta = add_img(albedo_file, non_color=False)
        nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
        if emission_file == albedo_file and emission_strength > 0:
            nt.links.new(ta.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    if emission_hex and emission_strength > 0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission_hex), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if nrm_file:
        tn = add_img(nrm_file, non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nrm_strength
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if orm_file:
        # glTF 2.0 single-texture ORM (R=AO via glTF Material Output, G=Roughness, B=Metallic)
        torm = add_img(orm_file, non_color=True)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.mode = 'RGB'
        nt.links.new(torm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        gltf_out = nt.nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = ensure_gltf_output_group()
        nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])
    elif rough_file:
        tr = add_img(rough_file, non_color=True)
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])

    mat.use_backface_culling = not double_sided
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def box_uv(bm, scale=0.35):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            v = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                lp[uv].uv = (v.y * scale, v.z * scale)
            else:
                lp[uv].uv = (v.x * scale, v.z * scale)


def add_box(bm, center, size, rot=(0, 0, 0), mat_idx=0, bevel=0.0):
    m = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((size[0]*0.5, size[1]*0.5, size[2]*0.5, 1.0))
    res = bmesh.ops.create_cube(bm, size=2.0, matrix=m)
    verts = res["verts"]
    vset = set(verts)
    edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    # Assign material safely via face center / newly touched faces
    # (Track before/after? Simpler: create box in temp bmesh when beveling!)
    if bevel <= 0.0:
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx


def add_bev_box(bm, center, size, rot=(0, 0, 0), mat_idx=0, bevel=0.04, segs=2):
    """Exact beveled box (never looks like a harsh raw cube!)."""
    tb = bmesh.new()
    m = Matrix.Diagonal((size[0]*0.5, size[1]*0.5, size[2]*0.5, 1.0))
    bmesh.ops.create_cube(tb, size=2.0, matrix=m)
    if bevel > 0:
        bmesh.ops.bevel(tb, geom=list(tb.edges), offset=min(bevel, min(size)*0.18), segments=segs, affect='EDGES', clamp_overlap=True)
    xf = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4()
    bmesh.ops.transform(tb, matrix=xf, verts=list(tb.verts))
    vmap = {v.index: bm.verts.new(v.co) for v in tb.verts}
    for f in tb.faces:
        nf = bm.faces.new([vmap[v.index] for v in f.verts])
        nf.material_index = mat_idx
    tb.free()


def add_cyl(bm, center, r_bot, r_top, depth, segs=20, rot=(0, 0, 0), mat_idx=0, cap_ends=True):
    m = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4()
    res = bmesh.ops.create_cone(bm, cap_ends=cap_ends, cap_tris=False, segments=segs, radius1=r_bot, radius2=r_top, depth=depth, matrix=m)
    vset = set(res["verts"])
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_idx


def add_lathe(bm, profile_rz, segs=28, center=(0, 0, 0), mat_idx=0, cap_top=False, cap_bot=False):
    """Smooth revolved architectural profile (for carved stone fountains, urns, pillars!)."""
    cx, cy, cz = center
    rings = []
    for r, z in profile_rz:
        ring = [bm.verts.new((cx + math.cos(i*2*math.pi/segs)*r, cy + math.sin(i*2*math.pi/segs)*r, cz + z)) for i in range(segs)]
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segs):
            i2 = (i + 1) % segs
            bm.faces.new([rings[k][i], rings[k][i2], rings[k+1][i2], rings[k+1][i]]).material_index = mat_idx
    if cap_bot:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
    if cap_top:
        bm.faces.new(rings[-1]).material_index = mat_idx


def add_loft(bm, pts, rads, segs=10, mat_idx=0):
    rings = []
    ptan = pside = None
    for i, p in enumerate(pts):
        p = Vector(p)
        tan = (Vector(pts[1]) - p).normalized() if i == 0 else ((p - Vector(pts[-2])).normalized() if i == len(pts)-1 else (Vector(pts[i+1]) - Vector(pts[i-1])).normalized())
        if pside is None:
            ref = Vector((0, 1, 0)) if abs(tan.dot(Vector((0, 0, 1)))) > 0.85 else Vector((0, 0, 1))
            side = tan.cross(ref).normalized()
        else:
            side = (ptan.rotation_difference(tan) @ pside)
            side = (side - tan * side.dot(tan)).normalized()
        up = side.cross(tan).normalized()
        ptan, pside = tan, side
        r = rads[i]
        rings.append([bm.verts.new(p + side*(math.cos(2*math.pi*s/segs)*r) + up*(math.sin(2*math.pi*s/segs)*r)) for s in range(segs)])
    for i in range(len(pts)-1):
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new([rings[i][s], rings[i][s2], rings[i+1][s2], rings[i+1][s]]).material_index = mat_idx


def finish_bm(name, bm, mats, col, uv_scale=0.35, auto_uv=True, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv:
        box_uv(bm, scale=uv_scale)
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
# 1. Extended 80m Cobblestone Ground + Medallion Plaza + Boulevard Sidewalks
# ---------------------------------------------------------------------------
def build_ground_and_walls(col, M):
    # South entrance street (y=-26..-14) -> Main plaza (y=-14..+15) -> North boulevard (y=+15..+56)
    bm = bmesh.new()
    rects = [
        ((-18.5, -15.5, 0), (18.5, 16.0, 0)),    # Central Plaza (37x31.5m)
        ((-11.5, -27.5, 0), (11.5, -15.5, 0)),   # South Approach Commercial Street
        ((-12.5, 16.0, 0), (12.5, 56.0, 0)),     # North Extended Tree-Lined Boulevard!
    ]
    uv = bm.loops.layers.uv.verify()
    for (x0, y0, z), (x1, y1, _) in rects:
        vs = [bm.verts.new((x0, y0, z)), bm.verts.new((x1, y0, z)), bm.verts.new((x1, y1, z)), bm.verts.new((x0, y1, z))]
        f = bm.faces.new(vs)
        for lp in f.loops:
            v = lp.vert.co
            lp[uv].uv = (v.x * 0.25, v.y * 0.25)
    finish_bm("Plaza_Ground", bm, [M["cobble"]], col, auto_uv=False)

    # Central warm sandstone medallion inlay around fountain (R=7.8m)
    bm_c = bmesh.new()
    segs, R = 48, 7.8
    ring = [bm_c.verts.new((math.cos(i*2*math.pi/segs)*R, math.sin(i*2*math.pi/segs)*R, 0.016)) for i in range(segs)]
    fc = bm_c.faces.new(ring)
    uv = bm_c.loops.layers.uv.verify()
    for lp in fc.loops:
        v = lp.vert.co
        lp[uv].uv = (v.x / (2*R) + 0.5, v.y / (2*R) + 0.5)
    finish_bm("Plaza_Center_Floor", bm_c, [M["mosaic"]], col, auto_uv=False)

    # Beveled stone kerbs, balustrades & raised boulevard sidewalks
    bm_w = bmesh.new()
    # Zone 1 side parapets
    for sx in (-9.6, 9.6):
        add_bev_box(bm_w, (sx, -15.6, 0.48), (11.0, 0.56, 0.96), mat_idx=0, bevel=0.05)
        add_bev_box(bm_w, (sx, -15.6, 1.02), (11.3, 0.78, 0.16), mat_idx=1, bevel=0.03)
    # South entrance welcome stone archway piers (Blender y = -22.5 -> Three.js z = +22.5)
    for sx in (-6.6, 6.6):
        add_bev_box(bm_w, (sx, -22.5, 2.8), (1.8, 1.8, 5.6), mat_idx=0, bevel=0.08)
        add_bev_box(bm_w, (sx, -22.5, 5.8), (2.2, 2.2, 0.42), mat_idx=1, bevel=0.05)
    # Curved stone arch lintel over south entrance
    arch_pts = [(math.cos(math.pi*t)*6.6, -22.5, 5.4 + math.sin(math.pi*t)*2.1) for t in [i/14 for i in range(15)]]
    add_loft(bm_w, arch_pts, [0.58]*15, segs=10, mat_idx=1)

    # Boulevard raised kerbs + low walls (y = +16 .. +55, x = +-10.8)
    for side in (-1, 1):
        add_bev_box(bm_w, (side * 10.6, 35.5, 0.18), (2.8, 39.0, 0.36), mat_idx=1, bevel=0.05)
        add_bev_box(bm_w, (side * 11.8, 35.5, 0.86), (0.65, 39.0, 1.08), mat_idx=0, bevel=0.06)
        add_bev_box(bm_w, (side * 11.8, 35.5, 1.46), (0.85, 39.2, 0.16), mat_idx=1, bevel=0.03)
        # Decorative avenue stone pilasters every 10m
        for py in (20.0, 30.0, 40.0, 50.0):
            add_bev_box(bm_w, (side * 11.8, py, 1.15), (1.05, 1.05, 2.30), mat_idx=0, bevel=0.06)
            add_bev_box(bm_w, (side * 11.8, py, 2.38), (1.28, 1.28, 0.24), mat_idx=1, bevel=0.04)

    # Mid-boulevard stone triumphal archways (y = +31 and y = +49 -> Three.js z=-31, -49!)
    for ay in (31.0, 49.0):
        for sx in (-7.2, 7.2):
            add_bev_box(bm_w, (sx, ay, 3.3), (1.85, 1.85, 6.6), mat_idx=0, bevel=0.08)
            add_bev_box(bm_w, (sx, ay, 6.75), (2.25, 2.25, 0.42), mat_idx=1, bevel=0.05)
        apts = [(math.cos(math.pi*t)*7.2, ay, 6.2 + math.sin(math.pi*t)*2.6) for t in [i/16 for i in range(17)]]
        add_loft(bm_w, apts, [0.64]*17, segs=12, mat_idx=1)

    finish_bm("Plaza_Walls", bm_w, [M["stone"], M["stone_trim"]], col, uv_scale=0.35, smooth=False)


# ---------------------------------------------------------------------------
# 2. Lathe-Carved Multi-Tier Curved Fountain + Rippling Water & Parabolic Arcs
# ---------------------------------------------------------------------------
def build_fountain(col, M):
    bm = bmesh.new()
    # Smooth curved stepped octagonal base + sculpted S-curve main bowl!
    base_prof = [
        (3.45, 0.00), (3.42, 0.16), (3.18, 0.22), (3.12, 0.34),
        (2.85, 0.42), (2.78, 0.56), (2.86, 0.78), (2.94, 0.96),
        (2.74, 1.06), (2.52, 1.02), (2.34, 0.88), (2.28, 0.52), (0.68, 0.48)
    ]
    add_lathe(bm, base_prof, segs=32, mat_idx=0)
    # Tier 1 sculpted fluted pedestal + curved lotus basin
    tier1_prof = [
        (0.76, 0.48), (0.62, 0.72), (0.46, 1.08), (0.52, 1.38),
        (0.42, 1.56), (0.98, 1.72), (1.38, 1.92), (1.46, 2.02),
        (1.36, 2.08), (1.24, 1.96), (0.28, 1.88)
    ]
    add_lathe(bm, tier1_prof, segs=32, mat_idx=1)
    # Tier 2 graceful slender column + crown petal cup
    tier2_prof = [
        (0.38, 1.88), (0.24, 2.24), (0.30, 2.52), (0.22, 2.74),
        (0.62, 2.94), (0.82, 3.08), (0.76, 3.16), (0.66, 3.06), (0.14, 2.98)
    ]
    add_lathe(bm, tier2_prof, segs=28, mat_idx=0)
    # Top gilded star spire & glowing cyber-aqua core gem
    add_lathe(bm, [(0.20, 2.98), (0.14, 3.32), (0.06, 3.58), (0.01, 3.74)], segs=16, mat_idx=3)
    res_g = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.22, matrix=Matrix.Translation((0, 0, 3.92)) @ Matrix.Diagonal((0.75, 0.75, 1.35, 1.0)))
    for f in bm.faces:
        if all(v in set(res_g["verts"]) for v in f.verts): f.material_index = 2
    # 8 carved stone rim crests with glowing aqua accents
    for i in range(8):
        a = i * math.pi / 4.0
        add_bev_box(bm, (math.cos(a)*2.92, math.sin(a)*2.92, 0.74), (0.24, 0.16, 0.30), rot=(0, 0, a), mat_idx=3, bevel=0.03)
        add_bev_box(bm, (math.cos(a)*2.98, math.sin(a)*2.98, 0.74), (0.12, 0.10, 0.18), rot=(0, 0, a), mat_idx=2, bevel=0.02)

    finish_bm("Plaza_Fountain", bm, [M["stone"], M["stone_trim"], M["cyber_cyan"], M["gold"]], col, uv_scale=0.55, smooth=True)

    # Rippling horizontal water surfaces + graceful PARABOLIC curved water arcs (never rigid straight tubes!)
    bmw = bmesh.new()
    for wz, wr in ((0.96, 2.46), (2.00, 1.34), (3.10, 0.74)):
        ring = [bmw.verts.new((math.cos(i*2*math.pi/32)*wr, math.sin(i*2*math.pi/32)*wr, wz)) for i in range(32)]
        f = bmw.faces.new(ring)
        uv = bmw.loops.layers.uv.verify()
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x/(2*wr)+0.5, lp.vert.co.y/(2*wr)+0.5)
    for i in range(8):
        ang = i * math.pi / 4.0
        ca, sa = math.cos(ang), math.sin(ang)
        for r0, z0, r1, z1, peak in ((0.62, 3.06, 1.18, 2.02, 0.30), (1.28, 1.98, 2.15, 0.98, 0.38)):
            pts = []
            rads = []
            for s in range(11):
                t = s / 10.0
                r = r0 + (r1 - r0) * t
                z = z0 + (z1 - z0) * t + 4.0 * peak * t * (1.0 - t)
                pts.append((ca * r, sa * r, z))
                rads.append(0.042 + 0.018 * math.sin(t * math.pi))
            add_loft(bmw, pts, rads, segs=8, mat_idx=0)
    finish_bm("Fountain_Water", bmw, [M["water"]], col, auto_uv=False, smooth=True)


# ---------------------------------------------------------------------------
# 3. Beveled Half-Timbered Mondstadt Houses (Dormers, Arched Windows, Shutters, Arcade!)
# ---------------------------------------------------------------------------
def build_house(name, pos, rot_z, width, depth, height, roof_mat, col, M, has_balcony=True, has_tower=False, has_dormer=True):
    bm = bmesh.new()
    # Mats: 0=plaster, 1=stone, 2=wood, 3=roof, 4=window, 5=flower_pink, 6=foliage, 7=gold, 8=stone_trim
    base_h = 2.75
    upper_h = height - base_h
    uw, ud = width + 0.42, depth + 0.42

    # Beveled stone ground floor + overhanging half-timbered upper story + stone cornice belt
    add_bev_box(bm, (0, 0, base_h * 0.5), (width, depth, base_h), mat_idx=1, bevel=0.07)
    add_bev_box(bm, (0, 0, base_h + upper_h * 0.5), (uw, ud, upper_h), mat_idx=0, bevel=0.05)
    add_bev_box(bm, (0, 0, base_h + 0.06), (uw + 0.24, ud + 0.24, 0.26), mat_idx=8, bevel=0.04)

    # Corner stone quoins on ground floor (breaks up boxy silhouette!)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for qz in (0.45, 1.10, 1.75, 2.38):
                add_bev_box(bm, (sx*(width*0.5-0.12), sy*(depth*0.5-0.12), qz), (0.48, 0.48, 0.44), mat_idx=8, bevel=0.04)

    # Half-timbered vertical, horizontal & X-diagonal beams
    for side_y in (-ud * 0.5, ud * 0.5):
        sy_o = -0.05 if side_y < 0 else 0.05
        for px in (-uw*0.48, -uw*0.18, uw*0.18, uw*0.48):
            add_bev_box(bm, (px, side_y + sy_o, base_h + upper_h * 0.5), (0.22, 0.14, upper_h), mat_idx=2, bevel=0.02)
        add_bev_box(bm, (0, side_y + sy_o, base_h + upper_h - 0.12), (uw + 0.10, 0.18, 0.22), mat_idx=2, bevel=0.02)
        add_bev_box(bm, (0, side_y + sy_o, base_h + upper_h * 0.48), (uw + 0.10, 0.18, 0.18), mat_idx=2, bevel=0.02)
        for bx in (-uw * 0.33, uw * 0.33):
            for sgn in (-1, 1):
                add_bev_box(bm, (bx, side_y + sy_o, base_h + upper_h * 0.24), (0.12, 0.11, upper_h * 0.52), rot=(0, sgn*math.radians(38), 0), mat_idx=2, bevel=0.015)

    for side_x in (-uw * 0.5, uw * 0.5):
        sx_o = -0.05 if side_x < 0 else 0.05
        for py in (-ud*0.48, 0.0, ud*0.48):
            add_bev_box(bm, (side_x + sx_o, py, base_h + upper_h * 0.5), (0.14, 0.22, upper_h), mat_idx=2, bevel=0.02)
        add_bev_box(bm, (side_x + sx_o, 0, base_h + upper_h - 0.12), (0.18, ud + 0.10, 0.22), mat_idx=2, bevel=0.02)

    # Pitched overhanging gable roof with thick timber eaves fascia
    roof_h = max(2.4, depth * 0.54)
    rw, rd = uw * 0.5 + 0.65, ud * 0.5 + 0.78
    ze, zr = base_h + upper_h - 0.06, base_h + upper_h - 0.06 + roof_h
    vfl, vfr = bm.verts.new((-rw, -rd, ze)), bm.verts.new((rw, -rd, ze))
    vbl, vbr = bm.verts.new((-rw, rd, ze)), bm.verts.new((rw, rd, ze))
    vrl, vrr = bm.verts.new((-rw, 0.0, zr)), bm.verts.new((rw, 0.0, zr))
    for vs, mi in (([vfl, vfr, vrr, vrl], 3), ([vbr, vbl, vrl, vrr], 3), ([vfl, vrl, vbl], 0), ([vfr, vbr, vrr], 0), ([vfl, vbl, vbr, vfr], 2)):
        bm.faces.new(vs).material_index = mi
    add_bev_box(bm, (0, 0, zr + 0.08), (rw*2 + 0.24, 0.34, 0.26), mat_idx=2, bevel=0.03)

    # Charming roof Dormer Window facing plaza (-Y)!
    if has_dormer:
        dy, dz = -rd * 0.52, ze + roof_h * 0.36
        add_bev_box(bm, (0, dy, dz), (1.45, 1.55, 1.25), mat_idx=0, bevel=0.04)
        add_bev_box(bm, (0, dy - 0.80, dz), (0.86, 0.10, 0.92), mat_idx=4, bevel=0.01)
        # Mini gable roof over dormer
        for sx in (-1, 1):
            add_bev_box(bm, (sx*0.48, dy - 0.08, dz + 0.86), (1.06, 1.85, 0.14), rot=(0, sx*math.radians(34), 0), mat_idx=3, bevel=0.02)

    # Tall carved stone chimney with cap
    ch_x, ch_y = width * 0.30, depth * 0.18
    add_bev_box(bm, (ch_x, ch_y, zr - 0.20), (0.84, 0.84, 2.35), mat_idx=1, bevel=0.05)
    add_bev_box(bm, (ch_x, ch_y, zr + 1.05), (1.08, 1.08, 0.24), mat_idx=8, bevel=0.04)

    # Front arched doorway + flanking stone columns (facing local -Y!)
    add_bev_box(bm, (0, -depth*0.5 - 0.06, 1.15), (1.36, 0.18, 2.30), mat_idx=2, bevel=0.02)
    add_cyl(bm, (0, -depth*0.5 - 0.10, 2.24), 0.72, 0.72, 0.28, segs=16, rot=(math.pi/2, 0, 0), mat_idx=8)
    for sx in (-0.82, 0.82):
        add_bev_box(bm, (sx, -depth*0.5 - 0.18, 1.18), (0.28, 0.34, 2.36), mat_idx=8, bevel=0.03)

    # Arched upper windows with OPEN timber shutters + lush flower boxes!
    for wx in (-width * 0.30, width * 0.30):
        wz = base_h + upper_h * 0.62
        add_bev_box(bm, (wx, -ud*0.5 - 0.06, wz), (1.08, 0.12, 1.28), mat_idx=4, bevel=0.01)
        # Curved arched stone lintel cap
        add_cyl(bm, (wx, -ud*0.5 - 0.12, wz + 0.64), 0.58, 0.58, 0.22, segs=12, rot=(math.pi/2, 0, 0), mat_idx=8)
        # Open dark wood shutters on left/right!
        for sgn in (-1, 1):
            add_bev_box(bm, (wx + sgn*0.72, -ud*0.5 - 0.14, wz), (0.36, 0.08, 1.24), rot=(0, 0, sgn*0.22), mat_idx=2, bevel=0.015)
        # Window flower box + varied leaf & flower tufts
        add_bev_box(bm, (wx, -ud*0.5 - 0.24, wz - 0.74), (1.28, 0.36, 0.28), mat_idx=2, bevel=0.03)
        for dx, mi in ((-0.36, 6), (-0.08, 5), (0.20, 6), (0.40, 5)):
            add_bev_box(bm, (wx + dx, -ud*0.5 - 0.24, wz - 0.50), (0.34, 0.30, 0.28), mat_idx=mi, bevel=0.08)
        # Ground-floor window with arch
        add_bev_box(bm, (wx, -depth*0.5 - 0.06, 1.48), (0.98, 0.12, 1.06), mat_idx=4, bevel=0.01)
        add_cyl(bm, (wx, -depth*0.5 - 0.12, 2.02), 0.54, 0.54, 0.20, segs=12, rot=(math.pi/2, 0, 0), mat_idx=8)

    if has_balcony:
        by, bz = -ud*0.5 - 0.62, base_h + 0.18
        add_bev_box(bm, (0, by, bz), (width*0.58, 1.15, 0.20), mat_idx=2, bevel=0.03)
        add_bev_box(bm, (0, by - 0.52, bz + 0.84), (width*0.58, 0.16, 0.14), mat_idx=2, bevel=0.02)
        for bx in (-width*0.26, -width*0.13, 0.0, width*0.13, width*0.26):
            add_bev_box(bm, (bx, by - 0.52, bz + 0.42), (0.11, 0.11, 0.80), mat_idx=2, bevel=0.02)

    if has_tower:
        tx, ty = -width * 0.44, -depth * 0.34
        add_cyl(bm, (tx, ty, height * 0.55), 1.42, 1.42, height * 1.10, segs=12, mat_idx=0)
        add_cyl(bm, (tx, ty, height * 1.10 + 0.05), 1.56, 1.56, 0.22, segs=12, mat_idx=8)
        add_lathe(bm, [(1.88, 0.0), (1.32, 1.05), (0.72, 2.15), (0.12, 3.35)], segs=12, center=(tx, ty, height * 1.10 + 0.14), mat_idx=3)
        add_cyl(bm, (tx, ty, height * 1.10 + 3.72), 0.08, 0.03, 0.68, segs=8, mat_idx=7)

    obj = finish_bm(name, bm, [M["plaster"], M["stone"], M["wood"], roof_mat, M["window"], M["flower_pink"], M["foliage"], M["gold"], M["stone_trim"]], col, uv_scale=0.34)
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0, 0, rot_z))
    return obj


# ---------------------------------------------------------------------------
# 4. Draped Market Stalls (Curved Awning, Hooped Barrels, Glowing Potions!)
# ---------------------------------------------------------------------------
def build_stall(name, pos, rot_z, awning_mat, accent_mat, col, M):
    bm = bmesh.new()
    # 0=wood, 1=wood_light, 2=awning, 3=accent_glow, 4=stone_trim, 5=gold, 6=lamp_glow, 7=iron
    w, d = 4.8, 2.8
    add_bev_box(bm, (0, 0, 0.09), (w+0.36, d+0.36, 0.18), mat_idx=4, bevel=0.04)
    for px in (-w*0.46, w*0.46):
        add_bev_box(bm, (px, -d*0.44, 1.50), (0.19, 0.19, 2.84), mat_idx=0, bevel=0.025)
        add_bev_box(bm, (px, d*0.44, 1.76), (0.19, 0.19, 3.34), mat_idx=0, bevel=0.025)
    add_bev_box(bm, (0, -d*0.32, 0.56), (w*0.90, 0.88, 0.98), mat_idx=1, bevel=0.03)
    add_bev_box(bm, (0, -d*0.32, 1.09), (w*0.98, 1.06, 0.14), mat_idx=0, bevel=0.025)
    add_bev_box(bm, (0, d*0.42, 1.50), (w*0.94, 0.18, 2.84), mat_idx=0, bevel=0.02)
    for sz in (1.18, 1.88):
        add_bev_box(bm, (0, d*0.26, sz), (w*0.86, 0.38, 0.09), mat_idx=1, bevel=0.015)

    # Smooth curved draped striped awning cloth (NOT a flat slab!)
    segs_y, segs_x = 10, 12
    grid = []
    for iy in range(segs_y + 1):
        ty = iy / segs_y
        y = d * 0.52 - ty * (d * 1.32)
        z = 3.48 - ty * 0.88 - math.sin(ty * math.pi) * 0.18
        if iy == segs_y:
            z -= 0.28  # Draped front valance!
        row = [bm.verts.new((-w*0.56 + ix/segs_x*w*1.12, y, z + (0.06*math.sin(ix/segs_x*math.pi*6) if iy == segs_y else 0))) for ix in range(segs_x + 1)]
        grid.append(row)
    uv = bm.loops.layers.uv.verify()
    for iy in range(segs_y):
        for ix in range(segs_x):
            f = bm.faces.new([grid[iy][ix], grid[iy][ix+1], grid[iy+1][ix+1], grid[iy+1][ix]])
            f.material_index = 2
            for lp, co in zip(f.loops, [(ix/segs_x, iy/segs_y), ((ix+1)/segs_x, iy/segs_y), ((ix+1)/segs_x, (iy+1)/segs_y), (ix/segs_x, (iy+1)/segs_y)]):
                lp[uv].uv = co

    # Signboard, warm lantern globes & hooped wooden barrels
    add_bev_box(bm, (0, -d*0.66, 2.50), (1.92, 0.10, 0.50), mat_idx=3, bevel=0.02)
    add_bev_box(bm, (0, -d*0.66, 2.50), (2.06, 0.06, 0.62), mat_idx=5, bevel=0.02)
    for lx in (-1.75, 1.75):
        add_cyl(bm, (lx, -d*0.56, 2.28), 0.14, 0.10, 0.28, segs=8, mat_idx=6)
    for bx, by in ((w*0.66, -0.25), (w*0.66, 0.58)):
        add_lathe(bm, [(0.28, 0.0), (0.35, 0.36), (0.28, 0.78)], segs=14, center=(bx, by, 0.0), mat_idx=1, cap_top=True, cap_bot=True)
        for hz in (0.18, 0.58):
            add_cyl(bm, (bx, by, hz), 0.33, 0.33, 0.05, segs=14, mat_idx=7)
    # Glowing potions on counter
    for i, px in enumerate((-1.4, -1.0, 0.9, 1.3)):
        add_lathe(bm, [(0.08, 0.0), (0.11, 0.10), (0.04, 0.22), (0.05, 0.28)], segs=10, center=(px, -d*0.32, 1.16), mat_idx=3 if i%2==0 else 5)

    obj = finish_bm(name, bm, [M["wood"], M["wood_light"], awning_mat, accent_mat, M["stone_trim"], M["gold"], M["lamp_glow"], M["iron"]], col, auto_uv=False, smooth=True)
    # Apply planar UV on non-awning parts without wiping awning UVs
    mesh_tmp = obj.data
    uvl = mesh_tmp.uv_layers.active.data
    for p in mesh_tmp.polygons:
        if p.material_index == 2:
            continue
        n = p.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in p.loop_indices:
            v = mesh_tmp.vertices[mesh_tmp.loops[li].vertex_index].co
            uvl[li].uv = (v.x*0.5, v.y*0.5) if (az >= ax and az >= ay) else ((v.y*0.5, v.z*0.5) if ax >= ay else (v.x*0.5, v.z*0.5))
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0, 0, rot_z))
    return obj


# ---------------------------------------------------------------------------
# 5. Open North Grand Archway & Jumbotron (Player walks cleanly through to Zone 2!)
# ---------------------------------------------------------------------------
def build_jumbotron_arch(col, M):
    bm = bmesh.new()
    # 0=stone, 1=stone_trim, 2=cyber_dark, 3=cyber_cyan, 4=gold, 5=roof_blue
    # Wide piers leaving full 10.6m clear road through center!
    for sx in (-6.8, 6.8):
        add_bev_box(bm, (sx, 15.2, 4.6), (2.4, 2.4, 9.2), mat_idx=0, bevel=0.09)
        add_bev_box(bm, (sx, 15.2, 9.35), (2.8, 2.8, 0.48), mat_idx=1, bevel=0.06)
        add_lathe(bm, [(1.95, 0.0), (1.15, 1.8), (0.35, 3.2), (0.06, 3.8)], segs=4, center=(sx, 15.2, 9.55), mat_idx=5)
        add_cyl(bm, (sx, 15.2, 13.7), 0.10, 0.03, 0.90, segs=8, mat_idx=4)
        add_bev_box(bm, (sx, 13.94, 4.6), (0.18, 0.14, 7.2), mat_idx=3, bevel=0.02)
        add_bev_box(bm, (sx, 13.84, 6.2), (1.06, 0.08, 3.4), mat_idx=5, bevel=0.02)
        add_bev_box(bm, (sx, 13.79, 6.2), (0.76, 0.06, 2.7), mat_idx=4, bevel=0.02)

    add_bev_box(bm, (0, 15.2, 9.1), (15.4, 2.1, 1.1), mat_idx=0, bevel=0.08)
    add_bev_box(bm, (0, 14.12, 9.72), (15.8, 0.36, 0.28), mat_idx=4, bevel=0.04)

    # Raised Cyber Jumbotron centered cleanly ABOVE open pass-through arch (z = 6.95m!)
    add_bev_box(bm, (0, 13.68, 6.95), (9.90, 0.56, 5.15), mat_idx=2, bevel=0.07)
    add_bev_box(bm, (0, 13.40, 9.55), (10.2, 0.24, 0.20), mat_idx=3, bevel=0.03)
    add_bev_box(bm, (0, 13.40, 4.35), (10.2, 0.24, 0.20), mat_idx=3, bevel=0.03)
    for sx in (-5.00, 5.00):
        add_bev_box(bm, (sx, 13.40, 6.95), (0.22, 0.24, 5.40), mat_idx=4, bevel=0.03)
    finish_bm("Plaza_Jumbotron", bm, [M["stone"], M["stone_trim"], M["cyber_dark"], M["cyber_cyan"], M["gold"], M["roof_blue"]], col, uv_scale=0.35)

    # Independent UV-mapped broadcast screen facing South (-Y in Blender -> +Z in Three.js!)
    bms = bmesh.new()
    sw, sh, ys, zs = 4.65, 2.32, 13.36, 6.95
    f = bms.faces.new([bms.verts.new((-sw, ys, zs-sh)), bms.verts.new((sw, ys, zs-sh)), bms.verts.new((sw, ys, zs+sh)), bms.verts.new((-sw, ys, zs+sh))])
    uv = bms.loops.layers.uv.verify()
    for lp, co in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        lp[uv].uv = co
    finish_bm("Jumbotron_Screen", bms, [M["jumbotron"]], col, auto_uv=False)


# ---------------------------------------------------------------------------
# 6. Ornate S-Curve Wrought Iron Street Lamps, Benches, Trees & Bunting
# ---------------------------------------------------------------------------
def build_props(col, M):
    # Ornate wrought-iron curved gooseneck street lamps along plaza AND extended boulevard!
    bm_l = bmesh.new()
    spots = [
        (-5.8, -5.8, 0), (5.8, -5.8, math.pi),
        (-5.8, 5.8, 0), (5.8, 5.8, math.pi),
        (-10.8, -10.5, 0), (10.8, -10.5, math.pi),
        (-8.6, 22.0, 0), (8.6, 22.0, math.pi),
        (-8.6, 36.0, 0), (8.6, 36.0, math.pi),
        (-8.6, 46.0, 0), (8.6, 46.0, math.pi),
    ]
    for lx, ly, rz in spots:
        # Carved octagonal stone plinth + tapered iron column
        add_lathe(bm_l, [(0.34, 0.0), (0.30, 0.35), (0.20, 0.56), (0.14, 0.72)], segs=8, center=(lx, ly, 0.0), mat_idx=2)
        add_lathe(bm_l, [(0.11, 0.70), (0.075, 2.2), (0.06, 3.6)], segs=10, center=(lx, ly, 0.0), mat_idx=0)
        # Graceful S-curve wrought iron lantern arm curving inward toward plaza!
        ca, sa = math.cos(rz), math.sin(rz)
        arm_pts = [
            (lx + ca*0.0, ly + sa*0.0, 3.55),
            (lx + ca*0.18, ly + sa*0.18, 4.05),
            (lx + ca*0.48, ly + sa*0.48, 4.18),
            (lx + ca*0.64, ly + sa*0.64, 3.92),
        ]
        add_loft(bm_l, arm_pts, [0.045, 0.036, 0.032, 0.026], segs=8, mat_idx=0)
        # Hanging hexagonal glass amber lantern!
        gx, gy = lx + ca*0.64, ly + sa*0.64
        add_cyl(bm_l, (gx, gy, 3.62), 0.14, 0.22, 0.42, segs=6, mat_idx=1)
        add_cyl(bm_l, (gx, gy, 3.88), 0.27, 0.06, 0.18, segs=6, mat_idx=0)
    finish_bm("Street_Lamps", bm_l, [M["iron"], M["lamp_glow"], M["stone_trim"]], col, uv_scale=0.6, smooth=True)

    # Beveled wood & cast-iron benches facing fountain
    bm_bn = bmesh.new()
    for bx, by, rz in ((-5.4, 0.0, math.pi/2), (5.4, 0.0, -math.pi/2), (0.0, -6.2, 0.0)):
        add_bev_box(bm_bn, (bx, by, 0.44), (1.92, 0.56, 0.11), rot=(0, 0, rz), mat_idx=1, bevel=0.025)
        add_bev_box(bm_bn, (bx - math.sin(rz)*0.24, by + math.cos(rz)*0.24, 0.78), (1.92, 0.10, 0.44), rot=(math.radians(-12), 0, rz), mat_idx=1, bevel=0.02)
        for ls in (-0.75, 0.75):
            add_bev_box(bm_bn, (bx + math.cos(rz)*ls, by + math.sin(rz)*ls, 0.22), (0.12, 0.50, 0.44), rot=(0, 0, rz), mat_idx=0, bevel=0.02)
    finish_bm("Plaza_Benches", bm_bn, [M["iron"], M["wood_light"]], col, uv_scale=0.5)

    # Lush multi-layered sunlit anime trees lining Plaza AND Zone 2 Boulevard!
    bm_t = bmesh.new()
    tree_spots = [
        (-12.2, -12.6, 1.05), (12.2, -12.6, 1.00),
        (-13.4, 7.8, 1.12), (13.4, 7.8, 1.08),
        (-11.4, 13.6, 0.96), (11.4, 13.6, 0.98),
        # Extended Boulevard Avenue Trees (both flanks!)
        (-9.6, 25.0, 1.15), (9.6, 25.0, 1.18),
        (-9.6, 39.0, 1.12), (9.6, 39.0, 1.16),
        (-9.6, 52.0, 1.22), (9.6, 52.0, 1.18),
    ]
    for tx, ty, sc in tree_spots:
        add_lathe(bm_t, [(1.48*sc, 0.0), (1.56*sc, 0.48), (1.64*sc, 0.58), (1.36*sc, 0.62)], segs=12, center=(tx, ty, 0.0), mat_idx=2)
        for fi in range(6):
            fa = fi * math.pi / 3.0 + tx
            add_bev_box(bm_t, (tx + math.cos(fa)*0.95*sc, ty + math.sin(fa)*0.95*sc, 0.66), (0.36, 0.36, 0.28), mat_idx=3 if fi%2==0 else 4, bevel=0.08)
        # Organic curved tapered trunk + branches
        t_pts = [(tx, ty, 0.35), (tx+0.08*sc, ty-0.06*sc, 1.5*sc), (tx-0.04*sc, ty+0.05*sc, 2.9*sc)]
        add_loft(bm_t, t_pts, [0.42*sc, 0.28*sc, 0.18*sc], segs=10, mat_idx=0)
        for (px, py, pz), pr in [((0,0,3.65),1.72), ((-1.05,0.35,3.25),1.28), ((1.02,-0.32,3.30),1.32), ((0.18,0.98,3.38),1.22), ((-0.25,-0.92,3.20),1.16), ((0,0,4.52),1.24)]:
            res = bmesh.ops.create_icosphere(bm_t, subdivisions=2, radius=pr*sc, matrix=Matrix.Translation((tx+px*sc, ty+py*sc, pz*sc)) @ Matrix.Diagonal((1.06, 1.06, 0.80, 1.0)))
            vs = set(res["verts"])
            for f in bm_t.faces:
                if all(v in vs for v in f.verts): f.material_index = 1
    # Raised corner flowerbeds with lush layered blooms
    for px, py in ((-4.8, -12.6), (4.8, -12.6), (-8.0, 7.6), (8.0, 7.6)):
        add_bev_box(bm_t, (px, py, 0.30), (2.5, 1.02, 0.60), mat_idx=2, bevel=0.06)
        for dx, mi in ((-0.78, 1), (-0.26, 3), (0.26, 4), (0.78, 1)):
            add_bev_box(bm_t, (px+dx, py, 0.72), (0.50, 0.58, 0.44), mat_idx=mi, bevel=0.12)
    finish_bm("Plaza_Trees", bm_t, [M["wood"], M["foliage"], M["stone_trim"], M["flower_pink"], M["flag_gold"]], col, uv_scale=0.52, smooth=True)

    # Festive flank bunting pennants (strictly clearing Jumbotron sightline!)
    bm_b = bmesh.new()
    for p0, p1 in [
        (Vector((-11.6, -10.2, 7.2)), Vector((-7.4, 9.6, 8.4))),
        (Vector((11.6, -10.2, 7.2)), Vector((7.4, 9.6, 8.4))),
        (Vector((-11.4, -1.5, 9.0)), Vector((-6.8, 13.8, 9.8))),
        (Vector((11.4, -1.5, 9.0)), Vector((6.8, 13.8, 9.8))),
    ]:
        n = 18
        for i in range(n):
            t0, t1, tm = i/n, (i+1)/n, (i+0.5)/n
            q0 = p0.lerp(p1, t0) + Vector((0, 0, -math.sin(t0*math.pi)*0.78))
            q1 = p0.lerp(p1, t1) + Vector((0, 0, -math.sin(t1*math.pi)*0.78))
            qm = p0.lerp(p1, tm) + Vector((0, 0, -math.sin(tm*math.pi)*0.78 - 0.34))
            bm_b.faces.new([bm_b.verts.new(q0), bm_b.verts.new(q1), bm_b.verts.new(qm)]).material_index = i % 3
    finish_bm("Bunting_Strings", bm_b, [M["flag_red"], M["flag_blue"], M["flag_gold"]], col, auto_uv=True)

    # Alchemy cyber-pedestal homage in right foreground
    bm_a = bmesh.new()
    px, py = 4.2, -7.2
    add_lathe(bm_a, [(0.82, 0.0), (0.72, 0.24), (0.42, 0.44), (0.36, 0.96), (0.64, 1.18), (0.72, 1.32), (0.52, 1.34)], segs=6, center=(px, py, 0.0), mat_idx=0)
    add_cyl(bm_a, (px, py, 1.36), 0.50, 0.50, 0.05, segs=12, mat_idx=1)
    res = bmesh.ops.create_icosphere(bm_a, subdivisions=1, radius=0.17, matrix=Matrix.Translation((px, py, 1.72)) @ Matrix.Diagonal((0.7, 0.7, 1.45, 1.0)))
    for f in bm_a.faces:
        if all(v in set(res["verts"]) for v in f.verts): f.material_index = 1
    finish_bm("Alchemy_Pedestal", bm_a, [M["stone_trim"], M["cyber_cyan"]], col, uv_scale=0.6)


# ---------------------------------------------------------------------------
# 7. EEVEE 4-View QA Renders (Sunlit Golden Afternoon!)
# ---------------------------------------------------------------------------
def render_qa(sc):
    world = bpy.data.worlds.new("PlazaAAASky")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (*srgb("#7FBDF8"), 1.0)
        bg.inputs[1].default_value = 1.15
    bpy.ops.object.light_add(type='SUN', location=(16, -18, 26))
    sun = bpy.context.active_object
    sun.data.energy = 4.2; sun.data.color = (1.0, 0.92, 0.78)
    sun.rotation_euler = Euler((math.radians(46), math.radians(-20), math.radians(34)))
    bpy.ops.object.light_add(type='SUN', location=(-14, 18, 16))
    fill = bpy.context.active_object
    fill.data.energy = 1.1; fill.data.color = (0.76, 0.88, 1.0)
    fill.rotation_euler = Euler((math.radians(60), 0, math.radians(-145)))

    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 960; sc.render.resolution_y = 540
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'

    def shot(fn, loc, target, lens=26):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object; cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens; sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    shot("aaa_spawn.png", (0.0, -19.5, 2.8), (0.0, 8.0, 3.6), lens=26)
    shot("aaa_aerial.png", (24.0, -24.0, 28.0), (0.0, 14.0, 1.5), lens=24)
    shot("aaa_fountain_detail.png", (-5.8, -6.8, 2.1), (4.5, 1.2, 2.1), lens=32)
    shot("aaa_boulevard.png", (0.0, 14.0, 3.0), (0.0, 48.0, 3.2), lens=26)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = get_col("FreedomPlazaAAA")

    # ALL MAJOR MATERIALS INCLUDE REAL NORMAL + ROUGHNESS MAPS!
    M = {
        "cobble": make_pbr_mat("Mat_Cobble", "cobble_albedo.jpg", nrm_file="cobble_normal.jpg", rough_file="cobble_rough.jpg", nrm_strength=1.15),
        "mosaic": make_pbr_mat("Mat_CenterMosaic", "mosaic_albedo.jpg", nrm_file="mosaic_normal.jpg", rough_file="mosaic_rough.jpg", nrm_strength=1.10),
        "plaster": make_pbr_mat("Mat_Plaster", "plaster_albedo.jpg", nrm_file="plaster_normal.jpg", rough_file="plaster_rough.jpg", nrm_strength=0.85),
        "stone": make_pbr_mat("Mat_StoneAshlar", "stone_albedo.jpg", nrm_file="stone_normal.jpg", rough_file="stone_rough.jpg", nrm_strength=1.15),
        "stone_trim": make_pbr_mat("Mat_StoneTrim", "stone_albedo.jpg", color_hex="#EAE2D2", nrm_file="stone_normal.jpg", rough_file="stone_rough.jpg", nrm_strength=0.85, roughness=0.68),
        "wood": make_pbr_mat("Mat_WoodTimber", "wood_albedo.jpg", nrm_file="wood_normal.jpg", rough_file="wood_rough.jpg", nrm_strength=1.0),
        "wood_light": make_pbr_mat("Mat_WoodLight", "wood_albedo.jpg", color_hex="#C89B6E", nrm_file="wood_normal.jpg", rough_file="wood_rough.jpg", nrm_strength=0.9),
        "roof_red": make_pbr_mat("Mat_RoofRed", "roof_red_albedo.jpg", nrm_file="roof_red_normal.jpg", rough_file="roof_red_rough.jpg", nrm_strength=1.25, double_sided=True),
        "roof_blue": make_pbr_mat("Mat_RoofBlue", "roof_blue_albedo.jpg", nrm_file="roof_blue_normal.jpg", rough_file="roof_blue_rough.jpg", nrm_strength=1.25, double_sided=True),
        "awning_red": make_pbr_mat("Mat_AwningRed", "awning_red_albedo.jpg", nrm_file="awning_red_normal.jpg", rough_file="awning_red_rough.jpg", nrm_strength=0.75, double_sided=True),
        "awning_blue": make_pbr_mat("Mat_AwningBlue", "awning_blue_albedo.jpg", nrm_file="awning_blue_normal.jpg", rough_file="awning_blue_rough.jpg", nrm_strength=0.75, double_sided=True),
        "foliage": make_pbr_mat("Mat_Foliage", "foliage_albedo.jpg", nrm_file="foliage_normal.jpg", rough_file="foliage_rough.jpg", nrm_strength=0.95),
        "iron": make_pbr_mat("Mat_WroughtIron", color_hex="#2B3245", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.84, nrm_strength=0.9),
        "gold": make_pbr_mat("Mat_GoldTrim", color_hex="#EBC364", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.88, nrm_strength=0.7),
        "window": make_pbr_mat("Mat_WindowWarm", "window_warm.jpg", emission_file="window_warm.jpg", emission_strength=1.15, roughness=0.22),
        "jumbotron": make_pbr_mat("Mat_JumbotronScreen", "jumbotron_screen.jpg", emission_file="jumbotron_screen.jpg", emission_strength=1.45, roughness=0.18),
        "cyber_dark": make_pbr_mat("Mat_CyberDark", color_hex="#1E263D", nrm_file="iron_normal.jpg", rough_file="iron_rough.jpg", metallic=0.72),
        "cyber_cyan": make_pbr_mat("Mat_CyberCyan", color_hex="#3CE6FF", emission_hex="#3CE6FF", emission_strength=2.8, roughness=0.15),
        "lamp_glow": make_pbr_mat("Mat_LampGlow", color_hex="#FFE8A8", emission_hex="#FFD578", emission_strength=3.2, roughness=0.12),
        "water": make_pbr_mat("Mat_FountainWater", color_hex="#48C8F2", nrm_file="water_normal.jpg", nrm_strength=1.35, roughness=0.06, emission_hex="#2CA8E0", emission_strength=0.35, alpha=0.80, double_sided=True),
        "flower_pink": make_pbr_mat("Mat_FlowerPink", color_hex="#F47BA6", nrm_file="foliage_normal.jpg", rough_file="foliage_rough.jpg", roughness=0.70),
        "flag_red": make_pbr_mat("Mat_FlagRed", color_hex="#D84D4D", nrm_file="awning_red_normal.jpg", roughness=0.80, double_sided=True),
        "flag_blue": make_pbr_mat("Mat_FlagBlue", color_hex="#4A78C8", nrm_file="awning_blue_normal.jpg", roughness=0.80, double_sided=True),
        "flag_gold": make_pbr_mat("Mat_FlagGold", color_hex="#E8BA4C", nrm_file="awning_red_normal.jpg", roughness=0.78, double_sided=True),
    }

    build_ground_and_walls(col, M)
    build_fountain(col, M)

    # South approach shopfronts (Three.js z = +18 .. +24)
    build_house("Building_SW_Gate", (-12.8, -19.5, 0.0), math.radians(90), 7.8, 5.6, 7.6, M["roof_blue"], col, M, has_balcony=False, has_dormer=True)
    build_house("Building_SE_Gate", (12.8, -19.5, 0.0), math.radians(-90), 7.8, 5.6, 7.8, M["roof_red"], col, M, has_balcony=False, has_dormer=True)

    # Zone 1 Plaza Houses (all beveled, dormer, shutters, arched windows, facing inward!)
    build_house("Building_W1", (-15.0, -4.5, 0.0), math.radians(90), 8.2, 6.2, 8.2, M["roof_red"], col, M, has_balcony=True)
    build_house("Building_W2", (-14.4, 6.4, 0.0), math.radians(78), 7.6, 6.0, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True)
    build_house("Building_E1", (15.0, -4.5, 0.0), math.radians(-90), 8.4, 6.2, 8.6, M["roof_blue"], col, M, has_balcony=True)
    build_house("Building_E2", (14.4, 6.4, 0.0), math.radians(-78), 7.6, 6.0, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True)
    build_house("Building_NW", (-11.2, 15.8, 0.0), math.radians(18), 7.4, 5.8, 10.4, M["roof_red"], col, M, has_balcony=True)
    build_house("Building_NE", (11.2, 15.8, 0.0), math.radians(-18), 7.4, 5.8, 10.0, M["roof_blue"], col, M, has_balcony=True)

    # Zone 2 Extended Boulevard Facades flanking avenue (Three.js z = -26 .. -48!)
    build_house("Building_BV_W1", (-15.8, 28.0, 0.0), math.radians(90), 8.8, 5.6, 8.8, M["roof_red"], col, M, has_balcony=True)
    build_house("Building_BV_E1", (15.8, 28.0, 0.0), math.radians(-90), 8.8, 5.6, 9.0, M["roof_blue"], col, M, has_balcony=True)
    build_house("Building_BV_W2", (-15.8, 42.0, 0.0), math.radians(90), 9.0, 5.6, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True)
    build_house("Building_BV_E2", (15.8, 42.0, 0.0), math.radians(-90), 9.0, 5.6, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True)

    # Market stalls facing inward
    build_stall("Stall_Weapon", (-9.4, 1.2, 0.0), math.radians(90), M["awning_red"], M["cyber_cyan"], col, M)
    build_stall("Stall_Cafe", (9.4, 1.2, 0.0), math.radians(-90), M["awning_blue"], M["flag_gold"], col, M)

    build_jumbotron_arch(col, M)
    build_props(col, M)

    total_tris = 0
    for o in col.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
    print(f"AAA PLAZA STATS: objects={len(col.objects)}, total_tris={total_tris}")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_image_format='AUTO',
        use_selection=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"EXPORTED AAA PLAZA GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    render_qa(sc)
    print("AAA PLAZA QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
