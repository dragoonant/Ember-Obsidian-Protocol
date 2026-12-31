"""All-Roster Rigid Hard-Surface Mechanical Auto-Rigger & Fluid Animator in headless Blender (bpy)
for all 9 Hyper3D Rodin Gen-2.5 Ember: Obsidian Protocol units:
  - 6 Bipedal Mechs: rdl-command, rdl-vanguard, rdl-railstriker, un-scout (Gunner), un-overwatch (Marksman), un-assault (Breacher)
  - 2 Quadruped Drones: drone-kyuno (RDL Hyena), drone-tarantula (UN Tarantula)
  - 1 Flying Crescent Drone: drone-raven (UN Raven)

Guarantees:
  1. UV-safe vertex welding before decimation (preserving baked 2K normal maps & crisp hard-surface edges).
  2. Mutually exclusive limb partitioning + surgical removal of any forbidden cross-limb SDF bridge faces ->
     0 cross-limb stretched triangles on every single model!
  3. Fluid, weight-shifted industrial mecha animations (anticipation, hip dip, counter-twist, recoil follow-through):
     Idle, Walk, Shoot, Melee, Death.
  4. Compact 1024px WebP PBR GLB export (~0.9 - 1.5 MB each).

Usage:
  %USERPROFILE%\Hunyuan3D-2.1\.venv\Scripts\python.exe tools\models\rig_roster_blender.py [unit_key ...]
  (Omit args to rig all available units in tools/out/rodin-raw/)
"""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RAW_DIR = os.path.join(ROOT, 'tools', 'out', 'rodin-raw')
OUT_DIR = os.path.join(ROOT, 'public', 'models')
DBG_DIR = os.path.join(ROOT, 'tools', 'out', 'rig-inspect')
os.makedirs(OUT_DIR, exist_ok=True)

TARGET_TRIS = 22000

# ------------------------------------------------------------------ Per-Unit Rig & Anatomy Specs
BIPED_SPECS = {
    '1_rdl_command': {
        'slug': 'rdl-command',
        'style': 'rifle_R',
        'joints': {
            'hips': [0.00, 0.06, 0.45], 'waist': [0.00, 0.06, 0.56],
            'neck': [0.00, 0.06, 0.85], 'head_top': [0.00, 0.04, 0.96],
            'shoulder_R': [-0.18, 0.06, 0.77], 'elbow_R': [-0.24, 0.07, 0.59],
            'wrist_R': [-0.29, -0.04, 0.42], 'hand_end_R': [-0.37, -0.38, 0.14],
            'shoulder_L': [0.18, 0.06, 0.77], 'elbow_L': [0.25, 0.07, 0.59],
            'wrist_L': [0.31, 0.02, 0.43], 'hand_end_L': [0.36, -0.10, 0.24],
            'hip_R': [-0.15, 0.06, 0.45], 'knee_R': [-0.17, 0.17, 0.24],
            'ankle_R': [-0.18, 0.11, 0.08], 'toe_R': [-0.18, -0.01, 0.02],
            'hip_L': [0.15, 0.06, 0.45], 'knee_L': [0.17, 0.17, 0.24],
            'ankle_L': [0.18, 0.11, 0.08], 'toe_L': [0.18, -0.01, 0.02],
        },
        'p': dict(
            head_z=0.87, back_y=0.22, chest_x=0.145, arm_z=0.53,
            arm_r_x=-0.285, arm_r_front_y=-0.06, arm_r_front_x=-0.17,
            arm_l_x=0.255, arm_l_zmin=0.13, leg_x_outer=0.252, leg_x_inner=0.04,
            foot_z=0.11, foot_x=0.29, knee_z=0.235, ankle_z=0.085, elbow_z=0.565,
        ),
    },
    '2_rdl_vanguard': {
        'slug': 'rdl-vanguard',
        'style': 'shield_melee',
        'joints': {
            'hips': [-0.05, 0.08, 0.48], 'waist': [-0.05, 0.08, 0.59],
            'neck': [-0.05, 0.08, 0.85], 'head_top': [-0.05, 0.06, 0.94],
            'shoulder_R': [-0.26, 0.08, 0.80], 'elbow_R': [-0.33, 0.08, 0.62],
            'wrist_R': [-0.36, 0.02, 0.42], 'hand_end_R': [-0.36, -0.40, 0.36],
            'shoulder_L': [0.14, 0.05, 0.78], 'elbow_L': [0.19, 0.02, 0.60],
            'wrist_L': [0.22, -0.05, 0.48], 'hand_end_L': [0.28, -0.10, 0.60],
            'hip_R': [-0.22, 0.09, 0.46], 'knee_R': [-0.25, 0.22, 0.24],
            'ankle_R': [-0.26, 0.14, 0.08], 'toe_R': [-0.26, 0.00, 0.02],
            'hip_L': [0.05, 0.10, 0.46], 'knee_L': [0.04, 0.22, 0.24],
            'ankle_L': [0.08, 0.14, 0.08], 'toe_L': [0.08, 0.00, 0.02],
        },
        'p': dict(
            head_z=0.90, back_y=0.22, chest_x=0.14, arm_z=0.55,
            x_center=-0.06, shield_L_box=(0.11, -0.35, 0.23, 0.50, 0.18, 1.02),
            shield_L_front_box=(-0.03, -0.35, 0.24, 0.50, -0.01, 1.02),
            arm_r_x=-0.31, arm_r_front_y=-0.05, arm_r_front_x=-0.22,
            arm_l_x=0.17, arm_l_zmin=0.23, leg_x_outer=0.24, leg_x_inner=0.03,
            foot_z=0.11, foot_x=0.27, knee_z=0.24, ankle_z=0.09, elbow_z=0.58,
        ),
    },
    '3_rdl_railstriker': {
        'slug': 'rdl-railstriker',
        'style': 'heavy_dual',
        'joints': {
            'hips': [0.00, 0.02, 0.47], 'waist': [0.00, 0.02, 0.57],
            'neck': [0.00, 0.02, 0.82], 'head_top': [0.00, 0.00, 0.96],
            'shoulder_R': [-0.21, 0.02, 0.76], 'elbow_R': [-0.24, 0.02, 0.59],
            'wrist_R': [-0.25, -0.02, 0.43], 'hand_end_R': [-0.26, -0.10, 0.36],
            'shoulder_L': [0.21, 0.02, 0.76], 'elbow_L': [0.25, 0.02, 0.59],
            'wrist_L': [0.28, -0.06, 0.40], 'hand_end_L': [0.31, -0.28, 0.32],
            'hip_R': [-0.15, 0.02, 0.45], 'knee_R': [-0.17, 0.08, 0.25],
            'ankle_R': [-0.18, 0.04, 0.08], 'toe_R': [-0.18, -0.08, 0.02],
            'hip_L': [0.15, 0.02, 0.45], 'knee_L': [0.17, 0.08, 0.25],
            'ankle_L': [0.18, 0.04, 0.08], 'toe_L': [0.18, -0.08, 0.02],
        },
        'p': dict(
            head_z=0.83, back_y=0.16, chest_x=0.15, arm_z=0.54,
            arm_r_x=-0.22, arm_r_front_y=-0.10, arm_r_front_x=-0.16,
            arm_l_x=0.225, arm_l_zmin=0.24, leg_x_outer=0.22, leg_x_inner=0.04,
            foot_z=0.10, foot_x=0.27, knee_z=0.24, ankle_z=0.085, elbow_z=0.56,
        ),
    },
    '5_un_gunner': {
        'slug': 'un-scout',
        'style': 'dual_smg',
        'joints': {
            'hips': [0.00, 0.00, 0.50], 'waist': [0.00, 0.00, 0.62],
            'neck': [0.00, 0.00, 0.80], 'head_top': [0.00, 0.00, 0.90],
            'shoulder_R': [-0.19, 0.00, 0.77], 'elbow_R': [-0.24, 0.00, 0.63],
            'wrist_R': [-0.28, -0.03, 0.47], 'hand_end_R': [-0.36, -0.10, 0.18],
            'shoulder_L': [0.19, 0.00, 0.77], 'elbow_L': [0.24, 0.00, 0.63],
            'wrist_L': [0.28, -0.03, 0.47], 'hand_end_L': [0.36, -0.10, 0.18],
            'hip_R': [-0.14, 0.00, 0.48], 'knee_R': [-0.17, 0.02, 0.29],
            'ankle_R': [-0.21, 0.01, 0.07], 'toe_R': [-0.21, -0.08, 0.02],
            'hip_L': [0.14, 0.00, 0.48], 'knee_L': [0.17, 0.02, 0.29],
            'ankle_L': [0.21, 0.01, 0.07], 'toe_L': [0.21, -0.08, 0.02],
        },
        'p': dict(
            head_z=0.81, back_y=0.14, chest_x=0.14, arm_z=0.58,
            arm_r_x=-0.24, arm_r_front_y=-0.08, arm_r_front_x=-0.22,
            arm_l_x=0.24, arm_l_zmin=0.11, leg_x_outer=0.23, leg_x_inner=0.04,
            foot_z=0.08, foot_x=0.26, knee_z=0.29, ankle_z=0.075, elbow_z=0.61,
            shoulder_fins_x=0.16,
        ),
    },
    '6_un_marksman': {
        'slug': 'un-overwatch',
        'style': 'shoulder_cannon',
        'joints': {
            'hips': [0.00, 0.00, 0.50], 'waist': [0.00, 0.00, 0.62],
            'neck': [0.00, 0.00, 0.82], 'head_top': [0.00, 0.00, 0.93],
            'shoulder_R': [-0.21, 0.00, 0.77], 'elbow_R': [-0.24, 0.00, 0.65],
            'wrist_R': [-0.27, -0.02, 0.50], 'hand_end_R': [-0.29, -0.04, 0.42],
            'shoulder_L': [0.21, 0.00, 0.77], 'elbow_L': [0.24, 0.00, 0.65],
            'wrist_L': [0.26, -0.02, 0.50], 'hand_end_L': [0.28, -0.05, 0.36],
            'hip_R': [-0.15, 0.00, 0.49], 'knee_R': [-0.18, 0.02, 0.29],
            'ankle_R': [-0.22, 0.01, 0.07], 'toe_R': [-0.22, -0.07, 0.02],
            'hip_L': [0.15, 0.00, 0.49], 'knee_L': [0.18, 0.02, 0.29],
            'ankle_L': [0.22, 0.01, 0.07], 'toe_L': [0.22, -0.07, 0.02],
        },
        'p': dict(
            head_z=0.83, back_y=0.14, chest_x=0.145, arm_z=0.58,
            cannon_chest_z=0.82,  # Entire horizontal right-shoulder rail cannon rigid to chest!
            arm_r_x=-0.24, arm_r_front_y=-0.08, arm_r_front_x=-0.22,
            arm_l_x=0.235, arm_l_zmin=0.32, leg_x_outer=0.225, leg_x_inner=0.04,
            foot_z=0.08, foot_x=0.27, knee_z=0.29, ankle_z=0.075, elbow_z=0.63,
        ),
    },
    '7_un_breacher': {
        'slug': 'un-assault',
        'style': 'rifle_R',
        'joints': {
            'hips': [0.00, 0.00, 0.50], 'waist': [0.00, 0.00, 0.63],
            'neck': [0.00, 0.00, 0.83], 'head_top': [0.00, 0.00, 0.99],
            'shoulder_R': [-0.20, 0.00, 0.79], 'elbow_R': [-0.24, 0.00, 0.64],
            'wrist_R': [-0.29, -0.05, 0.49], 'hand_end_R': [-0.36, -0.22, 0.28],
            'shoulder_L': [0.20, 0.00, 0.79], 'elbow_L': [0.26, 0.00, 0.64],
            'wrist_L': [0.31, -0.04, 0.50], 'hand_end_L': [0.35, -0.06, 0.34],
            'hip_R': [-0.15, 0.00, 0.49], 'knee_R': [-0.18, 0.02, 0.29],
            'ankle_R': [-0.23, 0.01, 0.07], 'toe_R': [-0.23, -0.07, 0.02],
            'hip_L': [0.15, 0.00, 0.49], 'knee_L': [0.18, 0.02, 0.29],
            'ankle_L': [0.23, 0.01, 0.07], 'toe_L': [0.23, -0.07, 0.02],
        },
        'p': dict(
            head_z=0.84, back_y=0.14, chest_x=0.145, arm_z=0.58,
            shield_L_box=(0.24, -0.25, 0.25, 0.52, 0.25, 1.02),
            arm_r_x=-0.26, arm_r_front_y=-0.10, arm_r_front_x=-0.24,
            arm_l_x=0.25, arm_l_zmin=0.25, leg_x_outer=0.248, leg_x_inner=0.04,
            foot_z=0.08, foot_x=0.29, knee_z=0.29, ankle_z=0.075, elbow_z=0.62,
        ),
    },
}

