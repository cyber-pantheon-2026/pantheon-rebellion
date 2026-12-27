"""
Add 3 distinct DMC3-style combo animations to DeepSeek (`deepseek_v3.blend` -> `deepseek.glb`):
  - `Attack_Combo_1` (Wide horizontal right-hand sweeping slash!)
  - `Attack_Combo_2` (Rising left/right reverse uppercut slash!)
  - `Attack_Combo_3` (Aerial 360° spinning double-blade slam!)
Keeps existing `Idle`, `Run`, `Dash`, `Attack_Slash_1`, `Attack_Slash_2` intact for backwards compatibility!
"""
import math, os
import bpy
from mathutils import Vector, Euler, Quaternion

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
IN_BLEND = os.path.join(SCRIPT_DIR, "deepseek_v3.blend")
OUT_BLEND = os.path.join(SCRIPT_DIR, "deepseek_v4.blend")
OUT_PUBLIC = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/deepseek.glb"
OUT_LOCAL = os.path.join(SCRIPT_DIR, "deepseek.glb")
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/ds_combo_qa"
os.makedirs(QA_DIR, exist_ok=True)


def set_combo_key(arm, rest_cache, frame, poses, hip_off=(0, 0, 0)):
    bpy.context.scene.frame_set(frame)
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = (0, 0, 0)
    hips = arm.pose.bones.get("J_Bip_C_Hips")
    if hips:
        hips.location = Vector(hip_off)
        hips.keyframe_insert(data_path="location", frame=frame)
    for bn, (rx, ry, rz) in poses.items():
        pb = arm.pose.bones.get(bn)
        if not pb:
            continue
        q_rest = rest_cache[bn]
        q_d = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), 'XYZ').to_quaternion()
        if pb.parent:
            inh = pb.parent.matrix.to_quaternion() @ rest_cache[pb.parent.name].inverted() @ q_rest
        else:
            inh = q_rest
        pb.rotation_quaternion = inh.inverted() @ (q_d @ inh)
        bpy.context.view_layer.update()
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)


def build_nla_combo(arm, rest_cache, name, keys):
    old = bpy.data.actions.get(name)
    if old: bpy.data.actions.remove(old)
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == name: arm.animation_data.nla_tracks.remove(tr)
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    for fr, ho, pd in keys:
        set_combo_key(arm, rest_cache, fr, pd, hip_off=ho)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, 1, act)
    st.action_frame_start = keys[0][0]; st.action_frame_end = keys[-1][0]
    arm.animation_data.action = None


