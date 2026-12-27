#!/usr/bin/env python3
"""
Retarget commercial Mixamo FBX animations onto DeepSeek v4 (deepseek_v4.blend)
using exact world-space quaternion delta transfer (roll-independent, zero twist).

Outputs:
  - deepseek_v5.blend
  - deepseek.glb (synced to both assets/blender/deepseek/ and public/assets/models/)
  - QA contact sheet tiles in scratch/mixamo_qa/ds_*.png
"""
import math
import os
import shutil
import bpy
from mathutils import Vector, Quaternion, Matrix

BLEND_IN = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/deepseek/deepseek_v4.blend"
BLEND_OUT = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/deepseek/deepseek_v5.blend"
GLB_LOCAL = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/deepseek/deepseek.glb"
GLB_PUBLIC = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/deepseek.glb"
ANIM_ROOT = "/media/zhuelly/Project/Developer/VideoIdea/learn/anims"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/mixamo_qa"

# Ordered top-down (parent before child) so quaternion propagation is exact.
BONE_MAP = [
    ("J_Bip_C_Hips", "mixamorig:Hips"),
    ("J_Bip_C_Spine", "mixamorig:Spine"),
    ("J_Bip_C_Chest", "mixamorig:Spine1"),
    ("J_Bip_C_UpperChest", "mixamorig:Spine2"),
    ("J_Bip_C_Neck", "mixamorig:Neck"),
    ("J_Bip_C_Head", "mixamorig:Head"),
    # Arms (fingers kept gripped around dual daggers intentionally!)
    ("J_Bip_L_Shoulder", "mixamorig:LeftShoulder"),
    ("J_Bip_L_UpperArm", "mixamorig:LeftArm"),
    ("J_Bip_L_LowerArm", "mixamorig:LeftForeArm"),
    ("J_Bip_L_Hand", "mixamorig:LeftHand"),
    ("J_Bip_R_Shoulder", "mixamorig:RightShoulder"),
    ("J_Bip_R_UpperArm", "mixamorig:RightArm"),
    ("J_Bip_R_LowerArm", "mixamorig:RightForeArm"),
    ("J_Bip_R_Hand", "mixamorig:RightHand"),
    # Legs
    ("J_Bip_L_UpperLeg", "mixamorig:LeftUpLeg"),
    ("J_Bip_L_LowerLeg", "mixamorig:LeftLeg"),
    ("J_Bip_L_Foot", "mixamorig:LeftFoot"),
    ("J_Bip_L_ToeBase", "mixamorig:LeftToeBase"),
    ("J_Bip_R_UpperLeg", "mixamorig:RightUpLeg"),
    ("J_Bip_R_LowerLeg", "mixamorig:RightLeg"),
    ("J_Bip_R_Foot", "mixamorig:RightFoot"),
    ("J_Bip_R_ToeBase", "mixamorig:RightToeBase"),
]

# Clip specs: (action_name, fbx_rel_path, xy_mode, trim_start_offset, trim_end_offset, mirror_dash)
# xy_mode:
#   "loop"   = linearly subtract (end-start) XY drift, keep natural pelvis sway, starts & ends at 0
#   "pin"    = subtract frame0 XY offset and clamp drift smoothly (or linear subtract if huge travel)
CLIPS = [
    ("Idle", "Sword and Shield Pack/sword and shield idle.fbx", "loop", 0, 0),
    ("Run", "Sword and Shield Pack/sword and shield run.fbx", "loop", 0, 0),
    ("Jump", "Sword and Shield Pack/sword and shield jump (2).fbx", "loop", 0, 0),
    ("Attack_Combo_1", "Sword and Shield Pack/sword and shield slash.fbx", "loop", 0, 0),
    ("Attack_Combo_2", "Sword and Shield Pack/sword and shield slash (3).fbx", "loop", 0, 0),
    ("Attack_Combo_3", "Sword and Shield Pack/sword and shield slash (4).fbx", "loop", 0, 0),
    ("Ultimate", "Sword and Shield Pack/sword and shield slash (2).fbx", "loop", 0, 0),
    ("Hit", "Sword and Shield Pack/sword and shield impact (2).fbx", "loop", 0, 0),
]

# Legacy aliases so existing Three.js callers remain compatible
ALIASES = [
    ("Attack_Slash_1", "Attack_Combo_1"),
    ("Attack_Slash_2", "Attack_Combo_2"),
]

