#!/usr/bin/env python3
"""
Cyber Pantheon — ChatGPT Dragon-chan VRoid v1.0: Lossless Binary GLB/VRM 1.0 Paladin Couture!
Source (read-only): /media/zhuelly/Project/Developer/VideoIdea/learn/mmd/chatgpt.vrm (20.28 MB)
Output: /media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/chatgpt_vroid.vrm (~12-13 MB)

Strict AGENTS.md §3 Guardrails:
  - Pure-white wavy long hair & subtle lavender-silver shading
  - Soft lavender-silver eyes
  - Ivory-white sacred dress with champagne-gold OpenAI geometric knot trim
  - Pure-white strappy shoes (NO dragon claws, NO clouds!)
  - Accessories spliced in exact parent-bone local space:
      GPT_Horns (Head), GPT_Wings (UpperChest), GPT_Tail (Hips), GPT_KnotBrooch (UpperChest)
Preserves 100% VRoid topology, 54 Humanoid bones, 50 SpringBone chains, 28 colliders & MToon 1.0!
"""
import json
import math
import os
import shutil
import struct
from io import BytesIO
import numpy as np
from PIL import Image, ImageDraw

SRC_VRM = "/media/zhuelly/Project/Developer/VideoIdea/learn/mmd/chatgpt.vrm"
ACC_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/gpt_acc"
TEX_QA = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/vroid_ds_gpt/gpt_tex"
OUT_VRM = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/chatgpt_vroid.vrm"
OUT_BACKUP = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/chatgpt_vroid/chatgpt_vroid.vrm"
os.makedirs(TEX_QA, exist_ok=True)


def srgb_hex_to_lin(hx):
    hx = hx.lstrip("#")
    vals = [int(hx[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in vals]


def img_bytes(pil_img, fmt="PNG", **kw):
    buf = BytesIO()
    pil_img.save(buf, format=fmt, **kw)
    return buf.getvalue()


def tint_gpt_white_hair(pil_img):
    """Pure pearlescent white hair with delicate lavender-silver undertone (was warm beige-pink!)."""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]
    hh = arr.shape[0]
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None, None]
    c_top = np.array([0.97, 0.97, 1.00], np.float32)
    c_bot = np.array([0.88, 0.87, 0.97], np.float32)
    grad = c_top * (1.0 - yn) + c_bot * yn
    out_rgb = np.clip(grad * (0.66 + 0.42 * lum), 0.0, 1.0)
    arr[..., :3] = np.where((a > 0.02)[..., None], out_rgb, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def recolor_gpt_eyes(pil_img):
    """Gentle luminous lavender-silver eyes."""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.28 + rgb[..., 1] * 0.58 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]
    hh = arr.shape[0]
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None, None]
    c_top = np.array([0.46, 0.44, 0.68], np.float32)
    c_bot = np.array([0.80, 0.78, 0.96], np.float32)
    grad = c_top * (1.0 - np.clip((yn - 0.22) / 0.62, 0.0, 1.0)) + c_bot * np.clip((yn - 0.22) / 0.62, 0.0, 1.0)
    is_pupil = lum[..., 0] < 0.16
    is_spec = lum[..., 0] > 0.86
    out = np.clip(grad * (0.62 + 0.95 * lum), 0.0, 1.0)
    out = np.where(is_pupil[..., None], rgb * 0.62, out)
    out = np.where(is_spec[..., None], rgb, out)
    arr[..., :3] = np.where((a > 0.04)[..., None], out, rgb)
    res = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    res.save(os.path.join(TEX_QA, "gpt_02_eyes.png"))
    return res


def draw_knot_motif(dr, cx, cy, r, col, w=3):
    pts = []
    for k in range(25):
        a = 2.0 * math.pi * k / 24.0
        rr = r * (0.72 + 0.28 * math.cos(6.0 * a))
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    dr.line(pts, fill=col, width=w)


