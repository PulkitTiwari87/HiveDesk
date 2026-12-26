'use strict';
// node plates.cjs card | hq | looks:<a,b,c>  -> stills and frame sequences of the real app for the trailer
const fs = require('fs'), path = require('path');
const { open } = require('./rig.cjs');
const out = path.join(__dirname, '../trailer/plates');
const CSS = '.topbar,.sidebar,.right,.tabs,.floorhead{display:none!important}.layout{display:block!important;height:100vh!important}.main{padding:0!important;height:100vh!important}#tab-floor.active{height:100vh!important;padding:0!important}#floor{height:100vh!important;border:0!important;border-radius:0!important}canvas{border-radius:0!important}';
const css = (p, t) => p.evaluate((c) => { const s = document.createElement('style'); s.textContent = c; document.head.appendChild(s); }, t);
(async () => {
  const [k, v] = process.argv[2].split(':');
  if (k === 'card') {
    const r = await open({ dsf: 4, quiet: true, theme: 'loft' });
    await css(r.p, CSS);
    await r.p.evaluate(() => { const a = window.__S.agents.find((q) => q.id === 'frontend'); const x = { status: 'waiting', ask: 'Claude needs your permission to use Bash' }; Object.assign(a, x); window.__S.ev.onStatus('frontend', x); for (let i = 0; i < 400; i++) window.__step(50); });
    await r.p.waitForTimeout(400);
    const el = await r.p.$('.ask-card'); await el.screenshot({ path: path.join(out, 'card.png') });
    console.log(JSON.stringify(await r.p.evaluate(() => { const c = document.querySelector('.ask-card').getBoundingClientRect(), b = document.querySelector('[data-act="allow"]').getBoundingClientRect(); return { w: c.width, h: c.height, x: b.x - c.x, y: b.y - c.y, bw: b.width, bh: b.height }; })));
    await r.close();
  } else if (k === 'hq') { // two seconds and a bit of the full floor, 24 fps
    const r = await open({ dsf: 3, quiet: true, shadow: true });
    await css(r.p, CSS); await r.p.waitForTimeout(300);
    await r.p.evaluate(() => { for (let i = 0; i < 200; i++) window.__step(50); window.__filming = true; });
    const box = await r.p.evaluate(() => window.innerWidth);
    for (let i = 0; i < 130; i++) { await r.p.evaluate(() => window.__step(1000 / 24)); fs.writeFileSync(path.join(out, `hq-${String(i).padStart(3, '0')}.jpg`), await r.shot({ x: 0, y: 0, w: box }, 3840)); }
    await r.close();
  } else for (const t of v.split(',')) {
    const r = await open({ dsf: 3, quiet: true, shadow: true, theme: t });
    await css(r.p, CSS); await r.p.waitForTimeout(300);
    await r.p.evaluate(() => { for (let i = 0; i < 200; i++) window.__step(50); });
    fs.writeFileSync(path.join(out, `look-${t}.jpg`), await r.shot({ x: 0, y: 0, w: 1280 }, 3840));
    await r.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
