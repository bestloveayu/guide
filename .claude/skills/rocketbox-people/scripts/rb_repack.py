# 把 GLTFExporter 輸出的 PNG 貼圖換回原本的 WebP，並重新打包 GLB
import sys, json, struct, os, io
from PIL import Image
src, texdir, dst = sys.argv[1:4]
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
binoff = 20 + jl; bl = struct.unpack('<I', b[binoff:binoff + 4])[0]; BIN = b[binoff + 8: binoff + 8 + bl]
# 依材質決定每張貼圖對應的檔案
want = {}
for m in j.get('materials', []):
    n = m['name']; pbr = m.get('pbrMetallicRoughness', {})
    def setimg(tex, fname):
        if tex is None: return
        img = j['textures'][tex['index']]['source']; want[img] = fname
    base = {'head': 'head_color', 'body': 'body_color', 'hair': 'opacity_color', 'glasses': 'glasses_opacity_color'}.get(n, n + '_color')
    setimg(pbr.get('baseColorTexture'), base + '.webp')
    if n in ('head', 'body'): setimg(m.get('normalTexture'), n + '_normal.webp')
new = bytearray(); views = []
for i, bv in enumerate(j['bufferViews']):
    data = BIN[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
    views.append(data)
for ii, img in enumerate(j.get('images', [])):
    f = want.get(ii)
    if f and os.path.exists(os.path.join(texdir, f)):
        im = Image.open(os.path.join(texdir, f)); im = im.transpose(Image.FLIP_TOP_BOTTOM)  # glTF 的 UV 原點在左上
        bio = io.BytesIO(); im.save(bio, 'WEBP', quality=82 if 'normal' not in f else 88, method=6)
        views[img['bufferView']] = bio.getvalue(); img['mimeType'] = 'image/webp'
    else: print('  keep png for image', ii, f)
for i, bv in enumerate(j['bufferViews']):
    while len(new) % 4: new.append(0)
    bv['byteOffset'] = len(new); bv['byteLength'] = len(views[i]); new += views[i]
while len(new) % 4: new.append(0)
j['buffers'][0]['byteLength'] = len(new)
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(new)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(new)) + b'BIN\x00' + bytes(new)
open(dst, 'wb').write(out)
print(os.path.basename(dst), len(out) // 1024, 'KB')