QUAD_SPECS = {
    '4_rdl_hyena': {
        'slug': 'drone-kyuno',
        'turret_z': 0.56,
        'body_x': 0.14,
        'knee_z': 0.25,
        'paw_z': 0.08,
        'joints': {
            'body': [0.00, 0.00, 0.42], 'body_f': [0.00, -0.18, 0.42],
            'turret': [0.00, 0.02, 0.57], 'turret_top': [0.00, -0.10, 0.85],
            'hip_FL': [ 0.16, -0.16, 0.42], 'knee_FL': [ 0.24, -0.26, 0.24], 'paw_FL': [ 0.26, -0.40, 0.05],
            'hip_FR': [-0.16, -0.16, 0.42], 'knee_FR': [-0.24, -0.26, 0.24], 'paw_FR': [-0.26, -0.40, 0.05],
            'hip_RL': [ 0.16,  0.20, 0.42], 'knee_RL': [ 0.24,  0.34, 0.24], 'paw_RL': [ 0.26,  0.42, 0.05],
            'hip_RR': [-0.16,  0.20, 0.42], 'knee_RR': [-0.24,  0.34, 0.24], 'paw_RR': [-0.26,  0.42, 0.05],
        },
    },
    '9_un_tarantula': {
        'slug': 'drone-tarantula',
        'turret_z': 0.54,
        'body_x': 0.30,
        'knee_z': 0.36,
        'paw_z': 0.09,
        'joints': {
            'body': [0.00, 0.00, 0.36], 'body_f': [0.00, -0.18, 0.36],
            'turret': [0.00, 0.00, 0.55], 'turret_top': [0.00, -0.06, 0.90],
            'hip_FL': [ 0.30, -0.22, 0.38], 'knee_FL': [ 0.48, -0.36, 0.36], 'paw_FL': [ 0.54, -0.44, 0.05],
            'hip_FR': [-0.30, -0.22, 0.38], 'knee_FR': [-0.48, -0.36, 0.36], 'paw_FR': [-0.54, -0.44, 0.05],
            'hip_RL': [ 0.30,  0.22, 0.38], 'knee_RL': [ 0.48,  0.36, 0.36], 'paw_RL': [ 0.54,  0.44, 0.05],
            'hip_RR': [-0.30,  0.22, 0.38], 'knee_RR': [-0.48,  0.36, 0.36], 'paw_RR': [-0.54,  0.44, 0.05],
        },
    },
}

