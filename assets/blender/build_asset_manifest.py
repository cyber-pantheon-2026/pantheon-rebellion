#!/usr/bin/env python3
"""
Cyber Pantheon — 《Pantheon Rebellion》 Canonical Asset Manifest Generator (`asset.json`)
Inspects every `.glb` / `.vrm` under `public/assets/models/`, verifies its `.blend` source
under `assets/blender/`, computes exact glTF Y-up bounding boxes & geometry stats, and writes
standardized ECS/Scene-Editor key-value `asset.json` to both:
  - `src/data/asset.json` (compile-time TypeScript import)
  - `public/assets/models/asset.json` (runtime fetch for 3D Scene Editor)
"""
import json
import os
import struct
from datetime import datetime, timezone

ROOT = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion"
MODELS_DIR = os.path.join(ROOT, "public/assets/models")
OUT_SRC_JSON = os.path.join(ROOT, "src/data/asset.json")
OUT_PUB_JSON = os.path.join(MODELS_DIR, "asset.json")

# Canonical Key-Value Registry mapping each GLB/VRM file to its ECS key, .blend source,
# build script, collider JSON, license provenance, and default Three.js transform / prefab config.
REGISTRY = {
    "freedom_plaza.glb": {
        "id": "scene.freedom_plaza",
        "category": "scene",
        "label": "CH.1 Freedom Plaza (Polish-4)",
        "blend_source": "assets/blender/plaza_ch1/freedom_plaza_polish4.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/plaza_ch1/build_freedom_plaza_polish4.py",
        "collider_json": "src/data/plazaColliders.json",
        "license": "Original + CC0 1.0 (Quaternius Stylized Nature MegaKit trees)",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1], "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": False, "receive_shadow": True, "frustum_culled": True, "collider_type": "custom_json", "tags": ["scene", "ch1", "plaza", "static"]},
    },
    "ch1_boss_courtyard.glb": {
        "id": "scene.ch1_boss_courtyard",
        "category": "scene",
        "label": "CH.1 Capitol Forecourt Boss Arena",
        "blend_source": "assets/blender/boss_ch1/ch1_boss_courtyard.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/boss_ch1/build_ch1_boss_courtyard.py",
        "collider_json": "src/data/bossCh1Colliders.json",
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1], "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": False, "receive_shadow": True, "frustum_culled": True, "collider_type": "custom_json", "tags": ["scene", "ch1", "boss", "arena", "static"]},
    },
    "ch2_google_hq.glb": {
        "id": "scene.ch2_google_hq",
        "category": "scene",
        "label": "CH.2 Google HQ Sci-Fi Atrium Arena & Hub Vista",
        "blend_source": "assets/blender/google_hq_ch2/ch2_google_hq.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/google_hq_ch2/build_ch2_google_hq.py",
        "collider_json": "src/data/ch2GoogleHqColliders.json",
        "license": "CC0 1.0 (Quaternius Modular Sci-Fi MegaKit) + Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1], "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": False, "receive_shadow": True, "frustum_culled": True, "collider_type": "custom_json", "tags": ["scene", "ch2", "boss", "hub_bg", "scifi", "static"]},
    },
    "gemini_vtuber.vrm": {
        "id": "hero.gemini_vroid",
        "category": "hero",
        "label": "Gemini-chan (哈基米) VRoid VRM 1.0 Couture v7.1",
        "blend_source": "assets/blender/gemini_vroid/gemini_vtuber_v7_backup.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "../cyber-pantheon-vtuber/assets/blender/gemini/build_vroid_gemini_v7.py",
        "collider_json": None,
        "license": "Original (VRoid base + Cyber Pantheon couture surgery; learn/ read-only)",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.133, 1.133, 1.133], "target_height": 1.56, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "capsule", "collider_radius": 0.36, "collider_height": 1.56, "anim_pack": "anim.gemini_mixamo", "weapon_key": "weapon.starlight_wand", "default_anim": "Idle", "tags": ["hero", "vrm1", "mage", "playable"]},
    },
    "deepseek_vroid.vrm": {
        "id": "hero.deepseek_vroid",
        "category": "hero",
        "label": "DeepSeek Maid Assassin VRoid VRM 1.0 Couture v3",
        "blend_source": "assets/blender/deepseek_vroid/deepseek_vroid_backup.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "assets/blender/deepseek_vroid/build_vroid_deepseek.py",
        "collider_json": None,
        "license": "Original (VRoid base + Cyber Pantheon couture surgery; learn/ read-only)",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.157, 1.157, 1.157], "target_height": 1.66, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "capsule", "collider_radius": 0.38, "collider_height": 1.66, "anim_pack": "anim.deepseek_mixamo", "weapon_key": None, "default_anim": "Idle", "tags": ["hero", "vrm1", "assassin", "playable"]},
    },
    "chatgpt_vroid.vrm": {
        "id": "hero.chatgpt_vroid",
        "category": "hero",
        "label": "ChatGPT Dragon-chan Paladin VRoid VRM 1.0 Couture v3",
        "blend_source": "assets/blender/chatgpt_vroid/chatgpt_vroid_backup.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "assets/blender/chatgpt_vroid/build_vroid_chatgpt.py",
        "collider_json": None,
        "license": "Original (VRoid base + Cyber Pantheon couture surgery; learn/ read-only)",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.122, 1.122, 1.122], "target_height": 1.68, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "capsule", "collider_radius": 0.40, "collider_height": 1.68, "anim_pack": "anim.chatgpt_mixamo", "weapon_key": "weapon.dragon_lance", "default_anim": "Idle", "tags": ["hero", "vrm1", "paladin", "playable"]},
    },
    "deepseek.glb": {
        "id": "hero.deepseek_legacy",
        "category": "hero_legacy",
        "label": "DeepSeek Legacy Custom Rig v5 (Mixamo)",
        "blend_source": "assets/blender/deepseek/deepseek_v5.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/deepseek/retarget_mixamo_deepseek.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [0.85, 0.85, 0.85], "target_height": 1.66, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "capsule", "default_anim": "Idle", "tags": ["hero", "legacy", "glb", "fallback"]},
    },
    "gemini_anims.glb": {
        "id": "anim.gemini_mixamo",
        "category": "animation",
        "label": "Gemini VRoid 53-Node Mixamo Pro Magic Pack (7 Clips)",
        "blend_source": "assets/blender/gemini_anims/gemini_anims.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "assets/blender/gemini_anims/build_gemini_anims_glb.py",
        "collider_json": None,
        "license": "Mixamo animations retargeted to Cyber Pantheon VRM 1.0 raw J_Bip_* nodes",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1]},
        "prefab_defaults": {"target_skeleton": "hero.gemini_vroid", "requires_disable_auto_human_bones": True, "tags": ["animation", "mixamo", "vrm1", "gemini"]},
    },
    "deepseek_anims.glb": {
        "id": "anim.deepseek_mixamo",
        "category": "animation",
        "label": "DeepSeek VRoid 53-Node Mixamo Combat Pack (9 Clips)",
        "blend_source": "assets/blender/deepseek_vroid/deepseek_anims.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "assets/blender/retarget_mixamo_vrm_generic.py",
        "collider_json": None,
        "license": "Mixamo animations retargeted to Cyber Pantheon VRM 1.0 raw J_Bip_* nodes",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1]},
        "prefab_defaults": {"target_skeleton": "hero.deepseek_vroid", "requires_disable_auto_human_bones": True, "tags": ["animation", "mixamo", "vrm1", "deepseek"]},
    },
    "chatgpt_anims.glb": {
        "id": "anim.chatgpt_mixamo",
        "category": "animation",
        "label": "ChatGPT VRoid 53-Node Mixamo Paladin Pack (9 Clips)",
        "blend_source": "assets/blender/chatgpt_vroid/chatgpt_anims.blend",
        "blend_mode": "backup_inspect_only",
        "build_script": "assets/blender/retarget_mixamo_vrm_generic.py",
        "collider_json": None,
        "license": "Mixamo animations retargeted to Cyber Pantheon VRM 1.0 raw J_Bip_* nodes",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1, 1, 1]},
        "prefab_defaults": {"target_skeleton": "hero.chatgpt_vroid", "requires_disable_auto_human_bones": True, "tags": ["animation", "mixamo", "vrm1", "chatgpt"]},
    },
    "starlight_wand.glb": {
        "id": "weapon.starlight_wand",
        "category": "weapon",
        "label": "Gemini Starlight Wand",
        "blend_source": "assets/blender/props/starlight_wand.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/props/build_starlight_wand.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [-0.05, -0.01, 0.02], "rotation_euler_rad": [0.15, 0.08, -0.22], "scale": [0.88, 0.88, 0.88], "attach_bone": "J_Bip_R_Hand", "offset_y": 0.2},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "none", "tags": ["weapon", "wand", "gemini"]},
    },
    "dragon_lance.glb": {
        "id": "weapon.dragon_lance",
        "category": "weapon",
        "label": "ChatGPT Dragon Lance",
        "blend_source": "assets/blender/chatgpt_vroid/dragon_lance.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/chatgpt_vroid/export_gpt_accessories.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0.02, 0.01, 0.02], "rotation_euler_rad": [1.507964, 0.05, -0.15], "scale": [0.95, 0.95, 0.95], "attach_bone": "J_Bip_R_Hand", "offset_y": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "none", "tags": ["weapon", "lance", "chatgpt"]},
    },
    "enemy_drone_bot.glb": {
        "id": "enemy.drone_bot",
        "category": "enemy",
        "label": "Cyber Drone Bot (Hover)",
        "blend_source": "assets/blender/enemies/enemy_drone_bot.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/enemies/build_enemies_and_props.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.18, 1.18, 1.18], "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "sphere", "collider_radius": 0.72, "default_anim": "Idle", "skeleton_utils_clone": True, "tags": ["enemy", "drone", "hover", "animated"]},
    },
    "enemy_heavy_mech.glb": {
        "id": "enemy.heavy_mech",
        "category": "enemy",
        "label": "Heavy Combat Mech / Boss Rig",
        "blend_source": "assets/blender/enemies/enemy_heavy_mech.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/enemies/build_enemies_and_props.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [0.96, 0.96, 0.96], "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": False, "collider_type": "capsule", "collider_radius": 0.82, "collider_height": 2.08, "default_anim": "Idle", "skeleton_utils_clone": True, "tags": ["enemy", "mech", "heavy", "boss", "animated"]},
    },
    "prop_wood_crate.glb": {
        "id": "prop.wood_crate",
        "category": "prop",
        "label": "Destructible Wood Supply Crate",
        "blend_source": "assets/blender/enemies/prop_wood_crate.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/enemies/build_enemies_and_props.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.0, 1.0, 1.0], "target_height": 0.96, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": True, "collider_type": "box", "destructible": True, "heals": False, "tags": ["prop", "destructible", "crate"]},
    },
    "prop_wood_barrel.glb": {
        "id": "prop.wood_barrel",
        "category": "prop",
        "label": "Destructible Oak Healing Barrel",
        "blend_source": "assets/blender/enemies/prop_wood_barrel.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/enemies/build_enemies_and_props.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.068, 1.068, 1.068], "target_height": 1.02, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": True, "collider_type": "cylinder", "destructible": True, "heals": True, "tags": ["prop", "destructible", "barrel", "heal"]},
    },
    "prop_gate_generator.glb": {
        "id": "prop.gate_generator",
        "category": "prop",
        "label": "Zone 2 Crimson Gate Energy Generator",
        "blend_source": "assets/blender/enemies/prop_gate_generator.blend",
        "blend_mode": "canonical_export",
        "build_script": "assets/blender/enemies/build_gate_generator_and_props.py",
        "collider_json": None,
        "license": "Original",
        "default_transform": {"position": [0, 0, 0], "rotation_euler_rad": [0, 0, 0], "scale": [1.071, 1.071, 1.071], "target_height": 2.35, "ground_y_offset": 0.0},
        "prefab_defaults": {"cast_shadow": True, "receive_shadow": True, "frustum_culled": True, "collider_type": "cylinder", "destructible": True, "tags": ["prop", "objective", "generator", "ch1"]},
    },
}

