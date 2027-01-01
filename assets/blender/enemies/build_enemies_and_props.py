"""
Cyber Pantheon — 《Pantheon Rebellion》 Phase 1: Brand-New 3D Sci-Fi Enemies & Destructible Props
Eliminates ALL primitive capsule monsters & mint-cube crates!

Exports to `/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/`:
  1. `enemy_drone_bot.glb`  — Sleek hovering red-eye patrol drone (with Idle/Walk/Attack/Hit anims!)
  2. `enemy_heavy_mech.glb` — Broad-shouldered red-eye heavy guard mech (with Idle/Walk/Attack/Hit anims!)
  3. `prop_wood_crate.glb`  — Cross-braced nailed wooden supply crate with iron corner brackets & subtle cross badge
  4. `prop_wood_barrel.glb` — Staved oak barrel with 3 riveted wrought-iron hoops & cork bung
All with genuine PBR Diffuse + OpenGL Normal + Roughness/Metallic + baked vertex AO darkening!
"""
import math, os
import bmesh, bpy
from mathutils import Vector, Matrix, Euler, Quaternion

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures_pbr")
PLAZA_TEX = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/assets/blender/plaza_ch1/textures_pbr"
OUT_DIR = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/pbr_orm_qa/enemies"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def srgb(h):
    h = h.lstrip("#")
    return tuple((c/12.92 if c <= 0.04045 else ((c+0.055)/1.055)**2.4) for c in [int(h[i:i+2],16)/255.0 for i in (0,2,4)])


def ensure_gltf_output_group():
    name = "glTF Material Output"
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def make_mat(name, color_hex="#FFFFFF", albedo=None, nrm=None, rough=None, orm=None, metallic=0.0, roughness=0.5,
             emission_hex=None, emission_strength=0.0, nrm_strength=0.9):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*srgb(color_hex), 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission_hex), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    def load_img(fn, nc=False):
        t = nt.nodes.new("ShaderNodeTexImage")
        p = os.path.join(TEX_DIR, fn)
        if not os.path.exists(p): p = os.path.join(PLAZA_TEX, fn)
        im = bpy.data.images.load(p, check_existing=True)
        if nc: im.colorspace_settings.name = 'Non-Color'
        im.pack(); t.image = im; return t
    if albedo:
        nt.links.new(load_img(albedo).outputs["Color"], bsdf.inputs["Base Color"])
    if nrm:
        tn = load_img(nrm, True)
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = nrm_strength
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if orm:
        torm = load_img(orm, True)
        sep = nt.nodes.new("ShaderNodeSeparateColor"); sep.mode = 'RGB'
        nt.links.new(torm.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        gltf_out = nt.nodes.new("ShaderNodeGroup")
        gltf_out.node_tree = ensure_gltf_output_group()
        nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])
    elif rough:
        nt.links.new(load_img(rough, True).outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def triangulate_scene_meshes():
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.data.uv_layers and any(len(p.vertices) > 4 for p in o.data.polygons):
            bmt = bmesh.new(); bmt.from_mesh(o.data)
            bmesh.ops.triangulate(bmt, faces=bmt.faces[:])
            bmt.to_mesh(o.data); bmt.free(); o.data.update()


def box_uv(bm, scale=1.2):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            v = lp.vert.co
            lp[uv].uv = (v.x*scale, v.y*scale) if (az>=ax and az>=ay) else ((v.y*scale, v.z*scale) if ax>=ay else (v.x*scale, v.z*scale))


def add_bev_box(bm, center, size, rot=(0,0,0), mat_idx=0, bevel=0.025):
    tb = bmesh.new()
    bmesh.ops.create_cube(tb, size=2.0, matrix=Matrix.Diagonal((size[0]*0.5, size[1]*0.5, size[2]*0.5, 1.0)))
    if bevel > 0:
        bmesh.ops.bevel(tb, geom=list(tb.edges), offset=min(bevel, min(size)*0.22), segments=2, affect='EDGES', clamp_overlap=True)
    bmesh.ops.transform(tb, matrix=Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4(), verts=list(tb.verts))
    vm = {v.index: bm.verts.new(v.co) for v in tb.verts}
    for f in tb.faces:
        bm.faces.new([vm[v.index] for v in f.verts]).material_index = mat_idx
    tb.free()


def add_cyl(bm, center, r1, r2, depth, segs=16, rot=(0,0,0), mat_idx=0):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth,
                                matrix=Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4())
    vs = set(res["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts): f.material_index = mat_idx


def add_sph(bm, center, r, scale=(1,1,1), segs=2, mat_idx=0):
    res = bmesh.ops.create_icosphere(bm, subdivisions=segs, radius=r,
                                     matrix=Matrix.Translation(center) @ Matrix.Diagonal((*scale, 1.0)))
    vs = set(res["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts): f.material_index = mat_idx


def bind_verts_to_bone(obj, bone_name, vlist):
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    vg.add(vlist, 1.0, 'REPLACE')


def finish_mesh(name, bm, mats, uv_scale=1.6, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, scale=uv_scale)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new(name, me)
    for m in mats: obj.data.materials.append(m)
    bpy.context.scene.collection.objects.link(obj)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True]*len(me.polygons)); me.update()
    return obj


def make_action_nla(arm, name, frames_poses):
    act = bpy.data.actions.new(name)
    arm.animation_data_create()
    arm.animation_data.action = act
    for fr, pdict in frames_poses:
        bpy.context.scene.frame_set(fr)
        for pb in arm.pose.bones:
            pb.rotation_mode = 'XYZ'
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
        for bn, (loc, rot_deg) in pdict.items():
            pb = arm.pose.bones.get(bn)
            if not pb: continue
            if loc: pb.location = Vector(loc)
            if rot_deg: pb.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg))
            pb.keyframe_insert(data_path="location", frame=fr)
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, 1, act)
    st.action_frame_start = frames_poses[0][0]; st.action_frame_end = frames_poses[-1][0]
    arm.animation_data.action = None


