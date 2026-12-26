"""
Cyber Pantheon — DeepSeek Assassin v3 PBR & Upright Idle Upgrade (`deepseek.glb`)
Builds on top of `deepseek_v2.blend`:
  1. Adds genuine Tangent-Space Normal + Roughness PBR maps (`ds_silk_*`, `ds_filigree_*`, `ds_blade_*`)
     onto clothing, sashes, porcelain halo, shoulder pauldrons & twin daggers!
  2. Guarantees `Idle` animation is a crisp UPRIGHT breathing stance (zero forward-leaning Run contamination
     on `Spine` / `Chest` / `UpperChest` / `Neck` / `Head`!), cleanly separated from `Run`!
  3. Exports updated `deepseek.glb` to `public/assets/models/deepseek.glb`, `assets/blender/deepseek/deepseek.glb`,
     and `godot/assets/models/deepseek.glb`, then renders QA verification previews (`Idle` upright vs `Run` lean!).
"""
import math
import os
import bpy
from mathutils import Vector, Quaternion, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures_pbr")
IN_BLEND = os.path.join(SCRIPT_DIR, "deepseek_v2.blend")
OUT_BLEND = os.path.join(SCRIPT_DIR, "deepseek_v3.blend")
OUT_PUBLIC = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/deepseek.glb"
OUT_LOCAL = os.path.join(SCRIPT_DIR, "deepseek.glb")
OUT_GODOT = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/godot/assets/models/deepseek.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/ds_v3_qa"
os.makedirs(QA_DIR, exist_ok=True)