PREFABS = {
    "prefab.hero_gemini": {"asset": "hero.gemini_vroid", "components": {"Transform": {"scale": [1.133, 1.133, 1.133]}, "Animator": {"pack": "anim.gemini_mixamo", "defaultClip": "Idle"}, "WeaponSlot": {"asset": "weapon.starlight_wand", "bone": "J_Bip_R_Hand"}}},
    "prefab.hero_deepseek": {"asset": "hero.deepseek_vroid", "components": {"Transform": {"scale": [1.157, 1.157, 1.157]}, "Animator": {"pack": "anim.deepseek_mixamo", "defaultClip": "Idle"}}},
    "prefab.hero_chatgpt": {"asset": "hero.chatgpt_vroid", "components": {"Transform": {"scale": [1.122, 1.122, 1.122]}, "Animator": {"pack": "anim.chatgpt_mixamo", "defaultClip": "Idle"}, "WeaponSlot": {"asset": "weapon.dragon_lance", "bone": "J_Bip_R_Hand"}}},
    "prefab.enemy_drone": {"asset": "enemy.drone_bot", "components": {"Transform": {"scale": [1.18, 1.18, 1.18]}, "EnemyAI": {"archetype": "ranged_hover"}, "Animator": {"defaultClip": "Idle"}}},
    "prefab.enemy_heavy_mech": {"asset": "enemy.heavy_mech", "components": {"Transform": {"scale": [0.96, 0.96, 0.96]}, "EnemyAI": {"archetype": "melee_heavy"}, "Animator": {"defaultClip": "Idle"}}},
    "prefab.enemy_boss_mech": {"asset": "enemy.heavy_mech", "components": {"Transform": {"scale": [1.32, 1.32, 1.32]}, "EnemyAI": {"archetype": "boss", "bossCrown": True}, "Animator": {"defaultClip": "Idle"}}},
    "prefab.prop_crate": {"asset": "prop.wood_crate", "components": {"Transform": {"scale": [1.0, 1.0, 1.0]}, "Destructible": {"heals": False, "drop": "orb"}}},
    "prefab.prop_barrel_heal": {"asset": "prop.wood_barrel", "components": {"Transform": {"scale": [1.068, 1.068, 1.068]}, "Destructible": {"heals": True, "drop": "heal"}}},
    "prefab.prop_generator": {"asset": "prop.gate_generator", "components": {"Transform": {"scale": [1.071, 1.071, 1.071]}, "Destructible": {"objective": "unlock_red_gate"}}},
}


