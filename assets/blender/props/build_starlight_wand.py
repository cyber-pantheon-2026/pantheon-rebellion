"""
Cyber Pantheon — 《Pantheon Rebellion》 Gemini Signature Weapon: `starlight_wand.glb`
Blender 5.3.1 ornate Japanese magical-girl fantasy wand (~1.15m tall, grip origin at (0,0,0), +Y up in glTF!)

Components:
  - Champagne-gold engraved crescent head (`Wand_Crescent`, metallic + filigree Normal/Roughness maps)
  - Glowing rose-lavender 4-point Gemini star crystal core (`Wand_StarCore`) + orbiting micro stars
  - Swept ivory-gold miniature celestial wings framing the head (`Wand_Wings`)
  - Pearl-enamel grip shaft wrapped in spiral champagne-gold ribbon (`Wand_Shaft`)
  - Twin flowing lavender-blue bow ribbons below the wings (`Wand_Ribbons`)
  - Teardrop pommel finial jewel (`Wand_Pommel`)
"""
import math
import os
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "textures_pbr")
OUT_BLEND = os.path.join(SCRIPT_DIR, "starlight_wand.blend")
OUT_GLB = "/media/zhuelly/Project/Developer/VideoIdea/website/pantheon-rebellion/public/assets/models/starlight_wand.glb"
QA_DIR = "/home/zhuelly/.gemini/antigravity/brain/38620d1c-829c-4d6c-80f2-bb917dc0c879/scratch/wand_qa"
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)


def srgb(hex_str):
    h = hex_str.lstrip("#")
    vals = [int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in vals)


