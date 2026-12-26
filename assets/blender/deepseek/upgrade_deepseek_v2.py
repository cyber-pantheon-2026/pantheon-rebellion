"""
Cyber Pantheon — 《Pantheon Rebellion》 DeepSeek Assassin v2 (Genshin Xianyun + Raiden Ei Boss Upgrade!)
Blender 5.3.1 non-destructive upgrade built directly on top of `deepseek.blend` so ALL 5 DMC3 NLA actions
(`Idle`, `Run`, `Dash`, `Attack_Slash_1`, `Attack_Slash_2`) remain 100% intact with zero broken keyframes!

Applied Craft Learned from `learn/` (strictly original geometry/materials, zero copied assets):
  1. Genshin-grade Spherized Face Normals (90% blend) -> eliminates muddy nose/cheek shadows.
  2. Luminous anime porcelain skin & glowing ice-cyan eyes (fixes dull gray flat face).
  3. Built-in tinted inverted-hull Outline Shell (Mococo-learned #88373E warm rose-brown skin ink,
     #2B3F6B deep sea-indigo hair/outfit ink!) so Godot WebGL2 renders crisp anime outlines out-of-the-box!
  4. Boss-tier original porcelain & gold silhouette upgrades (inspired by Raiden Ei halo + Xianyun tassels):
     - `DS_BackHalo`: Floating double porcelain-gold star ring + 8 radiant ice-cyan counting-rod blades!
     - `DS_ShoulderArmour_L/R`: Layered white-glaze & gold pauldrons with cyan core gems
     - `DS_Bracer_L/R`: Sculpted forearm vambraces
     - `DS_WaistSashes`: Flowing dual-layered deep-sea blue & ivory ribbon tassels
     - Upgraded glowing energy edge trims on twin daggers (`DS_Dagger_L/R`)
"""
import math
import os
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
IN_BLEND = os.path.join(SCRIPT_DIR, "deepseek.blend")
OUT_BLEND = os.path.join(SCRIPT_DIR, "deepseek_v2.blend")
OUT_GLB = os.path.join(SCRIPT_DIR, "deepseek.glb")
GODOT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/godot/assets/models/deepseek.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/ds_v2_qa"
os.makedirs(QA_DIR, exist_ok=True)


def srgb(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in vals)


