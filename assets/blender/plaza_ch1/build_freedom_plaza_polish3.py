#!/usr/bin/env python3
"""
Cyber Pantheon — 《Pantheon Rebellion》 Freedom Plaza POLISH-3 Edition (`freedom_plaza.glb`)
Upgrades directly over Polish-2 based on F3 real-engine debug screenshots:
  1. Seals South & North Iron Gate side gaps 100% with thick solid medieval ashlar masonry
     wing walls joining iron gate piers seamlessly to SW/SE & BV_W2/E2 buildings (ZERO grass leaks!).
  2. Replaces ALL ugly icosphere blob trees (12 plaza planter trees + 20 exterior country-road trees)
     with CC0 Quaternius `Stylized Nature MegaKit` real-branch + layered leaf-card trees
     (`CommonTree_1..5.gltf`, `Pine_1..2.gltf`) using compressed 512px bark + RGBA alpha-masked leaves!
  3. Upgrades cobblestone & mandala floor PBR with deep crevice AO, strong Normal depth, and
     pedestrian-worn specular Roughness (0.42–0.88) for warm Mondstadt dusk light bounce.
  4. Exports exact world-space glTF Y-up AABB collider table (`plaza_colliders.json`) covering
     buildings, wing walls, low walls, planters (with topY), benches (with topY), fountain,
     and market stalls (counter base vs overhead awning minY..maxY!).
"""
import json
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
import build_freedom_plaza_polish2 as p2