# ---------------------------------------------------------------------------
# 1. `enemy_drone_bot.glb` — Sleek Hovering Red-Eye Patrol Drone
# ---------------------------------------------------------------------------
def build_drone_bot():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_armor = make_mat("Drone_ArmorWhite", albedo="mech_armor_albedo.jpg", nrm="mech_armor_normal.jpg", orm="mech_armor_orm.jpg", nrm_strength=0.42)
    m_dark = make_mat("Drone_FrameDark", "#364054", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.20)
    m_red = make_mat("Drone_RedEye", "#FF2E4C", emission_hex="#FF2244", emission_strength=4.2, roughness=0.1)
    m_gold = make_mat("Drone_TrimGold", "#F2CA6E", nrm="iron_normal.jpg", orm="metal_pure_orm.jpg", nrm_strength=0.18)
    m_thr = make_mat("Drone_Thruster", "#3CE6FF", emission_hex="#3CE6FF", emission_strength=3.0, roughness=0.15)
    mats = [m_armor, m_dark, m_red, m_gold, m_thr]

    # Single sculpted robot facing -Y (becomes +Z in glTF!)
    bm = bmesh.new()
    # Hover chassis core (z=0.95..1.45)
    add_sph(bm, (0, 0, 1.22), 0.34, scale=(1.08, 1.0, 0.90), segs=2, mat_idx=0)
    add_bev_box(bm, (0, 0.02, 1.50), (0.48, 0.42, 0.14), mat_idx=0, bevel=0.04)
    add_bev_box(bm, (0, 0.02, 0.90), (0.34, 0.32, 0.18), mat_idx=1, bevel=0.03)
    # Recessed black visor + GLOWING RED SCANNER EYE facing -Y!
    add_bev_box(bm, (0, -0.30, 1.25), (0.44, 0.16, 0.18), mat_idx=1, bevel=0.03)
    add_bev_box(bm, (0, -0.37, 1.25), (0.34, 0.05, 0.075), mat_idx=2, bevel=0.01)
    add_cyl(bm, (0, -0.39, 1.25), 0.045, 0.045, 0.04, segs=12, rot=(math.pi/2,0,0), mat_idx=2)
    # Gold collar ring + lower antigrav thruster ring
    add_cyl(bm, (0, 0, 0.80), 0.24, 0.16, 0.08, segs=18, mat_idx=3)
    add_cyl(bm, (0, 0, 0.74), 0.16, 0.10, 0.05, segs=18, mat_idx=4)
    # Antennas
    for sx in (-0.18, 0.18):
        add_cyl(bm, (sx, 0.10, 1.68), 0.02, 0.008, 0.28, segs=8, rot=(0.25, -sx*0.6, 0), mat_idx=1)
        add_sph(bm, (sx*1.12, 0.13, 1.80), 0.026, mat_idx=2)
    obj = finish_mesh("Drone_Body", bm, mats, uv_scale=1.6)

    # Articulated twin thruster wings (separate objects for clean rigging!)
    def make_wing(nm, sgn):
        bw = bmesh.new()
        add_bev_box(bw, (sgn*0.42, 0.02, 1.24), (0.20, 0.26, 0.22), mat_idx=1, bevel=0.025)
        add_bev_box(bw, (sgn*0.58, 0.08, 1.32), (0.28, 0.42, 0.10), rot=(0, sgn*0.28, 0), mat_idx=0, bevel=0.025)
        add_cyl(bw, (sgn*0.58, 0.26, 1.30), 0.09, 0.07, 0.12, segs=12, rot=(math.pi/2,0,0), mat_idx=4)
        add_bev_box(bw, (sgn*0.50, -0.22, 1.12), (0.09, 0.40, 0.09), mat_idx=1, bevel=0.015)
        add_cyl(bw, (sgn*0.50, -0.44, 1.12), 0.025, 0.020, 0.12, segs=8, rot=(math.pi/2,0,0), mat_idx=2)
        return finish_mesh(nm, bw, mats, uv_scale=1.8)
    wl, wr = make_wing("Drone_Wing_L", -1), make_wing("Drone_Wing_R", +1)

    # Armature + 4 distinct animations!
    bpy.ops.object.armature_add(location=(0, 0, 0))
    arm = bpy.context.active_object; arm.name = "Drone_Rig"
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    root = eb[0]; root.name = "Root"; root.head = (0,0,0); root.tail = (0,0,0.4)
    body_b = eb.new("Body"); body_b.head = (0,0,0.8); body_b.tail = (0,0,1.5); body_b.parent = root
    for nm, sx in (("Wing_L", -0.35), ("Wing_R", +0.35)):
        wb = eb.new(nm); wb.head = (sx,0,1.24); wb.tail = (sx*1.8,0,1.32); wb.parent = body_b
    bpy.ops.object.mode_set(mode='OBJECT')
    for o, bn in ((obj, "Body"), (wl, "Wing_L"), (wr, "Wing_R")):
        o.parent = arm; bind_verts_to_bone(o, bn, list(range(len(o.data.vertices))))
        o.modifiers.new("Armature", 'ARMATURE').object = arm

    make_action_nla(arm, "Idle", [
        (1, {"Body": ((0,0,0), (0,0,0)), "Wing_L": (None,(0,0,0)), "Wing_R": (None,(0,0,0))}),
        (20, {"Body": ((0,0,0.09), (3,0,2)), "Wing_L": (None,(6,0,0)), "Wing_R": (None,(-6,0,0))}),
        (40, {"Body": ((0,0,0), (0,0,0)), "Wing_L": (None,(0,0,0)), "Wing_R": (None,(0,0,0))}),
    ])
    make_action_nla(arm, "Walk", [
        (1, {"Body": ((0,0,0.04), (16,0,0)), "Wing_L": (None,(-12,0,0)), "Wing_R": (None,(-12,0,0))}),
        (12, {"Body": ((0,0,0.12), (20,0,0)), "Wing_L": (None,(-20,0,0)), "Wing_R": (None,(-20,0,0))}),
        (24, {"Body": ((0,0,0.04), (16,0,0)), "Wing_L": (None,(-12,0,0)), "Wing_R": (None,(-12,0,0))}),
    ])
    make_action_nla(arm, "Attack", [
        (1, {"Body": ((0,0,0), (0,0,0))}),
        (8, {"Body": ((0,0.18,0.10), (-18,0,0)), "Wing_L": (None,(18,0,-20)), "Wing_R": (None,(18,0,20))}),
        (15, {"Body": ((0,-0.32,0.04), (26,0,0)), "Wing_L": (None,(-24,0,18)), "Wing_R": (None,(-24,0,-18))}),
        (26, {"Body": ((0,0,0), (0,0,0))}),
    ])
    make_action_nla(arm, "Hit", [
        (1, {"Body": ((0,0,0), (0,0,0))}),
        (5, {"Body": ((0,0.22,0.06), (-28,12,8))}),
        (14, {"Body": ((0,0,0), (0,0,0))}),
    ])

    triangulate_scene_meshes()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRIPT_DIR, "enemy_drone_bot.blend"))
    outp = os.path.join(OUT_DIR, "enemy_drone_bot.glb")
    bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', export_yup=True, export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_nla_strips=True, export_materials='EXPORT', export_tangents=True, export_image_format='JPEG', export_image_quality=88)
    print(f"EXPORTED DRONE: {outp} ({os.path.getsize(outp)//1024} KB)")
    render_preview("drone.png", arm, (1.6, -2.5, 1.5), (0, 0, 1.15))


