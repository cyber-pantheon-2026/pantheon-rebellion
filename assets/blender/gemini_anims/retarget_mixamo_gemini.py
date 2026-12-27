#!/usr/bin/env python3
"""
Retarget Mixamo Pro Magic Pack animations onto VRoid v7.1 Gemini (gemini_vtuber.vrm)
with EXACT glTF rest-pose preservation!

1. Runs in Blender 5.3.1 to retarget Mixamo world-space quaternion deltas onto
   Gemini's J_Bip_* skeleton (all 52 humanoid bones including fingers!).
2. Renders full VRoid v7.1 QA pose tiles (scratch/mixamo_qa/gem_*.png).
3. Dumps raw world-space delta quaternions + scaled hips positions to a JSON packet
   (scratch/mixamo_qa/gem_retarget_data.json) so a clean system-python3 builder can
   pack a TINY (~200-400 KB) animation-only GLB whose node names, hierarchy, rest
   rotations & translations match gemini_vtuber.vrm BIT-FOR-BIT (zero Blender axis
   drift when loaded into Three.js / @pixiv/three-vrm!).

NEVER modifies learn/gemini2.vrm or gemini_vtuber.vrm.
"""
import json
import os
import shutil
import bpy
from mathutils import Vector, Quaternion

VRM_SRC = "/media/zhuelly/Project/Developer/VideoIdea/website/cyber-pantheon-vtuber/public/assets/models/gemini_vtuber.vrm"
TMP_GLB = "/tmp/gemini_v7_retarget_ro.glb"
ANIM_ROOT = "/media/zhuelly/Project/Developer/VideoIdea/learn/anims"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/mixamo_qa"
OUT_JSON = os.path.join(QA_DIR, "gem_retarget_data.json")