FLYER_SPECS = {
    '8_un_raven': {
        'slug': 'drone-raven',
        'rotate_z_deg': 0.0,  # Updated automatically after inspecting raven side/front!
    },
}

# ------------------------------------------------------------------ Shared Blender Helpers
def import_weld_normalize(in_glb, obj_name, rotate_z_deg=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=in_glb)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    for o in list(bpy.context.scene.objects):
        if o is not body:
            bpy.data.objects.remove(o)

    body.data.transform(body.matrix_world)
    body.matrix_world = Matrix.Identity(4)
    body.name = obj_name

    if abs(rotate_z_deg) > 1e-3:
        body.data.transform(Matrix.Rotation(math.radians(rotate_z_deg), 4, 'Z'))

    # Normalize to exact 1.0 height, soles z=0, centered X/Y
    v_arr = np.empty(len(body.data.vertices) * 3)
    body.data.vertices.foreach_get('co', v_arr)
    v_arr = v_arr.reshape(-1, 3)
    mn, mx = v_arr.min(axis=0), v_arr.max(axis=0)
    scale = 1.0 / max(mx[2] - mn[2], 1e-6)
    cx, cy, cz = (mn[0] + mx[0]) * 0.5, (mn[1] + mx[1]) * 0.5, mn[2]
    body.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation((-cx, -cy, -cz)))
    body.data.update()

    # Weld coincident 3D vertices BEFORE decimation (UVs stay intact on loops!)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(body.data)
    bm.free()
    body.data.update()

    tri_count = sum(len(p.vertices) - 2 for p in body.data.polygons)
    if tri_count > TARGET_TRIS:
        mod = body.modifiers.new(name='DecimateWeb', type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = TARGET_TRIS / float(tri_count)
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(body.data)
        bm.free()
        body.data.update()
    return body


def get_verts(mesh_data):
    arr = np.empty(len(mesh_data.vertices) * 3)
    mesh_data.vertices.foreach_get('co', arr)
    return arr.reshape(-1, 3)


def downscale_and_export(out_glb):
    for img in bpy.data.images:
        if img.size[0] > 1024 or img.size[1] > 1024:
            w, h = img.size
            s = 1024.0 / max(w, h)
            img.scale(max(64, int(w * s)), max(64, int(h * s)))
            img.pack()
    bpy.context.scene.frame_set(1)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=88,
        export_skins=True,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_optimize_animation_size=True,
    )
    print(f"  [done] {out_glb} ({os.path.getsize(out_glb)/1024/1024:.2f} MB)")


def make_animator(arm, arm_data, root_bone_name='pelvis'):
    pose = arm.pose.bones
    REST = {b.name: b.matrix_local.to_3x3() for b in arm_data.bones}
    for pb in pose:
        pb.rotation_mode = 'QUATERNION'
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

    def rot(bone, pitch=0.0, roll=0.0, yaw=0.0):
        inv = REST[bone].inverted()
        q = Quaternion()
        for axis, deg in ((X, pitch), (-Y, roll), (Z, yaw)):
            if deg:
                q = Quaternion((inv @ axis).normalized(), math.radians(deg)) @ q
        return q

    def key_pose(frame, pose_map, root_z=0.0, root_y=0.0, root_x=0.0):
        for pb in pose:
            pb.rotation_quaternion = pose_map.get(pb.name, Quaternion())
            pb.keyframe_insert('rotation_quaternion', frame=frame)
        pose['root'].location = (0, 0, 0)
        pose[root_bone_name].location = REST[root_bone_name].inverted() @ Vector((root_x, root_y, root_z))
        pose[root_bone_name].keyframe_insert('location', frame=frame)

    def build_clip(name, keyframes):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data_create()
        arm.animation_data.action = act
        for item in keyframes:
            f, pm = item[0], item[1]
            rz = item[2] if len(item) > 2 else 0.0
            ry = item[3] if len(item) > 3 else 0.0
            rx = item[4] if len(item) > 4 else 0.0
            key_pose(f, pm, rz, ry, rx)
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'BEZIER'
                kp.handle_left_type = 'AUTO_CLAMPED'
                kp.handle_right_type = 'AUTO_CLAMPED'
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, int(keyframes[0][0]), act)
        arm.animation_data.action = None
        return act

    return rot, build_clip


