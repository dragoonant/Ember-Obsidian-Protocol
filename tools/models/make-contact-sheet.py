"""Builds a clean 3x3 labeled contact sheet from tools/out/concepts-v2/*.png."""
import os
import sys
from PIL import Image, ImageDraw, ImageFont

ITEMS = [
    ('rdl-command', '1. RDL Dune Command (RT-07T)'),
    ('rdl-vanguard', '2. RDL Mire Vanguard (RT-06)'),
    ('rdl-railstriker', '3. RDL Mire Rail-Striker (RT-06)'),
    ('un-assault', '4. UN Gray Wolf Gunner (TM31C)'),
    ('un-overwatch', '5. UN Caracal Marksman (TM31R)'),
    ('un-scout', '6. UN Gray Wolf Breacher (TM31C)'),
    ('drone-hyena', '7. RDL Hyena MG Quad-Drone (DTG-30M)'),
    ('drone-raven', '8. UN Raven Flying Scout (ADK60R)'),
    ('drone-tarantula', '9. UN Tarantula Quad-Walker'),
]

src_dir = os.path.abspath('tools/out/concepts-v2')
out_paths = sys.argv[1:] or [os.path.join(src_dir, 'contact-sheet.png')]

cell = 512
label_h = 40
pad = 12
cols, rows = 3, 3
w = cols * cell + (cols + 1) * pad
h = rows * (cell + label_h) + (rows + 1) * pad

sheet = Image.new('RGB', (w, h), (20, 22, 28))
draw = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 20)
except Exception:
    font = ImageFont.load_default()

for idx, (slug, label) in enumerate(ITEMS):
    r, c = divmod(idx, cols)
    x = pad + c * (cell + pad)
    y = pad + r * (cell + label_h + pad)
    p = os.path.join(src_dir, f'{slug}.png')
    if os.path.exists(p):
        im = Image.open(p).convert('RGB').resize((cell, cell), Image.LANCZOS)
        sheet.paste(im, (x, y))
    draw.rectangle([x, y + cell, x + cell, y + cell + label_h], fill=(32, 34, 42))
    color = (245, 158, 11) if slug.startswith('rdl') or slug == 'drone-hyena' else (56, 189, 248)
    draw.text((x + 12, y + cell + 9), label, fill=color, font=font)

for out in out_paths:
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    sheet.save(out, quality=92)
    print(f'Wrote {out} ({os.path.getsize(out) // 1024} KB)')
