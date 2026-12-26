'use strict';
// node stills.cjs tasks memory secret live timeline harness look:christmas ...
const path = require('path'), fs = require('fs');
const { open } = require('./rig.cjs');
const out = path.join(__dirname, '../composition/assets');
const HIDE = '.topbar,.sidebar,.right{display:none!important}.layout{display:block!important;height:100vh!important}.main{height:100vh!important}';
const FLOOR = HIDE + '.tabs,.floorhead{display:none!important}.main{padding:0!important}#tab-floor.active{height:100vh!important;padding:0!important}#floor{height:100vh!important;border:0!important;border-radius:0!important}';
(async () => {
  for (const t of process.argv.slice(2)) {
    const [tab, theme] = t.split(':'), real = tab === 'harness' ? 'arch' : tab === 'look' ? 'floor' : tab;
    const r = await open({ dsf: 2, w: theme ? 960 : 1000, h: theme ? 540 : 562, shadow: true, quiet: tab === 'look', theme: theme || 'classic', harness: tab === 'harness', floors: tab === 'harness' ? [{ id: 'f1', n: 1, title: 'Hivedesk', theme: 'loft', cwd: 'x' }] : [] });
    await r.p.evaluate(([c, k]) => { const s = document.createElement('style'); s.textContent = c; document.head.appendChild(s); document.querySelector(`#tabs button[data-tab="${k}"]`).click(); }, [theme ? FLOOR : HIDE, real]);
    await r.p.waitForTimeout(300);
    if (real === 'live') { await r.p.evaluate(() => document.querySelector('.live-item').click()); await r.p.waitForTimeout(200); }
    if (tab === 'memory') await r.p.evaluate(() => { const s = document.querySelector('#memAgent'); s.value = 'backend'; s.onchange(); });
    await r.p.waitForTimeout(150);
    if (tab === 'harness') { // the app's own SVG, alone, for the post
      const svg = await r.p.evaluate(() => document.querySelector('#archDiagram svg').outerHTML);
      fs.writeFileSync(path.join(__dirname, 'harness.svg'), svg);
    } else {
      await r.p.evaluate(() => { for (let i = 0; i < 40; i++) window.__step(33); });
      fs.writeFileSync(path.join(out, `${theme || tab}.jpg`), await r.shot({ x: 0, y: 0, w: theme ? 960 : 1000 }, 1600));
    }
    await r.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