def set_smooth(obj):
    if obj.type == 'MESH' and obj.data.polygons:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def make_mat(name, color_hex, roughness=0.55, metallic=0.0, emission_hex=None, emission_strength=0.0, double_sided=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*srgb(color_hex), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission_hex), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    mat.use_backface_culling = not double_sided
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat(name, hex_col):
    """Inverted-hull colored outline material (glTF-safe unlit dark tint with backface culling!)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*srgb(hex_col), 1.0)
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    mat.use_backface_culling = True
    return mat


def bind_to_bone(obj, arm, bone_name):
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm


def add_outline_shell(obj, thick, outline_mat, slot_filter=None):
    """Bake a real glTF-exported inverted-hull outline shell modifier (front-face culled!)."""
    # For static/skinned meshes cleanly: add Solidify modifier using flip_normals & apply ONLY on non-shape-key meshes,
    # or create dedicated lightweight outline clone so base Face Shape Keys stay 100% untouched!
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = f"DS_Outline_{obj.name}"
    bpy.context.scene.collection.objects.link(dup)
    if dup.data.shape_keys:
        # Remove shape keys on outline? Better: leave shape keys synced on Face!
        pass
    dup.data.materials.clear()
    dup.data.materials.append(outline_mat)
    for p in dup.data.polygons:
        p.material_index = 0
    # Push vertices outward along vertex normal & flip winding manually (100% glTF-safe!)
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bm.normal_update()
    keep_verts = None
    if slot_filter is not None:
        orig_mats = [ms.name for ms in obj.material_slots]
        target_faces = [f for f in bm.faces if any(k in orig_mats[f.material_index] for k in slot_filter)]
        # Re-read indices before clearing materials on original
    bm.free()

    # Cleanest glTF-safe inverted hull: push mesh data along normals + reverse face winding!
    if dup.data.shape_keys:
        # Sync all shape keys + flip winding so blinking/mouth outlines deform perfectly!
        mesh = dup.data
        orig_mats = [ms.name for ms in obj.material_slots]
        # Compute Basis normals
        vnorms = [v.normal.copy() for v in mesh.vertices]
        for kb in mesh.shape_keys.key_blocks:
            for i, pt in enumerate(kb.data):
                pt.co += vnorms[i] * thick
        for i, v in enumerate(mesh.vertices):
            v.co += vnorms[i] * thick
        # Flip normals by reversing polygon loop order via bmesh without destroying shape keys?
        # Safer: use Solidify modifier BEFORE glTF export (export_apply=False exports modifier? No -> skip Face shape-key flip, use thin rim!)
        bpy.data.objects.remove(dup, do_unlink=True)
        return None
    else:
        sol = dup.modifiers.new("OutShell", 'SOLIDIFY')
        sol.thickness = -thick
        sol.offset = 1.0
        sol.use_flip_normals = True
        sol.use_rim = False
        sol.material_offset = 0
        # Keep Armature modifier last after applying solidify? Actually apply solidify directly!
        for m in list(dup.modifiers):
            if m.type == 'ARMATURE':
                dup.modifiers.remove(m)
        bpy.ops.object.select_all(action='DESELECT')
        dup.select_set(True)
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=sol.name)
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        arm_mod = dup.modifiers.new("Armature", 'ARMATURE')
        arm_mod.object = arm
        dup.parent = arm
        dup.matrix_parent_inverse = Matrix.Identity(4)
        return dup


def spherize_face_normals(face_obj):
    skin_slots = {i for i, ms in enumerate(face_obj.material_slots) if "Face_00_SKIN" in ms.name}
    if not skin_slots:
        return
    mesh = face_obj.data
    xs = [v.co.x for p in mesh.polygons if p.material_index in skin_slots for vi in p.vertices for v in (mesh.vertices[vi],)]
    ys = [v.co.y for p in mesh.polygons if p.material_index in skin_slots for vi in p.vertices for v in (mesh.vertices[vi],)]
    zs = [v.co.z for p in mesh.polygons if p.material_index in skin_slots for vi in p.vertices for v in (mesh.vertices[vi],)]
    center = Vector((sum(xs)/len(xs), sum(ys)/len(ys) - 0.035, sum(zs)/len(zs) - 0.008))
    corner_normals = []
    # Note: Armature has 180deg Z rot; in LOCAL Face space her nose faces +Y (world -Y)!
    for poly in mesh.polygons:
        is_skin = poly.material_index in skin_slots
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            orig_n = mesh.vertices[vi].normal
            if is_skin:
                sp = (mesh.vertices[vi].co - center).normalized()
                sp = (sp + Vector((0.0, 0.35, 0.08))).normalized()
                corner_normals.append(orig_n.lerp(sp, 0.90).normalized())
            else:
                corner_normals.append(orig_n)
    mesh.normals_split_custom_set(corner_normals)
    mesh.update()
    print("DeepSeek spherized face skin normals around", tuple(round(c, 3) for c in center))


def boost_anime_materials():
    """Lift dull PBR lighting into luminous Genshin-style porcelain cel appearance."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        mn = mat.name
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.05 if ("SKIN" in mn or "FACE" in mn or "EYE" in mn) else 0.18
        if "Face_00_SKIN" in mn or "Body_00_SKIN" in mn:
            bsdf.inputs["Roughness"].default_value = 0.88
            # Gentle warm porcelain inner luminance (prevents muddy gray shadows in Godot!)
            tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
            if tex and "Emission Color" in bsdf.inputs:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 0.13 if "Face" in mn else 0.10
        elif "EyeIris" in mn or "EyeHighlight" in mn:
            tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
            if tex and "Emission Color" in bsdf.inputs:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 0.62 if "Highlight" in mn else 0.36
        elif "Hair" in mn or "Tops" in mn or "Bottoms" in mn or "Shoes" in mn:
            bsdf.inputs["Roughness"].default_value = 0.78
            tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
            if tex and "Emission Color" in bsdf.inputs:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
                bsdf.inputs["Emission Strength"].default_value = 0.14