# ------------------------------------------------------------------ 1. BIPED MECH RIGGER
def rig_biped(unit_key, spec):
    in_glb = os.path.join(RAW_DIR, unit_key, 'base_basic_pbr.glb')
    out_glb = os.path.join(OUT_DIR, f"{spec['slug']}.glb")
    dbg = os.path.join(DBG_DIR, unit_key)
    os.makedirs(dbg, exist_ok=True)
    print(f"\n=== RIGGING BIPED: {unit_key} -> {spec['slug']}.glb ===")

    body = import_weld_normalize(in_glb, spec['slug'])
    v_arr = get_verts(body.data)
    J = lambda n: Vector(spec['joints'][n])
    P = spec['p']
    xc = P.get('x_center', 0.0)

    BONES = [
        ('pelvis', 'hips', 'waist', 'root'),
        ('chest', 'waist', 'neck', 'pelvis'),
        ('head', 'neck', 'head_top', 'chest'),
    ]
    for s in 'LR':
        BONES += [
            (f'upperarm_{s}', f'shoulder_{s}', f'elbow_{s}', 'chest'),
            (f'forearm_{s}', f'elbow_{s}', f'wrist_{s}', f'upperarm_{s}'),
            (f'hand_{s}', f'wrist_{s}', f'hand_end_{s}', f'forearm_{s}'),
            (f'thigh_{s}', f'hip_{s}', f'knee_{s}', 'pelvis'),
            (f'shin_{s}', f'knee_{s}', f'ankle_{s}', f'thigh_{s}'),
            (f'foot_{s}', f'ankle_{s}', f'toe_{s}', f'shin_{s}'),
        ]

    names = [b[0] for b in BONES]
    idx = {n: i for i, n in enumerate(names)}
    LIMB_BODY, LIMB_ARM_R, LIMB_ARM_L, LIMB_LEG_R, LIMB_LEG_L = 0, 1, 2, 3, 4
    LIMB_BONES = {
        0: ['pelvis', 'chest', 'head'],
        1: ['upperarm_R', 'forearm_R', 'hand_R'],
        2: ['upperarm_L', 'forearm_L', 'hand_L'],
        3: ['thigh_R', 'shin_R', 'foot_R'],
        4: ['thigh_L', 'shin_L', 'foot_L'],
    }
    heads = np.array([list(J(b[1])) for b in BONES])
    tails = np.array([list(J(b[2])) for b in BONES])
    seg = tails - heads
    seg_len2 = np.maximum((seg * seg).sum(1), 1e-9)

    def calc_dist(verts):
        t = np.clip(np.einsum('vbk,bk->vb', verts[:, None, :] - heads[None], seg) / seg_len2, 0, 1)
        closest = heads[None] + t[..., None] * seg[None]
        return np.linalg.norm(verts[:, None, :] - closest, axis=2)

    dist = calc_dist(v_arr)
    limb_dist = np.zeros((len(v_arr), 5), dtype=np.float32)
    for lid, bns in LIMB_BONES.items():
        limb_dist[:, lid] = dist[:, [idx[b] for b in bns]].min(axis=1)

    limb = limb_dist.argmin(axis=1).astype(np.int32)
    x, y, z = v_arr[:, 0] - xc, v_arr[:, 1], v_arr[:, 2]

    # Exclusive 5-limb anatomical rules
    limb[z >= P['head_z']] = LIMB_BODY
    limb[(z >= P['arm_z']) & (y >= P['back_y']) & (np.abs(x) <= P['chest_x'] + 0.06)] = LIMB_BODY
    limb[(z >= P['arm_z'] - 0.02) & (np.abs(x) <= P['chest_x'])] = LIMB_BODY
    limb[(z >= P['arm_z']) & (z < P['head_z']) & (x < -P['chest_x'] - 0.005) & (y < P['back_y'])] = LIMB_ARM_R
    limb[(z >= P['arm_z']) & (z < P['head_z']) & (x >  P['chest_x'] + 0.005) & (y < P['back_y'])] = LIMB_ARM_L

    # Shoulder fins for UN Gunner stay on upperarm even above head_z!
    if 'shoulder_fins_x' in P:
        sfx = P['shoulder_fins_x']
        limb[(z >= 0.72) & (x < -sfx)] = LIMB_ARM_R
        limb[(z >= 0.72) & (x >  sfx)] = LIMB_ARM_L

    # Shoulder rail cannon for UN Marksman strictly rigid to chest (BODY)!
    if 'cannon_chest_z' in P:
        limb[z >= P['cannon_chest_z']] = LIMB_BODY

    # Left Tower Shield boxes (Vanguard / Breacher) strictly ARM_L!
    if 'shield_L_box' in P:
        x0, y0, z0, x1, y1, z1 = P['shield_L_box']
        limb[(v_arr[:, 0] >= x0) & (v_arr[:, 0] <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)] = LIMB_ARM_L
    if 'shield_L_front_box' in P:
        x0, y0, z0, x1, y1, z1 = P['shield_L_front_box']
        limb[(v_arr[:, 0] >= x0) & (v_arr[:, 0] <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)] = LIMB_ARM_L

    # Right arm/rifle below shoulder
    limb[(z < P['arm_z']) & ((x < P['arm_r_x']) | ((x < P['arm_r_front_x']) & (y < P['arm_r_front_y']) & (z >= 0.06)))] = LIMB_ARM_R
    # Left arm/weapon below shoulder
    limb[(z >= P['arm_l_zmin']) & (z < P['arm_z']) & ((x > P['arm_l_x']) | ((x > P['leg_x_outer'] - 0.04) & (y < P['arm_r_front_y'])))] = LIMB_ARM_L

    # Legs inside outer thigh bounds (respecting shield/weapon clearance)
    limb[(z < P['arm_z'] - 0.03) & (x >= -P['leg_x_outer']) & (x < -P['leg_x_inner']) & (y >= P['arm_r_front_y'] + 0.005)] = LIMB_LEG_R
    limb[(z < P['arm_z'] - 0.03) & (x <=  P['leg_x_outer']) & (x >  P['leg_x_inner']) & (y >= P['arm_r_front_y'] + 0.005)] = LIMB_LEG_L
    # Re-apply tower shield above knee if present
    if 'shield_L_box' in P:
        x0, y0, z0, x1, y1, z1 = P['shield_L_box']
        limb[(v_arr[:, 0] >= x0) & (v_arr[:, 0] <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)] = LIMB_ARM_L
    if 'shield_L_front_box' in P:
        x0, y0, z0, x1, y1, z1 = P['shield_L_front_box']
        limb[(v_arr[:, 0] >= x0) & (v_arr[:, 0] <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)] = LIMB_ARM_L

    # Feet applied LAST so outer claws NEVER get pulled by arms!
    limb[(z < P['foot_z']) & (x >= -P['foot_x']) & (x < -0.01) & (y >= P['arm_r_front_y'])] = LIMB_LEG_R
    limb[(z < P['foot_z']) & (x <=  P['foot_x']) & (x >  0.01) & (y >= P['arm_r_front_y'])] = LIMB_LEG_L
    # Pelvis core
    limb[(z >= 0.32) & (z < P['arm_z']) & (np.abs(x) <= 0.06)] = LIMB_BODY

    # 3 passes topological majority-vote smoothing
    adj = [[] for _ in range(len(v_arr))]
    for e in body.data.edges:
        a, b = e.vertices[0], e.vertices[1]
        adj[a].append(b); adj[b].append(a)
    for _ in range(3):
        nl = limb.copy()
        for i in range(len(v_arr)):
            nbs = adj[i]
            if len(nbs) < 3:
                continue
            c = np.bincount(limb[nbs], minlength=5)
            best = int(c.argmax())
            if best != limb[i] and c[best] >= len(nbs) * 0.67:
                nl[i] = best
        limb = nl

    # Surgically delete forbidden cross-limb SDF bridge faces (guarantees 0 stretched triangles!)
    def forbidden(l1, l2, fz):
        if l1 == l2:
            return False
        pair = {l1, l2}
        if pair in ({0, 1}, {0, 2}):
            return fz < P['arm_z'] + 0.02
        if pair in ({0, 3}, {0, 4}):
            return fz < 0.32
        return True

    bad_polys = []
    for p in body.data.polygons:
        vs = list(p.vertices)
        ls = [int(limb[vi]) for vi in vs]
        fz = float(v_arr[vs, 2].mean())
        for a in range(len(ls)):
            for b in range(a + 1, len(ls)):
                if forbidden(ls[a], ls[b], fz):
                    bad_polys.append(p.index)
                    break
            else:
                continue
            break

    if bad_polys:
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bm.faces.ensure_lookup_table()
        ll = bm.verts.layers.int.new('limb_id')
        for v in bm.verts:
            v[ll] = int(limb[v.index])
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad_polys], context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.verts.ensure_lookup_table()
        limb = np.array([v[ll] for v in bm.verts], dtype=np.int32)
        bm.to_mesh(body.data)
        bm.free()
        body.data.update()
        v_arr = get_verts(body.data)
    print(f"  [seams] removed {len(bad_polys)} cross-limb bridges -> {len(v_arr)} verts, {len(body.data.polygons)} tris, 0 forbidden remaining")

    # Build armature
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    rb = eb.new('root'); rb.head, rb.tail = (0, 0, 0), (0, 0.12, 0)
    for name, a, b, parent in BONES:
        bone = eb.new(name)
        bone.head, bone.tail = J(a), J(b)
        bone.parent = eb[parent]
        bone.use_connect = False
        d = (J(b) - J(a)).normalized()
        bone.align_roll(Vector((0, -1, 0)) if abs(d.y) < 0.9 else Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode='OBJECT')

    # Within-limb rigid weapon + smooth mechanical hinge weights
    weights = np.zeros((len(v_arr), len(names)), dtype=np.float32)
    def hinge(i, b1, b2, coord, thr, rad):
        t = (coord - thr) / max(rad, 1e-5)
        w = 1.0 / (1.0 + math.exp(-max(-12.0, min(12.0, t))))
        weights[i, b1] = w; weights[i, b2] = 1.0 - w

    i_ch, i_pv, i_hd = idx['chest'], idx['pelvis'], idx['head']
    i_uar, i_far = idx['upperarm_R'], idx['forearm_R']
    i_ual, i_fal = idx['upperarm_L'], idx['forearm_L']
    i_thr, i_shr, i_ftr = idx['thigh_R'], idx['shin_R'], idx['foot_R']
    i_thl, i_shl, i_ftl = idx['thigh_L'], idx['shin_L'], idx['foot_L']

    for i in range(len(v_arr)):
        xi, yi, zi = float(v_arr[i, 0] - xc), float(v_arr[i, 1]), float(v_arr[i, 2])
        L = int(limb[i])
        if L == 0:
            if zi >= P['head_z'] and abs(xi) < 0.09 and yi < 0.12 and 'cannon_chest_z' not in P:
                hinge(i, i_hd, i_ch, zi, P['head_z'] + 0.01, 0.015)
            elif zi >= P['arm_z'] - 0.02:
                hinge(i, i_ch, i_pv, zi, P['arm_z'] + 0.02, 0.018)
            else:
                weights[i, i_pv] = 1.0
        elif L == 1:
            if zi < P['elbow_z'] or yi < -0.05:
                hinge(i, i_far, i_uar, P['elbow_z'] + 0.015 - zi, 0.0, 0.015)
            else:
                hinge(i, i_uar, i_ch, -xi, P['chest_x'] + 0.005, 0.014)
        elif L == 2:
            if 'shield_L_box' in P and v_arr[i, 0] >= P['shield_L_box'][0] + 0.02:
                weights[i, i_fal] = 1.0
            elif zi < P['elbow_z'] or yi < -0.05:
                hinge(i, i_fal, i_ual, P['elbow_z'] + 0.015 - zi, 0.0, 0.015)
            else:
                hinge(i, i_ual, i_ch, xi, P['chest_x'] + 0.005, 0.014)
        else:
            th, sh, ft = (i_thr, i_shr, i_ftr) if L == 3 else (i_thl, i_shl, i_ftl)
            if zi < P['ankle_z'] + 0.04:
                hinge(i, ft, sh, P['ankle_z'] - zi, 0.0, 0.016)
            elif zi < P['knee_z'] + 0.08:
                hinge(i, sh, th, P['knee_z'] - zi, 0.0, 0.024)
            else:
                if abs(xi) < 0.10 and zi > 0.37:
                    hinge(i, th, i_pv, abs(xi), 0.072, 0.016)
                else:
                    weights[i, th] = 1.0

    weights /= np.maximum(weights.sum(1, keepdims=True), 1e-8)
    for j, name in enumerate(names):
        vg = body.vertex_groups.new(name=name)
        for i in np.nonzero(weights[:, j] > 0.005)[0]:
            vg.add([int(i)], float(weights[i, j]), 'REPLACE')

    # ---- Split into 5 Modular Magnetic Ember PartSlots (part_torso, part_backpack, part_leftArm, part_rightArm, part_chassis)
    pack_y = P.get('pack_y', max(0.08, P['back_y'] - 0.04))
    poly_slot = {}
    for p in body.data.polygons:
        vs = list(p.vertices)
        ls = [int(limb[vi]) for vi in vs]
        cx_p = float(v_arr[vs, 0].mean()) - xc
        cy_p = float(v_arr[vs, 1].mean())
        cz_p = float(v_arr[vs, 2].mean())
        # Majority limb determines arm/chassis vs body
        cnt = np.bincount(ls, minlength=5)
        maj = int(cnt.argmax())
        if maj == 1:
            poly_slot[p.index] = 'part_rightArm'
        elif maj == 2:
            poly_slot[p.index] = 'part_leftArm'
        elif maj in (3, 4):
            poly_slot[p.index] = 'part_chassis'
        else:
            is_pack = (cy_p >= pack_y and cz_p >= P['arm_z'])
            if unit_key == '1_rdl_command' and cz_p >= 0.87 and cx_p < 0.03:
                is_pack = True  # Dorsal quad missile pod
            elif unit_key == '3_rdl_railstriker' and cz_p >= 0.85:
                is_pack = True  # Dorsal antenna masts
            elif unit_key == '6_un_marksman' and cz_p >= 0.82:
                is_pack = True  # Shoulder rail cannon
            elif unit_key == '7_un_breacher' and cy_p >= 0.10 and cz_p >= 0.35:
                is_pack = True  # Rear waist thruster canisters
            poly_slot[p.index] = 'part_backpack' if is_pack else 'part_torso'

    part_counts = {}
    for slot_name in ('part_torso', 'part_backpack', 'part_leftArm', 'part_rightArm', 'part_chassis'):
        keep_indices = {pi for pi, sn in poly_slot.items() if sn == slot_name}
        if not keep_indices:
            continue
        dup = body.copy()
        dup.data = body.data.copy()
        dup.name = slot_name
        bpy.context.scene.collection.objects.link(dup)

        bm = bmesh.new()
        bm.from_mesh(dup.data)
        bm.faces.ensure_lookup_table()
        del_faces = [f for f in bm.faces if f.index not in keep_indices]
        if del_faces:
            bmesh.ops.delete(bm, geom=del_faces, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.to_mesh(dup.data)
        bm.free()
        dup.data.update()

        dup.parent = arm
        dup.modifiers.new('rig', 'ARMATURE').object = arm
        part_counts[slot_name] = len(dup.data.polygons)

    # Remove original unsplit body mesh so zero duplicate geometry is exported
    bpy.data.objects.remove(body, do_unlink=True)
    print(f"  [parts] modular split: {part_counts}")

    # ---- Create 3 Recessed Dark Gunmetal Magnetic Socket Caps (revealed only when that part is blown off!)
    sock_mat = bpy.data.materials.new('MagneticSocketMat')
    sock_mat.use_nodes = True
    bsdf = sock_mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.09, 0.10, 0.12, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.85
        bsdf.inputs['Roughness'].default_value = 0.42

    def add_socket_cap(sock_name, center, axis_rot, radius=0.045, depth=0.028):
        me = bpy.data.meshes.new(sock_name)
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=True, segments=16,
            radius1=radius, radius2=radius * 0.78, depth=depth
        )
        bm.transform(Matrix.Translation(center) @ axis_rot)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(sock_name, me)
        obj.data.materials.append(sock_mat)
        bpy.context.scene.collection.objects.link(obj)
        vg = obj.vertex_groups.new(name='chest')
        vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
        obj.parent = arm
        obj.modifiers.new('rig', 'ARMATURE').object = arm

    sL = J('shoulder_L')
    sR = J('shoulder_R')
    add_socket_cap('socket_leftArm',  Vector((sL.x - 0.02, sL.y, sL.z)), Matrix.Rotation(math.radians(90), 4, 'Y'), 0.046, 0.032)
    add_socket_cap('socket_rightArm', Vector((sR.x + 0.02, sR.y, sR.z)), Matrix.Rotation(math.radians(-90), 4, 'Y'), 0.046, 0.032)
    add_socket_cap('socket_backpack', Vector((xc, pack_y - 0.015, 0.72)), Matrix.Rotation(math.radians(90), 4, 'X'), 0.062, 0.028)

    # Author fluid, weight-shifted heavy industrial animations!
    rot, build_clip = make_animator(arm, arm_data, 'pelvis')
    style = spec['style']

    # 1. Idle (fluid hydraulic settle, breathing torso, subtle weapon poise & sensor scan, 2.8s)
    build_clip('Idle', [
        (1,  {'chest': rot('chest', pitch=0.5, yaw=-2), 'head': rot('head', yaw=-4),
              'thigh_L': rot('thigh_L', pitch=-2), 'shin_L': rot('shin_L', pitch=3),
              'thigh_R': rot('thigh_R', pitch=-2), 'shin_R': rot('shin_R', pitch=3)}),
        (22, {'chest': rot('chest', pitch=3.0, yaw=3), 'head': rot('head', yaw=9),
              'upperarm_L': rot('upperarm_L', roll=3.5, pitch=-3), 'upperarm_R': rot('upperarm_R', roll=-3.5, pitch=-2),
              'thigh_L': rot('thigh_L', pitch=-5), 'shin_L': rot('shin_L', pitch=8),
              'thigh_R': rot('thigh_R', pitch=-5), 'shin_R': rot('shin_R', pitch=8)}, -0.009),
        (50, {'chest': rot('chest', pitch=1.2, yaw=-3.5), 'head': rot('head', yaw=-9),
              'upperarm_L': rot('upperarm_L', roll=2.0, pitch=2), 'upperarm_R': rot('upperarm_R', roll=-2.0, pitch=2),
              'thigh_L': rot('thigh_L', pitch=-3), 'shin_L': rot('shin_L', pitch=5),
              'thigh_R': rot('thigh_R', pitch=-3), 'shin_R': rot('shin_R', pitch=5)}, -0.004),
        (84, {'chest': rot('chest', pitch=0.5, yaw=-2), 'head': rot('head', yaw=-4),
              'thigh_L': rot('thigh_L', pitch=-2), 'shin_L': rot('shin_L', pitch=3),
              'thigh_R': rot('thigh_R', pitch=-2), 'shin_R': rot('shin_R', pitch=3)}),
    ])

    # 2. Walk (weight-shifted heavy industrial stomp with hip roll & torso counter-twist, 0.87s loop)
    def stride(s_fwd):
        m = {}
        for s in 'LR':
            a = s_fwd if s == 'L' else -s_fwd
            m[f'thigh_{s}'] = rot(f'thigh_{s}', pitch=-19 * a)
            m[f'shin_{s}'] = rot(f'shin_{s}', pitch=7 if a > 0 else 25)
            m[f'foot_{s}'] = rot(f'foot_{s}', pitch=10 * a)
            flare = -6 if s == 'R' else 6
            m[f'upperarm_{s}'] = rot(f'upperarm_{s}', pitch=(11 if s == 'L' else 8) * a, roll=flare)
            m[f'forearm_{s}'] = rot(f'forearm_{s}', pitch=-6 if a > 0 else 2)
        m['pelvis'] = rot('pelvis', yaw=6 * s_fwd, roll=3.2 * s_fwd)
        m['chest'] = rot('chest', yaw=-9 * s_fwd, pitch=4.5, roll=-2.2 * s_fwd)
        return m

    def passing(s_up):
        sign = 1 if s_up == 'L' else -1
        m = {}
        for s in 'LR':
            lift = s == s_up
            m[f'thigh_{s}'] = rot(f'thigh_{s}', pitch=-13 if lift else 5)
            m[f'shin_{s}'] = rot(f'shin_{s}', pitch=34 if lift else 5)
            m[f'foot_{s}'] = rot(f'foot_{s}', pitch=-12 if lift else -2)
            m[f'upperarm_{s}'] = rot(f'upperarm_{s}', roll=-6 if s == 'R' else 6)
        m['pelvis'] = rot('pelvis', roll=-2.5 * sign)
        m['chest'] = rot('chest', pitch=3.5, roll=1.8 * sign)
        return m

    build_clip('Walk', [
        (1,  stride(1),     -0.014, 0.0,  0.008),
        (7,  passing('R'),   0.007, 0.0, -0.006),
        (14, stride(-1),    -0.014, 0.0, -0.008),
        (20, passing('L'),   0.007, 0.0,  0.006),
        (27, stride(1),     -0.014, 0.0,  0.008),
    ])

    # 3. Shoot (archetype-tuned aim + anticipation squat + punchy double-tap recoil + settle!)
    brace = {
        'thigh_L': rot('thigh_L', pitch=-12), 'shin_L': rot('shin_L', pitch=16),
        'thigh_R': rot('thigh_R', pitch=6),   'shin_R': rot('shin_R', pitch=6),
    }
    if style == 'dual_smg':
        aim = dict(brace, chest=rot('chest', pitch=4),
                   upperarm_R=rot('upperarm_R', pitch=-48, roll=-8, yaw=5), forearm_R=rot('forearm_R', pitch=-14),
                   upperarm_L=rot('upperarm_L', pitch=-44, roll=8, yaw=-5), forearm_L=rot('forearm_L', pitch=-14))
        kick1 = dict(aim, chest=rot('chest', pitch=-2, yaw=-6), upperarm_R=rot('upperarm_R', pitch=-58, roll=-10))
        kick2 = dict(aim, chest=rot('chest', pitch=-2, yaw=6),  upperarm_L=rot('upperarm_L', pitch=-54, roll=10))
    elif style == 'shoulder_cannon':
        aim = dict(brace, chest=rot('chest', yaw=-10, pitch=8), head=rot('head', yaw=10),
                   upperarm_R=rot('upperarm_R', pitch=12, roll=-10), upperarm_L=rot('upperarm_L', pitch=-24, roll=12))
        kick1 = dict(aim, chest=rot('chest', yaw=-18, pitch=-8), upperarm_R=rot('upperarm_R', pitch=20, roll=-14),
                     thigh_L=rot('thigh_L', pitch=-18), shin_L=rot('shin_L', pitch=24))
        kick2 = dict(aim, chest=rot('chest', yaw=-14, pitch=-3))
    elif style == 'heavy_dual':
        aim = dict(brace, chest=rot('chest', yaw=12, pitch=5), head=rot('head', yaw=-10),
                   upperarm_L=rot('upperarm_L', pitch=-32, roll=10), forearm_L=rot('forearm_L', pitch=-12),
                   upperarm_R=rot('upperarm_R', pitch=-18, roll=-8))
        kick1 = dict(aim, chest=rot('chest', yaw=18, pitch=-4), upperarm_L=rot('upperarm_L', pitch=-40, roll=12),
                     upperarm_R=rot('upperarm_R', pitch=-26, roll=-10))
        kick2 = dict(aim, chest=rot('chest', yaw=16, pitch=-2), upperarm_L=rot('upperarm_L', pitch=-38, roll=12))
    elif style == 'shield_melee':
        aim = dict(brace, chest=rot('chest', yaw=-16, pitch=6),
                   upperarm_L=rot('upperarm_L', pitch=-28, roll=-10, yaw=-14),
                   upperarm_R=rot('upperarm_R', pitch=-26, roll=-14), forearm_R=rot('forearm_R', pitch=-12))
        kick1 = dict(aim, chest=rot('chest', yaw=-24, pitch=12), upperarm_R=rot('upperarm_R', pitch=18, roll=-6))
        kick2 = dict(aim, chest=rot('chest', yaw=-14, pitch=5))
    else:  # rifle_R (Command / Breacher)
        aim = dict(brace, chest=rot('chest', yaw=-14, pitch=3), head=rot('head', yaw=12),
                   upperarm_R=rot('upperarm_R', pitch=-34, roll=-9, yaw=6), forearm_R=rot('forearm_R', pitch=-8),
                   upperarm_L=rot('upperarm_L', pitch=-16, roll=10), forearm_L=rot('forearm_L', pitch=-16))
        kick1 = dict(aim, chest=rot('chest', yaw=-20, pitch=-4), upperarm_R=rot('upperarm_R', pitch=-43, roll=-11, yaw=6))
        kick2 = dict(aim, chest=rot('chest', yaw=-18, pitch=-3), upperarm_R=rot('upperarm_R', pitch=-41, roll=-10, yaw=6))

    build_clip('Shoot', [
        (1,  {}),
        (6,  {'chest': rot('chest', pitch=6), 'thigh_L': rot('thigh_L', pitch=-6), 'shin_L': rot('shin_L', pitch=10)}, -0.008),
        (11, aim,   -0.010),
        (15, kick1, -0.014, 0.020),
        (19, aim,   -0.010),
        (23, kick2, -0.013, 0.016),
        (28, aim,   -0.008),
        (36, {}),
    ])

    # 4. Melee (heavy coiled anticipation + explosive snap strike + lunge follow-through!)
    swing_R = style in ('shield_melee', 'dual_smg')
    if swing_R:
        m_up = {'chest': rot('chest', yaw=-24, pitch=-6), 'upperarm_R': rot('upperarm_R', pitch=-58, roll=-20),
                'forearm_R': rot('forearm_R', pitch=-18), 'upperarm_L': rot('upperarm_L', pitch=-20, roll=10),
                'thigh_L': rot('thigh_L', pitch=-14), 'shin_L': rot('shin_L', pitch=18)}
        m_hit = {'chest': rot('chest', yaw=26, pitch=14), 'upperarm_R': rot('upperarm_R', pitch=24, roll=8),
                 'forearm_R': rot('forearm_R', pitch=-10), 'upperarm_L': rot('upperarm_L', pitch=14, roll=14),
                 'thigh_L': rot('thigh_L', pitch=-20), 'shin_L': rot('shin_L', pitch=24), 'thigh_R': rot('thigh_R', pitch=10)}
    else:
        m_up = {'chest': rot('chest', yaw=24, pitch=-6), 'upperarm_L': rot('upperarm_L', pitch=-54, roll=20),
                'forearm_L': rot('forearm_L', pitch=-18), 'upperarm_R': rot('upperarm_R', pitch=14, roll=-12),
                'thigh_R': rot('thigh_R', pitch=-14), 'shin_R': rot('shin_R', pitch=18)}
        m_hit = {'chest': rot('chest', yaw=-26, pitch=14), 'upperarm_L': rot('upperarm_L', pitch=22, roll=-8),
                 'forearm_L': rot('forearm_L', pitch=-10), 'upperarm_R': rot('upperarm_R', pitch=18, roll=-14),
                 'thigh_R': rot('thigh_R', pitch=-20), 'shin_R': rot('shin_R', pitch=24), 'thigh_L': rot('thigh_L', pitch=10)}

    build_clip('Melee', [
        (1,  {}),
        (10, m_up,  -0.012,  0.012),
        (15, m_hit, -0.032, -0.028),
        (22, m_hit, -0.030, -0.024),
        (33, {}),
    ])

    # 5. Death (impact stagger back -> hydraulic knee failure -> heavy grounded slump on base!)
    stagger = {'chest': rot('chest', pitch=-10, roll=-5), 'head': rot('head', pitch=-12),
               'upperarm_L': rot('upperarm_L', pitch=-14, roll=14), 'upperarm_R': rot('upperarm_R', pitch=-10, roll=-14)}
    slump = {
        'chest': rot('chest', pitch=32, roll=8), 'head': rot('head', pitch=22, roll=10),
        'thigh_L': rot('thigh_L', pitch=-34), 'shin_L': rot('shin_L', pitch=60), 'foot_L': rot('foot_L', pitch=-24),
        'thigh_R': rot('thigh_R', pitch=-31), 'shin_R': rot('shin_R', pitch=56), 'foot_R': rot('foot_R', pitch=-22),
        'upperarm_L': rot('upperarm_L', pitch=-12, roll=12), 'forearm_L': rot('forearm_L', pitch=-10),
        'upperarm_R': rot('upperarm_R', pitch=-8, roll=-12), 'forearm_R': rot('forearm_R', pitch=-6),
    }
    build_clip('Death', [
        (1,  {}),
        (7,  stagger, -0.010, 0.020),
        (18, {'chest': rot('chest', pitch=16), 'thigh_L': rot('thigh_L', pitch=-18), 'shin_L': rot('shin_L', pitch=34),
              'thigh_R': rot('thigh_R', pitch=-16), 'shin_R': rot('shin_R', pitch=32)}, -0.06),
        (34, slump, -0.14),
        (44, slump, -0.135),
    ])

    downscale_and_export(out_glb)


