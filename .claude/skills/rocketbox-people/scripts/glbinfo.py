# 列出 GLB（或 base64 的 .glb.txt）的動畫、材質、三角形數與節點名稱
# 用法：python3 glbinfo.py a.glb b.glb.txt ...
import sys, base64, json, struct
for p in sys.argv[1:]:
    raw = open(p, 'rb').read()
    b = raw if raw[:4] == b'glTF' else base64.b64decode(raw)
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    print(p.split('/')[-1], f'{len(b) / 1024:.0f} KB')
    print('  anims', [(a.get('name'), len(a['channels'])) for a in j.get('animations', [])])
    print('  mats', [m.get('name') for m in j.get('materials', [])], 'imgs', [i.get('mimeType') for i in j.get('images', [])])
    tris = sum(j['accessors'][pr['indices']]['count'] // 3 for m in j.get('meshes', []) for pr in m['primitives'] if 'indices' in pr)
    print('  tris', tris, 'nodes', len(j.get('nodes', [])), [x.get('name') for x in j['nodes']][:6])