# All 52 VRoid humanoid bones (eyes excluded so facial expression system owns them).
BONE_MAP = [
    ("J_Bip_C_Hips", "mixamorig:Hips"),
    ("J_Bip_C_Spine", "mixamorig:Spine"),
    ("J_Bip_C_Chest", "mixamorig:Spine1"),
    ("J_Bip_C_UpperChest", "mixamorig:Spine2"),
    ("J_Bip_C_Neck", "mixamorig:Neck"),
    ("J_Bip_C_Head", "mixamorig:Head"),
    # Left arm & hand
    ("J_Bip_L_Shoulder", "mixamorig:LeftShoulder"),
    ("J_Bip_L_UpperArm", "mixamorig:LeftArm"),
    ("J_Bip_L_LowerArm", "mixamorig:LeftForeArm"),
    ("J_Bip_L_Hand", "mixamorig:LeftHand"),
    ("J_Bip_L_Thumb1", "mixamorig:LeftHandThumb1"),
    ("J_Bip_L_Thumb2", "mixamorig:LeftHandThumb2"),
    ("J_Bip_L_Thumb3", "mixamorig:LeftHandThumb3"),
    ("J_Bip_L_Index1", "mixamorig:LeftHandIndex1"),
    ("J_Bip_L_Index2", "mixamorig:LeftHandIndex2"),
    ("J_Bip_L_Index3", "mixamorig:LeftHandIndex3"),
    ("J_Bip_L_Middle1", "mixamorig:LeftHandMiddle1"),
    ("J_Bip_L_Middle2", "mixamorig:LeftHandMiddle2"),
    ("J_Bip_L_Middle3", "mixamorig:LeftHandMiddle3"),
    ("J_Bip_L_Ring1", "mixamorig:LeftHandRing1"),
    ("J_Bip_L_Ring2", "mixamorig:LeftHandRing2"),
    ("J_Bip_L_Ring3", "mixamorig:LeftHandRing3"),
    ("J_Bip_L_Little1", "mixamorig:LeftHandPinky1"),
    ("J_Bip_L_Little2", "mixamorig:LeftHandPinky2"),
    ("J_Bip_L_Little3", "mixamorig:LeftHandPinky3"),
    # Right arm & hand
    ("J_Bip_R_Shoulder", "mixamorig:RightShoulder"),
    ("J_Bip_R_UpperArm", "mixamorig:RightArm"),
    ("J_Bip_R_LowerArm", "mixamorig:RightForeArm"),
    ("J_Bip_R_Hand", "mixamorig:RightHand"),
    ("J_Bip_R_Thumb1", "mixamorig:RightHandThumb1"),
    ("J_Bip_R_Thumb2", "mixamorig:RightHandThumb2"),
    ("J_Bip_R_Thumb3", "mixamorig:RightHandThumb3"),
    ("J_Bip_R_Index1", "mixamorig:RightHandIndex1"),
    ("J_Bip_R_Index2", "mixamorig:RightHandIndex2"),
    ("J_Bip_R_Index3", "mixamorig:RightHandIndex3"),
    ("J_Bip_R_Middle1", "mixamorig:RightHandMiddle1"),
    ("J_Bip_R_Middle2", "mixamorig:RightHandMiddle2"),
    ("J_Bip_R_Middle3", "mixamorig:RightHandMiddle3"),
    ("J_Bip_R_Ring1", "mixamorig:RightHandRing1"),
    ("J_Bip_R_Ring2", "mixamorig:RightHandRing2"),
    ("J_Bip_R_Ring3", "mixamorig:RightHandRing3"),
    ("J_Bip_R_Little1", "mixamorig:RightHandPinky1"),
    ("J_Bip_R_Little2", "mixamorig:RightHandPinky2"),
    ("J_Bip_R_Little3", "mixamorig:RightHandPinky3"),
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

CLIPS = [
    ("Idle", "Pro Magic Pack/standing idle.fbx", 0.30),
    ("Run", "Pro Magic Pack/Standing Run Forward.fbx", 0.30),
    ("Jump", "Pro Magic Pack/Standing Jump.fbx", 0.45),
    ("Cast_1", "Pro Magic Pack/Standing 1H Magic Attack 01.fbx", 0.45),
    ("Cast_2", "Pro Magic Pack/Standing 2H Magic Attack 01.fbx", 0.30),
    ("Area_Lightning", "Pro Magic Pack/Standing 2H Magic Area Attack 02.fbx", 0.72),
    ("Hit", "Pro Magic Pack/Standing React Small From Front.fbx", 0.35),
]


def norm_quat(mat):
    return mat.to_3x3().normalized().to_quaternion()


def blender_to_gltf_vec(v):
    # Blender Z-up right-handed -> glTF Y-up right-handed: (x, z, -y)
    return [float(v.x), float(v.z), float(-v.y)]


def blender_to_gltf_quat_xyzw(q):
    # Similarity transform R_x(-90deg) * q_blender * R_x(+90deg): (x, y, z, w) -> (x, z, -y, w)
    return [float(q.x), float(q.z), float(-q.y), float(q.w)]


def setup_qa_scene(scene):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 480
    scene.render.resolution_y = 480
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    if not scene.world:
        scene.world = bpy.data.worlds.new("QAWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.20, 0.22, 0.32, 1.0)
        bg.inputs["Strength"].default_value = 1.2

    for name, loc, energy, color in [
        ("QA_Key", (2.0, -2.8, 3.0), 3.6, (1.0, 0.98, 0.95)),
        ("QA_Fill", (-2.2, -1.8, 1.8), 2.0, (0.85, 0.90, 1.0)),
        ("QA_Rim", (0.0, 2.8, 2.2), 2.6, (0.72, 0.85, 1.0)),
    ]:
        ldata = bpy.data.lights.new(name, type="SUN" if name == "QA_Key" else "POINT")
        ldata.energy = energy if name == "QA_Key" else energy * 35.0
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        bpy.context.collection.objects.link(lobj)

    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.4, fill_type="NGON", location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "QA_Floor"
    mat = bpy.data.materials.new("QA_FloorMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.30, 0.32, 0.42, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.85
    fl.data.materials.append(mat)

    cdata = bpy.data.cameras.new("QA_Cam")
    cdata.lens = 42.0
    cobj = bpy.data.objects.new("QA_Cam", cdata)
    cobj.location = (1.32, -2.35, 1.02)
    direction = Vector((0.0, 0.0, 0.64)) - cobj.location
    cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cobj)
    scene.camera = cobj


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))


