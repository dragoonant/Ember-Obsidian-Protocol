"""Renders clean orthographic Front, Back, Right-Side, and Left-Side views with a normalized
0..1 coordinate grid (Blender body frame: facing -Y, left +X, up +Z, soles z=0, height=1.0)
for an unrigged Rodin GLB, AND reports connected mesh components & vertex counts so we can
place exact rigid mechanical joints and zero-bleed claim boxes by eye!

Usage:
  %USERPROFILE%\Hunyuan3D-2.1\.venv\Scripts\python.exe tools\models\inspect_rig_views.py <in.glb> <out_dir>
"""
import os
import sys
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont

in_glb = os.path.abspath(sys.argv[1])
out_dir = os.path.abspath(sys.argv[2])
os.makedirs(out_dir, exist_ok=True)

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

# Decimate first to 24k tris for fast inspection & consistent topology
tri_count = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tri_count > 24000:
    mod = body.modifiers.new(name='Decimate', type='DECIMATE')
    mod.ratio = 24000.0 / float(tri_count)
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)

# Normalize to unit height 1.0, soles on z=0, centered X/Y
verts = np.array([list(v.co) for v in body.data.vertices], dtype=np.float64)
mn = verts.min(axis=0)
mx = verts.max(axis=0)
size = mx - mn
scale = 1.0 / max(size[2], 1e-6)
cx = (mn[0] + mx[0]) * 0.5
cy = (mn[1] + mx[1]) * 0.5
cz = mn[2]
for v in body.data.vertices:
    v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - cz) * scale))
body.data.update()

verts = np.array([list(v.co) for v in body.data.vertices], dtype=np.float64)
print(f"Normalized bounds X:[{verts[:,0].min():.3f}, {verts[:,0].max():.3f}] Y:[{verts[:,1].min():.3f}, {verts[:,1].max():.3f}] Z:[{verts[:,2].min():.3f}, {verts[:,2].max():.3f}]")
print(f"Verts: {len(verts)}, Polys: {len(body.data.polygons)}")

# Check connected components (useful for seeing if gun/shield are separate shells or welded)
adj = [[] for _ in range(len(verts))]
for e in body.data.edges:
    a, b = e.vertices[0], e.vertices[1]
    adj[a].append(b)
    adj[b].append(a)
visited = [False] * len(verts)
comps = []
for i in range(len(verts)):
    if not visited[i]:
        q = [i]
        visited[i] = True
        cnt = 0
        while q:
            u = q.pop()
            cnt += 1
            for w in adj[u]:
                if not visited[w]:
                    visited[w] = True
                    q.append(w)
        comps.append(cnt)
comps.sort(reverse=True)
print(f"Connected mesh components ({len(comps)}): top 10 sizes = {comps[:10]}")

# Render clean orthographic silhouette + grid projections directly in Pillow (instant, zero GPU/Eevee needed!)
def render_ortho(axis_h, axis_v, flip_h, title, out_path):
    W, H = 768, 768
    im = Image.new('RGB', (W, H), (24, 26, 32))
    draw = ImageDraw.Draw(im)
    # Map horizontal [-0.6, 0.6] -> [0, W], vertical [-0.05, 1.05] -> [H, 0]
    def to_px(uh, uv):
        if flip_h:
            uh = -uh
        px = int((uh + 0.6) / 1.2 * W)
        py = int((1.05 - uv) / 1.1 * H)
        return px, py

    # Grid lines every 0.1
    for i in range(-5, 6):
        u = i * 0.1
        x, _ = to_px(u, 0)
        col = (70, 75, 90) if i == 0 else (42, 46, 56)
        draw.line([(x, 0), (x, H)], fill=col, width=2 if i == 0 else 1)
        draw.text((x + 3, H - 18), f"{u:+.1f}", fill=(160, 170, 190))
    for i in range(0, 11):
        v = i * 0.1
        _, y = to_px(0, v)
        col = (70, 75, 90) if i in (0, 5, 10) else (42, 46, 56)
        draw.line([(0, y), (W, y)], fill=col, width=2 if i in (0, 5, 10) else 1)
        draw.text((6, y - 12), f"z={v:.1f}", fill=(160, 170, 190))

    # Depth-sorted triangle raster (simple painter's pass)
    axis_d = ({0, 1, 2} - {axis_h, axis_v}).pop()
    polys = []
    for p in body.data.polygons:
        vs = [verts[i] for i in p.vertices]
        depth = sum(v[axis_d] for v in vs) / len(vs)
        polys.append((depth, vs, p.normal))
    # Sort back-to-front
    polys.sort(key=lambda t: t[0] if not flip_h else -t[0])
    for _, vs, n in polys:
        pts = [to_px(v[axis_h], v[axis_v]) for v in vs]
        shade = int(115 + 95 * max(-1.0, min(1.0, n[axis_d] * (1 if not flip_h else -1) * 0.6 + n[2] * 0.4)))
        draw.polygon(pts, fill=(shade, int(shade * 0.85), int(shade * 0.82)))

    draw.rectangle([0, 0, W, 30], fill=(15, 17, 22))
    draw.text((12, 8), title, fill=(250, 204, 21))
    im.save(out_path)
    print("Wrote", out_path)

render_ortho(0, 2, False, "FRONT (H = +X left-to-right, V = +Z) — faces -Y", os.path.join(out_dir, "front.png"))
render_ortho(1, 2, False, "SIDE (H = +Y front-to-back, V = +Z) — front is left (-Y)", os.path.join(out_dir, "side.png"))
render_ortho(0, 2, True,  "BACK (H = -X, V = +Z)", os.path.join(out_dir, "back.png"))