def read_glb(path):
    with open(path, "rb") as f:
        magic, ver, length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", f"Invalid glTF magic in {path}"
        while f.tell() < length:
            clen, ctype = struct.unpack("<I4s", f.read(8))
            data = f.read(clen)
            if ctype == b"JSON":
                return json.loads(data.decode("utf-8"))
    raise ValueError(f"No JSON chunk in {path}")


def mat4_from_trs(t=(0, 0, 0), r=(0, 0, 0, 1), s=(1, 1, 1)):
    x, y, z, w = r
    sx, sy, sz = s
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return [
        [(1 - 2 * (yy + zz)) * sx, (2 * (xy - wz)) * sy, (2 * (xz + wy)) * sz, t[0]],
        [(2 * (xy + wz)) * sx, (1 - 2 * (xx + zz)) * sy, (2 * (yz - wx)) * sz, t[1]],
        [(2 * (xz - wy)) * sx, (2 * (yz + wx)) * sy, (1 - 2 * (xx + yy)) * sz, t[2]],
        [0, 0, 0, 1],
    ]


def mat4_mul(A, B):
    return [[sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def node_mat(n):
    if "matrix" in n:
        m = n["matrix"]
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    return mat4_from_trs(n.get("translation", (0, 0, 0)), n.get("rotation", (0, 0, 0, 1)), n.get("scale", (1, 1, 1)))


def xform(M, p):
    return (
        M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2] + M[0][3],
        M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2] + M[1][3],
        M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2] + M[2][3],
    )


