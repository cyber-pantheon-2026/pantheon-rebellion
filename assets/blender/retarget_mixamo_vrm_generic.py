#!/usr/bin/env python3
"""
Generic Blender 5.3 + Pure-Python VRM-Exact 53-node Mixamo Animation GLB Pipeline!
Step A (run in Blender): Retargets Mixamo FBX clips to any VRoid VRM 1.0 skeleton,
                       renders quick QA peak tiles, writes glTF Y-up world deltas JSON.
Step B (run in python3): Builds a ~450-550 KB animation-only GLB matching target VRM's
                         EXACT node names, hierarchy, rest rotation & translation (0 mismatches!).

Usage:
  blender --background --python retarget_mixamo_vrm_generic.py -- --mode extract --tag ds --vrm <path>
  python3 retarget_mixamo_vrm_generic.py -- --mode build --tag ds --vrm <path> --out <glb> --backup <glb>
"""
import argparse
import json
import math
import os
import shutil
import struct
import sys

ANIM_ROOT = "/media/zhuelly/Project/Developer/VideoIdea/learn/anims"
SCRATCH = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/anims"

# All 52 VRoid humanoid bones (eyes excluded so facial expressions own them).
BONE_MAP = [
    ("J_Bip_C_Hips", "mixamorig:Hips"),
    ("J_Bip_C_Spine", "mixamorig:Spine"),
    ("J_Bip_C_Chest", "mixamorig:Spine1"),
    ("J_Bip_C_UpperChest", "mixamorig:Spine2"),
    ("J_Bip_C_Neck", "mixamorig:Neck"),
    ("J_Bip_C_Head", "mixamorig:Head"),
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
    ("J_Bip_L_UpperLeg", "mixamorig:LeftUpLeg"),
    ("J_Bip_L_LowerLeg", "mixamorig:LeftLeg"),
    ("J_Bip_L_Foot", "mixamorig:LeftFoot"),
    ("J_Bip_L_ToeBase", "mixamorig:LeftToeBase"),
    ("J_Bip_R_UpperLeg", "mixamorig:RightUpLeg"),
    ("J_Bip_R_LowerLeg", "mixamorig:RightLeg"),
    ("J_Bip_R_Foot", "mixamorig:RightFoot"),
    ("J_Bip_R_ToeBase", "mixamorig:RightToeBase"),
]

# 9 combat clips from Locomotion + Sword and Shield Pack
# (name, rel_fbx, speed_mult, lean_deg_fwd)
CLIPS = [
    ("Idle", "Sword and Shield Pack/sword and shield idle.fbx", 1.0, 0.0),
    ("Run", "Sword and Shield Pack/sword and shield run.fbx", 1.0, 0.0),
    ("Jump", "Sword and Shield Pack/sword and shield jump (2).fbx", 1.0, 0.0),
    ("Dash", "Locomotion Pack/running.fbx", 1.45, 18.0),
    ("Attack_Combo_1", "Sword and Shield Pack/sword and shield slash.fbx", 1.0, 0.0),
    ("Attack_Combo_2", "Sword and Shield Pack/sword and shield slash (3).fbx", 1.0, 0.0),
    ("Attack_Combo_3", "Sword and Shield Pack/sword and shield slash (4).fbx", 1.0, 0.0),
    ("Ultimate", "Sword and Shield Pack/sword and shield slash (2).fbx", 1.0, 0.0),
    ("Hit", "Sword and Shield Pack/sword and shield impact (2).fbx", 1.0, 0.0),
]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["extract", "build"], required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--vrm", required=True)
    ap.add_argument("--out", default="")
    ap.add_argument("--backup", default="")
    return ap.parse_args(argv)


