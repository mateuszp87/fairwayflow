# Compares two folders of screenshots from screens.cjs and lists every screen that changed.
# Usage: python3 scripts/screens-diff.py <before> <after> [diff-folder]
# A screen counts as changed when more than 0.2% of its pixels differ by more than a little.
import sys, os
from PIL import Image, ImageChops

before, after = sys.argv[1], sys.argv[2]
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(after, '_diff')
os.makedirs(out, exist_ok=True)
changed = 0
for name in sorted(f for f in os.listdir(before) if f.endswith('.png')):
    b = os.path.join(before, name); a = os.path.join(after, name)
    if not os.path.exists(a):
        print(f'MISSING  {name}'); changed += 1; continue
    x, y = Image.open(b).convert('RGB'), Image.open(a).convert('RGB')
    if x.size != y.size:
        print(f'SIZE     {name}  {x.size} -> {y.size}'); changed += 1; continue
    d = ImageChops.difference(x, y).convert('L').point(lambda v: 255 if v > 24 else 0)
    n = d.histogram()[255]; share = n / (x.size[0] * x.size[1])
    if share > 0.002:
        changed += 1; print(f'CHANGED  {name}  {share * 100:.2f}% of pixels')
        red = Image.new('RGB', x.size, (230, 40, 40)); Image.composite(red, y, d).save(os.path.join(out, name))
    else:
        print(f'same     {name}')
print(f'\n{changed} changed screen(s)')
sys.exit(1 if changed else 0)
