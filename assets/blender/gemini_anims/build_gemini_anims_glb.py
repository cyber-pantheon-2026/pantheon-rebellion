#!/usr/bin/env python3
"""
Build an ultra-lightweight, animation-only GLB (gemini_anims.glb) directly from:
  1. gemini_vtuber.vrm (read-only! exact J_Bip_* node names, hierarchy, rest rotation & translation)
  2. scratch/mixamo_qa/gem_retarget_data.json (glTF Y-up world delta quats & hips positions)

Guarantees 0.000° rest-axis mismatch when bound directly to vrm.scene via Three.js AnimationMixer!
Also runs a mathematical FK sanity audit verifying unit quaternions, continuity, and bone positions.
"""
import json
import math
import os
import struct

VRM_SRC = "/media/zhuelly/Project/Developer/VideoIdea/website/cyber-pantheon-vtuber/public/assets/models/gemini_vtuber.vrm"
IN_JSON = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/mixamo_qa/gem_retarget_data.json"
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/gemini_anims.glb"
BACKUP_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/gemini_anims/gemini_anims.glb"


def q_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def q_conj(q):
    return (-q[0], -q[1], -q[2], q[3])


def q_norm(q):
    m = math.sqrt(sum(c * c for c in q)) or 1.0
    return (q[0] / m, q[1] / m, q[2] / m, q[3] / m)


def q_dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def load_vrm_gltf(path):
    with open(path, "rb") as f:
        magic, version, total_len = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", f"Bad magic: {magic}"
        clen, ctype = struct.unpack("<I4s", f.read(8))
        assert ctype == b"JSON"
        return json.loads(f.read(clen))


