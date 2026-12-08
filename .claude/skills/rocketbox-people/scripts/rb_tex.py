# Rocketbox TGA -> 512px WebP（顏色、法線、透明頭髮/眼鏡；略過 specular）
# 用法：python3 rb_tex.py <rocketbox 根目錄> <輸出 tex 資料夾> [角色名稱...]
import sys, os, glob
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
only = set(sys.argv[3:])
for d in sorted(glob.glob(src + '/Assets/Avatars/*/*/')):
    name = os.path.basename(d.rstrip('/'))
    if only and name not in only: continue
    tx = glob.glob(d + 'Textures/*.tga')
    if not tx: continue
    od = os.path.join(out, name); os.makedirs(od, exist_ok=True)
    for f in tx:
        if 'specular' in f: continue
        b = os.path.basename(f)[:-4]          # e.g. f015_body_color
        key = b.split('_', 1)[1]              # body_color / head_normal / opacity_color / glasses_opacity_color
        im = Image.open(f)
        alpha = 'opacity' in key
        size = 512 if not key.startswith('glasses') else 256
        im = im.convert('RGBA' if alpha else 'RGB').resize((size, size), Image.LANCZOS)
        im.save(os.path.join(od, key + '.webp'), 'WEBP', quality=82 if 'normal' not in key else 88, method=6)
    print(name, sorted(os.listdir(od)), sum(os.path.getsize(os.path.join(od, x)) for x in os.listdir(od)) // 1024, 'KB')
