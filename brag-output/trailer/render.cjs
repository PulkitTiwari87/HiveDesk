'use strict';
// node render.cjs still <t|poster> ... -> stills/;  node render.cjs video <workers> -> video.mp4 (no sound)
const http = require('http'), fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process');
const { chromium } = require(process.env.LOCALAPPDATA + '/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const EXE = process.env.LOCALAPPDATA + '/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe';
const fx = require('../capture/fixtures.cjs'), D = fx.data; fs.rmSync(fx.proj, { recursive: true, force: true }); fs.rmSync(fx.self, { recursive: true, force: true });
const office = fs.readFileSync(path.join(__dirname, '../../src/renderer/office.js'), 'utf8').replace('window.Office =', 'window.__O = { makeChar, lookFor, hash, drawChar: (c2d, c) => { const o = g; g = c2d; try { drawChar(c); } finally { g = o; } } };\n  window.Office =');
const cast = 'window.CAST = ' + JSON.stringify([D.orion, ...D.team, D.shadow].map((a) => ({ ...a, color: a.color || (D.P.presets.find ? (D.P.presets.find((p) => p.id === a.presetId) || {}).color : (D.P.presets[a.presetId] || {}).color) })));
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/office.js') return r.end(office); if (u === '/cast.js') return r.end(cast); const p = path.join(__dirname, decodeURIComponent(u)); if (!p.startsWith(__dirname) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
const FPS = 24, N = 77 * FPS;
async function page() { const b = await chromium.launch({ executablePath: EXE }); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => console.error('PAGE', e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/cine.html`); await p.evaluate(() => document.fonts.ready); return { b, p }; }
const grab = async (p, T) => { const s = await p.evaluate(async (t) => { await window.frame(t); return document.getElementById('c').toDataURL('image/jpeg', 0.96); }, T); return Buffer.from(s.slice(23), 'base64'); };
srv.listen(0, '127.0.0.1', async () => {
  const [mode, ...a] = process.argv.slice(2);
  if (mode === 'still') { fs.mkdirSync(path.join(__dirname, 'stills'), { recursive: true }); const { b, p } = await page(); for (const t of a) fs.writeFileSync(path.join(__dirname, 'stills', `${t}.jpg`), await grab(p, t === 'poster' ? t : +t)); await b.close(); } else {
    const K = +a[0] || 5, per = Math.ceil(N / K);
    await Promise.all([...Array(K)].map(async (_, k) => { const { b, p } = await page(); const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '24', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', path.join(__dirname, `part${k}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] }); for (let i = k * per; i < Math.min(N, (k + 1) * per); i++) { const buf = await grab(p, i / FPS); if (!f.stdin.write(buf)) await new Promise((r) => f.stdin.once('drain', r)); } await new Promise((r) => { f.on('close', r); f.stdin.end(); }); await b.close(); }));
    fs.writeFileSync(path.join(__dirname, 'parts.txt'), [...Array(K)].map((_, k) => `file part${k}.mp4`).join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', 'parts.txt', '-c', 'copy', 'video.mp4'], { cwd: __dirname, stdio: 'inherit' });
    for (let k = 0; k < K; k++) fs.unlinkSync(path.join(__dirname, `part${k}.mp4`)); fs.unlinkSync(path.join(__dirname, 'parts.txt'));
  }
  srv.close();
});
