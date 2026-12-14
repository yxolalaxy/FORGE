import sys, json, importlib, os
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(__file__))
import engine
from engine import Art, REG

ROOT = sys.argv[1] if len(sys.argv) > 1 else 'out/forge_assets'
mods = sys.argv[2].split(',') if len(sys.argv) > 2 else ['terrain']
only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
for m in mods: importlib.import_module(m)

man_path = f'{ROOT}/manifest.json'
man = {e['key']: e for e in json.load(open(man_path))['assets']} if os.path.exists(man_path) else {}
done = []
for fn, kw in REG:
    if only and kw['cat'] not in only and kw['aid'] not in only: continue
    a = Art(**kw); fn(a); e = a.save(ROOT); e = {'key': f"{a.cat}/{a.id}", **e}; man[e['key']] = e; done.append(e['key'])
os.makedirs(ROOT, exist_ok=True)
json.dump({"version": 1, "tile_px_1x": [64, 32], "png_scale": 2,
           "notes": "PNG exportés @2x. size_1x/anchor_1x en pixels du jeu (@1x). anchor_1x = position du coin sud de l'emprise dans l'image.",
           "assets": sorted(man.values(), key=lambda e: (e['category'], e['id']))},
          open(man_path, 'w'), ensure_ascii=False, indent=1)

# planches-contact par catégorie
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
cats = sorted({man[i]['category'] for i in done})
os.makedirs(f'{ROOT}/sheets', exist_ok=True)
for c in cats:
    ids = [e for e in sorted(man.values(), key=lambda e: e['id']) if e['category'] == c]
    ims = [(e['id'], Image.open(f"{ROOT}/{e['file']}").convert('RGBA')) for e in ids]
    cell = max(max(i.width, i.height) for _, i in ims) + 10
    cell = max(cell, 150)
    cols = max(1, min(len(ims), 1800 // cell))
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * cell, rows * (cell + 20)), (126, 172, 92, 255))
    d = ImageDraw.Draw(sheet)
    for k, (n, im) in enumerate(ims):
        x, y = (k % cols) * cell, (k // cols) * (cell + 20)
        d.rectangle([x, y, x + cell - 1, y + cell + 19], outline=(100, 140, 70))
        sheet.alpha_composite(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
        d.text((x + 4, y + cell + 2), n, fill=(20, 20, 20), font=font)
    sheet.save(f'{ROOT}/sheets/{c}.png')
print(len(done), 'assets:', cats)
