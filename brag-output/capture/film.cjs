'use strict';
// node film.cjs <clip> [test]  -> composition/assets/<clip>.mp4 (test: four sample frames only)
const path = require('path'), fs = require('fs');
const { open, ease, mix } = require('./rig.cjs');
const out = path.join(__dirname, '../composition/assets');
const [, , name, test] = process.argv;
const CSS = {
  floor: '.topbar,.sidebar,.right,.tabs,.floorhead{display:none!important}.layout{display:block!important;height:100vh!important}.main{padding:0!important;height:100vh!important}#tab-floor.active{height:100vh!important;padding:0!important}#floor{height:100vh!important;border:0!important;border-radius:0!important}.office-asks{zoom:1.55}canvas,#floor,#tab-floor,.main,.stage{border-radius:0!important}',
  wide: '.topbar,.sidebar,.right{display:none!important}.layout{display:block!important;height:100vh!important}.main{height:100vh!important}',
};
const floor1 = [{ id: 'f1', n: 1, title: 'Barbershop booking', theme: 'loft', cwd: 'x' }];
const css = (p, m) => p.evaluate((t) => { let s = document.getElementById('__film'); if (!s) { s = document.createElement('style'); s.id = '__film'; document.head.appendChild(s); } s.textContent = t; }, CSS[m]);
const set = (p, id, o) => p.evaluate(([i, x]) => { const a = window.__S.agents.find((q) => q.id === i); Object.assign(a, x); window.__S.ev.onStatus(i, x); }, [id, o]);
const mail = (p, f, t, act) => p.evaluate(([a, b, c]) => window.Office.envelope(a, b, c), [f, t, act || 'inform']);
const at = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
const cur = (p, x, y, s) => p.evaluate(([a, b, c]) => window.__cursor(a, b, c), [x, y, s || 1]);
const FULL = { x: 0, y: 0, w: 1280 };