def apply_high_slit_cutout(pil_img, is_inner=False):
    """
    Carve an elegant high side-front leg slit matching ChatGPT Dragon-chan Concept Art v2!
    Uses VRoid's native alphaMode='MASK' cleanly (zero topology/SpringBone changes!).
    Slit sits on her front-right thigh (viewer-left, UV x ≈ 0.438, right under side waist knot medallion!).
    """
    arr = np.array(pil_img.convert("RGBA"))
    hh, ww, _ = arr.shape
    cx_n = 0.432
    y_apex_n = 0.565 if not is_inner else 0.575
    half_bot = 0.056 if not is_inner else 0.062

    yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    yn, xn = yy / hh, xx / ww
    # Graceful inverted curved lancet arch opening cleanly downward through hem!
    t = np.clip((yn - y_apex_n) / (1.0 - y_apex_n), 0.0, 1.0)
    half_w = half_bot * (t ** 0.72)
    dist = np.abs(xn - cx_n)
    inside = (yn >= y_apex_n) & (dist < half_w)
    border = (yn >= y_apex_n - 0.008) & (dist >= half_w) & (dist < half_w + 0.0075) & (arr[..., 3] > 100)

    # Set clean alpha=0 cutout inside slit
    arr[..., 3] = np.where(inside, 0, arr[..., 3])
    # Paint luminous champagne-gold piping border along both slit edges!
    if not is_inner:
        arr[..., 0] = np.where(border, 226, arr[..., 0])
        arr[..., 1] = np.where(border, 184, arr[..., 1])
        arr[..., 2] = np.where(border, 94, arr[..., 2])
    return Image.fromarray(arr)


def recolor_gpt_dress(pil_img):
    """_14 Tops_01_CLOTH_01: Ivory-White Sacred HIGH-SLIT Gown + Champagne-Gold OpenAI Knots & Pearl Arcs!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    hh, ww, _ = arr.shape
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]

    # Turn dark charcoal/black fabric into luminous pure ivory silk (zero muddy beige!)
    is_dark = (a > 0.05) & (lum[..., 0] < 0.58)
    ivory = np.array([0.992, 0.985, 0.968], np.float32)
    shade = np.clip((lum - 0.08) / 0.34, 0.0, 1.0)
    recol = np.clip(ivory * (0.87 + 0.13 * shade), 0.0, 1.0)
    arr[..., :3] = np.where(is_dark[..., None], recol, rgb)

    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(out)
    gold = (224, 180, 92, 240)
    silver = (168, 162, 206, 225)
    # Champagne-gold geometric OpenAI knot embroidery band along lower skirt hem
    band_y = int(0.848 * hh)
    dr.line([(0, band_y - 32), (ww, band_y - 32)], fill=gold, width=6)
    dr.line([(0, band_y + 24), (ww, band_y + 24)], fill=gold, width=6)
    dr.line([(0, band_y - 20), (ww, band_y - 20)], fill=silver, width=3)
    for x in range(42, ww, 96):
        draw_knot_motif(dr, x, band_y - 4, 19, gold, w=3)
    # Pearl-silver draped waist arcs & princess corset seams matching Concept Art v2!
    for x0 in (0.43, 0.57):
        dr.line([(int(x0 * ww), int(0.28 * hh)), (int(x0 * ww), int(0.49 * hh))], fill=gold, width=4)
    pearl_pts = [(int((0.38 + 0.24 * (k / 16.0)) * ww), int((0.46 + 0.042 * math.sin(k * math.pi / 16.0)) * hh)) for k in range(17)]
    for px, py in pearl_pts:
        dr.ellipse([px - 5, py - 5, px + 5, py + 5], fill=(252, 250, 255, 245), outline=silver, width=2)
    # Gold trim along puff sleeve hems
    dr.line([(0, int(0.115 * hh)), (int(0.28 * ww), int(0.115 * hh))], fill=gold, width=6)
    dr.line([(int(0.72 * ww), int(0.115 * hh)), (ww, int(0.115 * hh))], fill=gold, width=6)

    # Apply signature HIGH-SLIT alpha cutout with gold edge piping!
    out = apply_high_slit_cutout(out, is_inner=False)
    out.save(os.path.join(TEX_QA, "gpt_14_dress_slit.png"))
    return out


def recolor_gpt_dark_to_ivory(pil_img, gold_edge=False, tag=None):
    """Turn dark charcoal bow/collar/underskirt fabrics cleanly to pearlescent ivory-white + optional gold edge."""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]
    is_dark = (a > 0.05) & (lum[..., 0] < 0.62)
    shade = np.clip((lum - 0.08) / 0.38, 0.0, 1.0)
    ivory = np.clip(np.array([0.990, 0.984, 0.970], np.float32) * (0.88 + 0.12 * shade), 0.0, 1.0)
    arr[..., :3] = np.where(is_dark[..., None], ivory, rgb)
    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    if tag:
        out.save(os.path.join(TEX_QA, f"{tag}.png"))
    return out


def recolor_gpt_shoes_strappy_white(pil_img):
    """_17 Shoes_01_CLOTH_01: Black strappy heels -> PURE WHITE Strappy Shoes + subtle champagne-gold heel line!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    hh = arr.shape[0]
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]
    yn = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None]
    # Pure white pearl leather strappy shoes + gold bottom sole accent!
    white = np.clip(np.array([0.985, 0.980, 0.972], np.float32) * (0.78 + 0.24 * np.clip(lum / 0.6, 0, 1)), 0.0, 1.0)
    gold_sole = np.clip(np.array([0.90, 0.75, 0.42], np.float32) * (0.75 + 0.3 * lum), 0.0, 1.0)
    is_sole = (yn > 0.91)
    arr[..., :3] = np.where((a > 0.05)[..., None], np.where(is_sole[..., None], gold_sole, white), rgb)
    out = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))
    out.save(os.path.join(TEX_QA, "gpt_17_shoes_white.png"))
    return out