NATURE_GLTF = "/media/zhuelly/Project/Developer/VideoIdea/learn/3d/Stylized Nature MegaKit/glTF"
NATURE_TEX = os.path.join(SCRIPT_DIR, "textures_pbr", "nature")
OUT_BLEND = os.path.join(SCRIPT_DIR, "freedom_plaza_polish3.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/freedom_plaza.glb"
OUT_COLLIDERS = os.path.join(SCRIPT_DIR, "plaza_colliders.json")
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/plaza_polish3_qa"
os.makedirs(QA_DIR, exist_ok=True)


def b2g_box(cx, cy, cz, sx, sy, sz):
    """Convert Blender Z-up box (center, size) to glTF/Three.js Y-up AABB: (x, y, z) = (xb, zb, -yb)."""
    min_xb, max_xb = cx - sx * 0.5, cx + sx * 0.5
    min_yb, max_yb = cy - sy * 0.5, cy + sy * 0.5
    min_zb, max_zb = cz - sz * 0.5, cz + sz * 0.5
    return {
        "minX": round(min_xb, 3), "maxX": round(max_xb, 3),
        "minY": round(min_zb, 3), "maxY": round(max_zb, 3),
        "minZ": round(-max_yb, 3), "maxZ": round(-min_yb, 3),
    }


def make_alpha_leaf_mat(name, png_name, tint=(0.94, 1.0, 0.88)):
    """Alpha-masked double-sided stylized leaf card material (preserves PNG alpha on GLB AUTO export!)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.72
    bsdf.inputs["Specular IOR Level"].default_value = 0.25

    t = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(os.path.join(NATURE_TEX, png_name), check_existing=True)
    img.pack()
    t.image = img
    # Multiply gentle warm-green tint so leaves harmonize with Mondstadt golden dusk lighting
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
    nt.links.new(t.outputs["Color"], mix.inputs["A"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    # Hard alpha clip (glTF MASK, alphaCutoff=0.45)
    nt.links.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
    mat.surface_render_method = "DITHERED"
    mat.use_backface_culling = False
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_bark_mat():
    mat = bpy.data.materials.new("Mat_NatureBark")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    ta = nt.nodes.new("ShaderNodeTexImage")
    ia = bpy.data.images.load(os.path.join(NATURE_TEX, "Bark_NormalTree.jpg"), check_existing=True)
    ia.pack(); ta.image = ia
    nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    inrm = bpy.data.images.load(os.path.join(NATURE_TEX, "Bark_NormalTree_Normal.jpg"), check_existing=True)
    inrm.colorspace_settings.name = "Non-Color"
    inrm.pack(); tn.image = inrm
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.90
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def load_nature_prototypes(mat_bark, mat_leaf, mat_pine):
    """Import CC0 Stylized Nature MegaKit tree meshes once, normalize base Z=0, assign shared compact mats."""
    protos = {}
    for key, fn, is_pine in [
        ("CT1", "CommonTree_1.gltf", False),
        ("CT2", "CommonTree_2.gltf", False),
        ("CT3", "CommonTree_3.gltf", False),
        ("CT4", "CommonTree_4.gltf", False),
        ("CT5", "CommonTree_5.gltf", False),
        ("P1", "Pine_1.gltf", True),
        ("P2", "Pine_2.gltf", True),
    ]:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(NATURE_GLTF, fn))
        new_objs = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new_objs if o.type == "MESH"]
        # Join multi-part mesh cleanly if >1
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        if len(meshes) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        # Re-assign compact shared bark & alpha-masked leaf materials
        for slot in obj.material_slots:
            mn = slot.material.name.lower() if slot.material else ""
            if "bark" in mn:
                slot.material = mat_bark
            elif "pine" in mn or is_pine:
                slot.material = mat_pine
            else:
                slot.material = mat_leaf
        # Compute height & normalize so base Z == 0 and height == 1.0 unit
        zs = [v.co.z for v in obj.data.vertices]
        zmin, zmax = min(zs), max(zs)
        h = max(0.01, zmax - zmin)
        for v in obj.data.vertices:
            v.co.z -= zmin
        obj.data.update()
        # Clean stray empty parents
        for o in new_objs:
            if o != obj and o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        obj.name = f"PROTO_{key}"
        protos[key] = (obj.data, h)
        # Remove prototype object (keep mesh data block!)
        bpy.data.objects.remove(obj, do_unlink=True)
        print(f"  LOADED CC0 {fn:20s} tris={len(protos[key][0].polygons)} raw_h={h:.2f}m")
    return protos


def place_tree(col, protos, key, name, pos, target_h, rot_z):
    me, raw_h = protos[key]
    sc = target_h / raw_h
    obj = bpy.data.objects.new(name, me)
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((0.0, 0.0, rot_z))
    obj.scale = Vector((sc, sc, sc))
    col.objects.link(obj)
    return obj


def build_gate_wing_walls_sealed(col, M):
    """
    Completely seal South & North Iron Gate flanking gaps (`media_1798299604991_12d4bdc5.jpg`)
    with thick solid medieval ashlar masonry walls, stone coping & pitched tile roof caps!
    """
    bm = bmesh.new()
    # 0=stone, 1=stone_trim, 2=roof_red
    wing_specs = [
        # SOUTH GATE LEFT/RIGHT FLANKING MASONRY (connects y=-27.5 gate curtain to SW/SE_Gate y=-23.4 & closes west/east sides!)
        (-13.8, -24.8, 9.2, 6.2, 7.6),
        (13.8, -24.8, 9.2, 6.2, 7.6),
        (-7.6, -26.2, 4.6, 3.2, 7.6),   # Solid abutment flush behind South gate piers!
        (7.6, -26.2, 4.6, 3.2, 7.6),
        (-16.2, -20.5, 3.2, 9.4, 6.8),  # Seals behind SW_Gate outer corner!
        (16.2, -20.5, 3.2, 9.4, 6.8),   # Seals behind SE_Gate outer corner!
        # NORTH GATE LEFT/RIGHT FLANKING MASONRY (connects y=56.0 gate towers to BV_W2/E2!)
        (-13.4, 51.6, 8.8, 10.6, 8.8),
        (13.4, 51.6, 8.8, 10.6, 8.8),
        (-7.9, 54.4, 4.2, 4.2, 9.6),    # Flush masonry abutment behind North gate piers!
        (7.9, 54.4, 4.2, 4.2, 9.6),
    ]
    aabb_list = []
    for cx, cy, sx, sy, sz in wing_specs:
        base.add_bev_box(bm, (cx, cy, sz * 0.5), (sx, sy, sz), mat_idx=0, bevel=0.07)
        base.add_bev_box(bm, (cx, cy, sz + 0.16), (sx + 0.34, sy + 0.34, 0.32), mat_idx=1, bevel=0.04)
        # Stepped crenelations along top wall edge facing plaza
        n_mer = max(2, int(sx // 2.0))
        for k in range(n_mer):
            mx = (cx - sx * 0.5 + 1.0) + k * ((sx - 2.0) / max(1, n_mer - 1)) if n_mer > 1 else cx
            base.add_bev_box(bm, (mx, cy, sz + 0.64), (1.05, sy * 0.34, 0.68), mat_idx=1, bevel=0.04)
        aabb_list.append({"name": f"GateWing_{cx:+.1f}_{cy:+.1f}", **b2g_box(cx, cy, sz * 0.5, sx, sy, sz)})

    base.finish_bm("Gate_Side_Seal_Walls", bm, [M["stone"], M["stone_trim"], M["roof_red"]], col, uv_scale=0.32, smooth=False)
    return aabb_list


def build_planters_flowers_and_cc0_trees(col, M, protos):
    """Red-brick planters, tilled soil, real flowers + CC0 Stylized Nature MegaKit trees!"""
    bm_pl = bmesh.new()   # 0=red_brick, 1=stone_trim, 2=soil
    bm_fl = bmesh.new()   # 0=foliage, 1=flower_pink, 2=flag_gold, 3=flower_red, 4=gold, 5=flower_violet
    bm_bn = bmesh.new()   # benches: 0=iron, 1=wood_light

    bench_aabbs = []
    for bi, (bx, by, rz) in enumerate(((-5.4, 0.0, math.pi / 2), (5.4, 0.0, -math.pi / 2), (0.0, -6.2, 0.0))):
        base.add_bev_box(bm_bn, (bx, by, 0.44), (1.92, 0.56, 0.11), rot=(0, 0, rz), mat_idx=1, bevel=0.025)
        base.add_bev_box(bm_bn, (bx - math.sin(rz) * 0.24, by + math.cos(rz) * 0.24, 0.78), (1.92, 0.10, 0.44),
                         rot=(math.radians(-12), 0, rz), mat_idx=1, bevel=0.02)
        for ls in (-0.75, 0.75):
            base.add_bev_box(bm_bn, (bx + math.cos(rz) * ls, by + math.sin(rz) * ls, 0.22), (0.12, 0.50, 0.44),
                             rot=(0, 0, rz), mat_idx=0, bevel=0.02)
        # Accurate rotated AABB in Blender space -> glTF Y-up
        if abs(math.sin(rz)) > 0.7:
            sx, sy = 0.62, 1.94
        else:
            sx, sy = 1.94, 0.62
        d = b2g_box(bx, by, 0.50, sx, sy, 1.00)
        d["name"] = f"Bench_{bi+1}"
        d["topY"] = 0.50  # seat surface height for jumping on benches!
        bench_aabbs.append(d)
    base.finish_bm("Plaza_Benches", bm_bn, [M["iron"], M["wood_light"]], col, uv_scale=0.5)

    # 12 Plaza / Boulevard Octagonal Tree Planters + CC0 Quaternius Trees!
    tree_spots = [
        (-11.8, -12.4, 1.04, "CT1", 6.2), (11.8, -12.4, 1.00, "CT2", 6.0),
        (-10.6, 8.8, 1.02, "CT3", 6.4),   (10.6, 8.8, 1.00, "CT4", 6.2),
        (-10.4, 13.8, 0.94, "CT2", 5.8),  (10.4, 13.8, 0.96, "CT5", 6.0),
        (-9.6, 25.0, 1.15, "CT1", 7.2),   (9.6, 25.0, 1.18, "CT3", 7.4),
        (-9.6, 39.0, 1.12, "CT4", 7.0),   (9.6, 39.0, 1.16, "CT2", 7.2),
        (-9.6, 52.0, 1.22, "CT5", 7.6),   (9.6, 52.0, 1.18, "CT1", 7.4),
    ]
    oct_planters = []
    for ti, (tx, ty, sc, pkey, th) in enumerate(tree_spots):
        base.add_lathe(bm_pl, [(1.36 * sc, 0.0), (1.42 * sc, 0.44), (1.20 * sc, 0.44)], segs=12, center=(tx, ty, 0.0), mat_idx=0)
        base.add_lathe(bm_pl, [(1.48 * sc, 0.44), (1.50 * sc, 0.56), (1.20 * sc, 0.56), (1.18 * sc, 0.44)], segs=12, center=(tx, ty, 0.0), mat_idx=1)
        base.add_cyl(bm_pl, (tx, ty, 0.42), 1.22 * sc, 1.22 * sc, 0.08, segs=12, mat_idx=2)
        place_tree(col, protos, pkey, f"Plaza_Tree_{ti+1:02d}", (tx, ty, 0.40), th, rot_z=(ti * 1.17) % (2 * math.pi))
        for fi in range(8):
            fa = fi * math.pi / 4.0 + ti * 0.4
            fx, fy = tx + math.cos(fa) * 0.82 * sc, ty + math.sin(fa) * 0.82 * sc
            p2.add_leaf_tuft(bm_fl, (fx, fy, 0.46), scale=0.85 * sc, n_blades=6, mat_idx=0, seed=ti * 30 + fi)
            p2.add_blossom(bm_fl, (fx, fy, 0.46), r_pet=0.068, mat_petal=(1, 2, 3, 5)[fi % 4],
                           mat_core=4, mat_stem=0, stem_h=0.20)
        rad = 1.48 * sc
        d = b2g_box(tx, ty, 0.28, rad * 2.0, rad * 2.0, 0.56)
        d["name"] = f"Planter_Oct_{ti+1:02d}"; d["radius"] = round(rad, 3); d["topY"] = 0.56
        oct_planters.append(d)

    # 4 Raised Corner Rectangular Red-Brick Flower Beds
    rng_f = random.Random(777)
    rect_planters = []
    for bi, (px, py) in enumerate(((-4.8, -12.6), (4.8, -12.6), (-8.0, 7.6), (8.0, 7.6))):
        base.add_bev_box(bm_pl, (px, py, 0.24), (2.76, 1.24, 0.48), mat_idx=0, bevel=0.03)
        for sx in (-1.34, 1.34):
            base.add_bev_box(bm_pl, (px + sx, py, 0.54), (0.22, 1.40, 0.14), mat_idx=1, bevel=0.025)
        for sy in (-0.58, 0.58):
            base.add_bev_box(bm_pl, (px, py + sy, 0.54), (2.88, 0.22, 0.14), mat_idx=1, bevel=0.025)
        base.add_bev_box(bm_pl, (px, py, 0.46), (2.52, 0.98, 0.10), mat_idx=2, bevel=0.01)
        for k in range(12):
            ox, oy = rng_f.uniform(-1.05, 1.05), rng_f.uniform(-0.34, 0.34)
            p2.add_leaf_tuft(bm_fl, (px + ox, py + oy, 0.51), scale=rng_f.uniform(0.85, 1.30),
                             n_blades=7, mat_idx=0, seed=bi * 100 + k)
        for k in range(22):
            ox, oy = rng_f.uniform(-1.08, 1.08), rng_f.uniform(-0.36, 0.36)
            p2.add_blossom(bm_fl, (px + ox, py + oy, 0.51), r_pet=rng_f.uniform(0.055, 0.082),
                           mat_petal=(1, 2, 3, 5)[(k + bi) % 4], mat_core=4, mat_stem=0, stem_h=rng_f.uniform(0.18, 0.34))
        d = b2g_box(px, py, 0.305, 2.90, 1.40, 0.61)
        d["name"] = f"Planter_Rect_{bi+1}"; d["topY"] = 0.61
        rect_planters.append(d)

    base.finish_bm("Plaza_Planters", bm_pl, [M["red_brick"], M["stone_trim"], M["soil"]], col, uv_scale=0.68, smooth=False)
    base.finish_bm("Plaza_Flowers", bm_fl,
                   [M["foliage"], M["flower_pink"], M["flag_gold"], M["flower_red"], M["gold"], M["flower_violet"]],
                   col, uv_scale=1.0, smooth=False)

    # Festive bunting & alchemy pedestal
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

    # Replace Exterior Country Road Vista Trees with CC0 Stylized Nature MegaKit Oaks & Pines!
    old_vt = bpy.data.objects.get("Exterior_Vista_Trees")
    if old_vt:
        bpy.data.objects.remove(old_vt, do_unlink=True)
    # Remove any old sphere trees, keep roadside stone bollards
    bm_bol = bmesh.new()
    rng_v = random.Random(909)
    for i in range(10):
        t = (i + 0.4) / 10.0
        ry = 59.0 + t * 62.0
        rc = math.sin(t * 2.4) * 5.2
        for sgn in (-1, 1):
            fx = rc + sgn * 4.8
            base.add_bev_box(bm_bol, (fx, ry, 0.55), (0.38, 0.38, 1.10), mat_idx=0, bevel=0.04)
            tx = rc + sgn * rng_v.uniform(6.5, 15.5)
            ty = ry + rng_v.uniform(-2.2, 2.2)
            pkey = ("P1", "CT3", "P2", "CT5")[(i + (0 if sgn < 0 else 2)) % 4]
            th = rng_v.uniform(8.2, 12.2) if pkey.startswith("P") else rng_v.uniform(7.5, 10.8)
            place_tree(col, protos, pkey, f"Vista_Tree_{i}_{'L' if sgn<0 else 'R'}", (tx, ty, 0.0), th, rng_v.uniform(0, 6.28))
    base.finish_bm("Exterior_Road_Bollards", bm_bol, [M["stone_trim"]], col, uv_scale=0.35, smooth=False)

    return bench_aabbs, oct_planters, rect_planters


def measure_stall_parts(obj):
    """Measure exact glTF Y-up AABB for counter body vs overhead red/blue awning!"""
    mw = obj.matrix_world
    awn_pts, base_pts = [], []
    # Awning material index == 2 in base.build_stall
    awn_vs = {vi for poly in obj.data.polygons if poly.material_index == 2 for vi in poly.vertices}
    for v in obj.data.vertices:
        w = mw @ v.co
        pt = (w.x, w.z, -w.y)  # glTF Y-up
        if v.index in awn_vs:
            awn_pts.append(pt)
        elif w.z <= 1.45:
            base_pts.append(pt)
    def to_aabb(pts):
        return {
            "minX": round(min(p[0] for p in pts), 3), "maxX": round(max(p[0] for p in pts), 3),
            "minY": round(min(p[1] for p in pts), 3), "maxY": round(max(p[1] for p in pts), 3),
            "minZ": round(min(p[2] for p in pts), 3), "maxZ": round(max(p[2] for p in pts), 3),
        }
    return {"name": obj.name, "counter": to_aabb(base_pts), "awning": to_aabb(awn_pts)}


def measure_obj_aabb(obj):
    mw = obj.matrix_world
    pts = [(mw @ Vector(c)) for c in obj.bound_box]
    gpts = [(p.x, p.z, -p.y) for p in pts]
    return {
        "name": obj.name,
        "minX": round(min(p[0] for p in gpts), 3), "maxX": round(max(p[0] for p in gpts), 3),
        "minY": round(min(p[1] for p in gpts), 3), "maxY": round(max(p[1] for p in gpts), 3),
        "minZ": round(min(p[2] for p in gpts), 3), "maxZ": round(max(p[2] for p in gpts), 3),
    }


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = base.get_col("FreedomPlazaPolish3")

    # Stronger Normal + AO + pedestrian-worn Roughness (0.42–0.88) on cobble & mosaic!
    M = {
        "cobble": base.make_pbr_mat("Mat_Cobble", "cobble_albedo.jpg", nrm_file="cobble_normal.jpg", rough_file="cobble_rough.jpg", nrm_strength=1.55),
        "mosaic": base.make_pbr_mat("Mat_CenterMosaic", "mosaic_albedo.jpg", nrm_file="mosaic_normal.jpg", rough_file="mosaic_rough.jpg", nrm_strength=1.35),
        "fountain_stone": base.make_pbr_mat("Mat_FountainStone", "fountain_stone_albedo.jpg", nrm_file="fountain_stone_normal.jpg", rough_file="fountain_stone_rough.jpg", nrm_strength=0.85),
        "red_brick": base.make_pbr_mat("Mat_RedBrick", "red_brick_albedo.jpg", nrm_file="red_brick_normal.jpg", rough_file="red_brick_rough.jpg", nrm_strength=1.15),
        "soil": base.make_pbr_mat("Mat_GardenSoil", "soil_albedo.jpg", nrm_file="soil_normal.jpg", rough_file="soil_rough.jpg", nrm_strength=1.15),
        "dirt_road": base.make_pbr_mat("Mat_DirtRoad", "dirt_road_albedo.jpg", nrm_file="dirt_road_normal.jpg", rough_file="dirt_road_rough.jpg", nrm_strength=0.90),
        "plaster": base.make_pbr_mat("Mat_Plaster", "plaster_albedo.jpg", nrm_file="plaster_normal.jpg", rough_file="plaster_rough.jpg", nrm_strength=0.60),
        "stone": base.make_pbr_mat("Mat_StoneAshlar", "stone_albedo.jpg", nrm_file="stone_normal.jpg", rough_file="stone_rough.jpg", nrm_strength=1.10),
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

    mat_bark = make_bark_mat()
    mat_leaf = make_alpha_leaf_mat("Mat_NatureLeaves", "Leaves_NormalTree_C.png", tint=(0.94, 1.0, 0.84))
    mat_pine = make_alpha_leaf_mat("Mat_NaturePine", "Leaf_Pine_C.png", tint=(0.82, 0.94, 0.80))
    print("=== Loading CC0 Stylized Nature MegaKit Tree Prototypes ===")
    protos = load_nature_prototypes(mat_bark, mat_leaf, mat_pine)

    base.build_ground_and_walls(col, M)
    p2.build_fountain_polish2(col, M)

    b_objs = [
        p2.build_house_polish2("Building_SW_Gate", (-12.8, -19.5, 0.0), math.radians(90), 7.8, 5.6, 7.6, M["roof_blue"], col, M, has_balcony=False, has_dormer=True),
        p2.build_house_polish2("Building_SE_Gate", (12.8, -19.5, 0.0), math.radians(-90), 7.8, 5.6, 7.8, M["roof_red"], col, M, has_balcony=False, has_dormer=True),
        p2.build_house_polish2("Building_W1", (-15.0, -4.5, 0.0), math.radians(90), 8.2, 6.2, 8.2, M["roof_red"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_W2", (-14.4, 6.4, 0.0), math.radians(78), 7.6, 6.0, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True),
        p2.build_house_polish2("Building_E1", (15.0, -4.5, 0.0), math.radians(-90), 8.4, 6.2, 8.6, M["roof_blue"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_E2", (14.4, 6.4, 0.0), math.radians(-78), 7.6, 6.0, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True),
        p2.build_house_polish2("Building_NW", (-11.2, 15.8, 0.0), math.radians(18), 7.4, 5.8, 10.4, M["roof_red"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_NE", (11.2, 15.8, 0.0), math.radians(-18), 7.4, 5.8, 10.0, M["roof_blue"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_BV_W1", (-15.8, 28.0, 0.0), math.radians(90), 8.8, 5.6, 8.8, M["roof_red"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_BV_E1", (15.8, 28.0, 0.0), math.radians(-90), 8.8, 5.6, 9.0, M["roof_blue"], col, M, has_balcony=True),
        p2.build_house_polish2("Building_BV_W2", (-15.8, 42.0, 0.0), math.radians(90), 9.0, 5.6, 9.6, M["roof_blue"], col, M, has_balcony=True, has_tower=True),
        p2.build_house_polish2("Building_BV_E2", (15.8, 42.0, 0.0), math.radians(-90), 9.0, 5.6, 9.2, M["roof_red"], col, M, has_balcony=True, has_tower=True),
    ]

    st_w = base.build_stall("Stall_Weapon", (-9.4, 1.2, 0.0), math.radians(90), M["awning_red"], M["cyber_cyan"], col, M)
    st_c = base.build_stall("Stall_Cafe", (9.4, 1.2, 0.0), math.radians(-90), M["awning_blue"], M["flag_gold"], col, M)
    for st in (st_w, st_c):
        awn_vs = {vi for poly in st.data.polygons if poly.material_index == 2 for vi in poly.vertices}
        for vi in awn_vs:
            st.data.vertices[vi].co.z += 0.22
        st.data.update()

    base.build_jumbotron_arch(col, M)
    p2.build_ornate_streetlamps(col, M)
    p2.build_courtyard_gap_sealers(col, M)
    p2.build_enclosed_skyline_and_iron_gate(col, M)
    gate_wing_aabbs = build_gate_wing_walls_sealed(col, M)
    bench_aabbs, oct_planters, rect_planters = build_planters_flowers_and_cc0_trees(col, M, protos)

    bpy.context.view_layer.update()

    # Exact glTF Y-up world-space collider export for Game Dev!
    colliders = {
        "coordinate_system": "glTF / Three.js Y-up (x = blender_x, y = blender_z, z = -blender_y)",
        "buildings": [measure_obj_aabb(o) for o in b_objs],
        "gate_wing_walls": gate_wing_aabbs,
        "low_walls": [
            {"name": "Zone1_SouthParapet_L", **b2g_box(-9.6, -15.6, 0.55, 11.3, 0.78, 1.10), "topY": 1.10},
            {"name": "Zone1_SouthParapet_R", **b2g_box(9.6, -15.6, 0.55, 11.3, 0.78, 1.10), "topY": 1.10},
            {"name": "Boulevard_LowWall_L", **b2g_box(-11.8, 35.5, 0.77, 0.85, 39.2, 1.54), "topY": 1.54},
            {"name": "Boulevard_LowWall_R", **b2g_box(11.8, 35.5, 0.77, 0.85, 39.2, 1.54), "topY": 1.54},
        ],
        "iron_gates": [
            {"name": "South_Iron_Gate", **b2g_box(0.0, -27.3, 3.8, 11.2, 0.4, 7.6)},
            {"name": "North_Iron_Gate", **b2g_box(0.0, 55.5, 3.81, 8.04, 0.45, 7.62)},
        ],
        "fountain": {"name": "Plaza_Fountain", "centerX": 0.0, "centerZ": 0.0, "radius": 3.46, "basinTopY": 1.06},
        "planters_rect": rect_planters,
        "planters_oct": oct_planters,
        "benches": bench_aabbs,
        "stalls": [measure_stall_parts(st_w), measure_stall_parts(st_c)],
    }
    with open(OUT_COLLIDERS, "w", encoding="utf-8") as fj:
        json.dump(colliders, fj, indent=2)
    print(f"WROTE EXACT COLLIDERS -> {OUT_COLLIDERS}")

    total_tris = sum((o.data.calc_loop_triangles() or len(o.data.loop_triangles)) for o in col.objects if o.type == "MESH")
    print(f"POLISH-3 PLAZA STATS: objects={len(col.objects)}, total_tris={total_tris}")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    # CRITICAL: export_image_format='AUTO' preserves RGBA alpha on CC0 leaf PNGs while keeping JPEG on opaque walls!
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=False,
        export_materials="EXPORT", export_texcoords=True, export_normals=True,
        export_image_format="AUTO",
        export_cameras=False, export_lights=False,
    )
    print(f"EXPORTED POLISH-3 PLAZA: {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024/1024:.2f} MB)")

    # Golden Dusk QA Lighting matching 《星界叛逆》 mood!
    world = bpy.data.worlds.new("DuskSky")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*base.srgb("#E8A482"), 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
    bpy.ops.object.light_add(type="SUN", location=(22, -16, 18))
    sun = bpy.context.active_object
    sun.data.energy = 4.2; sun.data.color = (1.0, 0.78, 0.56)
    sun.rotation_euler = Euler((math.radians(66), math.radians(-18), math.radians(40)))
    bpy.ops.object.light_add(type="SUN", location=(-18, 22, 16))
    fill = bpy.context.active_object
    fill.data.energy = 1.0; fill.data.color = (0.64, 0.76, 1.0)
    fill.rotation_euler = Euler((math.radians(55), 0, math.radians(-140)))

    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 960
    sc.render.resolution_y = 540
    sc.view_settings.view_transform = "AgX"

    def shot(fn, loc, tgt, lens=28):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object; cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens; sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    # Warm-up frame
    shot("_warmup.png", (0.0, -14.0, 4.0), (0.0, 2.0, 2.0), lens=26)
    # 5 targeted QA renders matching ALL 3 user screenshots!
    shot("p3_1_south_gate_sealed.png", (-2.0, -19.5, 2.2), (-10.5, -24.5, 2.4), lens=30)
    shot("p3_2_north_gate_sealed.png", (0.0, 41.0, 2.8), (0.0, 62.0, 3.6), lens=28)
    shot("p3_3_trees_and_planter.png", (-3.2, -5.0, 2.6), (-11.2, 10.2, 3.4), lens=26)
    shot("p3_4_floor_dusk_spec.png", (-2.0, -10.5, 2.1), (-7.2, -1.5, 0.05), lens=34)
    shot("p3_5_overview.png", (10.5, -16.5, 11.5), (-1.5, 5.5, 1.8), lens=24)
    print("ALL 5 POLISH-3 QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