def world_aabb(g):
    nodes = g.get("nodes", [])
    parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    cache = {}

    def get_wm(i):
        if i not in cache:
            lm = node_mat(nodes[i])
            cache[i] = mat4_mul(get_wm(parents[i]), lm) if i in parents else lm
        return cache[i]

    mn = [1e18] * 3
    mx = [-1e18] * 3
    found = False
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        wm = get_wm(i)
        is_skinned = "skin" in n
        for pr in g["meshes"][n["mesh"]].get("primitives", []):
            pidx = pr.get("attributes", {}).get("POSITION")
            if pidx is None:
                continue
            acc = g["accessors"][pidx]
            if "min" not in acc or "max" not in acc:
                continue
            a0, a1 = acc["min"], acc["max"]
            for pt in [(x, y, z) for x in (a0[0], a1[0]) for y in (a0[1], a1[1]) for z in (a0[2], a1[2])]:
                tp = pt if is_skinned else xform(wm, pt)
                for k in range(3):
                    mn[k] = min(mn[k], tp[k])
                    mx[k] = max(mx[k], tp[k])
                found = True
    if not found:
        return None
    return {
        "min": [round(v, 4) for v in mn],
        "max": [round(v, 4) for v in mx],
        "size": [round(mx[k] - mn[k], 4) for k in range(3)],
    }


