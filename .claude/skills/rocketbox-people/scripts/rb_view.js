const { chromium } = require('playwright');
(async () => {
  const [png, anims, clips, ...files] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +(process.env.W||900), height: +(process.env.H||500) } });
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('LOG', m.text().slice(0, 200)); });
  await p.goto(`http://localhost:${process.env.PORT || 3020}/view.html?n=${files.length}`); await p.waitForFunction(() => window.ready);
  console.log(JSON.stringify(await p.evaluate(([f, a, c]) => show(f, a, c), [files, anims, clips.split(',')])));
  await p.screenshot({ path: png }); await b.close();
})();