const CLIPS = {
  reveal: { dur: 4.0, opt: { shadow: true, quiet: true }, mode: 'floor', speed: 1.6,
    async init(p) { for (const id of ['designer', 'qa']) await set(p, id, { status: 'idle' }); await p.evaluate(() => { for (let i = 0; i < 150; i++) window.__step(50); }); },
    cam: (t) => mix({ x: 0, y: 20, w: 440 }, FULL, ease(t / 2.6)),
    ev: [[0.5, (p) => mail(p, 'orion', 'frontend')], [1.4, (p) => mail(p, 'product', 'architect')], [2.0, (p) => mail(p, 'backend', 'security')], [2.6, (p) => mail(p, 'orion', 'deploy')], [3.1, (p) => mail(p, 'reviewer', 'orion', 'done')]] },
  hire: { dur: 2.75, opt: { solo: true, quiet: true, w: 960, h: 540 }, mode: 'wide', tab: 'team', speed: 1,
    async init(p, c) { c.box = await at(p, '#teamBrief'); c.btn = await at(p, '#teamLaunch'); },
    cam: (t) => mix({ x: 0, y: 40, w: 880 }, { x: 0, y: 60, w: 780 }, ease(t / 2.4)),
    async tick(p, t, c) {
      const full = 'A booking web app for a barbershop: customers pick a slot, owners manage the calendar.';
      const n = Math.floor(Math.max(0, Math.min(1, (t - 0.15) / 1.35)) * full.length);
      await p.evaluate((s) => { document.querySelector('#teamBrief').value = s; }, full.slice(0, n));
      const k = ease((t - 1.35) / 0.65), hit = t >= 2.18 && t < 2.34;
      await cur(p, c.box.x + 90 + (c.btn.x - c.box.x - 90) * k, c.box.y + 20 + (c.btn.y - c.box.y - 14) * k, hit ? 0.86 : 1);
      await p.evaluate((h) => { const b = document.querySelector('#teamLaunch'); b.style.transform = h ? 'scale(.95)' : ''; b.style.filter = h ? 'brightness(.93)' : ''; }, hit);
    } },
  arrive: { dur: 3.35, opt: { quiet: true, theme: 'loft', stopped: true }, mode: 'floor', speed: 3.4,
    async init(p) { await p.evaluate(() => { for (let i = 0; i < 900; i++) window.__step(50); }); },
    cam: (t) => mix({ x: 250, y: 0, w: 1030 }, FULL, ease(t / 2.4)),
    ev: ['deploy', 'product', 'architect', 'security', 'frontend', 'designer', 'backend', 'qa', 'reviewer', 'docs'].map((id, i) => [i * 0.13, (p) => set(p, id, { status: 'starting' })])
      .concat([[2.3, async (p) => { for (const id of ['deploy', 'architect', 'product', 'security', 'frontend', 'designer']) await set(p, id, { status: 'working' }); }], [2.8, async (p) => { for (const id of ['backend', 'qa', 'reviewer', 'docs']) await set(p, id, { status: 'working' }); }]]) },
  ask: { dur: 5.05, opt: { quiet: true, theme: 'loft' }, mode: 'floor', speed: 3,
    cam: (t) => mix(FULL, { x: 0, y: 40, w: 1208 }, ease((t - 0.3) / 1.8)),
    ev: [[0.5, (p) => set(p, 'frontend', { status: 'waiting', ask: 'Claude needs your permission to use Bash' })], [3.86, (p) => p.evaluate(() => document.querySelector('[data-act="allow"]').click())]],
    async tick(p, t, c) {
      if (t < 2.2) return;
      if (!c.allow) c.allow = await at(p, '[data-act="allow"]');
      const k = ease((t - 2.4) / 1.1), hit = t >= 3.72 && t < 3.9;
      await cur(p, 640 + (c.allow.x - 640) * k, 420 + (c.allow.y + 6 - 420) * k, hit ? 0.86 : 1);
      await p.evaluate((h) => { const b = document.querySelector('[data-act="allow"]'); if (b) b.style.transform = h ? 'scale(.94)' : ''; }, hit);
    } },
  arch: { dur: 5.6, opt: { quiet: true, floors: floor1, w: 1240, h: 698 }, mode: 'wide', tab: 'arch', speed: 1,
    async init(p, c) { c.node = await at(p, 'g.node[data-id="slots"]'); await p.evaluate(() => { document.querySelector('#tabs').scrollIntoView(); }); },
    cam: () => ({ x: 0, y: 0, w: 1240 }),
    async tick(p, t, c) {
      await p.evaluate((s) => { // blocks and arrows of the app's own diagram appear in order
        const svg = document.querySelector('#archDiagram svg'); const ns = [...svg.querySelectorAll('g.node')], es = [...svg.children].filter((e) => e.tagName === 'path' || e.tagName === 'text');
        ns.forEach((n, i) => { n.style.opacity = Math.max(0, Math.min(1, (s - 0.1 - i * 0.2) / 0.2)); });
        es.forEach((n, i) => { n.style.opacity = Math.max(0, Math.min(1, (s - 0.5 - i * 0.1) / 0.25)); });
      }, t);
      if (t > 2.2) { const k = ease((t - 2.3) / 0.8); await cur(p, 760 + (c.node.x + 30 - 760) * k, 560 + (c.node.y + 8 - 560) * k, t >= 3.2 && t < 3.36 ? 0.86 : 1); }
    },
    ev: [[3.27, (p) => p.evaluate(() => document.querySelector('g.node[data-id="slots"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))]] },
  night: { dur: 4.2, opt: { shadow: true, quiet: true, theme: 'night' }, mode: 'floor', speed: 1.5,
    async init(p) { for (const id of ['designer', 'docs']) await set(p, id, { status: 'idle' }); await p.evaluate(() => { for (let i = 0; i < 150; i++) window.__step(50); }); },
    cam: (t) => mix({ x: 60, y: 34, w: 1160 }, FULL, ease(t / 4)),
    ev: [[0.2, 'orion', 'product'], [0.6, 'architect', 'backend'], [1.0, 'frontend', 'designer'], [1.5, 'qa', 'orion'], [1.9, 'orion', 'security'], [2.4, 'deploy', 'orion'], [2.9, 'backend', 'frontend']].map(([t, a, b]) => [t, (p) => mail(p, a, b)]) },
};
(async () => {
  const c = CLIPS[name], ctx = {};
  const r = await open({ dsf: 3, ...c.opt }), p = r.p;
  await css(p, c.mode);
  if (c.tab) { await p.evaluate((t) => document.querySelector(`#tabs button[data-tab="${t}"]`).click(), c.tab); }
  await p.waitForTimeout(300);
  if (c.init) await c.init(p, ctx);
  await p.evaluate(() => { window.__filming = true; });
  const N = Math.round(c.dur * 30), ev = [...(c.ev || [])].sort((a, b) => a[0] - b[0]);
  const enc = test ? null : r.encoder(path.join(out, `${name}.mp4`));
  const pick = new Set([0.12, 0.45, 0.75, 0.97].map((x) => Math.floor(x * N)));
  for (let i = 0; i < N; i++) {
    const t = i / 30;
    while (ev.length && ev[0][0] <= t) await ev.shift()[1](p);
    if (c.tick) await c.tick(p, t, ctx);
    await p.evaluate((s) => { const n = Math.ceil(s); for (let k = 0; k < n; k++) window.__step((1000 / 30) * s / n); }, c.speed);
    if (test && !pick.has(i)) continue;
    const cam = c.cam(t);
    // Wide shots: grab at full 3x density and let ffmpeg's lanczos shrink them, or small canvas labels break.
    const buf = await r.shot(cam, Math.max(1920, Math.round(cam.w * 3)));
    if (test) fs.writeFileSync(path.join(__dirname, `test-${name}-${[...pick].indexOf(i)}.jpg`), buf); else await enc.write(buf);
  }
  if (enc) await enc.end();
  await r.close();
})().catch((e) => { console.error(name, e); process.exit(1); });
