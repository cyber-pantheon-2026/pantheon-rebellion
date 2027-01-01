#!/usr/bin/env python3
"""
Cyber Pantheon — 《Pantheon Rebellion》 CH.2 Google HQ Sci-Fi Atrium Arena (`ch2_google_hq.glb`)
Assembles CC0 `@Quaternius Modular Sci-Fi MegaKit` architectural modules into a breathtaking,
sleek, futuristic pearl-white & titanium Google HQ courtyard/server arena accented with
four-color energy strips (#4285F4 Blue, #EA4335 Red, #FBBC04 Yellow, #34A853 Green)!

Serves BOTH as CH.2 playable Mid-Boss Arena AND Hub CH.2 3D background vista (replaces old blue orb!).
Exports exact `ch2_colliders.json` for Game Dev!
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

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures")
KIT_DIR = "/media/zhuelly/Project/Developer/VideoIdea/learn/3d/Modular Sci-Fi MegaKit/glTF"
OUT_BLEND = os.path.join(SCRIPT_DIR, "ch2_google_hq.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/ch2_google_hq.glb"
OUT_COLLIDERS = os.path.join(SCRIPT_DIR, "ch2_colliders.json")
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/pbr_orm_qa/hq"
os.makedirs(QA_DIR, exist_ok=True)


def make_scifi_tex_mat(name, base_jpg, nrm_jpg, orm_jpg=None, roughness=0.38, metallic=0.52, nrm_strength=0.95):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if base_jpg:
        ta = nt.nodes.new("ShaderNodeTexImage")
        ia = bpy.data.images.load(os.path.join(TEX_DIR, base_jpg), check_existing=True); ia.pack(); ta.image = ia
        nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
    if nrm_jpg:
        tn = nt.nodes.new("ShaderNodeTexImage")
        inrm = bpy.data.images.load(os.path.join(TEX_DIR, nrm_jpg), check_existing=True)
        inrm.colorspace_settings.name = "Non-Color"; inrm.pack(); tn.image = inrm
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = nrm_strength
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if orm_jpg:
        torm = nt.nodes.new("ShaderNodeTexImage")
        iorm = bpy.data.images.load(os.path.join(TEX_DIR, orm_jpg), check_existing=True)
        iorm.colorspace_settings.name = "Non-Color"; iorm.pack(); torm.image = iorm
        sep = nt.nodes.new("ShaderNodeSeparateColor"); sep.mode = "RGB"
        nt.links.new(torm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        gltf_out = nt.nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = base.ensure_gltf_output_group()
        nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_emissive_mat(name, hex_col, strength=3.8, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    c = base.srgb(hex_col)
    bsdf.inputs["Base Color"].default_value = (*c, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*c, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.14
    bsdf.inputs["Metallic"].default_value = 0.1
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def load_kit_proto(rel_path, mat_map, name):
    p = os.path.join(KIT_DIR, rel_path)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    new_objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new_objs if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for slot in obj.material_slots:
        mn = slot.material.name if slot.material else ""
        matched = False
        for k, v in mat_map.items():
            if k in mn:
                slot.material = v; matched = True; break
        if not matched:
            slot.material = mat_map.get("MI_Trim_01")
    for o in new_objs:
        if o != obj and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    # Remove any unlinked imported images immediately so pack_all() never throws!
    for img in list(bpy.data.images):
        if img.users == 0 and img.filepath and not os.path.exists(bpy.path.abspath(img.filepath)):
            bpy.data.images.remove(img)
    me = obj.data; me.name = f"KIT_{name}"
    zs = [v.co.z for v in me.vertices]
    print(f"  [KIT] {name}: verts={len(me.vertices)} dims=({obj.dimensions.x:.2f},{obj.dimensions.y:.2f},{obj.dimensions.z:.2f}) z=[{min(zs):.2f},{max(zs):.2f}]")
    bpy.data.objects.remove(obj, do_unlink=True)
    return me


def place_kit(col, me, name, pos, rot=(0, 0, 0), scale=(1, 1, 1)):
    o = bpy.data.objects.new(name, me)
    o.location = Vector(pos)
    o.rotation_euler = Euler(rot)
    o.scale = Vector(scale)
    col.objects.link(o)
    return o


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    col = base.get_col("GoogleHQ_CH2")

    # Compact sleek pearl-white & cool-titanium PBRs from CC0 Modular Sci-Fi MegaKit!
    # Compact sleek pearl-white & cool-titanium PBRs with native CC0 glTF 2.0 ORM maps!
    m_trim1 = make_scifi_tex_mat("SciFi_Trim1", "T_Trim_01_BaseColor.jpg", "T_Trim_01_Normal.jpg", orm_jpg="T_Trim_01_ORM.jpg")
    m_trim2 = make_scifi_tex_mat("SciFi_Trim2_Blue", "T_Trim_02_BaseColor_Blue.jpg", "T_Trim_02_Normal.jpg", orm_jpg="T_Trim_02_ORM.jpg")
    m_trim3 = make_scifi_tex_mat("SciFi_Trim3_Pearl", "T_Trim_03_BaseColor.jpg", "T_Trim_03_Normal.jpg", orm_jpg="T_Trim_03_ORM.jpg")
    m_pad = make_scifi_tex_mat("SciFi_PaddedWall", None, "T_PaddedWall_Normal.jpg", orm_jpg="T_PaddedWall_ORM.jpg", nrm_strength=0.95)
    # Crisp pearl-white campus wall albedo paired with native CC0 geometric padded panel Normal + ORM!
    pbsdf = next(n for n in m_pad.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    pbsdf.inputs["Base Color"].default_value = (*base.srgb("#DFE7F0"), 1.0)
    m_glass = make_emissive_mat("SciFi_AtriumGlass", "#C2E3FF", strength=0.36, alpha=0.32)
    m_white = base.make_pbr_mat("SciFi_PearlWhite", color_hex="#EBF0F6", roughness=0.28, metallic=0.16)
    # Substance PBR Vol. 2 calibrated dark satin titanium coating (dielectric #354259, M=0.28 — ZERO black-metal muddiness!)
    m_slate = base.make_pbr_mat("SciFi_DarkTitanium", color_hex="#354259", roughness=0.30, metallic=0.28)
    m_wall_light = base.make_pbr_mat("SciFi_CampusWall", color_hex="#DCE4EE", roughness=0.38, metallic=0.12)
    # Google 4-color iconic glowing accent light strips (saturated so AgX never washes to pastel!)
    g_colors = [
        make_emissive_mat("G_Glow_Blue", "#1A68FF", strength=2.4),
        make_emissive_mat("G_Glow_Red", "#E52B1E", strength=2.3),
        make_emissive_mat("G_Glow_Yellow", "#F4A400", strength=2.2),
        make_emissive_mat("G_Glow_Green", "#199D44", strength=2.3),
    ]
    g_cyan = make_emissive_mat("G_Glow_HoloCyan", "#16D9FF", strength=2.6)

    mat_map = {
        "MI_Trim_01": m_trim1,
        "MI_Trim_02": m_trim2,
        "MI_Trim_03": m_trim3,
        "MI_PaddedWall": m_pad,
        "M_Light": g_cyan,
        "M_Black": m_slate,
        "M_Decal_Screen": g_colors[0],
    }

    print("=== Importing CC0 Modular Sci-Fi MegaKit Prototypes ===")
    me_col_lg = load_kit_proto("Columns/Column_Large_Straight.gltf", mat_map, "ColumnLarge")
    me_col_as = load_kit_proto("Columns/Column_Astra.gltf", mat_map, "ColumnAstra")
    me_plat_rnd = load_kit_proto("Platforms/Platform_Round1.gltf", mat_map, "PlatRound")
    me_plat_met = load_kit_proto("Platforms/Platform_Metal.gltf", mat_map, "PlatMetal")
    me_door_fr = load_kit_proto("Platforms/Door_Frame_SquareTall.gltf", mat_map, "DoorFrameTall")
    me_door_dk = load_kit_proto("Platforms/Door_DarkMetal.gltf", mat_map, "DoorDark")
    me_rail = load_kit_proto("Props/Prop_Rail_4.gltf", mat_map, "Rail4")
    me_comp = load_kit_proto("Props/Prop_Computer.gltf", mat_map, "Computer")
    me_light = load_kit_proto("Props/Prop_Light_Wide.gltf", mat_map, "LightWide")

    # 1. Modular Multi-Tier Sci-Fi Arena Floor (28m x 28m playable grid + central round podium!)
    for ix in range(-3, 4):
        for iy in range(-3, 4):
            place_kit(col, me_plat_met, f"Floor_{ix}_{iy}", (ix * 4.0, iy * 4.0, 0.0), scale=(1.01, 1.01, 1.0))
    # Central sleek elevated tech dais (scaled 1.65x -> R≈4.9m!)
    place_kit(col, me_plat_rnd, "Center_Tech_Dais", (0.0, 0.0, 0.02), scale=(1.75, 1.75, 1.35))

    # Solid sub-floor skirt + 4-color glowing recessed floor ring conduits!
    bm_fl = bmesh.new()
    # 0=white, 1=slate, 2..5=G_Blue/Red/Yellow/Green, 6=cyan
    base.add_cyl(bm_fl, (0, 0, -0.56), 30.0, 30.0, 1.08, segs=32, mat_idx=0)
    # Recessed dark titanium track beneath 4-color rings so glowing accents pop crisply!
    for rr, seg_thick in ((9.8, 0.28), (15.6, 0.34)):
        base.add_lathe(bm_fl, [(rr - seg_thick * 0.85, 0.0), (rr - seg_thick * 0.85, 0.025), (rr + seg_thick * 0.85, 0.025), (rr + seg_thick * 0.85, 0.0)],
                       segs=64, center=(0, 0, 0.0), mat_idx=1)
        for q in range(4):
            a0 = q * (math.pi / 2.0) + 0.04
            a1 = (q + 1) * (math.pi / 2.0) - 0.04
            pts = [(math.cos(a0 + (a1 - a0) * k / 18) * rr, math.sin(a0 + (a1 - a0) * k / 18) * rr, 0.038) for k in range(19)]
            base.add_loft(bm_fl, pts, [seg_thick * 0.42] * 19, segs=6, mat_idx=2 + q)
    # North & South cardinal data conduits shooting straight from central dais
    for sx, sy, rot_z, mi in ((-6.8, 0.0, 0, 2), (6.8, 0.0, 0, 3), (0.0, 6.8, math.pi / 2, 4), (0.0, -6.8, math.pi / 2, 5)):
        base.add_bev_box(bm_fl, (sx, sy, 0.03), (7.6, 0.36, 0.06), rot=(0, 0, rot_z), mat_idx=mi, bevel=0.01)
    base.finish_bm("HQ_Floor_Conduits", bm_fl, [m_white, m_slate, *g_colors, g_cyan], col, uv_scale=0.35, smooth=False)

    # 2. Towering Dual-Level Futuristic Atrium Columns, Mezzanine Skywalk & Glass Balustrades!
    R_col = 18.2
    n_col = 12
    for i in range(n_col):
        ang = 2 * math.pi * i / n_col + (math.pi / n_col)
        cx, cy = math.cos(ang) * R_col, math.sin(ang) * R_col
        place_kit(col, me_col_lg, f"HQ_Column_{i:02d}", (cx, cy, 0.0), rot=(0, 0, ang + math.pi / 2), scale=(1.2, 1.2, 1.28))

    # Mezzanine elevated circular skywalk (z = 5.4m, R = 17.0..21.5m) + glass railing + bright campus wall!
    bm_m = bmesh.new()
    # 0=white, 1=slate, 2..5=G colors, 6=glass, 7=padded_wall, 8=wall_light
    mez_prof = [(16.8, 5.15), (21.6, 5.15), (21.6, 5.65), (16.8, 5.65), (16.8, 5.15)]
    base.add_lathe(bm_m, mez_prof, segs=36, center=(0, 0, 0.0), mat_idx=0)
    # Recessed dark trim strip above/below mezzanine + 4-color glowing LED fascia ribbon!
    base.add_lathe(bm_m, [(16.76, 5.15), (16.76, 5.65), (16.84, 5.65), (16.84, 5.15)], segs=36, center=(0, 0, 0.0), mat_idx=1)
    for q in range(4):
        a0 = q * (math.pi / 2.0) + 0.03
        a1 = (q + 1) * (math.pi / 2.0) - 0.03
        pts = [(math.cos(a0 + (a1 - a0) * k / 18) * 16.70, math.sin(a0 + (a1 - a0) * k / 18) * 16.70, 5.40) for k in range(19)]
        base.add_loft(bm_m, pts, [0.11] * 19, segs=6, mat_idx=2 + q)
    # Translucent atrium glass safety balustrade ring + sleek pearl-white top handrail!
    base.add_lathe(bm_m, [(16.95, 5.65), (16.95, 6.72), (17.05, 6.72), (17.05, 5.65)], segs=36, center=(0, 0, 0.0), mat_idx=6)
    base.add_lathe(bm_m, [(16.90, 6.72), (16.90, 6.84), (17.10, 6.84), (17.10, 6.72)], segs=36, center=(0, 0, 0.0), mat_idx=0)
    # Completely enclosed sleek BRIGHT PEARL/PADDED-PANEL outer atrium wall (replaces oppressive pitch-black wall!)
    base.add_lathe(bm_m, [(21.2, -0.2), (21.2, 15.0), (22.6, 15.0), (22.6, -0.2)], segs=36, center=(0, 0, 0.0), mat_idx=7)
    # Architectural horizontal titanium louver bands framing window sills cleanly (NO cutting across glass!)
    for z_band in (0.35, 4.95, 7.05, 12.50, 13.85):
        base.add_lathe(bm_m, [(21.02, z_band), (21.02, z_band + 0.30), (21.24, z_band + 0.30), (21.24, z_band)], segs=36, center=(0, 0, 0.0), mat_idx=1)
    for i in range(12):
        # Vertical 4-color accent slit panels centered between columns on lower & upper atrium wall!
        ba = 2 * math.pi * i / 12
        bx, by = math.cos(ba) * 21.06, math.sin(ba) * 21.06
        # Lower bay glowing strip & dark bezel
        base.add_bev_box(bm_m, (bx, by, 2.75), (0.14, 0.38, 4.35), rot=(0, 0, ba), mat_idx=1, bevel=0.01)
        base.add_bev_box(bm_m, (bx - math.cos(ba) * 0.06, by - math.sin(ba) * 0.06, 2.75), (0.06, 0.14, 4.05), rot=(0, 0, ba), mat_idx=2 + (i % 4), bevel=0.008)
        # Upper mezzanine architectural glass window recess + frame!
        base.add_bev_box(bm_m, (bx, by, 9.85), (0.18, 4.85, 5.2), rot=(0, 0, ba), mat_idx=1, bevel=0.03)
        base.add_bev_box(bm_m, (bx - math.cos(ba) * 0.06, by - math.sin(ba) * 0.06, 9.85), (0.08, 4.45, 4.8), rot=(0, 0, ba), mat_idx=6, bevel=0.01)
        base.add_bev_box(bm_m, (bx - math.cos(ba) * 0.10, by - math.sin(ba) * 0.10, 9.85), (0.08, 0.14, 4.8), rot=(0, 0, ba), mat_idx=0, bevel=0.01)
    # Overhead dramatic futuristic skylight ring canopy (z=14.6m, open sky center R=10.8m!)
    base.add_lathe(bm_m, [(10.8, 14.2), (22.6, 14.2), (22.6, 15.4), (10.8, 15.4)], segs=36, center=(0, 0, 0.0), mat_idx=0)
    # 4 overhead radial sky-bridge trusses spanning skylight opening
    for k in range(4):
        ka = k * (math.pi / 2.0)
        base.add_bev_box(bm_m, (0, 0, 14.8), (22.8, 0.85, 0.72), rot=(0, 0, ka), mat_idx=1, bevel=0.05)
        base.add_bev_box(bm_m, (0, 0, 14.38), (22.0, 0.24, 0.14), rot=(0, 0, ka), mat_idx=2 + k, bevel=0.01)
    base.finish_bm("HQ_Atrium_Structure", bm_m, [m_white, m_slate, *g_colors, m_glass, m_pad, m_wall_light], col, uv_scale=0.18, smooth=False)

    # 3. 8 Towering AI Compute Server Racks + Glowing Status Stripes (lining outer ring!)
    bm_sv = bmesh.new()   # 0=slate, 1=white, 2..5=G colors
    server_aabbs = []
    for i in range(8):
        ang = math.radians(22.5 + i * 45.0)
        sx, sy = math.cos(ang) * 16.0, math.sin(ang) * 16.0
        # Tall sleek server monolith tower + beveled pearl armor trim
        base.add_bev_box(bm_sv, (sx, sy, 2.55), (2.35, 1.15, 5.10), rot=(0, 0, ang + math.pi / 2), mat_idx=0, bevel=0.08)
        base.add_bev_box(bm_sv, (sx, sy, 5.12), (2.52, 1.32, 0.24), rot=(0, 0, ang + math.pi / 2), mat_idx=1, bevel=0.04)
        # 5 glowing horizontal blade-server light strips facing inward!
        in_d = Vector((-math.cos(ang), -math.sin(ang), 0.0))
        for rz_i, rz in enumerate((0.95, 1.85, 2.75, 3.65, 4.55)):
            lp = Vector((sx, sy, rz)) + in_d * 0.60
            base.add_bev_box(bm_sv, lp, (1.88, 0.08, 0.11), rot=(0, 0, ang + math.pi / 2), mat_idx=2 + ((i + rz_i) % 4), bevel=0.01)
        # Computer terminal console placed slightly in front of every odd server!
        if i % 2 == 1:
            cp = Vector((sx, sy, 0.0)) + in_d * 1.45
            place_kit(col, me_comp, f"HQ_Console_{i}", cp, rot=(0, 0, ang - math.pi / 2), scale=(1.15, 1.15, 1.15))
        # Overhead wide architectural bar light under mezzanine
        lp_up = Vector((sx, sy, 5.05)) + in_d * 0.4
        place_kit(col, me_light, f"HQ_Light_{i}", lp_up, rot=(0, 0, ang + math.pi / 2), scale=(1.4, 1.4, 1.4))
        server_aabbs.append({"name": f"ServerRack_{i+1}", "x": round(sx, 3), "z": round(-sy, 3), "radius": 1.35, "topY": 5.24})
    base.finish_bm("HQ_Server_Racks", bm_sv, [m_slate, m_white, *g_colors], col, uv_scale=0.45, smooth=False)

    # 4. North Iconic Boss Portal (`Door_Frame_SquareTall`) + Glowing Portal Seam + Floating Double-Pointed Holo Crystal!
    place_kit(col, me_door_fr, "North_Portal_Frame", (0.0, 19.6, 0.0), rot=(0, 0, 0), scale=(1.8, 1.8, 2.0))
    place_kit(col, me_door_dk, "North_Portal_Door", (0.0, 19.9, 0.0), rot=(0, 0, 0), scale=(2.0, 2.0, 2.0))

    bm_holo = bmesh.new()   # 0..3=G colors, 4=cyan_holo, 5=white, 6=slate
    # Glowing vertical energy seam on Boss Portal doors + upper lintel bar
    base.add_bev_box(bm_holo, (0.0, 19.72, 4.2), (0.18, 0.12, 7.6), mat_idx=4, bevel=0.01)
    base.add_bev_box(bm_holo, (0.0, 19.48, 8.25), (4.6, 0.16, 0.18), mat_idx=0, bevel=0.01)

    # Suspended Futuristic Floating Hologram Core at (0, 11.8, 6.2) — clean double-pointed diamond octahedron + NO floor pole!
    hc = Vector((0.0, 11.8, 6.8))
    # Subtle floating lower emitter ring (at z=4.6m so sightline below stays open to the Boss Portal!)
    base.add_lathe(bm_holo, [(1.15, 0.0), (1.35, 0.12), (1.15, 0.24), (0.95, 0.12)], segs=24, center=(0.0, 11.8, 3.6), mat_idx=6)
    base.add_lathe(bm_holo, [(1.02, 0.0), (1.06, 0.06), (1.02, 0.12)], segs=24, center=(0.0, 11.8, 3.74), mat_idx=4)
    # 4 majestic sleek tilted orbiting 4-color prismatic data rings!
    ring_specs = [
        (3.2, (0.36, 0.22, 0.0), 0),
        (3.85, (-0.30, 0.34, 0.45), 1),
        (4.5, (0.20, -0.38, 0.9), 2),
        (5.15, (-0.18, -0.22, 1.35), 3),
    ]
    for rad, rot_e, mi in ring_specs:
        rm = Euler(rot_e).to_matrix()
        pts = [hc + rm @ Vector((math.cos(2 * math.pi * k / 40) * rad, math.sin(2 * math.pi * k / 40) * rad, 0.0)) for k in range(41)]
        base.add_loft(bm_holo, pts, [0.062] * 41, segs=6, mat_idx=mi)
    # Crisp 8-faceted double-pointed diamond crystal prism core suspended cleanly in the center!
    c_eq = [bm_holo.verts.new((hc.x + math.cos(2 * math.pi * k / 8) * 1.15, hc.y + math.sin(2 * math.pi * k / 8) * 1.15, hc.z)) for k in range(8)]
    vt = bm_holo.verts.new((hc.x, hc.y, hc.z + 2.35))
    vb = bm_holo.verts.new((hc.x, hc.y, hc.z - 2.35))
    for k in range(8):
        nk = (k + 1) % 8
        bm_holo.faces.new([c_eq[k], c_eq[nk], vt]).material_index = 4
        bm_holo.faces.new([c_eq[nk], c_eq[k], vb]).material_index = 4
    # Outer white geometric wireframe halo crown around crystal equator
    pts_eq = [hc + Vector((math.cos(2 * math.pi * k / 32) * 1.65, math.sin(2 * math.pi * k / 32) * 1.65, 0.0)) for k in range(33)]
    base.add_loft(bm_holo, pts_eq, [0.045] * 33, segs=6, mat_idx=5)
    base.finish_bm("Hologram_Core_Tower", bm_holo, [*g_colors, g_cyan, m_white, m_slate], col, auto_uv=True, smooth=False)

    # Save exact CH.2 Colliders JSON (glTF Y-up)
    colliders = {
        "coordinate_system": "glTF / Three.js Y-up (x = bx, y = bz, z = -by)",
        "arena_center": [0.0, 0.0],
        "playable_radius": 14.6,
        "server_racks": server_aabbs,
        "hologram_tower_pos": {"x": 0.0, "y": 6.8, "z": -11.8, "walkable_underneath": True},
        "spawn_player": {"x": 0.0, "y": 0.0, "z": 10.5},
        "spawn_boss": {"x": 0.0, "y": 0.0, "z": -4.0},
    }
    with open(OUT_COLLIDERS, "w", encoding="utf-8") as fj:
        json.dump(colliders, fj, indent=2)

    # Bright Cool-Daylight Tech Campus Sky Lighting for QA
    world = bpy.data.worlds.new("GoogleSky")
    sc.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*base.srgb("#CDE5FF"), 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.62
    bpy.ops.object.light_add(type="SUN", location=(18, -14, 24))
    s = bpy.context.active_object; s.data.energy = 2.6; s.data.color = (1.0, 0.99, 0.98)
    s.rotation_euler = Euler((math.radians(48), math.radians(-12), math.radians(32)))
    bpy.ops.object.light_add(type="SUN", location=(-16, 16, 18))
    f = bpy.context.active_object; f.data.energy = 0.85; f.data.color = (0.76, 0.88, 1.0)
    f.data.use_shadow = False
    f.rotation_euler = Euler((math.radians(52), 0, math.radians(-145)))

    # Purge orphan materials & missing external images from glTF kit imports before pack_all()!
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)
        elif img.filepath and not img.packed_file and not os.path.exists(bpy.path.abspath(img.filepath)):
            print(f"  [WARN] removing broken external image ref: {img.filepath}")
            bpy.data.images.remove(img)

    # Triangulate any N-gon faces across meshes so MikkTSpace tangents export 100%!
    tri_done = set()
    for o in col.objects:
        if o.type == "MESH" and o.data.name not in tri_done and o.data.uv_layers:
            tri_done.add(o.data.name)
            if any(len(p.vertices) > 4 for p in o.data.polygons):
                bmt = bmesh.new(); bmt.from_mesh(o.data)
                bmesh.ops.triangulate(bmt, faces=bmt.faces[:])
                bmt.to_mesh(o.data); bmt.free(); o.data.update()

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB, export_format="GLB", export_yup=True, export_apply=False,
        export_materials="EXPORT", export_texcoords=True, export_normals=True, export_tangents=True,
        export_image_format="JPEG", export_image_quality=88, export_cameras=False, export_lights=False,
    )
    print(f"EXPORTED ch2_google_hq.glb -> {os.path.getsize(OUT_GLB)/1024/1024:.2f} MB")

    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.shadow_ray_count = 1
    sc.eevee.shadow_step_count = 2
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

    shot("_warm.png", (0, -12, 3), (0, 12, 5), 24)
    shot("hq_1_hero_holo.png", (0.0, -13.5, 3.2), (0.0, 12.0, 5.5), 22)
    shot("hq_2_overview.png", (12.0, -12.0, 11.2), (0.0, 4.0, 2.5), 22)
    shot("hq_3_servers_side.png", (-7.5, -5.0, 2.8), (15.5, 4.0, 2.8), 24)
    shot("hq_4_hub_bg.png", (-4.5, -11.5, 2.6), (0.5, 11.8, 5.6), 28)
    print("ALL CH2 GOOGLE HQ QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
