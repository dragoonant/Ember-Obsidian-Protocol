import json
import struct
import sys

path = sys.argv[1]
with open(path, 'rb') as f:
    b = f.read()
jlen = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20 + jlen])
print('File:', path, f'({len(b) / 1024 / 1024:.2f} MB)')
print('Meshes:', len(j.get('meshes', [])), 'Skins:', len(j.get('skins', [])), 'Nodes:', len(j.get('nodes', [])))
imgs = []
for i, im in enumerate(j.get('images', [])):
    if 'bufferView' in im:
        imgs.append((i, im.get('name', ''), im.get('mimeType'), j['bufferViews'][im['bufferView']]['byteLength'] // 1024))
print('Images (idx, name, mime, KB):', imgs)
print('Animations:')
for a in j.get('animations', []):
    max_t = 0.0
    for s in a.get('samplers', []):
        acc = j['accessors'][s['input']]
        if 'max' in acc and acc['max']:
            max_t = max(max_t, acc['max'][0])
    print(f"  - {a.get('name')} (channels={len(a.get('channels', []))}, dur={max_t:.2f}s)")