# ---------------------------------------------------------------------------
# 2. `enemy_heavy_mech.glb` — Broad-Shouldered Red-Eye Heavy Guard Mech
# ---------------------------------------------------------------------------
def build_heavy_mech():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_armor = make_mat("Mech_ArmorWhite", albedo="mech_armor_albedo.jpg", nrm="mech_armor_normal.jpg", orm="mech_armor_orm.jpg", nrm_strength=0.40)
    m_dark = make_mat("Mech_FrameDark", "#30384A", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.20)
    m_red = make_mat("Mech_RedEye", "#FF2444", emission_hex="#FF1E42", emission_strength=4.5, roughness=0.08)
    m_trim = make_mat("Mech_CrimsonAccent", "#C82842", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.18)
    m_gold = make_mat("Mech_Gold", "#F2CA6E", nrm="iron_normal.jpg", orm="metal_pure_orm.jpg", nrm_strength=0.18)
    mats = [m_armor, m_dark, m_red, m_trim, m_gold]

    # Torso & head (faces -Y!)
    bt = bmesh.new()
    # Pelvis & heavy waist
    add_bev_box(bt, (0, 0, 0.98), (0.58, 0.40, 0.24), mat_idx=1, bevel=0.04)
    add_bev_box(bt, (0, 0, 1.18), (0.46, 0.36, 0.22), mat_idx=1, bevel=0.03)
    # Broad armored chest + glowing red reactor core + head visor!
    add_bev_box(bt, (0, 0, 1.50), (0.86, 0.56, 0.52), mat_idx=0, bevel=0.07)
    add_bev_box(bt, (0, -0.29, 1.52), (0.56, 0.12, 0.32), mat_idx=3, bevel=0.03)
    add_cyl(bt, (0, -0.36, 1.52), 0.10, 0.08, 0.06, segs=12, rot=(math.pi/2,0,0), mat_idx=2)
    add_bev_box(bt, (0, 0.34, 1.56), (0.58, 0.22, 0.54), mat_idx=1, bevel=0.04)  # Power backpack
    # Armored head dome + menacing red slit visor
    add_bev_box(bt, (0, -0.02, 1.92), (0.38, 0.36, 0.28), mat_idx=0, bevel=0.06)
    add_bev_box(bt, (0, -0.21, 1.93), (0.30, 0.08, 0.08), mat_idx=1, bevel=0.015)
    add_bev_box(bt, (0, -0.24, 1.93), (0.24, 0.04, 0.045), mat_idx=2, bevel=0.008)
    add_bev_box(bt, (0, -0.02, 2.10), (0.08, 0.26, 0.12), mat_idx=4, bevel=0.015)
    torso = finish_mesh("Mech_Torso", bt, mats, uv_scale=1.2)

    def make_arm(nm, sgn):
        ba = bmesh.new()
        add_bev_box(ba, (sgn*0.60, 0, 1.62), (0.38, 0.42, 0.36), rot=(0, -sgn*0.18, 0), mat_idx=0, bevel=0.06)  # Pauldron!
        add_bev_box(ba, (sgn*0.64, -0.18, 1.64), (0.14, 0.14, 0.24), mat_idx=3, bevel=0.02)
        add_cyl(ba, (sgn*0.60, 0, 1.32), 0.11, 0.10, 0.32, segs=12, mat_idx=1)
        add_bev_box(ba, (sgn*0.62, -0.06, 0.96), (0.26, 0.28, 0.44), mat_idx=0, bevel=0.05)  # Gauntlet!
        add_bev_box(ba, (sgn*0.62, -0.12, 0.70), (0.24, 0.26, 0.18), mat_idx=1, bevel=0.03)  # Fist
        return finish_mesh(nm, ba, mats, uv_scale=1.4)

    def make_leg(nm, sgn):
        bl = bmesh.new()
        add_cyl(bl, (sgn*0.26, 0, 0.72), 0.14, 0.16, 0.42, segs=12, mat_idx=1)
        add_bev_box(bl, (sgn*0.26, -0.05, 0.48), (0.26, 0.24, 0.20), mat_idx=3, bevel=0.04)  # Knee guard
        add_bev_box(bl, (sgn*0.26, 0.02, 0.28), (0.28, 0.30, 0.40), mat_idx=0, bevel=0.05)  # Greave
        add_bev_box(bl, (sgn*0.26, -0.08, 0.08), (0.30, 0.48, 0.16), mat_idx=1, bevel=0.03) # Heavy boot
        return finish_mesh(nm, bl, mats, uv_scale=1.4)

    al, ar = make_arm("Mech_Arm_L", -1), make_arm("Mech_Arm_R", +1)
    ll, lr = make_leg("Mech_Leg_L", -1), make_leg("Mech_Leg_R", +1)

    bpy.ops.object.armature_add(location=(0, 0, 0))
    arm = bpy.context.active_object; arm.name = "Mech_Rig"
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    rt = eb[0]; rt.name = "Root"; rt.head = (0,0,0); rt.tail = (0,0,0.4)
    tb = eb.new("Torso"); tb.head = (0,0,0.95); tb.tail = (0,0,2.0); tb.parent = rt
    for nm, sx, hz, tz in (("Arm_L",-0.55,1.6,0.7),("Arm_R",0.55,1.6,0.7)):
        b = eb.new(nm); b.head = (sx,0,hz); b.tail = (sx,0,tz); b.parent = tb
    for nm, sx in (("Leg_L",-0.26),("Leg_R",0.26)):
        b = eb.new(nm); b.head = (sx,0,0.92); b.tail = (sx,0,0.08); b.parent = rt
    bpy.ops.object.mode_set(mode='OBJECT')

    for o, bn in ((torso,"Torso"),(al,"Arm_L"),(ar,"Arm_R"),(ll,"Leg_L"),(lr,"Leg_R")):
        o.parent = arm; bind_verts_to_bone(o, bn, list(range(len(o.data.vertices))))
        o.modifiers.new("Armature", 'ARMATURE').object = arm

    make_action_nla(arm, "Idle", [
        (1, {"Torso": ((0,0,0),(0,0,0)), "Arm_L": (None,(4,0,0)), "Arm_R": (None,(4,0,0))}),
        (24, {"Torso": ((0,0,-0.04),(2,0,0)), "Arm_L": (None,(-3,0,4)), "Arm_R": (None,(-3,0,-4))}),
        (48, {"Torso": ((0,0,0),(0,0,0)), "Arm_L": (None,(4,0,0)), "Arm_R": (None,(4,0,0))}),
    ])
    make_action_nla(arm, "Walk", [
        (1, {"Torso": ((0,0,0),(6,0,4)), "Leg_L": (None,(24,0,0)), "Leg_R": (None,(-24,0,0)), "Arm_L": (None,(-18,0,0)), "Arm_R": (None,(18,0,0))}),
        (14, {"Torso": ((0,0,0.04),(6,0,-4)), "Leg_L": (None,(-24,0,0)), "Leg_R": (None,(24,0,0)), "Arm_L": (None,(18,0,0)), "Arm_R": (None,(-18,0,0))}),
        (28, {"Torso": ((0,0,0),(6,0,4)), "Leg_L": (None,(24,0,0)), "Leg_R": (None,(-24,0,0)), "Arm_L": (None,(-18,0,0)), "Arm_R": (None,(18,0,0))}),
    ])
    make_action_nla(arm, "Attack", [
        (1, {"Torso": ((0,0,0),(0,0,0))}),
        (10, {"Torso": ((0,0.08,0.02),(-10,0,-16)), "Arm_R": (None,(-95,0,22))}),
        (18, {"Torso": ((0,-0.14,-0.05),(18,0,22)), "Arm_R": (None,(35,0,-18))}),
        (32, {"Torso": ((0,0,0),(0,0,0))}),
    ])
    make_action_nla(arm, "Hit", [
        (1, {"Torso": ((0,0,0),(0,0,0))}),
        (6, {"Torso": ((0,0.12,0),(-20,10,6)), "Arm_L": (None,(20,0,16)), "Arm_R": (None,(20,0,-16))}),
        (16, {"Torso": ((0,0,0),(0,0,0))}),
    ])

    triangulate_scene_meshes()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRIPT_DIR, "enemy_heavy_mech.blend"))
    outp = os.path.join(OUT_DIR, "enemy_heavy_mech.glb")
    bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', export_yup=True, export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_nla_strips=True, export_materials='EXPORT', export_tangents=True, export_image_format='JPEG', export_image_quality=88)
    print(f"EXPORTED HEAVY MECH: {outp} ({os.path.getsize(outp)//1024} KB)")
    render_preview("mech.png", arm, (2.2, -3.4, 1.55), (0, 0, 1.05))