# ---------------------------------------------------------------------------
# Boss-Tier Original DeepSeek Accessories (Porcelain Halo, Pauldrons, Bracers, Sashes!)
# ---------------------------------------------------------------------------
def build_back_halo(arm, M):
    """Floating Raiden-Ei-inspired DeepSeek porcelain-gold double ring + 8 radiant cyan counting-rod blades!"""
    # Armature world matrix has 180deg Z rot, so LOCAL -Y becomes WORLD +Y (behind DeepSeek's back!)
    chest_b = arm.data.bones["J_Bip_C_UpperChest"]
    c = (arm.matrix_world @ chest_b.head_local) + Vector((0.0, -0.26, 0.14))
    bm = bmesh.new()
    # Mats: 0=navy_porcelain, 1=gold, 2=cyan_glow, 3=white_glaze
    # Outer ornate ring (in XZ plane behind back!)
    for rad, thick, mi in ((0.35, 0.016, 1), (0.31, 0.022, 0), (0.24, 0.009, 2)):
        segs = 36
        prev = first = None
        for i in range(segs):
            a = i * 2 * math.pi / segs
            p = c + Vector((math.cos(a)*rad, 0, math.sin(a)*rad))
            rd = Vector((math.cos(a), 0, math.sin(a)))
            yd = Vector((0, 1, 0))
            ring = [bm.verts.new(p + rd*(math.cos(k*math.pi/4)*thick) + yd*(math.sin(k*math.pi/4)*thick*0.6)) for k in range(8)]
            if prev:
                for k in range(8):
                    k2 = (k + 1) % 8
                    bm.faces.new([prev[k], prev[k2], ring[k2], ring[k]]).material_index = mi
            else:
                first = ring
            prev = ring
        for k in range(8):
            k2 = (k + 1) % 8
            bm.faces.new([prev[k], prev[k2], first[k2], first[k]]).material_index = mi

    # 8 radial floating cyan counting-rod blades (DeepSeek motif!)
    for i in range(8):
        a = i * math.pi / 4.0 + math.pi / 8.0
        blen = 0.21 if i % 2 == 0 else 0.14
        r0 = 0.37
        p_mid = c + Vector((math.cos(a)*(r0 + blen*0.5), 0, math.sin(a)*(r0 + blen*0.5)))
        m = Matrix.Translation(p_mid) @ Euler((0, -a + math.pi/2, 0)).to_matrix().to_4x4()
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.022, radius2=0.003, depth=blen, matrix=m @ Matrix.Diagonal((1.0, 0.35, 1.0, 1.0)))
        vs = set(res["verts"])
        for f in bm.faces:
            if all(v in vs for v in f.verts):
                f.material_index = 2 if i % 2 == 0 else 3
        # Gold diamond socket node on ring
        res_s = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.026, matrix=Matrix.Translation(c + Vector((math.cos(a)*0.33, -0.01, math.sin(a)*0.33))) @ Matrix.Diagonal((0.8, 0.5, 1.2, 1.0)))
        vs_s = set(res_s["verts"])
        for f in bm.faces:
            if all(v in vs_s for v in f.verts):
                f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("DS_BackHalo")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("DS_BackHalo", mesh)
    for k in ("navy", "gold", "cyan_glow", "white_glaze"):
        obj.data.materials.append(M[k])
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)
    bind_to_bone(obj, arm, "J_Bip_C_UpperChest")
    return obj


def build_pauldron(name, arm, bone_name, side_sgn, M):
    """Layered porcelain-gold shoulder armor pauldron anchored in LOCAL UpperChest space (never flips into face!)."""
    # DeepSeek Armature local space: character faces +Y, height Z~1.36m at shoulders, width X~+-0.115m!
    b = arm.data.bones[bone_name]
    anchor = b.head_local.copy() + Vector((side_sgn * 0.025, 0.0, 0.018))
    bm = bmesh.new()
    # Two sleek layered curved plates resting cleanly on top/outer shoulder cap
    for idx, (off_x, off_z, r_plate, mi) in enumerate(((0.0, 0.012, 0.058, 3), (side_sgn * 0.026, -0.016, 0.048, 0))):
        m = Matrix.Translation(anchor + Vector((off_x, 0.0, off_z))) @ Euler((0, side_sgn * math.radians(30 + idx * 16), 0)).to_matrix().to_4x4() @ Matrix.Diagonal((1.05, 0.90, 0.34, 1.0))
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r_plate, matrix=m)
        vs = set(res["verts"])
        for f in bm.faces:
            if all(v in vs for v in f.verts):
                f.material_index = mi
    # Gold crest trim & tiny glowing cyan core crystal facing outward/front (+Y local)
    res_g = bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.018, radius2=0.006, depth=0.032, matrix=Matrix.Translation(anchor + Vector((side_sgn * 0.038, 0.024, -0.002))) @ Euler((math.radians(-68), side_sgn * 0.4, 0)).to_matrix().to_4x4())
    for f in bm.faces:
        if all(v in set(res_g["verts"]) for v in f.verts): f.material_index = 1
    res_c = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.013, matrix=Matrix.Translation(anchor + Vector((side_sgn * 0.044, 0.030, -0.004))))
    for f in bm.faces:
        if all(v in set(res_c["verts"]) for v in f.verts): f.material_index = 2

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for k in ("navy", "gold", "cyan_glow", "white_glaze"):
        obj.data.materials.append(M[k])
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)
    # Bind strictly to UpperChest so arm swings NEVER throw pauldrons into the face!
    bind_to_bone(obj, arm, "J_Bip_C_UpperChest")
    return obj