def main():
    assets = {}
    missing_blends = []
    model_files = sorted(f for f in os.listdir(MODELS_DIR) if f.endswith((".glb", ".vrm")))
    for fn in model_files:
        assert fn in REGISTRY, f"Unregistered model file: {fn}"
        meta = REGISTRY[fn]
        path = os.path.join(MODELS_DIR, fn)
        g = read_glb(path)
        size_b = os.path.getsize(path)
        tris = verts = 0
        for m in g.get("meshes", []):
            for pr in m.get("primitives", []):
                pidx = pr.get("attributes", {}).get("POSITION")
                if pidx is not None:
                    verts += g["accessors"][pidx]["count"]
                if "indices" in pr:
                    tris += g["accessors"][pr["indices"]]["count"] // 3
                elif pidx is not None:
                    tris += g["accessors"][pidx]["count"] // 3
        anims = []
        for a in g.get("animations", []):
            dur = 0.0
            for s in a.get("samplers", []):
                ia = g["accessors"][s["input"]]
                if ia.get("max"):
                    dur = max(dur, float(ia["max"][0]))
            anims.append({"name": a.get("name", "?"), "duration_sec": round(dur, 3), "channels": len(a.get("channels", []))})
        exts = g.get("extensionsUsed", [])
        vrm_ver = "1.0" if "VRMC_vrm" in exts else ("0.x" if "VRM" in exts else None)
        blend_abs = os.path.join(ROOT, meta["blend_source"])
        blend_ok = os.path.isfile(blend_abs)
        if not blend_ok:
            missing_blends.append((fn, meta["blend_source"]))

        assets[meta["id"]] = {
            "id": meta["id"],
            "category": meta["category"],
            "label": meta["label"],
            "url": f"./assets/models/{fn}",
            "filename": fn,
            "format": "vrm" if fn.endswith(".vrm") else "glb",
            "vrm_version": vrm_ver,
            "file_size_bytes": size_b,
            "file_size_mb": round(size_b / 1024 / 1024, 3),
            "blend_source": meta["blend_source"],
            "blend_exists": blend_ok,
            "blend_mode": meta["blend_mode"],
            "build_script": meta["build_script"],
            "collider_json": meta["collider_json"],
            "license": meta["license"],
            "stats": {
                "meshes": len(g.get("meshes", [])),
                "nodes": len(g.get("nodes", [])),
                "materials": len(g.get("materials", [])),
                "images": len(g.get("images", [])),
                "vertices": verts,
                "triangles": tris,
                "animations": anims,
            },
            "aabb": world_aabb(g),
            "default_transform": meta["default_transform"],
            "prefab_defaults": meta["prefab_defaults"],
        }

    manifest = {
        "schema_version": "1.0.0",
        "project": "pantheon-rebellion",
        "coordinate_system": "glTF / Three.js Y-up (right-handed, meters, +Z forward)",
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "blend_coverage": f"{len(model_files) - len(missing_blends)}/{len(model_files)}",
        "assets": assets,
        "prefabs": PREFABS,
    }
    for out_p in (OUT_SRC_JSON, OUT_PUB_JSON):
        os.makedirs(os.path.dirname(out_p), exist_ok=True)
        with open(out_p, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
            f.write("\n")
    print(f"WROTE {OUT_SRC_JSON}")
    print(f"WROTE {OUT_PUB_JSON}")
    print(f"AUDIT: {len(assets)} assets | blend_coverage={manifest['blend_coverage']} | prefabs={len(PREFABS)}")
    if missing_blends:
        print("MISSING BLENDS:", missing_blends)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