TAIL_BONES = ["DS_Tail_01", "DS_Tail_02", "DS_Tail_03", "DS_Tail_04"]


def norm_quat(mat3):
    return mat3.to_3x3().normalized().to_quaternion()


def load_mixamo_into_temp(fbx_path):
    """Import FBX cleanly and return (armature_obj, action, f0, f1)."""
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=fbx_path)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    arm_src = next(o for o in new_objs if o.type == "ARMATURE")
    act_src = new_acts[0]
    f0 = int(round(act_src.frame_range[0]))
    f1 = int(round(act_src.frame_range[1]))
    return arm_src, act_src, f0, f1, new_objs, new_acts


def delete_temp_objects(new_objs, new_acts):
    for o in new_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a, do_unlink=True)


def set_finger_grip(arm_dst):
    """Natural dagger-holding curl on both hands (slightly looser than hard fist)."""
    curl = {
        "Index": (0.55, 0.72, 0.50),
        "Middle": (0.62, 0.78, 0.55),
        "Ring": (0.66, 0.80, 0.58),
        "Little": (0.68, 0.78, 0.55),
        "Thumb": (0.25, 0.35, 0.25),
    }
    for side, sgn in (("L", -1.0), ("R", 1.0)):
        for finger, angs in curl.items():
            for idx, ang in enumerate(angs, start=1):
                bname = f"J_Bip_{side}_{finger}{idx}"
                pb = arm_dst.pose.bones.get(bname)
                if not pb:
                    continue
                pb.rotation_mode = "QUATERNION"
                if finger == "Thumb":
                    q = Quaternion(Vector((0.0, 1.0, 0.0)), sgn * ang * 0.6) @ Quaternion(
                        Vector((0.0, 0.0, 1.0)), sgn * ang * 0.8
                    )
                else:
                    # VRoid fingers lie along +/-X; curl downward toward palm (-Z)
                    q = Quaternion(Vector((0.0, 1.0, 0.0)), sgn * ang)
                pb.rotation_quaternion = q


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))