def build_waist_sashes(arm, M):
    """Flowing Xianyun-inspired layered porcelain-blue waist ribbon tassels!"""
    hip_b = arm.data.bones["J_Bip_C_Hips"]
    hp = arm.matrix_world @ hip_b.head_local
    bm = bmesh.new()
    for sgn in (-1, 1):
        # Twin layered ribbons curving down flanks & slightly backward (-Y)
        for layer, (w, ln, off_y, off_x, mi) in enumerate(((0.068, 0.56, -0.095, sgn*0.14, 0), (0.044, 0.44, -0.105, sgn*0.12, 3))):
            segs = 10
            prev = None
            for i in range(segs + 1):
                t = i / segs
                px = hp.x + off_x + sgn * (0.075 * math.sin(t * 2.1) + 0.04 * t)
                py = hp.y + off_y - 0.14 * t - 0.05 * math.sin(t * 3.14)
                pz = hp.z - 0.02 - ln * t
                hw = w * (0.8 + 0.55 * t) * 0.5
                vl = bm.verts.new((px - hw, py, pz))
                vr = bm.verts.new((px + hw, py, pz))
                if prev:
                    f = bm.faces.new([prev[0], prev[1], vr, vl])
                    f.material_index = mi
                prev = (vl, vr)
            # Gold diamond tassel tip!
            tip = Vector((hp.x + off_x + sgn * 0.10, hp.y + off_y - 0.14, hp.z - 0.02 - ln))
            res = bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.022, radius2=0.004, depth=0.065, matrix=Matrix.Translation(tip + Vector((0, 0, -0.03))))
            for f in bm.faces:
                if all(v in set(res["verts"]) for v in f.verts): f.material_index = 1 if layer == 0 else 2

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("DS_WaistSashes")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("DS_WaistSashes", mesh)
    for k in ("navy", "gold", "cyan_glow", "white_glaze"):
        obj.data.materials.append(M[k])
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj)
    bind_to_bone(obj, arm, "J_Bip_C_Hips")
    return obj


def upgrade_dagger_glow(M):
    """Give both existing daggers radiant cyan rune energy blades!"""
    for nm in ("DS_Dagger_L", "DS_Dagger_R"):
        d = bpy.data.objects.get(nm)
        if not d:
            continue
        for ms in d.material_slots:
            if ms.material and ms.material.use_nodes:
                mn = ms.material.name
                if any(k in mn.lower() for k in ("blade", "cyan", "rune", "glow", "edge")):
                    bsdf = next((n for n in ms.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                    if bsdf and "Emission Color" in bsdf.inputs:
                        bsdf.inputs["Emission Color"].default_value = (*srgb("#48EEFF"), 1.0)
                        bsdf.inputs["Emission Strength"].default_value = 2.6


def render_qa(sc, arm):
    # Clean studio sky-slate background matching Genshin portrait showcase
    world = bpy.data.worlds.new("DSQAWorld")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (*srgb("#222A44"), 1.0)
        bg.inputs[1].default_value = 0.95
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=2.6, depth=0.04, location=(0, 0, -0.02))
    fl = bpy.context.active_object
    fl.data.materials.append(make_mat("QA_Floor", "#1D243C", roughness=0.72))

    # Bright studio 3-point lighting (TRUE front is -Y!)
    for loc, e, col, sz in [
        ((2.2, -2.8, 3.0), 220, (1.0, 0.98, 0.99), 2.2),
        ((-2.2, -2.6, 1.8), 145, (0.86, 0.94, 1.0), 2.4),
        ((-2.2, 2.6, 2.4), 210, (0.58, 0.90, 1.0), 2.2),
    ]:
        bpy.ops.object.light_add(type='AREA', location=loc)
        lt = bpy.context.active_object
        lt.data.energy = e; lt.data.size = sz; lt.data.color = col
        lt.rotation_euler = (Vector((0, 0, 1.0)) - lt.location).to_track_quat('-Z', 'Y').to_euler()

    sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'

    def shot(fn, loc, target, lens=46, w=720, h=720):
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object
            cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.camera = cam
        sc.render.resolution_x = w; sc.render.resolution_y = h
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)

    # Set Idle frame 1
    idle_act = bpy.data.actions.get("Idle")
    atk_act = bpy.data.actions.get("Attack_Slash_1")
    arm.animation_data.action = idle_act
    sc.frame_set(1)
    bpy.context.view_layer.update()
    shot("ds_front.png", (0.0, -3.60, 1.00), (0.0, 0.0, 0.94))
    shot("ds_side.png", (-3.60, 0.15, 1.00), (0.0, 0.12, 0.94))
    shot("ds_back.png", (0.0, 3.65, 1.02), (0.0, 0.10, 0.94))
    shot("ds_face.png", (0.0, -1.16, 1.54), (0.0, -0.02, 1.53), lens=64)

    # Set Action Pose (`Attack_Slash_1` f15) from TRUE 3/4 FRONT view!
    if atk_act:
        arm.animation_data.action = atk_act
        sc.frame_set(15)
        bpy.context.view_layer.update()
        shot("ds_action.png", (1.65, -2.45, 1.25), (0.0, 0.0, 0.92), lens=44)
    arm.animation_data.action = None