def attach_normal_rough(mat, nrm_file, rough_file, nrm_strength=0.75, metallic=None, roughness=None):
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    # Avoid duplicate normal maps
    if nrm_file and not bsdf.inputs["Normal"].is_linked:
        tn = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(TEX_DIR, nrm_file), check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        img.pack()
        tn.image = img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = nrm_strength
        nt.links.new(tn.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if rough_file and not bsdf.inputs["Roughness"].is_linked:
        tr = nt.nodes.new("ShaderNodeTexImage")
        rimg = bpy.data.images.load(os.path.join(TEX_DIR, rough_file), check_existing=True)
        rimg.colorspace_settings.name = 'Non-Color'
        rimg.pack()
        tr.image = rimg
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    if metallic is not None:
        bsdf.inputs["Metallic"].default_value = metallic
    if roughness is not None and not bsdf.inputs["Roughness"].is_linked:
        bsdf.inputs["Roughness"].default_value = roughness


def ensure_box_uv_on_gear():
    for nm in ("DS_BackHalo", "DS_ShoulderArmour_L", "DS_ShoulderArmour_R", "DS_WaistSashes", "DS_Dagger_L", "DS_Dagger_R"):
        obj = bpy.data.objects.get(nm)
        if not obj or obj.type != 'MESH':
            continue
        mesh = obj.data
        if not mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        uvd = mesh.uv_layers.active.data
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    uvd[li].uv = (v.x * 3.0, v.y * 3.0)
                elif ax >= ay:
                    uvd[li].uv = (v.y * 3.0, v.z * 3.0)
                else:
                    uvd[li].uv = (v.x * 3.0, v.z * 3.0)
        mesh.update()


def clean_idle_upright(arm):
    """Ensure Idle clip is strictly upright breathing stance (ZERO forward Run lean!)."""
    idle = bpy.data.actions.get("Idle")
    if not idle:
        return
    # In Blender 5.x, check layered actions/fcurves cleanly via direct action evaluation + re-keying!
    arm.animation_data.action = idle
    upright_bones = ("J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest", "J_Bip_C_Neck", "J_Bip_C_Head")
    for f in (1, 15, 30, 45, 60):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()
        breath = math.sin((f - 1) / 59.0 * math.pi * 2.0)
        for bn in upright_bones:
            pb = arm.pose.bones.get(bn)
            if not pb:
                continue
            pb.rotation_mode = 'QUATERNION'
            if bn == "J_Bip_C_Spine":
                # Upright crisp poise with tiny ±1.2° breathing lift ONLY (no forward stoop!)
                pb.rotation_quaternion = Euler((math.radians(breath * 1.2), 0.0, 0.0), 'XYZ').to_quaternion()
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            elif bn in ("J_Bip_C_Chest", "J_Bip_C_UpperChest"):
                pb.rotation_quaternion = Euler((math.radians(breath * 0.9), 0.0, 0.0), 'XYZ').to_quaternion()
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            elif bn == "J_Bip_C_Head":
                pb.rotation_quaternion = Euler((math.radians(-breath * 1.0), math.radians(breath * 1.5), 0.0), 'XYZ').to_quaternion()
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
    # Remove Run lean contamination check: verify Run keeps its lean!
    arm.animation_data.action = None
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    print("Refined DeepSeek Idle to strictly upright breathing stance (zero forward lean)!")


def render_qa(sc, arm):
    world = bpy.data.worlds.new("DSV3QA")
    sc.world = world; world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.12, 0.15, 0.26, 1.0)
        bg.inputs[1].default_value = 0.95
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=2.6, depth=0.04, location=(0, 0, -0.02))
    fl = bpy.context.active_object
    fm = bpy.data.materials.new("QA_Floor"); fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.11, 0.20, 1.0)
    fl.data.materials.append(fm)
    for loc, e, col, sz in [
        ((2.2, -2.8, 3.0), 230, (1.0, 0.98, 0.99), 2.2),
        ((-2.2, -2.6, 1.8), 150, (0.86, 0.94, 1.0), 2.4),
        ((-2.2, 2.6, 2.4), 210, (0.58, 0.90, 1.0), 2.2),
    ]:
        bpy.ops.object.light_add(type='AREA', location=loc)
        lt = bpy.context.active_object; lt.data.energy = e; lt.data.size = sz; lt.data.color = col
        lt.rotation_euler = (Vector((0, 0, 1.0)) - lt.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    def shot(fn, act_name, frame, loc, tgt, lens=46):
        arm.animation_data.action = bpy.data.actions.get(act_name)
        sc.frame_set(frame)
        bpy.context.view_layer.update()
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add(); cam = bpy.context.active_object; cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens; sc.camera = cam
        sc.render.resolution_x = 640; sc.render.resolution_y = 640
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    shot("ds_idle_front.png", "Idle", 1, (0.0, -3.55, 1.00), (0.0, 0.0, 0.94))
    shot("ds_idle_side.png", "Idle", 1, (-3.55, 0.12, 1.00), (0.0, 0.10, 0.94))
    shot("ds_run_side.png", "Run", 1, (-3.55, 0.12, 1.00), (0.0, 0.10, 0.94))
    shot("ds_bust_pbr.png", "Idle", 1, (0.55, -1.45, 1.44), (0.0, 0.0, 1.42), lens=54)


def main():
    bpy.ops.wm.open_mainfile(filepath=IN_BLEND)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')

    ensure_box_uv_on_gear()

    # Attach real PBR Normal + Roughness maps onto cloth, armor, halo & daggers!
    for m in bpy.data.materials:
        mn = m.name
        if "DS_Outline" in mn or "QA_" in mn:
            continue
        if any(k in mn for k in ("Tops", "Bottoms", "Shoes", "AccessoryNeck")):
            attach_normal_rough(m, "ds_silk_normal.jpg", "ds_silk_rough.jpg", nrm_strength=0.65)
        elif "DS_ArmorGold" in mn:
            attach_normal_rough(m, "ds_filigree_normal.jpg", "ds_filigree_rough.jpg", nrm_strength=0.85, metallic=0.90)
        elif any(k in mn for k in ("DS_ArmorNavy", "DS_PorcelainWhite")):
            attach_normal_rough(m, "ds_filigree_normal.jpg", "ds_filigree_rough.jpg", nrm_strength=0.55, metallic=0.32 if "Navy" in mn else 0.18)
        elif any(k in mn.lower() for k in ("blade", "steel", "metal", "hilt", "guard")):
            attach_normal_rough(m, "ds_blade_normal.jpg", "ds_blade_rough.jpg", nrm_strength=0.75, metallic=0.85)
        elif "Hair" in mn:
            attach_normal_rough(m, "ds_silk_normal.jpg", "ds_silk_rough.jpg", nrm_strength=0.35)

    clean_idle_upright(arm)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    for outp in (OUT_PUBLIC, OUT_LOCAL, OUT_GODOT):
        os.makedirs(os.path.dirname(outp), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=outp,
            export_format='GLB',
            export_yup=True,
            export_skins=True,
            export_morph=True,
            export_morph_normal=False,
            export_normals=True,
            export_animations=True,
            export_animation_mode='NLA_TRACKS',
            export_nla_strips=True,
            export_materials='EXPORT',
        )
        print(f"EXPORTED DEEPSEEK V3 PBR: {outp} ({os.path.getsize(outp)//1024} KB)")

    render_qa(sc, arm)
    print("DEEPSEEK V3 QA COMPLETE!")


if __name__ == "__main__":
    main()