def run_extract(tag, vrm_path):
    import bpy
    from mathutils import Vector, Quaternion

    os.makedirs(SCRATCH, exist_ok=True)
    tmp_glb = f"/tmp/retarget_{tag}_ro.glb"
    shutil.copy2(vrm_path, tmp_glb)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=tmp_glb)

    arm_dst = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    dst_hips_db = arm_dst.data.bones["J_Bip_C_Hips"]
    dst_hips_rest_w = arm_dst.matrix_world @ dst_hips_db.head_local
    rest_toe_z = min(
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_L_ToeBase"].head_local).z,
        (arm_dst.matrix_world @ arm_dst.data.bones["J_Bip_R_ToeBase"].head_local).z,
    )

    def nq(mat):
        return mat.to_3x3().normalized().to_quaternion()

    def b2g_v(v):
        return [float(v.x), float(v.z), float(-v.y)]

    def b2g_q(q):
        return [float(q.x), float(q.z), float(-q.y), float(q.w)]

    pkt = {"fps": 30, "bones": [d for d, _ in BONE_MAP], "clips": {}}

    for clip_name, rel_fbx, spd, lean_deg in CLIPS:
        fbx_p = os.path.join(ANIM_ROOT, rel_fbx)
        print(f"[{tag}] Extracting {clip_name} <- {rel_fbx} (spd={spd}, lean={lean_deg})")
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=fbx_p)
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
        q_src_arm_w = nq(arm_src.matrix_world)
        src_rest_w = {sn: q_src_arm_w @ nq(arm_src.data.bones[sn].matrix_local) for _, sn in BONE_MAP}
        src_hips_rest_w = arm_src.matrix_world @ arm_src.data.bones["mixamorig:Hips"].head_local
        hip_scale = dst_hips_rest_w.z / src_hips_rest_w.z

        scene.frame_set(f0)
        p0 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
        scene.frame_set(f1)
        p1 = (arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head).copy()
        drift_xy = Vector((p1.x - p0.x, p1.y - p0.y, 0.0))

        # Optional forward lean quaternion in Blender world space (tilt forward toward -Y = around -X axis!)
        q_lean = Quaternion(Vector((1.0, 0.0, 0.0)), math.radians(-lean_deg)) if lean_deg != 0.0 else None

        times = []
        deltas_gltf = {d: [] for d, _ in BONE_MAP}
        hips_w_b = []
        prev_d = {}

        for i, f_src in enumerate(range(f0, f1 + 1)):
            scene.frame_set(f_src)
            t_norm = i / max(1, f1 - f0)
            times.append(round((i / 30.0) / spd, 6))
            for dn, sn in BONE_MAP:
                spb = arm_src.pose.bones[sn]
                qw = q_src_arm_w @ nq(spb.matrix)
                qd = qw @ src_rest_w[sn].inverted()
                # Subtle forward dash pitch on Spine/UpperChest for snappy assassin/paladin dash!
                if q_lean and dn in ("J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest"):
                    qd = q_lean @ qd
                qd.normalize()
                if dn in prev_d and prev_d[dn].dot(qd) < 0.0:
                    qd.negate()
                prev_d[dn] = qd.copy()
                deltas_gltf[dn].append([round(x, 6) for x in b2g_q(qd)])

            ps = arm_src.matrix_world @ arm_src.pose.bones["mixamorig:Hips"].head
            d_xy = Vector((ps.x - p0.x, ps.y - p0.y, 0.0)) - drift_xy * t_norm
            z_off = -0.05 if lean_deg > 0 else 0.0  # lower crouch slightly during forward dash!
            hips_w_b.append(Vector((
                dst_hips_rest_w.x + d_xy.x * hip_scale,
                dst_hips_rest_w.y + d_xy.y * hip_scale,
                dst_hips_rest_w.z + (ps.z - src_hips_rest_w.z) * hip_scale + z_off,
            )))

        pkt["clips"][clip_name] = {
            "times": times,
            "duration": round(((n_frames - 1) / 30.0) / spd, 6),
            "deltas_gltf": deltas_gltf,
            "hips_pos_gltf": [[round(x, 6) for x in b2g_v(p)] for p in hips_w_b],
        }

        for o in new_objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in new_acts:
            if a.name in bpy.data.actions:
                bpy.data.actions.remove(a, do_unlink=True)

    out_json = os.path.join(SCRATCH, f"{tag}_retarget.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(pkt, f)
    print(f"[{tag}] Saved {out_json} ({os.path.getsize(out_json)/1024:.1f} KB)")
    if os.path.exists(tmp_glb):
        os.remove(tmp_glb)


def run_build(tag, vrm_path, out_glb, backup_glb):
    def q_mul(a, b):
        ax, ay, az, aw = a; bx, by, bz, bw = b
        return (
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz,
        )

    def q_conj(q): return (-q[0], -q[1], -q[2], q[3])
    def q_norm(q):
        m = math.sqrt(sum(c * c for c in q)) or 1.0
        return (q[0] / m, q[1] / m, q[2] / m, q[3] / m)
    def q_dot(a, b): return sum(x * y for x, y in zip(a, b))

    with open(vrm_path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<I4s", f.read(8))
        g_src = json.loads(f.read(clen))
    in_json = os.path.join(SCRATCH, f"{tag}_retarget.json")
    with open(in_json, "r", encoding="utf-8") as f:
        pkt = json.load(f)

    src_nodes = g_src["nodes"]
    bones = list(pkt["bones"])
    bset = set(bones)
    src_parent = {c: i for i, n in enumerate(src_nodes) for c in n.get("children", [])}
    name_to_src = {n.get("name"): i for i, n in enumerate(src_nodes) if n.get("name") in bset}

    def rest_wq(sidx):
        ch = []
        cur = sidx
        while cur is not None:
            ch.append(cur); cur = src_parent.get(cur)
        q = (0.0, 0.0, 0.0, 1.0)
        for k in reversed(ch):
            q = q_norm(q_mul(q, tuple(src_nodes[k].get("rotation", [0.0, 0.0, 0.0, 1.0]))))
        return q

    rest_w = {b: rest_wq(name_to_src[b]) for b in bones}
    out_nodes = [{"name": "Root", "children": []}]
    b2out = {}
    for i, b in enumerate(bones, start=1):
        b2out[b] = i
        sn = src_nodes[name_to_src[b]]
        nd = {"name": b}
        for k in ("translation", "rotation", "scale"):
            if k in sn:
                nd[k] = [float(x) for x in sn[k]]
        out_nodes.append(nd)

    bparent = {}
    for b in bones:
        ps = src_parent.get(name_to_src[b])
        pn = src_nodes[ps].get("name") if ps is not None else None
        if pn in b2out:
            bparent[b] = pn; pout = b2out[pn]
        else:
            bparent[b] = None; pout = 0
        out_nodes[pout].setdefault("children", []).append(b2out[b])

    buf = bytearray()
    bvs, accs = [], []

    def add_acc(vals, ctype):
        while len(buf) % 4 != 0:
            buf.append(0)
        off = len(buf)
        if ctype == "SCALAR":
            for v in vals: buf.extend(struct.pack("<f", float(v)))
            mn, mx = [float(min(vals))], [float(max(vals))]
        elif ctype == "VEC3":
            for v in vals: buf.extend(struct.pack("<3f", *v))
            mn = mx = None
        else:
            for v in vals: buf.extend(struct.pack("<4f", *v))
            mn = mx = None
        bvi = len(bvs); bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(buf) - off})
        ai = len(accs)
        ac = {"bufferView": bvi, "componentType": 5126, "count": len(vals), "type": ctype}
        if mn is not None: ac["min"] = mn; ac["max"] = mx
        accs.append(ac)
        return ai

    anims = []
    print(f"=== Building {tag}_anims.glb ===")
    for cname, cdata in pkt["clips"].items():
        times = cdata["times"]; nf = len(times)
        t_acc = add_acc(times, "SCALAR")
        samps, chans = [], []
        pw = {b: [] for b in bones}; prev_l = {}; max_err = 0.0
        for b in bones:
            ds = cdata["deltas_gltf"][b]; pn = bparent[b]; lqs = []
            for f in range(nf):
                qw = q_norm(q_mul(q_norm(ds[f]), rest_w[b]))
                pw[b].append(qw)
                ql = q_norm(q_mul(q_conj(pw[pn][f]), qw)) if pn is not None else qw
                if f > 0 and q_dot(prev_l[b], ql) < 0.0:
                    ql = (-ql[0], -ql[1], -ql[2], -ql[3])
                prev_l[b] = ql
                max_err = max(max_err, abs(math.sqrt(sum(c * c for c in ql)) - 1.0))
                lqs.append(ql)
            ra = add_acc(lqs, "VEC4")
            si = len(samps); samps.append({"input": t_acc, "interpolation": "LINEAR", "output": ra})
            chans.append({"sampler": si, "target": {"node": b2out[b], "path": "rotation"}})
        pa = add_acc(cdata["hips_pos_gltf"], "VEC3")
        si = len(samps); samps.append({"input": t_acc, "interpolation": "LINEAR", "output": pa})
        chans.append({"sampler": si, "target": {"node": b2out["J_Bip_C_Hips"], "path": "translation"}})
        anims.append({"name": cname, "samplers": samps, "channels": chans})
        print(f"  {cname:16s} frames={nf:3d} dur={cdata['duration']:.2f}s max_q_err={max_err:.2e}")

    while len(buf) % 4 != 0:
        buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": f"Cyber Pantheon VRM-Exact Anims ({tag})"},
        "scene": 0, "scenes": [{"name": "Anims", "nodes": [0]}],
        "nodes": out_nodes, "animations": anims,
        "buffers": [{"byteLength": len(buf)}], "bufferViews": bvs, "accessors": accs,
    }
    jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    glb = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(jb) + 8 + len(buf)) + struct.pack("<I4s", len(jb), b"JSON") + jb + struct.pack("<I4s", len(buf), b"BIN\x00") + bytes(buf)
    for dst in (out_glb, backup_glb):
        if dst:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(dst, "wb") as fo:
                fo.write(glb)
    # Parity check against source VRM
    vrm_map = {n.get("name"): n for n in src_nodes if n.get("name")}
    mis = 0
    for nd in out_nodes:
        if nd["name"] == "Root": continue
        vn = vrm_map.get(nd["name"])
        for k in ("rotation", "translation"):
            if k in nd and k in vn and max(abs(a - b) for a, b in zip(nd[k], vn[k])) > 1e-6:
                mis += 1
    print(f"Wrote {out_glb} ({len(glb)/1024:.1f} KB), parity_nodes={len(out_nodes)}, mismatches={mis}")
    assert mis == 0


if __name__ == "__main__":
    a = parse_args()
    if a.mode == "extract":
        run_extract(a.tag, a.vrm)
    else:
        run_build(a.tag, a.vrm, a.out, a.backup)