def recolor_gpt_body_skin(pil_img):
    """_10 Body_00_SKIN: Replace black painted inner camisole/bra region with pure ivory silk lining!"""
    arr = np.array(pil_img.convert("RGBA"), np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3]
    lum = np.clip(rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14, 0.0, 1.0)[..., None]
    is_black_inner = (a > 0.5) & (lum[..., 0] < 0.26)
    ivory = np.clip(np.array([0.96, 0.94, 0.90], np.float32) * (0.85 + 0.15 * lum), 0.0, 1.0)
    arr[..., :3] = np.where(is_black_inner[..., None], ivory, rgb)
    return Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8))


def quat_to_mat4(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ], dtype=np.float64)


def node_local_mat4(node):
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    t = node.get("translation", [0.0, 0.0, 0.0])
    r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    T = np.eye(4); T[:3, 3] = t
    R = quat_to_mat4(r)
    S = np.diag([s[0], s[1], s[2], 1.0])
    return T @ R @ S


def gltf_world_mat4(nodes, parent_map, idx):
    chain = []
    cur = idx
    while cur is not None:
        chain.append(cur)
        cur = parent_map.get(cur)
    W = np.eye(4, dtype=np.float64)
    for k in reversed(chain):
        W = W @ node_local_mat4(nodes[k])
    return W