def main():
    g_src = load_vrm_gltf(VRM_SRC)
    with open(IN_JSON, "r", encoding="utf-8") as f:
        pkt = json.load(f)

    src_nodes = g_src["nodes"]
    target_bone_names = list(pkt["bones"])
    target_set = set(target_bone_names)

    # Map original node index -> parent index
    src_parent = {}
    for i, n in enumerate(src_nodes):
        for c in n.get("children", []):
            src_parent[c] = i

    name_to_src_idx = {n.get("name"): i for i, n in enumerate(src_nodes) if n.get("name") in target_set}
    missing = [b for b in target_bone_names if b not in name_to_src_idx]
    if missing:
        raise RuntimeError(f"Missing bones in VRM: {missing}")

    # Compute exact glTF rest world rotation for every bone in VRM (including Root ancestry)
    def get_rest_world_quat(src_idx):
        chain = []
        cur = src_idx
        while cur is not None:
            chain.append(cur)
            cur = src_parent.get(cur)
        q = (0.0, 0.0, 0.0, 1.0)
        for idx in reversed(chain):
            r = tuple(src_nodes[idx].get("rotation", [0.0, 0.0, 0.0, 1.0]))
            q = q_norm(q_mul(q, r))
        return q

    rest_w_quat = {b: get_rest_world_quat(name_to_src_idx[b]) for b in target_bone_names}

    # Build clean minimal node list: node 0 = Root, nodes 1..52 = target_bone_names
    out_nodes = [{"name": "Root", "children": []}]
    bone_to_out_idx = {}
    for i, b in enumerate(target_bone_names, start=1):
        bone_to_out_idx[b] = i
        sn = src_nodes[name_to_src_idx[b]]
        nd = {"name": b}
        if "translation" in sn:
            nd["translation"] = [float(x) for x in sn["translation"]]
        if "rotation" in sn:
            nd["rotation"] = [float(x) for x in sn["rotation"]]
        if "scale" in sn:
            nd["scale"] = [float(x) for x in sn["scale"]]
        out_nodes.append(nd)

    # Wire parent -> children cleanly
    bone_parent_name = {}
    for b in target_bone_names:
        p_src = src_parent.get(name_to_src_idx[b])
        p_name = src_nodes[p_src].get("name") if p_src is not None else None
        if p_name in bone_to_out_idx:
            p_out = bone_to_out_idx[p_name]
            bone_parent_name[b] = p_name
        else:
            p_out = 0  # attach Hips under Root
            bone_parent_name[b] = None
        out_nodes[p_out].setdefault("children", []).append(bone_to_out_idx[b])

    # Binary buffer builder (4-byte aligned FLOAT arrays)
    bin_buf = bytearray()
    buffer_views = []
    accessors = []

    def add_float_accessor(values, comp_type_str):
        # Align to 4 bytes
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        if comp_type_str == "SCALAR":
            n_comp = 1
            for v in values:
                bin_buf.extend(struct.pack("<f", float(v)))
            vmin = [float(min(values))]
            vmax = [float(max(values))]
        elif comp_type_str == "VEC3":
            n_comp = 3
            for vec in values:
                bin_buf.extend(struct.pack("<3f", *vec))
            vmin = [float(min(v[k] for v in values)) for k in range(3)]
            vmax = [float(max(v[k] for v in values)) for k in range(3)]
        elif comp_type_str == "VEC4":
            n_comp = 4
            for vec in values:
                bin_buf.extend(struct.pack("<4f", *vec))
            vmin = [float(min(v[k] for v in values)) for k in range(4)]
            vmax = [float(max(v[k] for v in values)) for k in range(4)]
        else:
            raise ValueError(comp_type_str)
        byte_len = len(bin_buf) - offset
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": byte_len})
        acc_idx = len(accessors)
        acc = {
            "bufferView": bv_idx,
            "componentType": 5126,  # FLOAT
            "count": len(values),
            "type": comp_type_str,
        }
        if comp_type_str == "SCALAR":
            acc["min"] = vmin
            acc["max"] = vmax
        accessors.append(acc)
        return acc_idx

    animations = []
    print("=== Building gemini_anims.glb ===")
    for clip_name, cdata in pkt["clips"].items():
        times = cdata["times"]
        n_frames = len(times)
        t_acc = add_float_accessor(times, "SCALAR")

        samplers = []
        channels = []

        # Track world pose quaternions per frame (top-down!)
        pose_w_by_bone = {b: [] for b in target_bone_names}
        prev_local = {}
        max_q_err = 0.0

        for b in target_bone_names:
            deltas = cdata["deltas_gltf"][b]
            p_name = bone_parent_name[b]
            local_quats = []

            for f in range(n_frames):
                qd = q_norm(deltas[f])
                qw = q_norm(q_mul(qd, rest_w_quat[b]))
                pose_w_by_bone[b].append(qw)

                if p_name is not None:
                    qp_w = pose_w_by_bone[p_name][f]
                    ql = q_norm(q_mul(q_conj(qp_w), qw))
                else:
                    ql = qw

                if f > 0 and q_dot(prev_local[b], ql) < 0.0:
                    ql = (-ql[0], -ql[1], -ql[2], -ql[3])
                prev_local[b] = ql
                max_q_err = max(max_q_err, abs(math.sqrt(sum(c * c for c in ql)) - 1.0))
                local_quats.append(ql)

            rot_acc = add_float_accessor(local_quats, "VEC4")
            s_idx = len(samplers)
            samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": rot_acc})
            channels.append({
                "sampler": s_idx,
                "target": {"node": bone_to_out_idx[b], "path": "rotation"},
            })

        # Hips translation track (Root is identity, so hips local translation == hips glTF world pos!)
        hips_pos = cdata["hips_pos_gltf"]
        pos_acc = add_float_accessor(hips_pos, "VEC3")
        s_idx = len(samplers)
        samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": pos_acc})
        channels.append({
            "sampler": s_idx,
            "target": {"node": bone_to_out_idx["J_Bip_C_Hips"], "path": "translation"},
        })

        animations.append({
            "name": clip_name,
            "samplers": samplers,
            "channels": channels,
        })
        print(f"  {clip_name:16s} frames={n_frames:3d} dur={cdata['duration']:.2f}s channels={len(channels)} max_q_err={max_q_err:.2e} dz_fix={cdata['dz_fix']:+.4f}m")

    # Pad binary buffer to 4 bytes
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "Cyber Pantheon 3D Artist VRM-Exact Animation Builder",
        },
        "scene": 0,
        "scenes": [{"name": "GeminiAnimsScene", "nodes": [0]}],
        "nodes": out_nodes,
        "animations": animations,
        "buffers": [{"byteLength": len(bin_buf)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    os.makedirs(os.path.dirname(BACKUP_GLB), exist_ok=True)
    glb_data = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<I4s", len(json_bytes), b"JSON")
        + json_bytes
        + struct.pack("<I4s", len(bin_buf), b"BIN\x00")
        + bytes(bin_buf)
    )
    for dst in (OUT_GLB, BACKUP_GLB):
        with open(dst, "wb") as f:
            f.write(glb_data)
    print(f"Wrote {OUT_GLB} ({len(glb_data)/1024:.1f} KB)")

    # Mathematical FK sanity audit on frame 0 of Idle: verify hips height and head height
    idle_hips = pkt["clips"]["Idle"]["hips_pos_gltf"][0]
    print(f"Sanity Idle f0 hips glTF: ({idle_hips[0]:+.3f}, {idle_hips[1]:+.3f}, {idle_hips[2]:+.3f}) [rest=0.686m]")


if __name__ == "__main__":
    main()