def set_smooth(obj):
    if obj.type == 'MESH' and obj.data.polygons:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def make_pbr_mat(name, color_hex, metallic=0.0, roughness=0.4, nrm_file=None, rough_file=None, emission_hex=None, emission_strength=0.0, alpha=1.0, double_sided=False):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*srgb(color_hex), 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = 'BLENDED'
    if emission_hex and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emission_hex), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if nrm_file:
        tn = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(os.path.join(TEX_DIR, nrm_file), check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        img.pack()
        tn.image = img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(tn.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if rough_file:
        tr = nt.nodes.new("ShaderNodeTexImage")
        rimg = bpy.data.images.load(os.path.join(TEX_DIR, rough_file), check_existing=True)
        rimg.colorspace_settings.name = 'Non-Color'
        rimg.pack()
        tr.image = rimg
        nt.links.new(tr.outputs["Color"], bsdf.inputs["Roughness"])
    mat.use_backface_culling = not double_sided
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def box_uv(bm, scale=4.0):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            v = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                lp[uv].uv = (v.y * scale, v.z * scale)
            else:
                lp[uv].uv = (v.x * scale, v.z * scale)


def make_star_4pt(bm, center, outer_r, thick, mat_idx=0, rot_euler=(0, 0, 0)):
    rm = Matrix.Translation(center) @ Euler(rot_euler).to_matrix().to_4x4()
    inner_r = outer_r * 0.28
    ring = [bm.verts.new(rm @ Vector((math.sin(k*math.pi/4)*(outer_r if k%2==0 else inner_r), 0, math.cos(k*math.pi/4)*(outer_r if k%2==0 else inner_r)))) for k in range(8)]
    vf = bm.verts.new(rm @ Vector((0, thick, 0)))
    vb = bm.verts.new(rm @ Vector((0, -thick, 0)))
    for k in range(8):
        k2 = (k + 1) % 8
        bm.faces.new([ring[k], ring[k2], vf]).material_index = mat_idx
        bm.faces.new([ring[k2], ring[k], vb]).material_index = mat_idx


def loft_profile(bm, pts, rads, segs=16, mat_idx=0, cap_ends=True):
    rings = []
    prev_tan = prev_side = None
    for i, p in enumerate(pts):
        p = Vector(p)
        if i == 0:
            tan = (Vector(pts[1]) - p).normalized()
        elif i == len(pts) - 1:
            tan = (p - Vector(pts[-2])).normalized()
        else:
            tan = (Vector(pts[i+1]) - Vector(pts[i-1])).normalized()
        if prev_side is None:
            ref = Vector((0, 1, 0)) if abs(tan.dot(Vector((0, 0, 1)))) > 0.85 else Vector((0, 0, 1))
            side = tan.cross(ref).normalized()
        else:
            side = (prev_tan.rotation_difference(tan) @ prev_side)
            side = (side - tan * side.dot(tan)).normalized()
        up = side.cross(tan).normalized()
        prev_tan, prev_side = tan, side
        rx, ry = rads[i]
        rings.append([bm.verts.new(p + side*(math.cos(2*math.pi*s/segs)*rx) + up*(math.sin(2*math.pi*s/segs)*ry)) for s in range(segs)])
    for i in range(len(pts) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new([rings[i][s], rings[i][s2], rings[i+1][s2], rings[i+1][s]]).material_index = mat_idx
    if cap_ends:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
        bm.faces.new(rings[-1]).material_index = mat_idx


def build_wand():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

    # Materials (all with real Normal/Roughness PBR maps!)
    mat_gold = make_pbr_mat("Wand_ChampagneGold", "#F5D78E", metallic=0.92, roughness=0.22, nrm_file="wand_gold_normal.jpg", rough_file="wand_gold_rough.jpg")
    mat_pearl = make_pbr_mat("Wand_PearlShaft", "#F8F3FF", metallic=0.18, roughness=0.28, nrm_file="wand_pearl_normal.jpg", rough_file="wand_pearl_rough.jpg")
    mat_ribbon = make_pbr_mat("Wand_LavenderRibbon", "#A78BFA", metallic=0.05, roughness=0.45, nrm_file="wand_pearl_normal.jpg", rough_file="wand_pearl_rough.jpg", double_sided=True)
    mat_star_pink = make_pbr_mat("Wand_StarCorePink", "#FB7299", metallic=0.15, roughness=0.10, emission_hex="#E879F9", emission_strength=3.6)
    mat_star_gold = make_pbr_mat("Wand_MiniStarGlow", "#FFF2B2", metallic=0.35, roughness=0.15, emission_hex="#FDE68A", emission_strength=2.8)
    mat_wing = make_pbr_mat("Wand_CelestialWing", "#FAF5FF", metallic=0.22, roughness=0.26, nrm_file="wand_pearl_normal.jpg", double_sided=True)
    mat_gem_blue = make_pbr_mat("Wand_GemBlue", "#60A5FA", metallic=0.20, roughness=0.08, emission_hex="#60A5FA", emission_strength=2.2)

    # Note: In Blender Z-up, build wand along +Z from z=-0.22 to z=+0.93 (total = 1.15m!)
    # When exported with export_yup=True, it becomes +Y up with grip centered at (0,0,0)!
    bm = bmesh.new()
    # 0=gold, 1=pearl, 2=ribbon, 3=star_pink, 4=star_gold, 5=wing, 6=gem_blue

    # 1. Pearl grip shaft (z = -0.14 .. +0.60) with subtle tapered magical profile!
    shaft_pts = [(0, 0, -0.14 + 0.74 * i / 12) for i in range(13)]
    shaft_rads = [(0.017 + 0.004 * math.sin(i/12*math.pi*1.5) - 0.003 * (1 if i in (0,12) else 0),
                   0.017 + 0.004 * math.sin(i/12*math.pi*1.5) - 0.003 * (1 if i in (0,12) else 0)) for i in range(13)]
    loft_profile(bm, shaft_pts, shaft_rads, segs=18, mat_idx=1)

    # Spiral champagne-gold ribbon wrapping elegantly along the grip handle!
    sp_pts, sp_rads = [], []
    for i in range(56):
        t = i / 55.0
        ang = t * math.pi * 6.5
        rr = 0.0205 + 0.002 * math.sin(t * math.pi * 2)
        sp_pts.append((math.cos(ang)*rr, math.sin(ang)*rr, -0.10 + 0.56 * t))
        sp_rads.append((0.0038, 0.0018))
    loft_profile(bm, sp_pts, sp_rads, segs=8, mat_idx=0)

    # Pommel crown cap + glowing teardrop jewel (z = -0.22 .. -0.12)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.012, radius2=0.028, depth=0.055, matrix=Matrix.Translation((0, 0, -0.155)))
    for f in bm.faces:
        if f.calc_center_median().z < -0.12: f.material_index = 0
    res_p = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.026, matrix=Matrix.Translation((0, 0, -0.20)) @ Matrix.Diagonal((0.85, 0.85, 1.35, 1.0)))
    for f in bm.faces:
        if all(v in set(res_p["verts"]) for v in f.verts): f.material_index = 3

    # Ornate collar rings + lavender bow guard below wings (z = +0.52 .. +0.62)
    for cz, cr, ch in ((0.52, 0.036, 0.022), (0.58, 0.044, 0.026), (0.62, 0.032, 0.018)):
        res_r = bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=cr, radius2=cr*0.92, depth=ch, matrix=Matrix.Translation((0, 0, cz)))
        for f in bm.faces:
            if all(v in set(res_r["verts"]) for v in f.verts): f.material_index = 0
    # Gem bead at center of bow
    res_gb = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.020, matrix=Matrix.Translation((0, -0.040, 0.56)))
    for f in bm.faces:
        if all(v in set(res_gb["verts"]) for v in f.verts): f.material_index = 6

    # Twin flowing lavender-blue ribbon loops & tails
    for sgn in (-1, 1):
        # Bow loop
        loop_pts = [(sgn*(0.02 + 0.068*math.sin(t*math.pi)), -0.025 - 0.014*math.sin(t*math.pi), 0.56 + 0.035*math.sin(t*math.pi*2)) for t in [i/14 for i in range(15)]]
        loft_profile(bm, loop_pts, [(0.011, 0.004)]*15, segs=8, mat_idx=2)
        # Hanging flowing tail
        tail_pts = [(sgn*(0.025 + 0.085*(t**1.2)), -0.02 - 0.025*math.sin(t*math.pi), 0.55 - 0.24*t) for t in [i/12 for i in range(13)]]
        loft_profile(bm, tail_pts, [(0.012*(1-0.4*t)+0.003, 0.0035) for t in [i/12 for i in range(13)]], segs=8, mat_idx=2)

    # 2. Twin swept ivory-gold celestial wings framing wand head (z = 0.60 .. 0.78)
    for sgn in (-1, 1):
        for fi, (ang, ln, w_f, off_z) in enumerate(((26, 0.21, 0.024, 0.64), (44, 0.165, 0.021, 0.62), (62, 0.125, 0.018, 0.60))):
            ar = math.radians(ang)
            pts = [
                (sgn * (0.032 + ln * t * math.cos(ar)), -0.008 * fi, off_z + ln * t * math.sin(ar) - 0.018 * (t ** 2))
                for t in [i / 8 for i in range(9)]
            ]
            rads = [(w_f * math.sin(max(0.08, t) * math.pi), 0.0055) for t in [i / 8 for i in range(9)]]
            loft_profile(bm, pts, rads, segs=8, mat_idx=5)

    # 3. Sculpted filigree champagne-gold CRESCENT MOON wand head (center z=0.78, R=0.145m!)
    moon_pts, moon_rads = [], []
    moon_c = Vector((0.0, 0.0, 0.785))
    R = 0.142
    steps = 32
    for i in range(steps + 1):
        t = i / steps  # 0..1 spanning 265° wide regal crescent!
        ang = math.radians(-132 + t * 264) - math.pi / 2  # Open side faces top-right for dynamic silhouette!
        moon_pts.append(moon_c + Vector((math.cos(ang) * R, 0.0, math.sin(ang) * R)))
        # Thick crescent belly at midpoint tapering to elegant sharp moon horns!
        belly = math.sin(t * math.pi)
        moon_rads.append((0.006 + 0.028 * (belly ** 0.85), 0.008 + 0.016 * (belly ** 0.85)))
    loft_profile(bm, moon_pts, moon_rads, segs=14, mat_idx=0)

    # Delicate inner filigree gold ring halo framing the floating crystal core
    ring_pts = [moon_c + Vector((math.cos(i*2*math.pi/28)*0.095, 0.0, math.sin(i*2*math.pi/28)*0.095)) for i in range(29)]
    loft_profile(bm, ring_pts, [(0.0045, 0.0045)]*29, segs=8, mat_idx=0, cap_ends=False)

    # 4. Radiant rose-lavender 4-point Gemini Star Crystal Core (`(0, 0, 0.785)`)!
    make_star_4pt(bm, moon_c, 0.096, 0.026, mat_idx=3)
    make_star_4pt(bm, moon_c, 0.052, 0.032, mat_idx=4, rot_euler=(0, math.pi / 4, 0))
    # 2 orbiting delicate mini 4-point star jewels on tilted planes
    make_star_4pt(bm, moon_c + Vector((0.155, -0.02, 0.075)), 0.026, 0.008, mat_idx=4)
    make_star_4pt(bm, moon_c + Vector((-0.145, 0.02, -0.045)), 0.022, 0.007, mat_idx=6)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    box_uv(bm, scale=4.5)
    mesh = bpy.data.meshes.new("Starlight_Wand")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Starlight_Wand", mesh)
    for m in (mat_gold, mat_pearl, mat_ribbon, mat_star_pink, mat_star_gold, mat_wing, mat_gem_blue):
        obj.data.materials.append(m)
    sc.collection.objects.link(obj)
    set_smooth(obj)

    obj.data.calc_loop_triangles()
    zs = [v.co.z for v in obj.data.vertices]
    print(f"STARLIGHT WAND: tris={len(obj.data.loop_triangles)}, length={max(zs)-min(zs):.3f}m (z={min(zs):.3f}..{max(zs):.3f})")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
    )
    print(f"EXPORTED WAND GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    # Render gorgeous 2-angle studio QA (full wand + moon/star head close-up!)
    world = bpy.data.worlds.new("WandQA")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (*srgb("#1F1A36"), 1.0)
        bg.inputs[1].default_value = 0.9
    for loc, e, col, sz in [
        ((1.2, -1.8, 1.4), 120, (1.0, 0.96, 0.90), 1.5),
        ((-1.4, -1.4, 0.8), 75, (0.86, 0.80, 1.0), 1.6),
        ((0.0, 1.5, 1.1), 95, (0.98, 0.72, 1.0), 1.2),
    ]:
        bpy.ops.object.light_add(type='AREA', location=loc)
        lt = bpy.context.active_object
        lt.data.energy = e; lt.data.size = sz; lt.data.color = col
        lt.rotation_euler = (Vector((0, 0, 0.45)) - lt.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 640; sc.render.resolution_y = 640
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'
    for fn, loc, tgt, lens in [
        ("wand_full.png", (0.28, -1.55, 0.36), (0.0, 0.0, 0.35), 48),
        ("wand_head.png", (0.16, -0.78, 0.76), (0.0, 0.0, 0.74), 56),
    ]:
        cam = bpy.data.objects.get("QA_Cam")
        if not cam:
            bpy.ops.object.camera_add()
            cam = bpy.context.active_object; cam.name = "QA_Cam"
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        sc.camera = cam
        sc.render.filepath = os.path.join(QA_DIR, fn)
        bpy.ops.render.render(write_still=True)
    print("WAND QA RENDERS COMPLETE!")


if __name__ == "__main__":
    build_wand()
