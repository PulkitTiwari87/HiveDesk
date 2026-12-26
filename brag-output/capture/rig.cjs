'use strict';
// Runs the real src/renderer UI in headless Chrome with a stubbed window.hd bridge and a hand-cranked clock.
// No Electron, no agent process, no real hive.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const root = path.resolve(__dirname, '../..');
const NPX = process.env.LOCALAPPDATA + '/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core';
const { chromium } = require(NPX);
const EXE = process.env.LOCALAPPDATA + '/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe';
const fx = require('./fixtures.cjs');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const serve = () => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const p = path.join(root, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(root) || !fs.existsSync(p)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
  }).listen(0, '127.0.0.1', () => ok(s));
});

function boot({ d, opt }) {
  // deterministic clock + randomness
  let seed = opt.seed || 7, vt = 0, q = [];
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  performance.now = () => vt;
  Object.defineProperty(window, 'devicePixelRatio', { get: () => opt.dsf || 3 });
  const RO = window.ResizeObserver; window.ResizeObserver = class extends RO { constructor(f) { super((...a) => { if (!window.__filming) f(...a); }); } };
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__step = (ms, times = 1) => {
    for (let i = 0; i < times; i++) { vt += ms; const r = q; q = []; r.forEach((f) => f(vt)); }
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.__t = (a.__t || 0) + ms); }
  };
  const RealDate = Date; const off = d.now - RealDate.now();
  RealDate.now = () => d.now + vt; void off;
  window.confirm = () => true;
  const S = window.__S = { agents: [d.orion, ...d.team, ...(opt.shadow ? [d.shadow] : [])], floors: opt.floors || [], theme: opt.theme || 'classic', ev: {} };
  const on = (k) => (f) => { S.ev[k] = f; return () => {}; };
  const ok = async () => ({ ok: true });
  const base = {
    state: async () => ({ settings: { lobbyTheme: S.theme }, providers: { claude: { label: 'Claude Code', installed: true } }, agents: S.agents, floors: S.floors, memoryMax: 3000, hiveRoot: 'C:\\Workspace\\Hivedesk\\hive', ...d.P }),
    agents: async () => S.agents, floors: async () => S.floors, lobbyTheme: async () => S.theme,
    limits: async () => null, health: async () => ({ stale: [], archived: [] }), progress: async () => [], compare: async () => [],
    localStatus: async () => ({ cfg: { enabled: true, name: 'local-model' }, installed: true, running: true, hasModel: true }),
    log: async () => d.log.slice(), human: async () => d.human, tasks: async () => d.tasks, memory: async () => d.memory, lessons: async () => d.lessons,
    mirrorList: async () => d.mirror, mirrorRead: async () => ({ ok: true, messages: d.mirrorMsgs, mtime: d.now }), arch: async () => (opt.harness ? d.harness : d.booking),
    write: (id) => { const a = S.agents.find((x) => x.id === id); setTimeout(() => S.ev.onStatus(id, { status: 'working', ask: '', lastTool: 'Bash' }), 0); void a; },
    launchTeam: async () => { S.floors = [{ id: 'f1', n: 1, title: 'Barbershop booking', theme: 'loft', cwd: 'C:\\Workspace\\booking-app' }]; S.agents = [d.orion, ...d.team.map((a) => ({ ...a, status: 'stopped' }))]; return { ok: true, hired: d.team.map((a) => a.name), floor: S.floors[0] }; },
  };
  window.hd = new Proxy(base, { get: (t, k) => t[k] || (String(k).startsWith('on') ? on(k) : ok) });
  if (opt.solo) S.agents = [d.orion];
  if (opt.stopped) d.team.forEach((a) => { a.status = 'stopped'; });
  if (opt.quiet) d.human = [];
}

async function open(opt = {}) {
  const s = await serve();
  const b = await chromium.launch({ executablePath: EXE });
  const p = await b.newPage({ viewport: { width: opt.w || 1280, height: opt.h || 720 }, deviceScaleFactor: opt.dsf || 3 });
  p.on('pageerror', (e) => console.error('PAGE', e.message));
  await p.addInitScript(boot, { d: fx.data, opt });
  await p.goto(`http://127.0.0.1:${s.address().port}/src/renderer/index.html`);
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    const c = document.createElement('div'); c.id = '__cur';
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;display:none;width:22px;height:26px';
    c.innerHTML = '<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2v19l5-4.6 3.3 7.4 3.4-1.5-3.3-7.2H17z" fill="#1d1d1f" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    window.__cursor = (x, y, s = 1) => { c.style.display = 'block'; c.style.transform = `translate(${x - 2}px,${y - 2}px) scale(${s})`; };
  });
  const cdp = await p.context().newCDPSession(p);
  const dsf = opt.dsf || 3;
  const shot = async (r, outW = 1920) => { // r = {x,y,w}: 16:9 camera in CSS pixels
    const h = r.h || r.w * 9 / 16;
    const o = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, clip: { x: r.x, y: r.y, width: r.w, height: h, scale: outW / r.w / dsf }, optimizeForSpeed: true });
    return Buffer.from(o.data, 'base64');
  };
  const still = async (file) => p.screenshot({ path: file });
  const encoder = (file) => {
    const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-g', '15', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    return { write: (buf) => new Promise((k) => (f.stdin.write(buf) ? k() : f.stdin.once('drain', k))), end: () => new Promise((k) => { f.on('close', k); f.stdin.end(); }) };
  };
  const close = async () => { await b.close(); s.close(); fs.rmSync(fx.proj, { recursive: true, force: true }); fs.rmSync(fx.self, { recursive: true, force: true }); };
  return { p, shot, still, encoder, close };
}
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t });
module.exports = { open, ease, mix, data: fx.data };