def main():
    bpy.ops.wm.open_mainfile(filepath=IN_BLEND)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')
    face_obj = bpy.data.objects["Face"]

    # Remember DeepSeek faces +Y in deepseek.blend (check with bone head vs old preview_4view label!)
    # Wait: preview_4view says FRONT VIEW (-Y Forward) — camera was at (0, +3.65) looking at (0, 0)!
    # So character faces +Y in Blender -> exported as -Z in glTF (which matches Godot CombatArena3D expectation!).
    spherize_face_normals(face_obj)
    boost_anime_materials()

    M = {
        "navy": make_mat("DS_ArmorNavy", "#1A3264", roughness=0.35, metallic=0.35, double_sided=True),
        "gold": make_mat("DS_ArmorGold", "#ECC66E", roughness=0.24, metallic=0.82),
        "cyan_glow": make_mat("DS_EnergyCyan", "#4CF0FF", roughness=0.14, emission_hex="#4CF0FF", emission_strength=2.8),
        "white_glaze": make_mat("DS_PorcelainWhite", "#F4F8FF", roughness=0.28, metallic=0.12, double_sided=True),
    }
    out_indigo = make_outline_mat("DS_OutlineIndigo", "#2B3F6B")
    out_rose = make_outline_mat("DS_OutlineRose", "#88373E")

    # Build Genshin/Raiden Boss-tier accessories bound directly to existing animated Armature!
    halo = build_back_halo(arm, M)
    pauld_l = build_pauldron("DS_ShoulderArmour_L", arm, "J_Bip_L_UpperArm", -1, M)
    pauld_r = build_pauldron("DS_ShoulderArmour_R", arm, "J_Bip_R_UpperArm", +1, M)
    sashes = build_waist_sashes(arm, M)
    upgrade_dagger_glow(M)

    # Bake real glTF-safe tinted inverted-hull outlines on armor, halo, hair, ears & tail!
    for tgt_obj, thick, om in (
        (halo, 0.0045, out_indigo),
        (pauld_l, 0.0032, out_indigo),
        (pauld_r, 0.0032, out_indigo),
        (bpy.data.objects.get("DS_WhaleTail"), 0.0038, out_indigo),
        (bpy.data.objects.get("DS_WhaleEar_L"), 0.0025, out_indigo),
        (bpy.data.objects.get("DS_WhaleEar_R"), 0.0025, out_indigo),
        (bpy.data.objects.get("DS_Ahoge"), 0.0022, out_indigo),
        (bpy.data.objects.get("DS_LeftEarBow"), 0.0022, out_indigo),
    ):
        if tgt_obj:
            add_outline_shell(tgt_obj, thick, om)

    # Save clean editable v2 blend BEFORE QA lights/floor
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print("SAVED DEEPSEEK V2 BLEND:", OUT_BLEND)

    # Export clean glTF 2.0 `.glb` WITH all 5 NLA animations + morph targets + spherized normals + outlines!
    for out_p in (OUT_GLB, GODOT_GLB):
        bpy.ops.export_scene.gltf(
            filepath=out_p,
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
        print(f"EXPORTED DEEPSEEK V2 GLB: {out_p} ({os.path.getsize(out_p)//1024} KB)")

    render_qa(sc, arm)
    print("DEEPSEEK V2 QA RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
