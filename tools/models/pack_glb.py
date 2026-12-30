"""Shrink a Hunyuan3D GLB by quantizing NORMAL/TEXCOORD (KHR_mesh_quantization)
and recompressing embedded PNG base-color textures to high-quality JPEG (q=88),
cutting GLB size by ~70-80% with zero external JS decoder required in Three.js!

Usage:
  python tools/models/pack_glb.py <file.glb> [...]
"""
import io
import json
import struct
import sys
import numpy as np

try:
    from PIL import Image
    HAS_PIL = True
except Exception:
    HAS_PIL = False

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read_glb(path):
    with open(path, 'rb') as f:
        b = f.read()
    assert b[:4] == b'glTF'
    jlen = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    blen = struct.unpack_from('<I', b, off)[0]
    return j, bytearray(b[off + 8:off + 8 + blen])


def accessor_array(j, binbuf, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(COMP[a['componentType']])
    n = NCOMP[a['type']]
    stride = bv.get('byteStride', dt.itemsize * n)
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(bytes(binbuf[start:start + stride * a['count']]), dtype=np.uint8).reshape(a['count'], stride)
    return raw[:, :dt.itemsize * n].copy().view(dt).reshape(a['count'], n)


def pack(path):
    j, binbuf = read_glb(path)
    chunks = []
    new_views = []
    remap = {}

    def add_view(data, stride=None, target=None):
        while sum(len(c) for c in chunks) % 4:
            chunks.append(b'\0')
        view = {'buffer': 0, 'byteOffset': sum(len(c) for c in chunks), 'byteLength': len(data)}
        if stride:
            view['byteStride'] = stride
        if target:
            view['target'] = target
        chunks.append(data)
        new_views.append(view)
        return len(new_views) - 1

    replaced = {}
    used_quant = False
    for mesh in j.get('meshes', []):
        for prim in mesh.get('primitives', []):
            at = prim.get('attributes', {})
            if 'NORMAL' in at and j['accessors'][at['NORMAL']]['componentType'] == 5126:
                v = accessor_array(j, binbuf, at['NORMAL'])
                q = np.clip(np.round(v * 127), -127, 127).astype(np.int8)
                q = np.concatenate([q, np.zeros((len(q), 1), np.int8)], axis=1)
                replaced[at['NORMAL']] = (q.tobytes(), 5120, True, 4)
                used_quant = True
            for k in [k for k in at if k.startswith('TEXCOORD_')]:
                if j['accessors'][at[k]]['componentType'] != 5126:
                    continue
                v = accessor_array(j, binbuf, at[k])
                if v.min() < 0 or v.max() > 1:
                    continue
                replaced[at[k]] = (np.round(v * 65535).astype(np.uint16).tobytes(), 5123, True, 4)
                used_quant = True

    # Recompress opaque embedded PNG textures to crisp JPEG (huge size savings, native Three.js)
    recompressed_images = {}
    if HAS_PIL:
        for idx, img in enumerate(j.get('images', [])):
            if 'bufferView' in img and img.get('mimeType') == 'image/png':
                bv = j['bufferViews'][img['bufferView']]
                s = bv.get('byteOffset', 0)
                raw = bytes(binbuf[s:s + bv['byteLength']])
                try:
                    im = Image.open(io.BytesIO(raw))
                    # Convert opaque textures to RGB JPEG; resize > 1024 down to 1024
                    if im.mode in ('RGB', 'L') or (im.mode == 'RGBA' and im.getextrema()[3][0] == 255):
                        im = im.convert('RGB')
                        if max(im.size) > 1024:
                            im.thumbnail((1024, 1024), Image.LANCZOS)
                        out_io = io.BytesIO()
                        im.save(out_io, format='JPEG', quality=88, optimize=True)
                        jpg_bytes = out_io.getvalue()
                        if len(jpg_bytes) < len(raw):
                            recompressed_images[idx] = (jpg_bytes, 'image/jpeg')
                except Exception:
                    pass

    img_views = {img['bufferView'] for idx, img in enumerate(j.get('images', [])) if idx in recompressed_images}
    used = set()
    for i, a in enumerate(j.get('accessors', [])):
        if i not in replaced and 'bufferView' in a:
            used.add(a['bufferView'])
    for idx, img in enumerate(j.get('images', [])):
        if 'bufferView' in img and idx not in recompressed_images:
            used.add(img['bufferView'])

    for vi in sorted(used - img_views):
        bv = j['bufferViews'][vi]
        s = bv.get('byteOffset', 0)
        remap[vi] = add_view(bytes(binbuf[s:s + bv['byteLength']]), bv.get('byteStride'), bv.get('target'))

    for i, a in enumerate(j.get('accessors', [])):
        if i in replaced:
            data, comp, norm, stride = replaced[i]
            a['bufferView'] = add_view(data, stride, 34962)
            a['byteOffset'] = 0
            a['componentType'] = comp
            a['normalized'] = norm
            a.pop('min', None)
            a.pop('max', None)
        elif 'bufferView' in a:
            a['bufferView'] = remap[a['bufferView']]

    for idx, img in enumerate(j.get('images', [])):
        if idx in recompressed_images:
            data, mime = recompressed_images[idx]
            img['bufferView'] = add_view(data)
            img['mimeType'] = mime
        elif 'bufferView' in img:
            img['bufferView'] = remap[img['bufferView']]

    j['bufferViews'] = new_views
    out = b''.join(chunks)
    out += b'\0' * (-len(out) % 4)
    j['buffers'] = [{'byteLength': len(out)}]
    if used_quant:
        for key in ('extensionsUsed', 'extensionsRequired'):
            j.setdefault(key, [])
            if 'KHR_mesh_quantization' not in j[key]:
                j[key].append('KHR_mesh_quantization')

    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    glb = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(out))
    glb += struct.pack('<I4s', len(js), b'JSON') + js
    glb += struct.pack('<I4s', len(out), b'BIN\0') + out
    with open(path, 'wb') as f:
        f.write(glb)


if __name__ == '__main__':
    for p in sys.argv[1:]:
        pack(p)
