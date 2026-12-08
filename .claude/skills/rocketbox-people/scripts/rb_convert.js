// 用法：node rb_convert.js <輸出資料夾> <Adults/Female_Adult_01> ...
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [out, ...names] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 200)); });
  await p.goto(`http://localhost:${process.env.PORT || 3020}/conv.html`); await p.waitForFunction(() => window.ready);
  for (const n of names) {
    const base = n.split('/').pop();
    const b64 = await p.evaluate(([f, t]) => convert(f, t), [`fbx/${n}/Export/${base}.fbx`, `tex/${base}`]);
    fs.writeFileSync(`${out}/${base}.raw.glb`, Buffer.from(b64, 'base64'));
    console.log(base, (Buffer.from(b64, 'base64').length / 1024).toFixed(0) + 'KB');
  }
  await b.close();
})();