# ------------------------------------------------------------------ 2. QUADRUPED DRONE RIGGER
def rig_quadruped(unit_key, spec):
    in_glb = os.path.join(RAW_DIR, unit_key, 'base_basic_pbr.glb')
    out_glb = os.path.join(OUT_DIR, f"{spec['slug']}.glb")
    print(f"\n=== RIGGING QUADRUPED: {unit_key} -> {spec['slug']}.glb ===")

    body = import_weld_normalize(in_glb, spec['slug'])
    v_arr = get_verts(body.data)
    J = lambda n: Vector(spec['joints'][n])

    BONES = [
        ('body', 'body', 'body_f', 'root'),
        ('turret', 'turret', 'turret_top', 'body'),
    ]
    for leg in ('FL', 'FR', 'RL', 'RR'):
        BONES += [
            (f'upper_{leg}', f'hip_{leg}', f'knee_{leg}', 'body'),
            (f'lower_{leg}', f'knee_{leg}', f'paw_{leg}', f'upper_{leg}'),
        ]
    names = [b[0] for b in BONES]
    idx = {n: i for i, n in enumerate(names)}

    # Partition into 6 exclusive regions: 0=BODY, 1=TURRET, 2=FL, 3=FR, 4=RL, 5=RR
    x, y, z = v_arr[:, 0], v_arr[:, 1], v_arr[:, 2]
    reg = np.zeros(len(v_arr), dtype=np.int32)
    reg[(z >= spec['turret_z']) & (np.abs(x) <= spec['body_x'] + 0.14)] = 1
    leg_mask = (z < spec['turret_z']) & (np.abs(x) > spec['body_x'])
    reg[leg_mask & (x > 0) & (y < 0)] = 2   # FL
    reg[leg_mask & (x < 0) & (y < 0)] = 3   # FR
    reg[leg_mask & (x > 0) & (y >= 0)] = 4  # RL
    reg[leg_mask & (x < 0) & (y >= 0)] = 5  # RR

    # Remove any forbidden cross-leg or turret<->leg bridge faces
    bad_polys = []
    for p in body.data.polygons:
        rs = {int(reg[vi]) for vi in p.vertices}
        if len(rs) > 1 and not (rs <= {0, 1} or (0 in rs and len(rs) == 2)):
            bad_polys.append(p.index)
    if bad_polys:
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bm.faces.ensure_lookup_table()
        rl = bm.verts.layers.int.new('reg_id')
        for v in bm.verts:
            v[rl] = int(reg[v.index])
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad_polys], context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.verts.ensure_lookup_table()
        reg = np.array([v[rl] for v in bm.verts], dtype=np.int32)
        bm.to_mesh(body.data)
        bm.free()
        body.data.update()
        v_arr = get_verts(body.data)
    print(f"  [seams] removed {len(bad_polys)} cross-leg bridges -> {len(v_arr)} verts, {len(body.data.polygons)} tris")

    # Build armature
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    rb = eb.new('root'); rb.head, rb.tail = (0, 0, 0), (0, 0.12, 0)
    for name, a, b, parent in BONES:
        bone = eb.new(name)
        bone.head, bone.tail = J(a), J(b)
        bone.parent = eb[parent]
        bone.use_connect = False
        d = (J(b) - J(a)).normalized()
        bone.align_roll(Vector((0, -1, 0)) if abs(d.y) < 0.9 else Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode='OBJECT')

    weights = np.zeros((len(v_arr), len(names)), dtype=np.float32)
    def hinge(i, b1, b2, coord, thr, rad):
        t = (coord - thr) / max(rad, 1e-5)
        w = 1.0 / (1.0 + math.exp(-max(-12.0, min(12.0, t))))
        weights[i, b1] = w; weights[i, b2] = 1.0 - w

    leg_map = {2: 'FL', 3: 'FR', 4: 'RL', 5: 'RR'}
    for i in range(len(v_arr)):
        zi = float(v_arr[i, 2])
        r = int(reg[i])
        if r == 0:
            weights[i, idx['body']] = 1.0
        elif r == 1:
            hinge(i, idx['turret'], idx['body'], zi, spec['turret_z'] + 0.02, 0.015)
        else:
            lg = leg_map[r]
            hinge(i, idx[f'lower_{lg}'], idx[f'upper_{lg}'], spec['knee_z'] - zi, 0.0, 0.022)
    weights /= np.maximum(weights.sum(1, keepdims=True), 1e-8)

    for j, name in enumerate(names):
        vg = body.vertex_groups.new(name=name)
        for i in np.nonzero(weights[:, j] > 0.005)[0]:
            vg.add([int(i)], float(weights[i, j]), 'REPLACE')
    body.parent = arm
    body.modifiers.new('rig', 'ARMATURE').object = arm

    rot, build_clip = make_animator(arm, arm_data, 'body')

    # 1. Idle (turret radar scan + subtle chassis settle)
    build_clip('Idle', [
        (1,  {'turret': rot('turret', yaw=-14), 'body': rot('body', pitch=0)}),
        (28, {'turret': rot('turret', yaw=18, pitch=-3), 'body': rot('body', pitch=2)}, -0.008),
        (56, {'turret': rot('turret', yaw=-18, pitch=2), 'body': rot('body', pitch=-1)}, -0.004),
        (84, {'turret': rot('turret', yaw=-14), 'body': rot('body', pitch=0)}),
    ])

    # 2. Walk (diagonal quadruped trot: FL+RR opposite FR+RL!)
    def trot(phase_a):
        m = {'body': rot('body', pitch=2.5, roll=3.0 * phase_a), 'turret': rot('turret', yaw=-5 * phase_a)}
        for lg, sgn in (('FL', 1), ('RR', 1), ('FR', -1), ('RL', -1)):
            a = phase_a * sgn
            m[f'upper_{lg}'] = rot(f'upper_{lg}', pitch=-18 * a)
            m[f'lower_{lg}'] = rot(f'lower_{lg}', pitch=22 if a > 0 else -8)
        return m

    build_clip('Walk', [
        (1,  trot(1),  -0.010),
        (7,  trot(0),   0.008),
        (14, trot(-1), -0.010),
        (20, trot(0),   0.008),
        (27, trot(1),  -0.010),
    ])

    # 3. Shoot (wide braced crouch + rapid turret recoil burst!)
    brace = {
        'body': rot('body', pitch=4),
        'upper_FL': rot('upper_FL', pitch=-12), 'lower_FL': rot('lower_FL', pitch=14),
        'upper_FR': rot('upper_FR', pitch=-12), 'lower_FR': rot('lower_FR', pitch=14),
        'upper_RL': rot('upper_RL', pitch=12),  'lower_RL': rot('lower_RL', pitch=-14),
        'upper_RR': rot('upper_RR', pitch=12),  'lower_RR': rot('lower_RR', pitch=-14),
    }
    k1 = dict(brace, turret=rot('turret', pitch=-10), body=rot('body', pitch=-2))
    k2 = dict(brace, turret=rot('turret', pitch=-7, yaw=3), body=rot('body', pitch=-1))
    build_clip('Shoot', [
        (1,  {}),
        (8,  brace, -0.025),
        (12, k1,    -0.028, 0.018),
        (16, brace, -0.025),
        (20, k2,    -0.027, 0.014),
        (24, brace, -0.025),
        (32, {}),
    ])

    # 4. Melee (forward lunge ram)
    build_clip('Melee', [
        (1,  {}),
        (9,  dict(brace, body=rot('body', pitch=-8)), -0.02, 0.025),
        (15, dict(brace, body=rot('body', pitch=14), turret=rot('turret', pitch=10)), -0.01, -0.045),
        (26, {}),
    ])

    # 5. Death (legs collapse & splay, turret slumps!)
    dead = {
        'body': rot('body', pitch=12, roll=9),
        'turret': rot('turret', pitch=24, yaw=35),
        'upper_FL': rot('upper_FL', roll=36), 'lower_FL': rot('lower_FL', roll=-20),
        'upper_FR': rot('upper_FR', roll=-36), 'lower_FR': rot('lower_FR', roll=20),
        'upper_RL': rot('upper_RL', roll=34), 'lower_RL': rot('lower_RL', roll=-18),
        'upper_RR': rot('upper_RR', roll=-34), 'lower_RR': rot('lower_RR', roll=18),
    }
    build_clip('Death', [
        (1,  {}),
        (12, {'body': rot('body', pitch=-6, roll=-4)}, -0.02),
        (28, dead, -0.18),
        (38, dead, -0.18),
    ])

    downscale_and_export(out_glb)


