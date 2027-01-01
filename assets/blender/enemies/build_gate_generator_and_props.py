"""
Cyber Pantheon — 《Pantheon Rebellion》 Polish-2:
  1. Brand-new Zone 2 Destructible Laser Gate Energy Generator (`prop_gate_generator.glb`)
  2. Weathered Aged-Oak refresh for `prop_wood_barrel.glb` & `prop_wood_crate.glb`
"""
import math
import os
import sys
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)
import build_enemies_and_props as base

OUT_DIR = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/pbr_orm_qa/enemies"
os.makedirs(QA_DIR, exist_ok=True)


def build_gate_generator():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_armor = base.make_mat("Gen_ArmorSlate", albedo="mech_armor_albedo.jpg", nrm="mech_armor_normal.jpg", orm="mech_armor_orm.jpg", nrm_strength=0.38)
    m_dark = base.make_mat("Gen_FrameDark", "#323A4C", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.20)
    m_hazard = base.make_mat("Gen_Hazard", albedo="hazard_stripe_albedo.jpg", roughness=0.58, metallic=0.12)
    m_copper = base.make_mat("Gen_Copper", "#E6A284", nrm="iron_normal.jpg", orm="metal_pure_orm.jpg", nrm_strength=0.16)
    m_red = base.make_mat("Gen_EnergyRed", "#FF2444", emission_hex="#FF1A3A", emission_strength=5.0, roughness=0.08)
    mats = [m_armor, m_dark, m_hazard, m_copper, m_red]

    bm = bmesh.new()
    # Heavy beveled octagonal grounded plinth + hazard stripe collar ring
    base.add_cyl(bm, (0, 0, 0.14), 0.72, 0.66, 0.28, segs=8, mat_idx=1)
    base.add_cyl(bm, (0, 0, 0.32), 0.62, 0.56, 0.12, segs=8, mat_idx=2)
    base.add_cyl(bm, (0, 0, 0.44), 0.48, 0.44, 0.16, segs=8, mat_idx=0)
    # 4 Heavy ground anchor foot clamps
    for i in range(4):
        a = i * math.pi / 2.0 + math.pi / 4.0
        ca, sa = math.cos(a), math.sin(a)
        base.add_bev_box(bm, (ca * 0.68, sa * 0.68, 0.14), (0.30, 0.24, 0.26), rot=(0, 0, a), mat_idx=0, bevel=0.025)
        base.add_cyl(bm, (ca * 0.76, sa * 0.76, 0.28), 0.045, 0.045, 0.06, segs=6, mat_idx=3)

    # Bottom magnetic emitter dish + copper coil rings
    base.add_cyl(bm, (0, 0, 0.56), 0.36, 0.28, 0.12, segs=12, mat_idx=3)
    base.add_cyl(bm, (0, 0, 0.64), 0.22, 0.20, 0.08, segs=12, mat_idx=1)

    # 3 Diagonal armored containment pylons framing the glowing red reactor crystal!
    for i in range(3):
        a = i * (2 * math.pi / 3.0)
        ca, sa = math.cos(a), math.sin(a)
        # Lower armored fin angled outward then rising vertically
        base.add_bev_box(bm, (ca * 0.46, sa * 0.46, 0.88), (0.18, 0.22, 0.84), rot=(0, math.radians(-16), a), mat_idx=0, bevel=0.025)
        base.add_bev_box(bm, (ca * 0.44, sa * 0.44, 1.38), (0.15, 0.18, 0.58), rot=(0, math.radians(18), a), mat_idx=1, bevel=0.02)
        # Glowing red status strip on each pylon
        base.add_bev_box(bm, (ca * 0.54, sa * 0.54, 0.90), (0.04, 0.07, 0.48), rot=(0, math.radians(-16), a), mat_idx=4, bevel=0.008)
        # Copper power conduit looping base -> pylon
        base.add_cyl(bm, (ca * 0.54, sa * 0.54, 0.48), 0.036, 0.036, 0.38, segs=8, mat_idx=3)

    # Top magnetic cap dome + emitter spire + red warning beacon tip
    base.add_cyl(bm, (0, 0, 1.62), 0.36, 0.42, 0.16, segs=8, mat_idx=1)
    base.add_cyl(bm, (0, 0, 1.76), 0.32, 0.18, 0.18, segs=8, mat_idx=0)
    base.add_cyl(bm, (0, 0, 1.96), 0.07, 0.03, 0.28, segs=8, mat_idx=3)
    base.add_sph(bm, (0, 0, 2.12), 0.075, segs=1, mat_idx=4)

    base.finish_mesh("Gate_Generator_Body", bm, mats, uv_scale=1.2, smooth=False)

    # Separate named `Gen_Core` crystal so frontend Game Dev can spin/pulse/shatter it independently!
    bmc = bmesh.new()
    top_v = bmc.verts.new((0, 0, 1.48))
    bot_v = bmc.verts.new((0, 0, 0.72))
    ring = [bmc.verts.new((math.cos(i * math.pi / 3.0) * 0.21, math.sin(i * math.pi / 3.0) * 0.21, 1.10)) for i in range(6)]
    for i in range(6):
        i2 = (i + 1) % 6
        bmc.faces.new([ring[i], ring[i2], top_v]).material_index = 0
        bmc.faces.new([ring[i2], ring[i], bot_v]).material_index = 0
    base.finish_mesh("Gen_Core", bmc, [m_red], uv_scale=1.0, smooth=False)

    base.triangulate_scene_meshes()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRIPT_DIR, "prop_gate_generator.blend"))
    outp = os.path.join(OUT_DIR, "prop_gate_generator.glb")
    bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', export_yup=True, export_materials='EXPORT', export_tangents=True, export_image_format='JPEG', export_image_quality=88)
    print(f"EXPORTED GATE GENERATOR: {outp} ({os.path.getsize(outp)//1024} KB)")

    # Render QA shot
    sc = bpy.context.scene
    w = bpy.data.worlds.new("GenQA"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.14, 0.22, 1.0)
    for lpos, en in (((2.6, -3.2, 3.0), 220), ((-2.4, -2.0, 2.2), 140), ((0, 3.0, 2.4), 160)):
        bpy.ops.object.light_add(type='AREA', location=lpos)
        lt = bpy.context.active_object; lt.data.energy = en; lt.data.size = 2.0
        lt.rotation_euler = (Vector((0, 0, 1.05)) - lt.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.camera_add(location=(1.85, -2.55, 1.48))
    cam = bpy.context.active_object
    cam.rotation_euler = (Vector((0, 0, 1.02)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 38; sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 640; sc.render.resolution_y = 640
    sc.render.filepath = os.path.join(QA_DIR, "p2_8_gate_generator.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_gate_generator()
    # Also rebuild barrel & crate so weathered aged-oak albedo packs straight into both GLBs!
    base.build_wood_crate()
    base.build_wood_barrel()
    print("GATE GENERATOR + WEATHERED PROPS COMPLETE!")