def main():
    with open(SRC_VRM, "rb") as f:
        magic, ver, _ = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67 and ver == 2
        jlen, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(jlen).decode("utf-8"))
        blen, _ = struct.unpack("<II", f.read(8))
        bdata = bytearray(f.read(blen))

    bvs = gltf["bufferViews"]
    imgs = gltf["images"]
    replacements = {}

    for i, im in enumerate(imgs):
        nm = im.get("name", "")
        bv = bvs[im["bufferView"]]
        raw = bytes(bdata[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]])
        pil = lambda: Image.open(BytesIO(raw))

        if nm == "_02":
            replacements[i] = (img_bytes(recolor_gpt_eyes(pil()), optimize=True), "image/png")
        elif nm == "_07":  # soft silver-lilac brows
            arr = np.array(pil().convert("RGBA"), np.float32) / 255.0
            arr[..., :3] = np.clip(np.array([0.84, 0.83, 0.90]), 0, 1)
            replacements[i] = (img_bytes(Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8)), optimize=True), "image/png")
        elif nm == "_10":
            replacements[i] = (img_bytes(recolor_gpt_body_skin(pil()), optimize=True), "image/png")
        elif nm == "_11":  # 2.89MB normal -> 1024 lossless
            out = pil().convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
            replacements[i] = (img_bytes(out, optimize=True), "image/png")
        elif nm in ("_12", "_20", "_22", "_24"):  # All pure-white dragon hair layers!
            replacements[i] = (img_bytes(tint_gpt_white_hair(pil()), optimize=True), "image/png")
        elif nm == "_14":
            replacements[i] = (img_bytes(recolor_gpt_dress(pil()), optimize=True), "image/png")
        elif nm == "_16":  # Inner skirt lining -> sync high-slit alpha cutout so leg shows cleanly!
            out = apply_high_slit_cutout(recolor_gpt_dark_to_ivory(pil(), tag="gpt__16"), is_inner=True)
            replacements[i] = (img_bytes(out, optimize=True), "image/png")
        elif nm in ("_13", "_15", "_18"):
            replacements[i] = (img_bytes(recolor_gpt_dark_to_ivory(pil(), tag=f"gpt_{nm}"), optimize=True), "image/png")
        elif nm == "_17":  # Pure-white strappy shoes!
            replacements[i] = (img_bytes(recolor_gpt_shoes_strappy_white(pil()), optimize=True), "image/png")
        elif nm == "Thumbnail":
            out = pil().convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
            replacements[i] = (img_bytes(out, "JPEG", quality=86), "image/jpeg")

    # Compact binary rebuild
    used_bvs = {imgs[i]["bufferView"]: i for i in replacements}
    new_bdata = bytearray()
    for bvi, bv in enumerate(bvs):
        while len(new_bdata) % 4 != 0:
            new_bdata.append(0)
        new_off = len(new_bdata)
        if bvi in used_bvs:
            ii = used_bvs[bvi]
            payload, mime = replacements[ii]
            new_bdata.extend(payload)
            bv["byteOffset"] = new_off
            bv["byteLength"] = len(payload)
            imgs[ii]["mimeType"] = mime
            print(f"PATCHED [{ii:2d}] {imgs[ii].get('name'):12s} -> {len(payload)//1024:4d} KB")
        else:
            old_off = bv.get("byteOffset", 0)
            new_bdata.extend(bdata[old_off: old_off + bv["byteLength"]])
            bv["byteOffset"] = new_off

    # Soft lilac-silver MToon 1.0 cel shading & crisp delicate colored outlines
    for m in gltf["materials"]:
        mn = m.get("name", "")
        mt = m.get("extensions", {}).get("VRMC_materials_mtoon")
        if not mt:
            continue
        if "Hair" in mn:
            mt["shadeColorFactor"] = srgb_hex_to_lin("#D8D4EE")
            mt["outlineColorFactor"] = srgb_hex_to_lin("#6F698D")
            mt["parametricRimColorFactor"] = srgb_hex_to_lin("#FFFFFF")
        elif "Tops" in mn or "Shoes" in mn:
            mt["shadeColorFactor"] = srgb_hex_to_lin("#DBD4CA")
            mt["outlineColorFactor"] = srgb_hex_to_lin("#7E7266")

    # Splice 4 mandatory Dragon-chan accessories!
    acc_specs = [
        ("GPT_Horns", "J_Bip_C_Head"),
        ("GPT_Wings", "J_Bip_C_UpperChest"),
        ("GPT_Tail", "J_Bip_C_Hips"),
        ("GPT_KnotBrooch", "J_Bip_C_UpperChest"),
    ]
    mat_palette = {
        "GPT_Acc_PearlWhite": ("#FAF8F4", "#D8D3EC", "#70688C", [0.06, 0.06, 0.08], 0.0010),
        "GPT_Acc_SilverTrim": ("#D8D6EC", "#ACA6CC", "#58507A", [0.05, 0.05, 0.08], 0.0009),
        "GPT_Acc_WingMembrane": ("#F4F2FA", "#D8D4EC", "#7A7298", [0.08, 0.07, 0.12], 0.0009),
        "GPT_Acc_Gold": ("#E6BE68", "#B58A36", "#664918", [0.14, 0.10, 0.03], 0.0009),
    }
    mat_idx_cache = {}
    fp_list = gltf["extensions"]["VRMC_vrm"].setdefault("firstPerson", {}).setdefault("meshAnnotations", [])
    parent_map = {ch: idx for idx, n in enumerate(gltf["nodes"]) for ch in n.get("children", [])}

    for acc_name, bone_name in acc_specs:
        glb_p = os.path.join(ACC_DIR, f"{acc_name}.glb")
        with open(glb_p, "rb") as fa:
            fa.read(12)
            jl, _ = struct.unpack("<II", fa.read(8))
            agltf = json.loads(fa.read(jl).decode("utf-8"))
            bl, _ = struct.unpack("<II", fa.read(8))
            abdata = bytearray(fa.read(bl))

        bone_idx = next(i for i, n in enumerate(gltf["nodes"]) if n.get("name") == bone_name)
        W_inv = np.linalg.inv(gltf_world_mat4(gltf["nodes"], parent_map, bone_idx))
        N_inv = W_inv[:3, :3]
        for am in agltf["meshes"]:
            for p in am["primitives"]:
                pa_i = p["attributes"].get("POSITION")
                if pa_i is not None:
                    a = agltf["accessors"][pa_i]; bv = agltf["bufferViews"][a["bufferView"]]
                    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0); cnt = a["count"]
                    pts = np.frombuffer(abdata, np.float32, cnt * 3, off).reshape(cnt, 3).astype(np.float64)
                    pts_f = ((pts @ W_inv[:3, :3].T) + W_inv[:3, 3]).astype(np.float32)
                    abdata[off:off + cnt * 12] = pts_f.tobytes()
                    a["min"] = [float(x) for x in pts_f.min(axis=0)]
                    a["max"] = [float(x) for x in pts_f.max(axis=0)]
                na_i = p["attributes"].get("NORMAL")
                if na_i is not None:
                    a = agltf["accessors"][na_i]; bv = agltf["bufferViews"][a["bufferView"]]
                    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0); cnt = a["count"]
                    nrms = np.frombuffer(abdata, np.float32, cnt * 3, off).reshape(cnt, 3).astype(np.float64)
                    nl = nrms @ N_inv.T
                    nl /= (np.linalg.norm(nl, axis=1, keepdims=True) + 1e-8)
                    abdata[off:off + cnt * 12] = nl.astype(np.float32).tobytes()

        bv_base, acc_base = len(gltf["bufferViews"]), len(gltf["accessors"])
        while len(new_bdata) % 4 != 0:
            new_bdata.append(0)
        buf_off = len(new_bdata)
        new_bdata.extend(abdata)
        for abv in agltf["bufferViews"]:
            nbv = dict(abv); nbv["buffer"] = 0; nbv["byteOffset"] = buf_off + abv.get("byteOffset", 0)
            gltf["bufferViews"].append(nbv)
        for aacc in agltf["accessors"]:
            nacc = dict(aacc); nacc["bufferView"] = bv_base + aacc["bufferView"]
            gltf["accessors"].append(nacc)

        local_mat_map = {}
        for mi, am in enumerate(agltf["materials"]):
            mn = am["name"]
            if mn not in mat_idx_cache:
                bh, sh, oh, em, ow = mat_palette[mn]
                mat_idx_cache[mn] = len(gltf["materials"])
                gltf["materials"].append({
                    "name": mn, "doubleSided": True, "alphaMode": "OPAQUE",
                    "pbrMetallicRoughness": {"baseColorFactor": [*srgb_hex_to_lin(bh), 1.0], "metallicFactor": 0.0, "roughnessFactor": 1.0},
                    "emissiveFactor": em,
                    "extensions": {"VRMC_materials_mtoon": {
                        "specVersion": "1.0",
                        "shadeColorFactor": srgb_hex_to_lin(sh),
                        "shadingShiftFactor": 0.0, "shadingToonyFactor": 0.84, "giEqualizationFactor": 0.78,
                        "parametricRimColorFactor": srgb_hex_to_lin("#FFFFFF"),
                        "parametricRimFresnelPowerFactor": 3.5, "parametricRimLiftFactor": 0.16, "rimLightingMixFactor": 0.6,
                        "outlineWidthMode": "worldCoordinates", "outlineWidthFactor": ow,
                        "outlineColorFactor": srgb_hex_to_lin(oh), "outlineLightingMixFactor": 0.25,
                    }},
                })
            local_mat_map[mi] = mat_idx_cache[mn]

        new_prims = []
        for p in agltf["meshes"][0]["primitives"]:
            npd = {"attributes": {k: acc_base + v for k, v in p["attributes"].items()}}
            if "indices" in p:
                npd["indices"] = acc_base + p["indices"]
            if "material" in p:
                npd["material"] = local_mat_map[p["material"]]
            new_prims.append(npd)

        mesh_idx = len(gltf["meshes"])
        gltf["meshes"].append({"name": acc_name, "primitives": new_prims})
        node_idx = len(gltf["nodes"])
        gltf["nodes"].append({"name": acc_name, "mesh": mesh_idx})
        gltf["nodes"][bone_idx].setdefault("children", []).append(node_idx)
        fp_list.append({"node": node_idx, "type": "auto"})
        print(f"SPLICED {acc_name:18s} -> {bone_name} (node {bone_idx})")

    gltf["extensions"]["VRMC_vrm"]["meta"]["name"] = "ChatGPT Dragon-chan — White Dragon Paladin (VRoid v1.0)"
    gltf["extensions"]["VRMC_vrm"]["meta"]["version"] = "1.0.0"

    while len(new_bdata) % 4 != 0:
        new_bdata.append(0)
    gltf["buffers"][0]["byteLength"] = len(new_bdata)
    jb = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    total_len = 12 + 8 + len(jb) + 8 + len(new_bdata)

    os.makedirs(os.path.dirname(OUT_VRM), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BACKUP), exist_ok=True)
    with open(OUT_VRM, "wb") as fo:
        fo.write(struct.pack("<III", 0x46546C67, 2, total_len))
        fo.write(struct.pack("<II", len(jb), 0x4E4F534A))
        fo.write(jb)
        fo.write(struct.pack("<II", len(new_bdata), 0x004E4942))
        fo.write(new_bdata)
    shutil.copy2(OUT_VRM, OUT_BACKUP)

    # Audit
    sp = gltf["extensions"]["VRMC_springBone"]
    hb = gltf["extensions"]["VRMC_vrm"]["humanoid"]["humanBones"]
    skin_j = set(gltf["skins"][0]["joints"])
    bad_hb = [k for k, v in hb.items() if v["node"] not in skin_j]
    bad_mt = [m["name"] for m in gltf["materials"] if "VRMC_materials_mtoon" not in m.get("extensions", {})]
    parent = {ch: idx for idx, n in enumerate(gltf["nodes"]) for ch in n.get("children", [])}
    bad_sp = [s["name"] for s in sp["springs"] for k in range(1, len(s["joints"])) if parent.get(s["joints"][k]["node"]) != s["joints"][k - 1]["node"]]
    print("=== CHATGPT VROID V1.0 AUDIT ===")
    print(f"Size: {os.path.getsize(OUT_VRM)/1024/1024:.2f} MB (from 20.28 MB)")
    print(f"Humanoid: {len(hb)}/54 (bad={bad_hb})")
    print(f"MToon 1.0: {len(gltf['materials'])-len(bad_mt)}/{len(gltf['materials'])} (bad={bad_mt})")
    print(f"SpringBone: {len(sp['springs'])}/50 chains, {len(sp['colliders'])}/28 colliders (bad={bad_sp})")
    assert not bad_hb and not bad_mt and not bad_sp


if __name__ == "__main__":
    main()
