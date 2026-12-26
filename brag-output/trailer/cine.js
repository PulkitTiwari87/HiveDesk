'use strict';
// The trailer: every shot is a pure function of time, drawn with the app's own sprite code (window.__O) and real app plates.
const cv = document.getElementById('c'), g = cv.getContext('2d');
const W = 1920, FY = 104, FH = 872, FONT = 'Bahnschrift, "Segoe UI", sans-serif';
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => { t = cl(t); return t * t * (3 - 2 * t); }, out = (t) => 1 - Math.pow(1 - cl(t), 4), inn = (t) => Math.pow(cl(t), 3);
const rnd = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const O = window.__O, CAST = window.CAST;

// ---------- actors ----------
const SHIRT = { orion: '#f6c445', architect: '#ef8a62', product: '#5fb3e8', frontend: '#6ea8fe', backend: '#7bd88f', designer: '#f28bb5', security: '#b190ff', qa: '#5fd3e8', deploy: '#f29d4b', reviewer: '#e36b6b', docs: '#8fc7a0', shadow: '#4b3f6b' };
const actor = {};
for (const a of CAST) { const c = O.makeChar(a, 1); Object.assign(c, { color: SHIRT[a.id] || a.color || '#6ea8fe', god: !!a.isGod, look: O.lookFor(a), a, anim: 0 }); actor[a.id] = c; }
actor.you = Object.assign(O.makeChar({ id: 'human' }, 0), { human: true, color: '#f5f5f7', skin: '#f6d7b9', hair: '#5a3825', hairStyle: 0, look: ['tie'], anim: 0 });
const pads = {};
// Draw a character at (x, y = feet) in film pixels. light: 0 = pure silhouette, 1 = fully lit. rim = backlight colour.
function sprite(id, x, y, s, o = {}) {
  const c = actor[id], w = Math.ceil(44 * s), h = Math.ceil(46 * s), key = `${w}`;
  const p = pads[key] || (pads[key] = [mk(w, h), mk(w, h)]);
  const q = p[0].getContext('2d');
  q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.globalAlpha = 1; q.clearRect(0, 0, w, h);
  q.setTransform(s, 0, 0, s, 22 * s, 38 * s);
  Object.assign(c, { x: 0, y: 0, sit: false, typing: false, moving: false, cheer: 0, dir: 1, anim: 1 }, o.c || {});
  O.drawChar(q, c);
  q.setTransform(1, 0, 0, 1, 0, 0);
  const light = o.light === undefined ? 1 : o.light;
  if (light < 1) { q.globalCompositeOperation = 'source-atop'; q.fillStyle = `rgba(${o.dark || '6,8,18'},${1 - light})`; q.fillRect(0, 0, w, h); }
  if (o.tint) { q.globalCompositeOperation = 'source-atop'; const gr = q.createLinearGradient(o.tintX ? 0 : 0, o.tintX ? 0 : h, o.tintX ? w : 0, o.tintX ? 0 : 0); gr.addColorStop(0, o.tint); gr.addColorStop(1, 'rgba(0,0,0,0)'); q.fillStyle = gr; q.fillRect(0, 0, w, h); }
  if (o.rim) { // one-art-pixel rim: the shape minus itself shifted
    const r = p[1].getContext('2d'); r.setTransform(1, 0, 0, 1, 0, 0); r.globalCompositeOperation = 'source-over'; r.clearRect(0, 0, w, h); r.drawImage(p[0], 0, 0);
    r.globalCompositeOperation = 'destination-out'; r.drawImage(p[0], (o.rimX || 0) * s, s); r.globalCompositeOperation = 'source-in'; r.fillStyle = o.rim; r.fillRect(0, 0, w, h);
    q.globalCompositeOperation = 'source-over'; q.globalAlpha = o.rimA === undefined ? 0.9 : o.rimA; q.drawImage(p[1], 0, 0); q.globalAlpha = 1;
  }
  g.save(); g.imageSmoothingEnabled = false;
  if (o.shadow) { g.save(); g.globalAlpha = o.shadow; g.translate(x, y); g.scale(1, -0.9); g.transform(1, 0, o.skew || 0, 1, 0, 0); g.filter = 'brightness(0) blur(6px)'; g.drawImage(p[0], -22 * s, -38 * s); g.filter = 'none'; g.restore(); }
  g.drawImage(p[0], x - 22 * s, y - 38 * s); g.restore();
}
const rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
function desk(x, y, s, led = '#8a92a3', glow = 0) { // same shapes as the app's desk; (x, y) = desk-slot centre top
  g.save(); g.translate(x, y); g.scale(s, s);
  const f = (c, a, b, w, h) => rect(c, a, b, w, h), OUT = '#3a2f26';
  f(OUT, -22, 21, 44, 19); f('#d9a46a', -21, 22, 42, 10); f('#e8bb85', -21, 22, 42, 1); f('#b07a45', -21, 32, 42, 7); f('#8f5f32', -18, 34, 14, 1); f('#8f5f32', 4, 34, 14, 1);
  f(OUT, -8, 17, 16, 9); f('#3b4150', -7, 18, 14, 6); f('#5a6275', -7, 18, 14, 1); f(OUT, -2, 25, 4, 2); f('#8a92a3', -1, 25, 2, 1); f(led, 4, 22, 2, 1);
  f('#ffffff', -19, 25, 7, 5); f('#c5ccd8', -18, 26, 5, 1); f('#ffffff', 12, 24, 5, 5); f('#6b4a35', 13, 25, 3, 1);
  if (glow) f(`rgba(120,180,255,${glow})`, -9, 27, 18, 3);
  g.restore();
}
function chair(x, y, s) { g.save(); g.translate(x, y); g.scale(s, s); rect('#3a2f26', -8, 13, 16, 15); rect('#59606e', -7, 14, 14, 13); g.restore(); }