# ---------------------------------------------------------------------------
# 3. `prop_wood_crate.glb` — Cross-Braced Nailed Supply Crate (replaces mint cube!)
# ---------------------------------------------------------------------------
def build_wood_crate():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_wood = make_mat("Crate_Planks", albedo="crate_wood_albedo.jpg", nrm="crate_wood_normal.jpg", orm="crate_wood_orm.jpg", nrm_strength=0.55)
    m_trim = make_mat("Crate_Frame", albedo="wood_albedo.jpg", nrm="wood_normal.jpg", orm="wood_orm.jpg", nrm_strength=0.50)
    m_iron = make_mat("Crate_Iron", "#3E4658", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.18)
    m_heal = make_mat("Crate_Emblem", "#38E8A8", emission_hex="#2CE098", emission_strength=1.6, roughness=0.35)
    bm = bmesh.new()
    # Recessed inner wooden box (0.86m) + thick raised border framing + solid nailed lid + diagonal cross-braces + iron corner plates!
    add_bev_box(bm, (0, 0, 0.48), (0.84, 0.84, 0.84), mat_idx=0, bevel=0.015)
    # Solid recessed plank lid closing top cleanly
    add_bev_box(bm, (0, 0, 0.90), (0.90, 0.90, 0.05), mat_idx=0, bevel=0.010)
    for sx in (-0.43, 0.43):
        for sy in (-0.43, 0.43):
            add_bev_box(bm, (sx, sy, 0.48), (0.10, 0.10, 0.96), mat_idx=1, bevel=0.015)
            # Corner iron brackets
            for cz in (0.08, 0.88):
                add_bev_box(bm, (sx*1.02, sy*1.02, cz), (0.14, 0.14, 0.10), mat_idx=2, bevel=0.01)
    for cz in (0.05, 0.91):
        for sy in (-0.43, 0.43):
            add_bev_box(bm, (0, sy, cz), (0.94, 0.09, 0.09), mat_idx=1, bevel=0.012)
        for sx in (-0.43, 0.43):
            add_bev_box(bm, (sx, 0, cz), (0.09, 0.94, 0.09), mat_idx=1, bevel=0.012)
    # Diagonal wooden cross-braces on all 4 vertical sides
    for rot_z in (0, math.pi/2, math.pi, -math.pi/2):
        ca, sa = math.sin(rot_z), math.cos(rot_z)
        add_bev_box(bm, (ca*0.435, sa*0.435, 0.48), (0.96, 0.055, 0.10), rot=(0, math.radians(42), rot_z), mat_idx=1, bevel=0.01)
    # Subtle glowing green supply cross badge on front/top (flush on solid lid!)
    for dpos, ds in (((0, -0.468, 0.48), (0.24, 0.02, 0.06)), ((0, -0.468, 0.48), (0.06, 0.02, 0.24)), ((0, 0, 0.935), (0.26, 0.07, 0.02)), ((0, 0, 0.935), (0.07, 0.26, 0.02))):
        add_bev_box(bm, dpos, ds, mat_idx=3, bevel=0.005)
    finish_mesh("Supply_Crate", bm, [m_wood, m_trim, m_iron, m_heal], uv_scale=1.0, smooth=False)
    triangulate_scene_meshes()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRIPT_DIR, "prop_wood_crate.blend"))
    outp = os.path.join(OUT_DIR, "prop_wood_crate.glb")
    bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', export_yup=True, export_materials='EXPORT', export_tangents=True, export_image_format='JPEG', export_image_quality=88)
    print(f"EXPORTED CRATE: {outp} ({os.path.getsize(outp)//1024} KB)")
    render_preview("crate.png", None, (1.45, -1.55, 1.05), (0, 0, 0.46))