def retarget_clip(arm_dst, action_name, fbx_rel, xy_mode, keep_existing_tail_amp=0.06):
    fbx_path = os.path.join(ANIM_ROOT, fbx_rel)
    print(f"[DeepSeek] Retargeting {action_name} <- {fbx_rel}")
    arm_src, act_src, f0, f1, new_objs, new_acts = load_mixamo_into_temp(fbx_path)

    # Ensure source arm plays its imported action cleanly
    if not arm_src.animation_data:
        arm_src.animation_data_create()
    arm_src.animation_data.action = act_src
    if hasattr(act_src, "slots") and len(act_src.slots) > 0:
        arm_src.animation_data.action_slot = act_src.slots[0]

    # Precompute world rest quaternions
    q_src_arm_w = norm_quat(arm_src.matrix_world)
    q_dst_arm_w = norm_quat(arm_dst.matrix_world)
    q_dst_arm_w_inv = q_dst_arm_w.inverted()
    m_dst_arm_inv = arm_dst.matrix_world.inverted()

    src_rest_w = {}
    dst_rest_w = {}
    dst_rest_rel_inv = {}
    for dst_name, src_name in BONE_MAP:
        sb = arm_src.data.bones.get(src_name)
        db = arm_dst.data.bones.get(dst_name)
        if not sb or not db:
            raise RuntimeError(f"Missing bone pair: {dst_name} <- {src_name}")
        src_rest_w[src_name] = q_src_arm_w @ norm_quat(sb.matrix_local)
        dst_rest_w[dst_name] = q_dst_arm_w @ norm_quat(db.matrix_local)
        if db.parent:
            m_rel = db.parent.matrix_local.inverted() @ db.matrix_local
        else:
            m_rel = db.matrix_local
        dst_rest_rel_inv[dst_name] = norm_quat(m_rel).inverted()

    # Rest hip heights (world Z)
    src_hips_rest_w = arm_src.matrix_world @ arm_src.data.bones["mixamorig:Hips"].head_local
    dst_hips_rest_w = arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_C_Hips"].head_local
    hip_scale = dst_hips_rest_w.z / src_hips_rest_w.z

    # Sample source hips positions at f0 and f1 for linear drift stripping
    scene = bpy.context.scene
    scene.frame_set(f0)
    p_hips_0 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
    scene.frame_set(f1)
    p_hips_1 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
    total_drift_xy = Vector((p_hips_1.x - p_hips_0.x, p_hips_1.y - p_hips_0.y, 0.0))

    # Build fresh target action starting at frame 1
    new_act = bpy.data.actions.new(name=action_name)
    if not arm_dst.animation_data:
        arm_dst.animation_data_create()
    arm_dst.animation_data.action = new_act
    reset_pose(arm_dst)
    set_finger_grip(arm_dst)

    # Pre-keyframe gripped fingers at frame 1 so they stay curled throughout
    for side in ("L", "R"):
        for finger in ("Index", "Middle", "Ring", "Little", "Thumb"):
            for idx in (1, 2, 3):
                pb = arm_dst.pose.bones.get(f"J_Bip_{side}_{finger}{idx}")
                if pb:
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=1)

    dst_hips_db = arm_dst.data.bones["J_Bip_C_Hips"]
    dst_hips_mat_inv = dst_hips_db.matrix_local.inverted()

    prev_q = {}
    n_frames = f1 - f0 + 1
    min_foot_z_list = []

    for i, f_src in enumerate(range(f0, f1 + 1)):
        f_dst = i + 1
        scene.frame_set(f_src)
        t_norm = i / max(1, f1 - f0)

        # Compute pose quaternions top-down without calling view_layer.update() per bone
        pose_arm_q = {}
        for dst_name, src_name in BONE_MAP:
            spb = arm_src.pose.bones[src_name]
            dpb = arm_dst.pose.bones[dst_name]
            db = arm_dst.data.bones[dst_name]

            q_src_pose_w = q_src_arm_w @ norm_quat(spb.matrix)
            q_delta_w = q_src_pose_w @ src_rest_w[src_name].inverted()
            q_dst_pose_w = q_delta_w @ dst_rest_w[dst_name]
            q_dst_arm = q_dst_arm_w_inv @ q_dst_pose_w

            if db.parent and db.parent.name in pose_arm_q:
                q_parent_arm = pose_arm_q[db.parent.name]
            elif db.parent:
                q_parent_arm = norm_quat(db.parent.matrix_local)
            else:
                q_parent_arm = Quaternion((1.0, 0.0, 0.0, 0.0))

            q_local = q_parent_arm.inverted() @ q_dst_arm
            q_basis = dst_rest_rel_inv[dst_name] @ q_local
            q_basis.normalize()

            if dst_name in prev_q and prev_q[dst_name].dot(q_basis) < 0.0:
                q_basis.negate()
            prev_q[dst_name] = q_basis.copy()
            pose_arm_q[dst_name] = q_dst_arm

            dpb.rotation_mode = "QUATERNION"
            dpb.rotation_quaternion = q_basis
            dpb.keyframe_insert(data_path="rotation_quaternion", frame=f_dst)

        # Hips translation (in-place XY + scaled Z)
        p_src_w = arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head
        d_xy = Vector((p_src_w.x - p_hips_0.x, p_src_w.y - p_hips_0.y, 0.0)) - total_drift_xy * t_norm
        # Keep subtle sway in X/Y relative to rest hips
        target_x = dst_hips_rest_w.x + d_xy.x * hip_scale
        target_y = dst_hips_rest_w.y + d_xy.y * hip_scale
        target_z = dst_hips_rest_w.z + (p_src_w.z - src_hips_rest_w.z) * hip_scale
        p_dst_arm = m_dst_arm_inv @ Vector((target_x, target_y, target_z))

        hips_pb = arm_dst.pose.bones["J_Bip_C_Hips"]
        hips_pb.location = dst_hips_mat_inv @ p_dst_arm
        hips_pb.keyframe_insert(data_path="location", frame=f_dst)

        # Subtle alive whale-tail sway
        for ti, tb in enumerate(TAIL_BONES):
            tpb = arm_dst.pose.bones.get(tb)
            if not tpb:
                continue
            tpb.rotation_mode = "QUATERNION"
            phase = t_norm * math.pi * 2.0 + ti * 0.55
            if action_name in ("Run", "Dash"):
                amp = 0.20 + ti * 0.04
                pitch = 0.16 if ti == 0 else 0.05
            elif action_name.startswith("Attack") or action_name == "Ultimate":
                amp = 0.24 + ti * 0.05
                pitch = 0.10 if ti == 0 else 0.04
            else:
                amp = keep_existing_tail_amp + ti * 0.02
                pitch = 0.03
            qt = Quaternion(Vector((0.0, 0.0, 1.0)), math.sin(phase) * amp) @ Quaternion(
                Vector((1.0, 0.0, 0.0)), pitch
            )
            tpb.rotation_quaternion = qt
            tpb.keyframe_insert(data_path="rotation_quaternion", frame=f_dst)

        # Sample foot height periodically for ground-offset check
        if i % max(1, n_frames // 8) == 0:
            bpy.context.view_layer.update()
            lz = (arm_dst.matrix_world @ arm_dst.pose.bones["J_Bip_L_ToeBase"].head).z
            rz = (arm_dst.matrix_world @ arm_dst.pose.bones["J_Bip_R_ToeBase"].head).z
            min_foot_z_list.append(min(lz, rz))

    # Ground-check adjustment: DeepSeek's toe bone head sits ~0.075m above shoe sole at rest.
    # Keep foot clearance accurate by measuring actual rest toe height vs lowest sampled toe height.
    rest_toe_z = min(
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_L_ToeBase"].head_local).z,
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_R_ToeBase"].head_local).z,
    )
    if min_foot_z_list:
        lowest_toe_z = min(min_foot_z_list)
        # If animation drops toes significantly below rest floor line (0.04m buffer), lift Hips Z gently.
        dz_fix = (rest_toe_z - 0.015) - lowest_toe_z if lowest_toe_z < (rest_toe_z - 0.025) else 0.0
        # Also if floating far above ground in non-Jump clips (e.g. Run/Idle/Hit/Combo1-2), drop gently.
        if dz_fix == 0.0 and action_name not in ("Jump", "Attack_Combo_3") and lowest_toe_z > rest_toe_z + 0.03:
            dz_fix = (rest_toe_z + 0.005) - lowest_toe_z
        if abs(dz_fix) > 0.005:
            print(f"  -> Ground Z adjust: {dz_fix:+.3f}m (lowest_toe={lowest_toe_z:.3f}, rest_toe={rest_toe_z:.3f})")
            # Apply constant shift along hips local vector corresponding to world +Z
            loc_delta = dst_hips_mat_inv.to_3x3() @ (m_dst_arm_inv.to_3x3() @ Vector((0.0, 0.0, dz_fix)))
            for f_dst in range(1, n_frames + 1):
                scene.frame_set(f_dst)
                arm_dst.pose.bones["J_Bip_C_Hips"].location += loc_delta
                arm_dst.pose.bones["J_Bip_C_Hips"].keyframe_insert(data_path="location", frame=f_dst)

    print(f"  -> Baked {action_name}: {n_frames} frames ({(n_frames-1)/30:.2f}s)")
    delete_temp_objects(new_objs, new_acts)
    return new_act


def setup_render(scene, width=480, height=480):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    # Bright studio background so silhouette, legs, halo, daggers read clearly
    if not scene.world:
        scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.16, 0.20, 0.28, 1.0)
        bg.inputs["Strength"].default_value = 1.15

    # Remove old QA lights/cam
    for o in list(bpy.data.objects):
        if o.name.startswith("QA_"):
            bpy.data.objects.remove(o, do_unlink=True)

    # Studio 3-point lights
    for name, loc, energy, color in [
        ("QA_Key", (2.5, -3.2, 3.6), 4.0, (1.0, 0.98, 0.95)),
        ("QA_Fill", (-2.6, -2.0, 2.2), 2.2, (0.78, 0.88, 1.0)),
        ("QA_Rim", (0.0, 3.4, 2.8), 3.0, (0.55, 0.82, 1.0)),
    ]:
        ldata = bpy.data.lights.new(name, type="SUN" if name == "QA_Key" else "POINT")
        ldata.energy = energy if name == "QA_Key" else energy * 45.0
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        bpy.context.collection.objects.link(lobj)

    # Subtle floor grid disc for ground contact QA
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.8, fill_type="NGON", location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "QA_Floor"
    mat = bpy.data.materials.new("QA_FloorMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.28, 0.33, 0.42, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.85
    fl.data.materials.append(mat)

    cdata = bpy.data.cameras.new("QA_Cam")
    cdata.lens = 38.0
    cobj = bpy.data.objects.new("QA_Cam", cdata)
    cobj.location = (1.95, -3.15, 1.38)
    direction = Vector((0.0, 0.0, 0.88)) - cobj.location
    cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cobj)
    scene.camera = cobj