// ---------- light, lens and film ----------
const glow = (x, y, r, col, a = 1, op = 'screen') => { g.save(); g.globalCompositeOperation = op; g.globalAlpha = a; const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, col); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); };
const mul = (col, a = 1) => { g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = a; g.fillStyle = col; g.fillRect(-200, -200, W + 400, FH + 400); g.restore(); };
const wash = (col, a) => { g.save(); g.globalAlpha = a; g.fillStyle = col; g.fillRect(-200, -200, W + 400, FH + 400); g.restore(); };
const vig = (a = 0.8, cx = W / 2, cy = FH / 2) => { g.save(); const k = g.createRadialGradient(cx, cy, 260, cx, cy, 1150); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(1, `rgba(0,0,0,${a})`); g.fillStyle = k; g.fillRect(-200, -200, W + 400, FH + 400); g.restore(); };
const flare = (x, y, a, col = '120,170,255') => { g.save(); g.globalCompositeOperation = 'screen'; const k = g.createLinearGradient(x - 1100, 0, x + 1100, 0); k.addColorStop(0, `rgba(${col},0)`); k.addColorStop(0.5, `rgba(${col},${a})`); k.addColorStop(1, `rgba(${col},0)`); g.fillStyle = k; g.fillRect(x - 1100, y - 3, 2200, 6); g.globalAlpha = 0.35; g.fillRect(x - 1100, y - 14, 2200, 28); g.restore(); glow(x, y, 260, `rgba(${col},1)`, a * 0.7); };
const dust = (t, n, col, a, sp = 1, up = 0) => { g.save(); g.globalCompositeOperation = 'screen'; for (let i = 0; i < n; i++) { const r = 2 + rnd(i) * 5, x = ((rnd(i + 50) * W + t * sp * (10 + rnd(i + 9) * 40)) % (W + 40)) - 20; let y = rnd(i + 90) * FH + Math.sin(t * 0.7 + i) * 20 - up * t * (40 + rnd(i + 3) * 160); y = ((y % FH) + FH) % FH; g.globalAlpha = a * (0.3 + 0.7 * rnd(i + 7)) * (0.6 + 0.4 * Math.sin(t * 3 + i)); g.fillStyle = col; g.fillRect(x, y, r, r); } g.restore(); };
const small = mk(480, 218), sg = small.getContext('2d');
const grain = [...Array(6)].map((_, k) => { const c = mk(480, 270), x = c.getContext('2d'), d = x.createImageData(480, 270); for (let i = 0; i < d.data.length; i += 4) { const v = rnd(i * 0.37 + k * 991) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; });
function bloom(a = 0.3) { sg.filter = 'none'; sg.fillStyle = '#000'; sg.fillRect(0, 0, 480, 218); sg.filter = 'blur(7px) contrast(1.35) brightness(0.85)'; sg.drawImage(cv, 0, FY, W, FH, 0, 0, 480, 218); sg.filter = 'none'; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'screen'; g.globalAlpha = a; g.imageSmoothingEnabled = true; g.drawImage(small, 0, FY, W, FH); g.restore(); }

// ---------- type ----------
function text(s, x, y, size, o = {}) {
  g.save(); g.font = `${o.w || 600} ${size}px ${o.f || FONT}`; g.letterSpacing = `${o.ls === undefined ? size * 0.22 : o.ls}px`; g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
  const dx = (o.align || 'center') === 'center' ? (o.ls === undefined ? size * 0.11 : o.ls / 2) : 0;
  g.globalAlpha = o.a === undefined ? 1 : o.a;
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.gb || 40; }
  if (o.steel) { const k = g.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5); k.addColorStop(0, '#ffffff'); k.addColorStop(0.48, '#d5dae6'); k.addColorStop(0.52, '#8c94a8'); k.addColorStop(1, '#eef1f8'); g.fillStyle = k; } else g.fillStyle = o.col || '#fff';
  g.fillText(s, x + dx, y); g.restore();
}
const card = (...lines) => (t, d) => { // trailer title card: slow push, soft light sweep
  rect('#000', -200, -200, W + 400, FH + 400);
  glow(W / 2, FH / 2, 900, 'rgba(38,56,110,1)', 0.35);
  const z = 1 + 0.05 * t / d; g.save(); g.translate(W / 2, FH / 2); g.scale(z, z); g.translate(-W / 2, -FH / 2);
  const a = Math.min(cl(t / 0.12), cl((d - t) / 0.12));
  lines.forEach((l, i) => text(l, W / 2, FH / 2 + (i - (lines.length - 1) / 2) * 130, 96, { steel: 1, a, glow: 'rgba(120,160,255,.55)' }));
  g.restore(); flare(lerp(200, W - 200, t / d), FH / 2, 0.28 * a); dust(t, 26, '#9db7ff', 0.25);
};
const caption = (s, t, t0, d, o = {}) => { const a = Math.min(cl((t - t0) / 0.18), cl((d - t) / 0.1)); if (a <= 0) return; g.save(); const k = g.createLinearGradient(0, FH - 330, 0, FH); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(0.62, `rgba(0,0,0,${0.86 * a})`); k.addColorStop(1, `rgba(0,0,0,${0.94 * a})`); g.fillStyle = k; g.fillRect(-200, FH - 330, W + 400, 530); g.restore(); text(s, W / 2, FH - 105, o.size || 74, { steel: 1, a, glow: 'rgba(0,0,0,.9)', gb: 24 }); };