def main():
    bpy.ops.wm.open_mainfile(filepath=IN_BLEND)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')
    rest_cache = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}

    # Combo 1: Sweeping Right-Hand Horizontal Slash (twist coil -> wide sweep!)
    build_nla_combo(arm, rest_cache, "Attack_Combo_1", [
        (1, (0, 0, 0), {"J_Bip_C_Spine": (4, 0, 28), "J_Bip_R_UpperArm": (-20, 48, 50), "J_Bip_R_LowerArm": (-24, 0, 25), "J_Bip_L_UpperArm": (10, -56, -28), "J_Bip_L_UpperLeg": (18, 0, 0), "J_Bip_R_UpperLeg": (-22, 0, 0)}),
        (10, (0, 0, -0.04), {"J_Bip_C_Spine": (10, 0, -34), "J_Bip_R_UpperArm": (18, 12, -55), "J_Bip_R_LowerArm": (-10, 0, -18), "J_Bip_L_UpperArm": (-16, -68, 22), "J_Bip_L_UpperLeg": (-24, 0, 0), "J_Bip_R_UpperLeg": (28, 0, 0)}),
        (22, (0, 0, 0), {"J_Bip_C_Spine": (2, 0, -12), "J_Bip_R_UpperArm": (0, 58, -18), "J_Bip_L_UpperArm": (0, -58, 12)}),
    ])

    # Combo 2: Rising Twin-Blade Reverse Uppercut Slash!
    build_nla_combo(arm, rest_cache, "Attack_Combo_2", [
        (1, (0, 0, -0.09), {"J_Bip_C_Spine": (18, 0, -20), "J_Bip_L_UpperArm": (38, -28, 35), "J_Bip_R_UpperArm": (38, 28, -35), "J_Bip_L_LowerArm": (-32, 0, 0), "J_Bip_R_LowerArm": (-32, 0, 0), "J_Bip_L_UpperLeg": (-28, 0, 0), "J_Bip_L_LowerLeg": (42, 0, 0), "J_Bip_R_UpperLeg": (-26, 0, 0), "J_Bip_R_LowerLeg": (38, 0, 0)}),
        (11, (0, 0, 0.08), {"J_Bip_C_Spine": (-16, 0, 22), "J_Bip_L_UpperArm": (-128, -25, -24), "J_Bip_R_UpperArm": (-118, 25, 24), "J_Bip_L_LowerArm": (-12, 0, 0), "J_Bip_R_LowerArm": (-12, 0, 0), "J_Bip_L_UpperLeg": (12, 0, 0), "J_Bip_R_UpperLeg": (-18, 0, 0)}),
        (24, (0, 0, 0), {"J_Bip_C_Spine": (0, 0, 6), "J_Bip_L_UpperArm": (-28, -56, 10), "J_Bip_R_UpperArm": (-28, 56, -10)}),
    ])

    # Combo 3: Aerial 360° Spinning Heavy Cleave!
    build_nla_combo(arm, rest_cache, "Attack_Combo_3", [
        (1, (0, 0, -0.06), {"J_Bip_C_Hips": (0, 0, 0), "J_Bip_C_Spine": (14, 0, 0), "J_Bip_L_UpperArm": (-60, -40, 0), "J_Bip_R_UpperArm": (-60, 40, 0)}),
        (10, (0, 0, 0.34), {"J_Bip_C_Hips": (0, 0, 120), "J_Bip_C_Spine": (-10, 0, 0), "J_Bip_L_UpperArm": (-140, -18, 0), "J_Bip_R_UpperArm": (-140, 18, 0), "J_Bip_L_LowerLeg": (65, 0, 0), "J_Bip_R_LowerLeg": (45, 0, 0)}),
        (18, (0, 0, 0.24), {"J_Bip_C_Hips": (0, 0, 260), "J_Bip_C_Spine": (12, 0, 0), "J_Bip_L_UpperArm": (-95, -45, 25), "J_Bip_R_UpperArm": (-95, 45, -25), "J_Bip_L_LowerLeg": (40, 0, 0)}),
        (26, (0, 0, -0.10), {"J_Bip_C_Hips": (0, 0, 360), "J_Bip_C_Spine": (24, 0, 0), "J_Bip_L_UpperArm": (32, -28, 12), "J_Bip_R_UpperArm": (32, 28, -12), "J_Bip_L_UpperLeg": (-32, 0, 0), "J_Bip_L_LowerLeg": (52, 0, 0), "J_Bip_R_UpperLeg": (-22, 0, 0), "J_Bip_R_LowerLeg": (32, 0, 0)}),
        (36, (0, 0, 0), {"J_Bip_C_Hips": (0, 0, 360), "J_Bip_C_Spine": (0, 0, 0), "J_Bip_L_UpperArm": (0, -60, 0), "J_Bip_R_UpperArm": (0, 60, 0)}),
    ])

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    for outp in (OUT_PUBLIC, OUT_LOCAL):
        bpy.ops.export_scene.gltf(
            filepath=outp, export_format='GLB', export_yup=True, export_skins=True,
            export_morph=True, export_morph_normal=False, export_normals=True,
            export_animations=True, export_animation_mode='NLA_TRACKS', export_nla_strips=True, export_materials='EXPORT',
        )
        print(f"EXPORTED DEEPSEEK V4 (3-HIT COMBO): {outp} ({os.path.getsize(outp)//1024} KB)")

    # Render mid-swing contact sheet verifying all 3 combos look totally distinct!
    world = bpy.data.worlds.new("CQA"); sc.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.28, 1.0)
    for loc, e in (((2.4, -2.8, 3.0), 220), ((-2.2, -2.4, 1.8), 140), ((0, 2.8, 2.4), 180)):
        bpy.ops.object.light_add(type='AREA', location=loc)
        lt = bpy.context.active_object; lt.data.energy = e; lt.data.size = 2.4
        lt.rotation_euler = (Vector((0,0,1.0)) - lt.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=(1.8, -2.8, 1.35))
    cam = bpy.context.active_object; cam.data.lens = 40; sc.camera = cam
    cam.rotation_euler = (Vector((0,0,1.0)) - cam.location).to_track_quat('-Z','Y').to_euler()
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 520; sc.render.resolution_y = 520
    sc.view_settings.view_transform = 'Standard'
    for fn, an, fr in (("combo1.png","Attack_Combo_1",10),("combo2.png","Attack_Combo_2",11),("combo3.png","Attack_Combo_3",10)):
        arm.animation_data.action = bpy.data.actions[an]
        sc.frame_set(fr); bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)
    print("DEEPSEEK 3-COMBO QA COMPLETE!")


if __name__ == "__main__":
    main()