def main():
    os.makedirs(QA_DIR, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
    scene = bpy.context.scene
    scene.render.fps = 30
    arm_dst = bpy.data.objects["Armature"]

    # Keep existing procedural Dash action safely as a sharp forward assassin dash!
    dash_act = bpy.data.actions.get("Dash")
    if dash_act:
        dash_act.use_fake_user = True
        print("[DeepSeek] Preserving existing Dash action:", dash_act.frame_range)

    # Clear old NLA tracks and non-Dash actions
    if not arm_dst.animation_data:
        arm_dst.animation_data_create()
    while arm_dst.animation_data.nla_tracks:
        arm_dst.animation_data.nla_tracks.remove(arm_dst.animation_data.nla_tracks[0])
    for act in list(bpy.data.actions):
        if act.name != "Dash":
            bpy.data.actions.remove(act, do_unlink=True)

    baked = {}
    if dash_act:
        baked["Dash"] = dash_act

    for action_name, fbx_rel, xy_mode, _, _ in CLIPS:
        act = retarget_clip(arm_dst, action_name, fbx_rel, xy_mode)
        act.use_fake_user = True
        baked[action_name] = act

    # Add aliases pointing to independent copies so GLB exports cleanly named clips
    for alias_name, src_name in ALIASES:
        dup = baked[src_name].copy()
        dup.name = alias_name
        dup.use_fake_user = True
        baked[alias_name] = dup

    # Render QA tiles BEFORE pushing into NLA (drive directly via action)
    setup_render(scene)
    qa_shots = [
        ("Idle", 0.25),
        ("Run", 0.30),
        ("Jump", 0.50),
        ("Dash", 0.45),
        ("Attack_Combo_1", 0.42),
        ("Attack_Combo_2", 0.46),
        ("Attack_Combo_3", 0.52),
        ("Ultimate", 0.38),
        ("Hit", 0.35),
    ]
    for shot_name, frac in qa_shots:
        act = baked[shot_name]
        arm_dst.animation_data.action = act
        if hasattr(act, "slots") and len(act.slots) > 0:
            arm_dst.animation_data.action_slot = act.slots[0]
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
        f_mid = int(round(f0 + (f1 - f0) * frac))
        scene.frame_set(f_mid)
        out_png = os.path.join(QA_DIR, f"ds_{shot_name}.png")
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        print(f"  [QA] Rendered {shot_name} f={f_mid}/{f1} -> {out_png}")

    # Remove QA helper objects before saving & exporting
    for o in list(bpy.data.objects):
        if o.name.startswith("QA_"):
            bpy.data.objects.remove(o, do_unlink=True)

    # Push all actions onto clean NLA tracks (export order)
    arm_dst.animation_data.action = None
    export_order = [
        "Idle",
        "Run",
        "Jump",
        "Dash",
        "Attack_Slash_1",
        "Attack_Slash_2",
        "Attack_Combo_1",
        "Attack_Combo_2",
        "Attack_Combo_3",
        "Ultimate",
        "Hit",
    ]
    for name in export_order:
        act = baked[name]
        tr = arm_dst.animation_data.nla_tracks.new()
        tr.name = name
        strip = tr.strips.new(name=name, start=1, action=act)
        if hasattr(act, "slots") and len(act.slots) > 0:
            strip.action_slot = act.slots[0]
        tr.mute = False

    # Reset frame & pose
    scene.frame_set(1)
    reset_pose(arm_dst)

    # Save blend
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    print(f"[DeepSeek] Saved {BLEND_OUT}")

    # Export GLB
    bpy.ops.export_scene.gltf(
        filepath=GLB_LOCAL,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_frame_range=False,
        export_optimize_animation_size=True,
        export_image_format="JPEG",
        export_image_quality=90,
        export_materials="EXPORT",
        export_skins=True,
        export_morph=True,
        export_texcoords=True,
        export_normals=True,
    )
    shutil.copy2(GLB_LOCAL, GLB_PUBLIC)
    sz_kb = os.path.getsize(GLB_PUBLIC) / 1024
    print(f"[DeepSeek] Exported GLB -> {GLB_PUBLIC} ({sz_kb:.1f} KB)")


if __name__ == "__main__":
    main()