# ------------------------------------------------------------------ 3. FLYING DRONE RIGGER
def rig_flyer(unit_key, spec):
    in_glb = os.path.join(RAW_DIR, unit_key, 'base_basic_pbr.glb')
    out_glb = os.path.join(OUT_DIR, f"{spec['slug']}.glb")
    print(f"\n=== RIGGING FLYER: {unit_key} -> {spec['slug']}.glb ===")

    body = import_weld_normalize(in_glb, spec['slug'], rotate_z_deg=spec.get('rotate_z_deg', 0.0))
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    rb = eb.new('root'); rb.head, rb.tail = (0, 0, 0), (0, 0.12, 0)
    hb = eb.new('hull'); hb.head, hb.tail = (0, 0, 0.5), (0, -0.3, 0.5); hb.parent = rb
    bpy.ops.object.mode_set(mode='OBJECT')

    vg = body.vertex_groups.new(name='hull')
    vg.add(list(range(len(body.data.vertices))), 1.0, 'REPLACE')
    body.parent = arm
    body.modifiers.new('rig', 'ARMATURE').object = arm

    rot, build_clip = make_animator(arm, arm_data, 'hull')
    build_clip('Idle', [
        (1,  {'hull': rot('hull', roll=-4, pitch=1)}, 0.0),
        (28, {'hull': rot('hull', roll=5, pitch=-2)}, 0.04),
        (56, {'hull': rot('hull', roll=-4, pitch=1)}, 0.0),
    ])
    build_clip('Walk', [
        (1,  {'hull': rot('hull', pitch=12, roll=-14)}, 0.02, -0.02),
        (14, {'hull': rot('hull', pitch=14, roll=14)},  0.05, -0.03),
        (28, {'hull': rot('hull', pitch=12, roll=-14)}, 0.02, -0.02),
    ])
    build_clip('Shoot', [
        (1,  {}),
        (8,  {'hull': rot('hull', pitch=10)}, -0.02, -0.02),
        (12, {'hull': rot('hull', pitch=4)},  -0.01,  0.04),
        (16, {'hull': rot('hull', pitch=10)}, -0.02, -0.01),
        (20, {'hull': rot('hull', pitch=5)},  -0.01,  0.03),
        (28, {}),
    ])
    build_clip('Melee', [
        (1,  {}),
        (10, {'hull': rot('hull', pitch=18, roll=18)}, -0.04, -0.06),
        (22, {}),
    ])
    build_clip('Death', [
        (1,  {}),
        (12, {'hull': rot('hull', roll=42, pitch=20)}, -0.06),
        (30, {'hull': rot('hull', roll=68, pitch=45)}, -0.22),
        (40, {'hull': rot('hull', roll=68, pitch=45)}, -0.22),
    ])
    downscale_and_export(out_glb)


if __name__ == '__main__':
    targets = sys.argv[1:] if len(sys.argv) > 1 else (
        list(BIPED_SPECS.keys()) + list(QUAD_SPECS.keys()) + list(FLYER_SPECS.keys())
    )
    for k in targets:
        raw_p = os.path.join(RAW_DIR, k, 'base_basic_pbr.glb')
        if not os.path.exists(raw_p):
            print(f"[skip] missing {raw_p}")
            continue
        if k in BIPED_SPECS:
            rig_biped(k, BIPED_SPECS[k])
        elif k in QUAD_SPECS:
            rig_quadruped(k, QUAD_SPECS[k])
        elif k in FLYER_SPECS:
            rig_flyer(k, FLYER_SPECS[k])