// ---------- sets ----------
function city(t, x, y, w, h) { // rainy night window
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const k = g.createLinearGradient(0, y, 0, y + h); k.addColorStop(0, '#0a1030'); k.addColorStop(1, '#26346a'); g.fillStyle = k; g.fillRect(x, y, w, h);
  for (let i = 0; i < 9; i++) { const bw = 40 + rnd(i + x) * 56, bx = x + i * w / 8 - 20, bh = h * (0.25 + rnd(i * 3 + x) * 0.5); rect('#0b1024', bx, y + h - bh, bw, bh); for (let r = 0; r < 9; r++) for (let q = 0; q < 3; q++) if (rnd(i * 31 + r * 7 + q + x) > 0.62) rect(rnd(i + r + q) > 0.5 ? '#ffd98a' : '#8fb4ff', bx + 8 + q * 14, y + h - bh + 10 + r * 22, 6, 8); }
  g.globalAlpha = 0.4; for (let i = 0; i < 46; i++) { const rx = x + rnd(i + 5) * w, ry = y + ((rnd(i) * h + t * (700 + rnd(i) * 500)) % h); rect('#a9c3ff', rx, ry, 2, 22); }
  g.globalAlpha = 1; g.restore();
}
const lightning = (t) => (t > 1.9 && t < 2.0 ? 0.7 : t > 2.08 && t < 2.3 ? 0.45 * (2.3 - t) / 0.22 : 0);
function youOffice(t, o = {}) { // your office at night. o.door 0..1
  rect('#161c33', -200, -200, W + 400, FH + 400); rect('#0d1122', -200, 560, W + 400, 700);
  for (let i = -2; i < 14; i++) rect(i % 2 ? '#101529' : '#0d1122', i * 170, 566, 168, 500);
  for (const x of [610, 1010, 1410]) { rect('#070a16', x - 12, 58, 344, 374); city(t + x, x, 70, 320, 350); rect('#070a16', x + 156, 70, 8, 350); rect('#070a16', x, 236, 320, 8); }
  const L = lightning(t); if (L && !o.calm) wash('#b9ccff', L * 0.5);
  if (o.door !== undefined) { // a doorway full of light, left
    const w = 230 * o.door; rect('#05070f', 200, 120, 260, 446); if (w > 1) { rect('#fff1cf', 215, 135, w, 431); glow(215 + w / 2, 380, 700, 'rgba(255,205,120,1)', 0.75 * o.door); g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.4 * o.door; g.fillStyle = '#ffcf7d'; g.beginPath(); g.moveTo(215, 566); g.lineTo(215 + w, 566); g.lineTo(215 + w * 3.6, FH + 60); g.lineTo(60, FH + 60); g.fill(); g.restore(); }
  } else { rect('#0a0d1b', 210, 260, 260, 306); for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) rect(['#3a1c24', '#1a2a4a', '#4a3d18', '#183a26'][(i + r) % 4], 226 + i * 26, 276 + r * 98, 20, 66); }
}
function youAtDesk(t, x, y, s, o = {}) {
  chair(x, y, s); sprite('you', x, y + 29 * s, s, { c: { sit: true, typing: !!o.typing, anim: o.anim === undefined ? 1 + t * 1.2 : o.anim, dir: o.dir || 1 }, light: o.light === undefined ? 0.55 : o.light, tint: 'rgba(110,165,255,.55)', rim: o.rim, rimX: o.rimX });
  desk(x, y, s, '#6ea8fe', 0.5); 
}
const TERMS = [['agent-1', '$ npm test', '41 passed, 6 failed', 'retrying...'], ['agent-2', 'editing api.ts', 'editing api.ts', 'editing api.ts'], ['agent-3', 'waiting for input', 'waiting for input', '_'], ['agent-4', 'overwrote api.ts', 'done!'], ['agent-5', 'who changed api.ts?', 'reverting...'], ['agent-6', 'Allow this? (y/n)', '_'], ['agent-7', '$ npm test', 'error error error'], ['agent-8', 'I refactored', 'everything.'], ['agent-9', 'Allow this? (y/n)', '_'], ['agent-10', 'context full', 'starting over'], ['agent-11', 'hello?', 'hello?']];
function term(i, t, x, y, w, a = 1) {
  const L = TERMS[i % TERMS.length], h = 62 + (L.length - 1) * 38, p = out(t / 0.18); if (t < 0) return;
  g.save(); g.globalAlpha = a * cl(t / 0.08); g.translate(x + w / 2, y + h / 2); g.scale(lerp(0.7, 1, p), lerp(0.7, 1, p)); g.translate(-w / 2, -h / 2);
  g.shadowColor = 'rgba(80,140,255,.7)'; g.shadowBlur = 30; g.fillStyle = 'rgba(14,16,24,.96)'; g.beginPath(); g.roundRect(0, 0, w, h, 12); g.fill(); g.shadowBlur = 0;
  g.fillStyle = '#2a2e3c'; g.beginPath(); g.roundRect(0, 0, w, 36, [12, 12, 0, 0]); g.fill(); g.strokeStyle = '#9aa3b8'; g.lineWidth = 2; g.beginPath(); g.moveTo(w - 92, 18); g.lineTo(w - 80, 18); g.rect(w - 58, 12, 11, 11); g.moveTo(w - 26, 12); g.lineTo(w - 15, 23); g.moveTo(w - 15, 12); g.lineTo(w - 26, 23); g.stroke();
  g.font = '600 20px "Cascadia Mono", Consolas, monospace'; g.textBaseline = 'middle'; g.fillStyle = '#9aa3b8'; g.fillText(L[0], 20, 19);
  g.font = '500 24px "Cascadia Mono", Consolas, monospace'; L.slice(1).forEach((s, k) => { if (t > 0.08 * k) { g.fillStyle = /error|fail|overwrote/.test(s) ? '#ff6b6b' : /y\/n/.test(s) ? '#f6c445' : '#d7e2ff'; g.fillText(s, 20, 62 + k * 38); } });
  g.restore();
}
const img = {}; // plates, loaded on demand: a missing one throws its name and frame() fetches it
const need = (k) => { if (!img[k]) throw new Error('missing plate ' + k); return img[k]; };
const plate = (k, z = 1, cx = 0.5, cy = 0.5, rot = 0) => { const m = need(k), b = Math.max(W / m.width, FH / m.height) * z; g.save(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.translate(W / 2, FH / 2); g.rotate(rot); g.scale(b, b); const e = Math.abs(Math.sin(rot)), hx = (W / 2 + e * FH / 2) / b / m.width, hy = (FH / 2 + e * W / 2) / b / m.height; g.drawImage(m, -m.width * (hx > 0.5 ? 0.5 : cl(cx, hx, 1 - hx)), -m.height * (hy > 0.5 ? 0.5 : cl(cy, hy, 1 - hy))); g.restore(); };
const pad3 = (n) => String(n).padStart(3, '0');
const seq = (n, max) => (t, sp = 1, from = 0) => `${n}-${pad3(Math.min(max, from + 1 + Math.floor(t * 24 * sp)))}`;
const HIRE = seq('hire', 66), ARR = seq('arrive', 80), ARCH = seq('arch', 134), HQ = (t) => `hq-${pad3(Math.min(129, Math.floor(t * 24)))}`;
const ROOMS = [[30, 122, 425, 306], [471, 122, 221, 306], [709, 122, 425, 306], [30, 493, 628, 507], [1151, 122, 222, 306], [1388, 122, 223, 306], [672, 493, 224, 507]];

// ---------- shots ----------
const S = {};
S.lonely = (t, d) => {
  const z = lerp(1.0, 1.14, t / d); g.save(); g.translate(1130, 560); g.scale(z, z); g.translate(-1130, -560);
  youOffice(t); youAtDesk(t, 1170, 300, 9, { typing: t % 1.4 < 1.0, light: 0.85 });
  mul('#5a6aa8', 0.55); glow(1170, 440, 420, 'rgba(80,135,255,1)', 0.36 + 0.08 * Math.sin(t * 21)); g.restore();
  dust(t, 30, '#8fb0ff', 0.2); vig(0.95, 1150, 440);
  text('2:47 A.M.', 150, 740, 60, { align: 'left', a: Math.min(cl((t - 0.8) / 0.4), cl((d - t) / 0.3)), w: 400, glow: 'rgba(120,160,255,.6)' });
};
S.alone = (t, d) => {
  const z = lerp(1, 1.12, t / d); g.save(); g.translate(W / 2, 420); g.scale(z, z); g.translate(-W / 2, -420);
  rect('#0b0f1f', -200, -200, W + 400, FH + 400); city(t, 240, -60, 1440, 520); mul('#4a5890', 0.8);
  youAtDesk(t, W / 2, 80, 22, { typing: true, light: 0.85 }); glow(W / 2, 430, 620, 'rgba(70,120,255,1)', 0.26 + 0.06 * Math.sin(t * 24) * (t > 2 ? 1.6 : 1)); g.restore();
  const T = [0.3, 0.8, 1.2, 1.5, 1.75, 1.95, 2.1, 2.25, 2.4, 2.55, 2.7], P = [[110, 90], [1420, 120], [150, 520], [1400, 500], [430, 40], [1090, 40], [60, 320], [1500, 330], [420, 600], [1080, 610], [760, 690]];
  P.forEach(([x, y], i) => term(i, t - T[i], x + Math.sin(t * 2 + i) * 5, y - (t - T[i]) * 8, 360));
  vig(0.8); if (t > 2.7) wash('#cfe0ff', (t - 2.7) / 0.8 * 0.25);
};
S.swarm = (t, d) => {
  const z = lerp(1.12, 1, t / d); g.save(); g.translate(W / 2, FH / 2); g.scale(z, z); g.translate(-W / 2, -FH / 2);
  rect('#0a0710', -200, -200, W + 400, FH + 400); rect('#120a12', -200, 520, W + 400, 700);
  const ids = ['reviewer', 'backend', 'docs', 'qa', 'architect', 'security', 'deploy', 'product', 'designer'], pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 - 1.2);
  glow(W / 2, 120, 1300, 'rgba(255,30,40,1)', 0.18 + 0.4 * pulse);
  const row = (y, s, arr, off) => arr.forEach((id, i) => { const x = W / 2 + (i - (arr.length - 1) / 2) * 44 * s * 1.12; chair(x, y, s); sprite(id, x, y + 29 * s, s, { c: { sit: true, typing: true, anim: t * 1.6 + i * 0.37 + off + 0.7 }, light: 0.05, dark: '8,4,12', rim: 'rgba(255,60,60,1)', rimA: 0.25 + 0.6 * pulse });
    for (const e of [-2, 2]) glow(x + (e + 0.5) * s, y + 13 * s, 5.4 * s, 'rgba(120,190,255,1)', 0.85); rect('#e8f4ff', x - 2 * s, y + 12 * s, s, 2 * s); rect('#e8f4ff', x + 2 * s, y + 12 * s, s, 2 * s); desk(x, y, s, '#e5484d', 0.6); });
  row(120, 6, ids.slice(0, 6), 0.4); mul('#5b4a6a', 0.75); row(360, 9.5, ids.slice(4, 9), 0); mul('#8a5a6a', 0.35);
  glow(W / 2, 100, 1400, 'rgba(255,30,40,1)', 0.12 + 0.3 * pulse); g.restore();
  for (let i = 0; i < 7; i++) { const a = t - 0.3 - i * 0.33; if (a > 0 && a < 1.2) { g.save(); g.globalAlpha = cl(1.2 - a); const x = 180 + rnd(i + 3) * 1500, y = 90 + rnd(i + 13) * 420 - a * 40; g.fillStyle = '#e5484d'; g.beginPath(); g.roundRect(x, y, 150, 54, 12); g.fill(); text('error', x + 75, y + 28, 28, { ls: 0, f: '"Cascadia Mono", Consolas' }); g.restore(); } }
  vig(0.9); if (t > 2) { const k = (t - 2) / 1; g.save(); g.setTransform(1, 0, 0, 1, (rnd(Math.floor(t * 24)) - 0.5) * 14 * k, 0); g.restore(); }
};
S.black = () => rect('#000', -200, -200, W + 400, FH + 400);
S.lights = (t, d) => { // the real floor; each room's light slams on
  const z = lerp(1.32, 1.02, sm(t / (d - 0.4))), sw = [0, 1, 1.5, 2, 2.5, 3, 3.25], m = need(HQ(t)), b = W / 1920 * z;
  const last = Math.max(...sw.filter((x) => x <= t)), k = Math.max(0, 1 - (t - last) / 0.25);
  g.save(); g.translate(W / 2 + (rnd(Math.floor(t * 24)) - 0.5) * 16 * k, FH / 2 + (rnd(Math.floor(t * 24) + 9) - 0.5) * 16 * k); g.scale(b, b); g.translate(-lerp(700, 960, sm(t / d)), -lerp(420, 545, sm(t / d)));
  g.drawImage(m, 0, 0, 1920, 1080);
  const all = cl((t - 3.5) / 0.12);
  g.save(); g.globalAlpha = (1 - all) * 0.93; g.fillStyle = '#04060f'; g.beginPath(); g.rect(-900, -900, 4000, 4000); ROOMS.forEach((r, i) => { if (t >= sw[i]) { g.moveTo(r[0], r[1]); g.lineTo(r[0], r[1] + r[3]); g.lineTo(r[0] + r[2], r[1] + r[3]); g.lineTo(r[0] + r[2], r[1]); g.closePath(); } }); g.fill('evenodd'); g.restore();
  ROOMS.forEach((r, i) => { const a = t - sw[i]; if (a >= 0) { glow(r[0] + r[2] / 2, r[1] + 40, r[2] * 0.95, 'rgba(255,214,140,1)', 0.25 + 0.75 * Math.exp(-a * 7)); if (a < 0.05) { g.save(); g.globalAlpha = 0.7; rect('#fff6dd', ...r); g.restore(); } } });
  g.restore(); if (all && t < 3.85) wash('#fff3d6', 0.8 * (1 - (t - 3.5) / 0.35)); vig(lerp(0.9, 0.55, all));
  caption('SO THEY GOT AN OFFICE.', t, 3.6, d);
};
const TEAM = [['orion', 0, 0], ['architect', -1, 1], ['product', 1, 1], ['frontend', -2, 2], ['backend', 2, 2], ['designer', -3, 3], ['security', 3, 3], ['qa', -4, 4], ['deploy', 4, 4], ['reviewer', -5, 5], ['docs', 5, 5]];
S.walk = (t, d, o = {}) => { // the hero shot: backlit, toward camera
  const p = t / d, base = o.base || lerp(9.2, 12.2, p); rect('#0a0c18', -200, -200, W + 400, FH + 400);
  glow(W / 2, 330, 1150, 'rgba(255,196,96,1)', 0.95); glow(W / 2, 330, 520, 'rgba(255,240,205,1)', 1);
  g.save(); g.globalCompositeOperation = 'screen'; g.translate(W / 2, 330); for (let i = 0; i < 16; i++) { g.save(); g.rotate(i / 16 * Math.PI * 2 + t * 0.06); g.globalAlpha = 0.08 + 0.05 * Math.sin(i * 3 + t * 2); g.fillStyle = '#ffd999'; g.beginPath(); g.moveTo(0, 0); g.lineTo(1500, -90); g.lineTo(1500, 90); g.fill(); g.restore(); } g.restore();
  const k = g.createLinearGradient(0, 560, 0, FH); k.addColorStop(0, '#6b4a22'); k.addColorStop(1, '#0c0a0e'); g.fillStyle = k; g.fillRect(-200, 570, W + 400, 500); glow(W / 2, 600, 900, 'rgba(255,190,90,1)', 0.5);
  const lit = o.lit === undefined ? lerp(0.12, 0.75, sm((p - 0.25) / 0.5)) : o.lit;
  [...TEAM].reverse().forEach(([id, col, r]) => { const s = base * (1 - r * 0.075), x = W / 2 + col * 15.2 * base * (1 - r * 0.02), y = 705 - r * 21 * base / 9 + (o.dy || 0); sprite(id, x, y, s, { c: { moving: true, anim: t * 0.62 + r * 0.17 + (col > 0 ? 0.11 : 0) + 0.8 }, light: lit, rim: 'rgba(255,220,150,1)', rimA: 1, shadow: 0.5, skew: -col * 0.07 }); });
  dust(t, 60, '#ffdca0', 0.6, 0.6, 0.4); flare(W / 2, 330, 0.35, '255,205,130'); vig(0.75);
  if (!o.quiet) caption('MEET THE TEAM.', t, 1.7, d);
};
const PORT = (id, name, line, col, flip) => (t, d) => {
  const e = out(t / 0.22), x0 = flip ? 1330 : 590; rect('#07080f', -200, -200, W + 400, FH + 400); glow(x0, 380, 950, col, 0.75); glow(x0, 300, 420, 'rgba(255,245,225,1)', 0.35);
  g.save(); g.globalAlpha = 0.09; g.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { g.save(); g.translate(x0, 380); g.rotate(i / 12 * 6.283 + t * 0.12); g.beginPath(); g.moveTo(0, 0); g.lineTo(1700, -70); g.lineTo(1700, 70); g.fill(); g.restore(); } g.restore();
  const s = lerp(25, 27.5, t / d); sprite(id, x0 + (1 - e) * (flip ? 700 : -700), 930, s, { c: { anim: 1 + t, dir: flip ? -1 : 1, cheer: 0 }, light: 0.96, rim: 'rgba(255,240,210,1)', rimA: 0.8, rimX: flip ? -1 : 1 });
  const tx = flip ? 150 : 1010, a = cl(t / 0.12); rect('#f6c445', tx, 352, 130 * e, 8);
  text(name, tx + (1 - e) * (flip ? -120 : 120), 430, name.length > 14 ? 74 : 88, { align: 'left', a, steel: 1, ls: 6 }); text(line, tx + (1 - e) * (flip ? -200 : 200), 522, 46, { align: 'left', a, ls: 2, w: 400, col: '#ffe3a1' });
  dust(t, 24, '#ffffff', 0.3, 3); vig(0.6); if (t < 0.09) wash('#fff', 0.55 * (1 - t / 0.09));
};
S.you = (t, d) => { PORT('you', '...AND YOU', 'the boss.', 'rgba(246,196,69,1)', false)(t, d); };
S.hire = (t, d) => { plate(HIRE(t, 1.28), lerp(1.0, 1.22, sm(t / d)), lerp(0.5, 0.42, t / d), lerp(0.42, 0.55, t / d), lerp(-0.025, 0, t / d)); mul('#ffe9c4', 0.6); vig(0.75, 800, 420); if (t > 1.78) wash('#fff3cf', 0.7 * (t - 1.78) / 0.22); };
S.arrive = (t, d) => { plate(ARR(t, 1.6), lerp(1.35, 1.03, sm(t / d)), lerp(0.62, 0.5, sm(t / d)), 0.47); mul('#ffd9a8', 0.55); glow(1500, 0, 1200, 'rgba(255,190,100,1)', 0.35); vig(0.7); if (t < 0.15) wash('#fff3cf', 0.7 * (1 - t / 0.15)); };
S.arch = (t, d) => { plate(ARCH(t, 1.55, 4), lerp(1.45, 1.08, sm(t / d)), lerp(0.33, 0.47, sm(t / d)), lerp(0.27, 0.42, sm(t / d)), lerp(0.03, 0, sm(t / d))); mul('#fff0d2', 0.6); vig(0.7, 800, 380); flare(lerp(-200, 2100, t / d), 200, 0.2, '255,220,150'); caption('SEE WHAT IS BUILT. AND WHAT IS NOT.', t, 0.5, d, { size: 58 }); };
const FEAT = (k, s, cx, cy, dir) => (t, d) => { const e = out(t / 0.2); plate(k, lerp(1.25, 1.4, t / d), cx + (1 - e) * 0.25 * dir, cy, dir * 0.015); mul('#ffe9c8', 0.6); vig(0.7); caption(s, t, 0.02, d + 0.2, { size: 70 }); if (t < 0.08) wash('#fff', 0.35); };
const LOOKS = ['spring', 'christmas', 'summer', 'halloween', 'pride', 'newyear', 'autumn', 'lunarnewyear', 'winter'];
S.looks = (t, d) => { const i = Math.min(8, Math.floor(t * 3)), u = t * 3 - i; plate(`look-${LOOKS[i]}`, 1.02 + 0.09 * (i + u) / 9 + 0.05 * (1 - out(u * 2)), 0.45, 0.47); mul('#fff2df', 0.4); vig(0.6); caption('24 OFFICE LOOKS.', t, 0.1, d, { size: 70 }); };
S.door = (t, d) => { // the stop-down: someone is at the door
  const z = lerp(1.06, 1.16, t / d), op = sm((t - 0.7) / 0.5); g.save(); g.translate(700, 480); g.scale(z, z); g.translate(-700, -480);
  youOffice(t + 5, { door: op, calm: 1 }); youAtDesk(t, 1330, 300, 9.5, { light: 0.85, dir: t > 1.3 ? -1 : 1, anim: 1.3, rim: op ? 'rgba(255,205,120,1)' : 0, rimX: 1 }); mul('#7482bb', 0.45);
  glow(1330, 440, 380, 'rgba(90,150,255,1)', 0.2); if (op > 0) glow(330, 350, 420, 'rgba(255,205,120,1)', 0.55 * op);
  const w = cl((t - 1.35) / 1.5); if (t > 1.2) { const x = lerp(325, 700, w), y = lerp(600, 775, w), s = lerp(8.5, 11, w); sprite('frontend', x, y, s, { c: { moving: w < 1, anim: 1 + t * 0.55 }, light: 0.18, rim: 'rgba(255,215,140,1)', rimX: 0, rimA: 0.9, shadow: 0.6, skew: -0.4 });
    if (w >= 1) bang(x, y - 31 * s, 34 * (1 + 0.1 * Math.sin(t * 9)) * out((t - 2.85) / 0.15)); }
  g.restore(); vig(0.9, 900, 450); dust(t, 34, '#ffd9a0', 0.35 * op);
};
function bang(x, y, r) { if (r <= 0) return; glow(x, y, r * 4, 'rgba(246,196,69,1)', 0.7); g.fillStyle = '#1d1d1f'; g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.fill(); g.fillStyle = '#f6c445'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); text('!', x, y + 3, r * 1.5, { ls: 0, col: '#1d1d1f', w: 700 }); }
const EYES = (id, s0, s1, warm, sweat) => (t, d) => { // Leone close-up
  const s = lerp(s0, s1, t / d); rect(warm ? '#1c1208' : '#0a1020', -200, -200, W + 400, FH + 400);
  const bl = sweat ? 0 : (t > d * 0.55 && t < d * 0.55 + 0.1);
  sprite(id, W / 2, FH / 2 + 16.2 * s, s, { c: { anim: bl ? (4 - ((h7(id)) % 4) + 0.02) : 1.35 - (h7(id) % 4) + 4, dir: warm ? 1 : -1 }, light: 0.8, dark: warm ? '30,14,0' : '4,10,34', tint: warm ? 'rgba(255,170,70,.35)' : 'rgba(90,140,255,.4)' });
  if (sweat) { const y = FH / 2 - 3.4 * s + sm(t / d) * 5 * s; rect('#bfe3ff', W / 2 + 2.6 * s, y, s * 0.55, s * 0.95); rect('#ffffff', W / 2 + 2.7 * s, y + 0.1 * s, s * 0.2, s * 0.3); }
  glow(warm ? 250 : 1700, 200, 1000, warm ? 'rgba(255,170,70,1)' : 'rgba(80,130,255,1)', 0.35); vig(0.85); dust(t, 16, warm ? '#ffd9a0' : '#a9c6ff', 0.35);
  g.fillStyle = '#000'; g.fillRect(-200, -200, W + 400, 200 + 150); g.fillRect(-200, FH - 150, W + 400, 400); // even tighter scope
};
const h7 = (id) => O.hash(actor[id].id) % 7;
function askCard(x, y, z, press = 0) { const m = need('card'), w = 310 * z, h = 101 * z; g.save(); g.shadowColor = 'rgba(246,196,69,.55)'; g.shadowBlur = 90; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x, y, w, h, 16 * z); g.fill(); g.clip(); g.shadowBlur = 0; g.shadowColor = 'transparent'; g.drawImage(m, x, y, w, h); g.restore(); if (press) { g.save(); g.globalAlpha = 0.25 * press; g.fillStyle = '#000'; g.beginPath(); g.roundRect(x + 14 * z, y + 61 * z, 57.8 * z, 28 * z, 14 * z); g.fill(); g.restore(); } }
function cursor(x, y, k) { g.save(); g.translate(x, y); g.scale(k, k); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 12; g.beginPath(); g.moveTo(0, 0); [[0, 19], [5, 14.4], [8.3, 21.8], [11.7, 20.3], [8.4, 13.1], [15, 13.1]].forEach(([a, b]) => g.lineTo(a, b)); g.closePath(); g.fillStyle = '#1d1d1f'; g.strokeStyle = '#fff'; g.lineWidth = 1.7; g.fill(); g.stroke(); g.restore(); }
S.card = (t, d) => { rect('#07080f', -200, -200, W + 400, FH + 400); glow(W / 2, FH / 2, 1000, 'rgba(246,176,50,1)', 0.3); const z = lerp(4.5, 4.85, t / d) * (0.94 + 0.06 * out(t / 0.2)), x = W / 2 - 155 * z, y = FH / 2 - 50 * z; askCard(x, y, z); const k = sm((t - 0.7) / 1.3); cursor(lerp(1750, x + 52 * z, k), lerp(820, y + 82 * z, k), 3.4); dust(t, 20, '#ffd98a', 0.3); vig(0.75); };
S.press = (t, d) => { const hit = t > 0.75; rect('#07080f', -200, -200, W + 400, FH + 400); const z = lerp(11, 13.5, t / d), bx = 43 * z, by = 75 * z; const x = W / 2 - bx, y = FH / 2 - by; askCard(x, y, z, hit ? 1 : 0); const tr = hit ? 0 : Math.sin(t * 60) * 3; cursor(W / 2 + 95 + tr, FH / 2 + 40 + (hit ? 6 : lerp(70, 0, sm(t / 0.6))), 8.5); vig(0.85); if (hit) wash('#fff3cf', (t - 0.75) / 0.25); };
const conf = (t, n = 130) => { const C = ['#e5484d', '#f08a4b', '#f6c445', '#2fa84f', '#3b82f6', '#a855f7']; for (let i = 0; i < n; i++) { const x = rnd(i) * W + Math.sin(t * 4 + i) * 40, y = ((rnd(i + 40) * 1200 + t * (420 + rnd(i + 80) * 500)) % 1100) - 120; g.save(); g.translate(x, y); g.rotate(t * 5 + i); rect(C[i % 6], -9, -6, 18, 12); g.restore(); } };
S.cheer = (t) => { rect('#1a1206', -200, -200, W + 400, FH + 400); glow(W / 2, 260, 1300, 'rgba(255,200,90,1)', 1); TEAM.forEach(([id, c], i) => sprite(id, W / 2 + c * 168, 800 + (i % 2) * 40, 11 + t, { c: { cheer: 1 + t + i * 0.13, anim: 1.2 + t }, light: 0.95, rim: 'rgba(255,240,200,1)', shadow: 0.4 })); conf(t + 0.6); vig(0.6); };
S.f2 = (t) => { plate(HQ(1 + t), 1.5 + t * 0.9, 0.33, 0.35, 0.02); mul('#ffd9a8', 0.5); vig(0.7); };
S.f3 = (t) => { sprintBg('rgba(60,110,255,1)'); sprite('orion', W / 2, 1000, 30 + 5 * t, { c: { cheer: 1.2 + t, anim: 1.3 }, rim: 'rgba(255,230,160,1)' }); conf(t + 2, 60); vig(0.6); };
const sprintBg = (c) => { rect('#07080f', -200, -200, W + 400, FH + 400); glow(W / 2, 380, 1200, c, 0.9); };
S.f4 = (t) => { plate('look-newyear', 1.9 - t * 0.9, 0.42, 0.25, -0.02); vig(0.6); };
S.f5 = (t) => { plate(ARCH(2.6 + t, 1), 1.9 - t, 0.36, 0.36, 0.03 - t * 0.06); mul('#fff0d2', 0.5); vig(0.7); };
S.f6 = (t) => S.walk(t + 2, 4, { base: 17 + t * 4, lit: 0.8, quiet: 1, dy: 325 });
S.f7 = (t) => { plate('look-christmas', 1.4 + t * 0.6, 0.3, 0.6); vig(0.6); };
S.f8 = (t) => { sprintBg('rgba(255,190,70,1)'); g.save(); g.globalCompositeOperation = 'screen'; g.translate(W / 2, 420); for (let i = 0; i < 14; i++) { g.rotate(6.283 / 14); g.globalAlpha = 0.16; g.fillStyle = '#ffe3a1'; g.beginPath(); g.moveTo(0, 0); g.lineTo(1500, -110); g.lineTo(1500, 110); g.fill(); } g.restore(); sprite('you', W / 2, 960, 27 - 4 * t, { c: { cheer: 1.3 + t, anim: 1.3 }, rim: 'rgba(255,245,215,1)' }); conf(t + 3); vig(0.55); if (t > 0.35) wash('#fff', (t - 0.35) / 0.15); };
S.title = (t, d) => {
  rect('#000', -200, -200, W + 400, FH + 400); glow(W / 2, 400, 1100, 'rgba(246,176,50,1)', 0.32 + 0.4 * Math.exp(-t * 3)); dust(t, 90, '#ffb84d', 0.8, 0.5, 1);
  const z = 1 + 0.35 * Math.exp(-t * 9) + 0.02 * t, a = cl((d - t) / 0.4); g.save(); g.translate(W / 2 + (rnd(Math.floor(t * 24)) - 0.5) * 26 * Math.exp(-t * 5), 400); g.scale(z, z); g.translate(-W / 2, -400);
  text('HIVEDESK', W / 2, 400, 236, { steel: 1, w: 700, ls: 34, a, glow: 'rgba(255,190,80,.9)', gb: 70 }); g.restore();
  text('HIRE YOUR TEAM.', W / 2, 585, 62, { a: Math.min(cl((t - 1.4) / 0.4), a), col: '#f6c445', ls: 22, w: 400 }); flare(lerp(300, 1650, sm(t / 2.6)), 400, 0.55 * a, '255,215,140'); if (t < 0.16) wash('#fff', 1 - t / 0.16); vig(0.6);
};
S.stinger = (t, d) => { // same office, calmer light, same colleague
  g.save(); g.translate(900, 480); g.scale(1.12, 1.12); g.translate(-900, -480); youOffice(t + 9, { door: 1, calm: 1 }); youAtDesk(t, 1200, 300, 9.5, { light: 0.85, anim: 1.3, dir: t > 1.35 ? -1 : 1 });
  const w = out((t - 0.35) / 0.4); if (t > 0.35) { const x = lerp(330, 760, w); sprite('frontend', x, 700, 10, { c: { moving: w < 0.97, anim: 1 + t }, light: 0.85, rim: 'rgba(255,215,140,1)', shadow: 0.5, skew: -0.3 }); if (t > 0.95) bang(x, 700 - 310, 36 * out((t - 0.95) / 0.12)); }
  g.restore(); vig(0.8); if (t > 1.5) { const z = 2.2 * out((t - 1.5) / 0.15); askCard(1130, 600, z); }
};
S.end = (t, d) => {
  rect('#000', -200, -200, W + 400, FH + 400); glow(W / 2, 330, 900, 'rgba(246,176,50,1)', 0.22); dust(t, 40, '#ffb84d', 0.5, 0.4, 0.6); const a = Math.min(cl(t / 0.3), cl((d - t) / 0.5));
  text('HIVEDESK', W / 2, 270, 150, { steel: 1, w: 700, ls: 22, a, glow: 'rgba(255,190,80,.7)', gb: 50 }); text('FREE AND OPEN SOURCE FOR WINDOWS', W / 2, 415, 44, { a, col: '#f6c445', ls: 8, w: 500 }); text('github.com/PulkitTiwari87/HiveDesk', W / 2, 500, 50, { a, ls: 1, w: 600 });
  const B = (s, y) => text(s, W / 2, y, 31, { a: a * 0.75, ls: 1.5, w: 300, col: '#c9cedb' });
  B('STARRING ORION  THE TECH LEAD  THE BACKEND LEAD  THE QA TESTER  AND INTRODUCING SHADOW', 640); B('INTERFACE AND CHARACTERS FROM THE REAL APP   PROJECT DATA IS FICTIONAL', 686); B('INSPIRED BY MUNDER DIFFLIN (MIT)', 732);
};
S.poster = () => { S.walk(3.2, 4, { quiet: 1, lit: 0.72, base: 11, dy: 110 }); const k = g.createLinearGradient(0, 0, 0, 420); k.addColorStop(0, 'rgba(0,0,0,.92)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(0, 0, W, 420); text('HIVEDESK', W / 2, 190, 220, { steel: 1, w: 700, ls: 32, glow: 'rgba(0,0,0,.8)' }); };

// ---------- cut list ----------
const CUT = [
  ['lonely', 0], [card('ONE DEVELOPER.'), 4], ['alone', 5.5], [card('TOO MANY AGENTS.'), 9], ['swarm', 10.5], [card('NO ONE IN CHARGE.'), 13.5], ['black', 15],
  ['lights', 16], ['walk', 21],
  [PORT('orion', 'ORION', 'runs the floor.', 'rgba(246,196,69,1)', false), 25], [PORT('architect', 'THE TECH LEAD', 'has a diagram for this.', 'rgba(239,138,98,1)', true), 26], [PORT('designer', 'THE DESIGNER', 'moved it two pixels.', 'rgba(123,216,143,1)', false), 27], [PORT('qa', 'THE QA TESTER', 'trusts nothing.', 'rgba(95,211,232,1)', true), 28], [PORT('security', 'THE SOC ANALYST', 'trusts even less.', 'rgba(177,144,255,1)', false), 29], [PORT('shadow', 'SHADOW', 'reports only to you.', 'rgba(90,60,170,1)', true), 30], ['you', 31],
  [card('ONE BRIEF.'), 32.5], ['hire', 33.5], ['arrive', 35.5], ['arch', 37.5],
  [FEAT('tasks', 'A SHARED TASK BOARD.', 0.45, 0.32, 1), 40.5], [FEAT('memory', 'MEMORY THAT STAYS SMALL.', 0.4, 0.36, -1), 41.5], [FEAT('timeline', 'A REPLAY OF EVERY MOVE.', 0.42, 0.38, 1), 42.5], ['looks', 43.5],
  [card('BUT WHEN IT MATTERS...'), 46.5], ['door', 48.25], [EYES('frontend', 74, 82, 1), 51.75], [EYES('you', 74, 82, 0, 1), 53], ['card', 54.25], [EYES('frontend', 96, 104, 1), 56.5], [EYES('you', 96, 104, 0, 1), 57.25], ['press', 58],
  ['cheer', 59], ['f2', 59.75], ['f3', 60.25], ['f4', 60.75], ['f5', 61.25], ['f6', 61.75], ['f7', 62.25], ['f8', 62.5], ['black', 63],
  ['title', 63.75], [card('TWELVE SECONDS LATER'), 68], ['stinger', 69.5], ['end', 72.75], [null, 77],
];
const cutAt = (T) => { let i = 0; while (i < CUT.length - 2 && T >= CUT[i + 1][1] - 1e-6) i++; return i; };
function draw(T) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, 1920, 1080);
  g.save(); g.beginPath(); g.rect(0, FY, W, FH); g.clip(); g.translate(0, FY);
  if (T === 'poster') S.poster(); else { const i = cutAt(T), [s, t0] = CUT[i], d = CUT[i + 1][1] - t0; (typeof s === 'string' ? S[s] : s)(T - t0, d); }
  g.restore(); g.save(); g.beginPath(); g.rect(0, FY, W, FH); g.clip(); bloom();
  g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.05; g.imageSmoothingEnabled = false; g.drawImage(grain[T === 'poster' ? 0 : Math.round(T * 24) % 6], 0, 0, W, 1080); g.restore();
}
const load = async (k) => { const m = new Image(); m.src = `plates/${k}.${k === 'card' ? 'png' : 'jpg'}`; await m.decode(); img[k] = m; };
window.frame = async (T) => {
  for (let n = 0; n < 12; n++) {
    g.reset();
    try { draw(T); return; } catch (e) { const k = /missing plate (.*)/.exec(e.message); if (!k) throw e; if (Object.keys(img).length > 30) for (const j of Object.keys(img)) if (j !== 'card') delete img[j]; await load(k[1]); }
  }
  throw new Error('frame ' + T + ' never settled');
};