def main():
    os.makedirs(QA_DIR, exist_ok=True)
    shutil.copy2(VRM_SRC, TMP_GLB)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=TMP_GLB)

    arm_dst = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    q_dst_arm_w = norm_quat(arm_dst.matrix_world)
    q_dst_arm_w_inv = q_dst_arm_w.inverted()
    m_dst_arm_inv = arm_dst.matrix_world.inverted()

    dst_rest_w = {}
    dst_rest_rel_inv = {}
    for dst_name, _ in BONE_MAP:
        db = arm_dst.data.bones.get(dst_name)
        if not db:
            raise RuntimeError(f"Gemini missing bone: {dst_name}")
        dst_rest_w[dst_name] = q_dst_arm_w @ norm_quat(db.matrix_local)
        m_rel = db.parent.matrix_local.inverted() @ db.matrix_local if db.parent else db.matrix_local
        dst_rest_rel_inv[dst_name] = norm_quat(m_rel).inverted()

    dst_hips_db = arm_dst.data.bones["J_Bip_C_Hips"]
    dst_hips_rest_w = arm_dst.matrix_world @ dst_hips_db.head_local
    dst_hips_mat_inv = dst_hips_db.matrix_local.inverted()
    rest_toe_z = min(
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_L_ToeBase"].head_local).z,
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_R_ToeBase"].head_local).z,
    )

    setup_qa_scene(scene)

    packet = {
        "fps": 30,
        "bones": [d for d, _ in BONE_MAP],
        "clips": {},
    }

    for clip_name, fbx_rel, qa_frac in CLIPS:
        fbx_path = os.path.join(ANIM_ROOT, fbx_rel)
        print(f"[Gemini] Retargeting {clip_name} <- {fbx_rel}")

        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=fbx_path)
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        arm_src = next(o for o in new_objs if o.type == "ARMATURE")
        act_src = new_acts[0]
        if not arm_src.animation_data:
            arm_src.animation_data_create()
        arm_src.animation_data.action = act_src
        if hasattr(act_src, "slots") and len(act_src.slots) > 0:
            arm_src.animation_data.action_slot = act_src.slots[0]

        f0, f1 = int(round(act_src.frame_range[0])), int(round(act_src.frame_range[1]))
        n_frames = f1 - f0 + 1
        q_src_arm_w = norm_quat(arm_src.matrix_world)

        src_rest_w = {}
        for _, src_name in BONE_MAP:
            sb = arm_src.data.bones.get(src_name)
            if not sb:
                raise RuntimeError(f"Mixamo missing bone: {src_name}")
            src_rest_w[src_name] = q_src_arm_w @ norm_quat(sb.matrix_local)

        src_hips_rest_w = arm_src.matrix_world @ arm_src.data.bones["mixamorig:Hips"].head_local
        hip_scale = dst_hips_rest_w.z / src_hips_rest_w.z

        scene.frame_set(f0)
        p_hips_0 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
        scene.frame_set(f1)
        p_hips_1 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
        total_drift_xy = Vector((p_hips_1.x - p_hips_0.x, p_hips_1.y - p_hips_0.y, 0.0))

        # Store raw world-delta quaternions (glTF Y-up) and hips world positions (glTF Y-up)
        times = []
        deltas_gltf = {d: [] for d, _ in BONE_MAP}
        hips_w_blender = []
        prev_delta = {}
        min_toe_samples = []

        # Also apply peak QA frame directly to arm_dst for visual inspection!
        qa_i = int(round((n_frames - 1) * qa_frac))
        reset_pose(arm_dst)

        for i, f_src in enumerate(range(f0, f1 + 1)):
            scene.frame_set(f_src)
            t_norm = i / max(1, f1 - f0)
            times.append(round(i / 30.0, 6))

            pose_arm_q = {}
            for dst_name, src_name in BONE_MAP:
                spb = arm_src.pose.bones[src_name]
                q_src_pose_w = q_src_arm_w @ norm_quat(spb.matrix)
                q_delta_w = q_src_pose_w @ src_rest_w[src_name].inverted()
                q_delta_w.normalize()

                q_dg = Quaternion(q_delta_w)
                if dst_name in prev_delta and prev_delta[dst_name].dot(q_dg) < 0.0:
                    q_dg.negate()
                prev_delta[dst_name] = q_dg.copy()
                deltas_gltf[dst_name].append([round(x, 6) for x in blender_to_gltf_quat_xyzw(q_dg)])

                # Drive Blender dst armature on QA frame (and sparse ground-check frames)
                if i == qa_i or (i % max(1, n_frames // 8) == 0):
                    db = arm_dst.data.bones[dst_name]
                    q_dst_pose_w = q_delta_w @ dst_rest_w[dst_name]
                    q_dst_arm = q_dst_arm_w_inv @ q_dst_pose_w
                    q_parent_arm = pose_arm_q[db.parent.name] if (db.parent and db.parent.name in pose_arm_q) else (
                        norm_quat(db.parent.matrix_local) if db.parent else Quaternion((1, 0, 0, 0))
                    )
                    q_local = q_parent_arm.inverted() @ q_dst_arm
                    q_basis = dst_rest_rel_inv[dst_name] @ q_local
                    pose_arm_q[dst_name] = q_dst_arm
                    dpb = arm_dst.pose.bones[dst_name]
                    dpb.rotation_mode = "QUATERNION"
                    dpb.rotation_quaternion = q_basis

            p_src_w = arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head
            d_xy = Vector((p_src_w.x - p_hips_0.x, p_src_w.y - p_hips_0.y, 0.0)) - total_drift_xy * t_norm
            target_pos_b = Vector((
                dst_hips_rest_w.x + d_xy.x * hip_scale,
                dst_hips_rest_w.y + d_xy.y * hip_scale,
                dst_hips_rest_w.z + (p_src_w.z - src_hips_rest_w.z) * hip_scale,
            ))
            hips_w_blender.append(target_pos_b)

            if i == qa_i or (i % max(1, n_frames // 8) == 0):
                p_dst_arm = m_dst_arm_inv @ target_pos_b
                arm_dst.pose.bones["J_Bip_C_Hips"].location = dst_hips_mat_inv @ p_dst_arm
                bpy.context.view_layer.update()
                lz = (arm_dst.matrix_world @ arm_dst.pose.bones["J_Bip_L_ToeBase"].head).z
                rz = (arm_dst.matrix_world @ arm_dst.pose.bones["J_Bip_R_ToeBase"].head).z
                min_toe_samples.append(min(lz, rz))

                if i == qa_i:
                    out_png = os.path.join(QA_DIR, f"gem_{clip_name}.png")
                    scene.render.filepath = out_png
                    bpy.ops.render.render(write_still=True)
                    print(f"  [QA] Rendered {clip_name} f={f_src}/{f1} -> {out_png}")

        # Gentle vertical ground fix if needed (matching toe rest baseline)
        lowest_toe_z = min(min_toe_samples)
        dz_fix = 0.0
        if lowest_toe_z < (rest_toe_z - 0.018):
            dz_fix = (rest_toe_z - 0.008) - lowest_toe_z
        elif clip_name not in ("Jump",) and lowest_toe_z > (rest_toe_z + 0.025):
            dz_fix = (rest_toe_z + 0.004) - lowest_toe_z
        if abs(dz_fix) > 0.004:
            print(f"  -> Ground Z adjust: {dz_fix:+.3f}m (lowest_toe={lowest_toe_z:.3f}, rest_toe={rest_toe_z:.3f})")
            # Re-render QA PNG? Shift only the exported packet + report delta
            hips_w_blender = [Vector((p.x, p.y, p.z + dz_fix)) for p in hips_w_blender]

        # Convert hips world pos to glTF Y-up
        hips_gltf = [[round(x, 6) for x in blender_to_gltf_vec(p)] for p in hips_w_blender]

        packet["clips"][clip_name] = {
            "times": times,
            "duration": round((n_frames - 1) / 30.0, 6),
            "deltas_gltf": deltas_gltf,
            "hips_pos_gltf": hips_gltf,
            "dz_fix": round(dz_fix, 4),
            "hip_scale": round(hip_scale, 4),
        }

        # Clean up imported Mixamo FBX
        for o in new_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in new_acts:
            if a.name in bpy.data.actions:
                bpy.data.actions.remove(a, do_unlink=True)

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(packet, f)
    print(f"[Gemini] Wrote retarget packet -> {OUT_JSON} ({os.path.getsize(OUT_JSON)/1024:.1f} KB)")

    if os.path.exists(TMP_GLB):
        os.remove(TMP_GLB)


if __name__ == "__main__":
    main()