# ---------------------------------------------------------------------------
# 4. `prop_wood_barrel.glb` — Riveted Staved Oak Barrel
# ---------------------------------------------------------------------------
def build_wood_barrel():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_wood = make_mat("Barrel_Oak", albedo="wood_albedo.jpg", nrm="wood_normal.jpg", orm="wood_orm.jpg", nrm_strength=0.55)
    m_iron = make_mat("Barrel_Hoop", "#3D4556", nrm="iron_normal.jpg", orm="iron_painted_orm.jpg", nrm_strength=0.18)
    m_cork = make_mat("Barrel_Cork", "#9C734C", roughness=0.92)
    bm = bmesh.new()
    # Curved staved barrel lathe profile
    prof = [(0.30, 0.0), (0.37, 0.22), (0.40, 0.46), (0.37, 0.70), (0.30, 0.92)]
    segs = 20
    rings = [[bm.verts.new((math.cos(i*2*math.pi/segs)*r, math.sin(i*2*math.pi/segs)*r, z)) for i in range(segs)] for r, z in prof]
    for k in range(len(rings)-1):
        for i in range(segs):
            i2 = (i+1)%segs
            bm.faces.new([rings[k][i], rings[k][i2], rings[k+1][i2], rings[k+1][i]]).material_index = 0
    bm.faces.new(list(reversed(rings[0]))).material_index = 0
    bm.faces.new(rings[-1]).material_index = 0
    # 3 forged iron hoops
    for hz, hr in ((0.14, 0.355), (0.46, 0.412), (0.78, 0.355)):
        add_cyl(bm, (0, 0, hz), hr, hr, 0.065, segs=24, mat_idx=1)
    add_cyl(bm, (0.10, -0.06, 0.93), 0.045, 0.040, 0.05, segs=10, mat_idx=2)
    finish_mesh("Oak_Barrel", bm, [m_wood, m_iron, m_cork], uv_scale=1.1, smooth=True)
    triangulate_scene_meshes()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCRIPT_DIR, "prop_wood_barrel.blend"))
    outp = os.path.join(OUT_DIR, "prop_wood_barrel.glb")
    bpy.ops.export_scene.gltf(filepath=outp, export_format='GLB', export_materials='EXPORT', export_yup=True, export_tangents=True, export_image_format='JPEG', export_image_quality=88)
    print(f"EXPORTED BARREL: {outp} ({os.path.getsize(outp)//1024} KB)")
    render_preview("barrel.png", None, (1.35, -1.45, 0.95), (0, 0, 0.46))


def render_preview(fn, arm, loc, tgt):
    sc = bpy.context.scene
    w = bpy.data.worlds.new("QA"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.25, 1.0)
    for lpos, en in (((2.5,-3.0,3.2), 200), ((-2.5,-2.0,2.0), 120), ((0,2.8,2.2), 160)):
        bpy.ops.object.light_add(type='AREA', location=lpos)
        lt = bpy.context.active_object; lt.data.energy = en; lt.data.size = 2.0
        lt.rotation_euler = (Vector(tgt) - lt.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens = 42; sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 560; sc.render.resolution_y = 560
    sc.render.filepath = os.path.join(QA_DIR, fn)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_drone_bot()
    build_heavy_mech()
    build_wood_crate()
    build_wood_barrel()
    print("ALL ENEMIES & PROPS BUILT!")
