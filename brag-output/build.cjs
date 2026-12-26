'use strict';
// Writes composition/index.html. Times are seconds on the music's beat grid (110 BPM).
const fs = require('fs');
const D = 33.3;
const audio = JSON.parse(fs.readFileSync('capture/audio.json', 'utf8'));
const rms = audio.frames.slice(0, Math.ceil(D * 30)).map((f) => +(f.bands[0] * 0.6 + f.bands[2] * 0.4).toFixed(2));
const HOOK = 'In a world where AI agents code alone...';
const vids = [['reveal', 2.73, 3.83], ['hire', 6.56, 2.73], ['arrive', 9.29, 3.26], ['ask', 12.55, 4.92], ['arch', 17.47, 5.46], ['night', 29.48, 3.82]];
const feats = [['tasks', 'Shared task board'], ['memory', 'Memory with a size limit'], ['live', 'Live Claude Code mirror'], ['secret', 'Secret office'], ['timeline', 'Replayable timeline'], ['looks', '24 office looks']];
const F0 = 22.93, FS = 1.092; // one feature every two beats
const sfx = [];
const len = (f) => +require('child_process').execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'composition/assets/sfx/' + f]).toString().trim();
const L = {};
const S = (file, t, vol) => sfx.push({ file, t, vol, dur: (L[file] ||= Math.floor(len(file) * 100) / 100) });
[...HOOK].forEach((c, i) => { if (c !== ' ' && i % 3 === 0) S(`keypress-00${1 + (i * 5) % 8}.wav`, 0.25 + i * 0.034, 0.35, 0.2); });
S('impactSoft_heavy_003.ogg', 2.71, 0.75); // hard cut to the office
for (let i = 0; i < 9; i++) S(`keypress-00${1 + (i * 3) % 8}.wav`, 6.75 + i * 0.15, 0.25, 0.2);
S('mouseclick1.ogg', 8.74, 0.85, 0.3); S('impactSoft_medium_001.ogg', 9.29, 0.6);
S('bong_001.ogg', 13.09, 0.8, 0.4); S('mouseclick1.ogg', 16.3, 0.85, 0.3); S('drop_001.ogg', 16.45, 0.5, 0.5);
S('impactSoft_medium_001.ogg', 17.47, 0.5); S('mouseclick1.ogg', 20.72, 0.7, 0.3);
feats.forEach((_, i) => S('card-slide-1.ogg', F0 + i * FS, 0.45, 0.6));
S('impactBell_heavy_003.ogg', 29.48, 0.6, 3);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1920, height=1080" />
<title>Hivedesk launch film</title>
<script src="assets/gsap.min.js"></script>
<style>
  body { margin: 0; background: #1d1d1f; font-family: system-ui, sans-serif; color: #1d1d1f; }
  #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: #fbf5e6; }
  .clip { position: absolute; inset: 0; }
  video.clip { width: 100%; height: 100%; object-fit: cover; }
  .black { background: #141416; display: grid; place-items: center; }
  .hook { font: 600 66px/1.2 monospace; color: #fbf5e6; white-space: pre; letter-spacing: -0.02em; }
  .cap { position: absolute; right: 90px; bottom: 84px; background: #1d1d1f; color: #ffffff; border-radius: 30px; padding: 34px 46px 38px; box-shadow: 0 24px 60px rgba(40,30,10,.35); }
  .cap .big { font-size: 74px; line-height: 1.06; font-weight: 700; letter-spacing: -0.035em; }
  .cap .sub { font-size: 38px; line-height: 1.25; font-weight: 500; color: #f6c445; margin-top: 12px; letter-spacing: -0.015em; }
  .title { width: 850px; box-sizing: border-box; }
  .title .big { font-size: 132px; }
  .title .sub { color: #fbf5e6; font-size: 42px; }
  .feat { background: #fbf5e6; }
  .fhead { position: absolute; left: 90px; top: 128px; font-size: 40px; font-weight: 600; color: #6b6b73; letter-spacing: -0.02em; }
  .flist { position: absolute; left: 90px; top: 214px; width: 560px; }
  .fi { height: 104px; display: flex; align-items: center; gap: 22px; font-size: 43px; font-weight: 700; letter-spacing: -0.035em; white-space: nowrap; }
  .fi i { width: 20px; height: 20px; border-radius: 50%; background: #f6c445; box-shadow: 0 0 0 4px #1d1d1f; flex: none; margin-left: 4px; }
  .shot { position: absolute; left: 720px; top: 215px; width: 1140px; height: 641px; border-radius: 26px; overflow: hidden; box-shadow: 0 0 0 3px #1d1d1f, 0 34px 80px rgba(40,30,10,.28); background: #fbf5e6; }
  .shot img { display: block; width: 1140px; height: 641px; object-fit: cover; }
  .looks { display: grid; grid-template-columns: 568px 568px; grid-template-rows: 319px 319px; gap: 4px; background: #1d1d1f; }
  .looks img { width: 568px; height: 319px; }
  .scrim { background: rgba(16,17,28,.80); }
  .end { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: #fff; }
  .end .glow { position: absolute; left: 460px; top: 240px; width: 1000px; height: 600px; background: radial-gradient(closest-side, rgba(246,196,69,.34), rgba(246,196,69,0)); }
  .end .name { position: relative; font-size: 190px; line-height: 1; font-weight: 800; letter-spacing: -0.05em; }
  .end .line { position: relative; font-size: 72px; font-weight: 700; letter-spacing: -0.03em; color: #f6c445; margin-top: 18px; }
  .end .meta { position: relative; font-size: 36px; font-weight: 500; color: #f1ece0; margin-top: 44px; }
  .end .cred { position: relative; font-size: 30px; color: #d5d0c5; margin-top: 16px; }
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-width="1920" data-height="1080" data-duration="${D}">
  <section id="s1" class="clip black" data-start="0" data-duration="2.73" data-track-index="1"><div class="hook" id="hook">${[...HOOK].map((c) => `<span class="ch">${c}</span>`).join('')}</div></section>
${vids.map(([n, s, d]) => `  <video id="v-${n}" class="clip" src="assets/${n}.mp4" muted playsinline data-start="${s}" data-duration="${d}" data-track-index="0"></video>`).join('\n')}
  <section id="c2" class="clip" data-start="2.73" data-duration="3.83" data-track-index="2"><div class="cap title" id="cap2"><div class="big">Hivedesk</div><div class="sub">A tiny pixel office where your AI coding agents actually work.</div></div></section>
  <section id="c3" class="clip" data-start="6.56" data-duration="2.73" data-track-index="2"><div class="cap" id="cap3"><div class="big">Give one brief.</div></div></section>
  <section id="c4" class="clip" data-start="9.29" data-duration="3.26" data-track-index="2"><div class="cap" id="cap4"><div class="big">A whole team<br />walks in.</div></div></section>
  <section id="c5" class="clip" data-start="12.55" data-duration="4.92" data-track-index="2"><div class="cap" id="cap5"><div class="big">They come<br />and ask you.</div><div class="sub" id="cap5b">You click Allow.</div></div></section>
  <section id="c6" class="clip" data-start="17.47" data-duration="5.46" data-track-index="2"><div class="cap" id="cap6"><div class="big">See the architecture.</div><div class="sub" id="cap6b">What is built, and what is only planned.</div></div></section>
  <section id="s7" class="clip feat" data-start="${F0}" data-duration="6.55" data-track-index="1">
    <div class="fhead">Also in the building</div>
    <div class="flist">${feats.map(([k, l]) => `<div class="fi" id="f-${k}"><i></i><span>${l}</span></div>`).join('')}</div>
${feats.map(([k]) => k === 'looks' ? `    <div class="shot looks" id="p-looks">${['christmas', 'halloween', 'garden', 'lunarnewyear'].map((x) => `<img src="assets/${x}.jpg" alt="" />`).join('')}</div>` : `    <div class="shot" id="p-${k}"><img src="assets/${k}.jpg" alt="" /></div>`).join('\n')}
  </section>
  <section id="s8" class="clip scrim end" data-start="29.48" data-duration="3.82" data-track-index="1">
    <div class="glow" id="glow"></div>
    <div class="name" id="e1">Hivedesk</div><div class="line" id="e2">Hire your team.</div>
    <div class="meta" id="e3">Open source for Windows&ensp;·&ensp;github.com/PulkitTiwari87/HiveDesk</div>
    <div class="cred" id="e4">Inspired by Munder Difflin (MIT)</div>
  </section>
  <audio id="bed" src="assets/music/bed.mp3" data-start="0" data-duration="${D}" data-track-index="10" data-volume="0.36" data-automation='{"version":1,"lanes":[{"target":"volume","points":[{"t":0,"v":0.36},{"t":31.6,"v":0.36},{"t":33.2,"v":0}]}]}'></audio>
${sfx.map((x, i) => `  <audio id="fx${i}" src="assets/sfx/${x.file}" data-start="${x.t.toFixed(3)}" data-duration="${x.dur}" data-track-index="${11 + (i % 12)}" data-volume="${x.vol}"></audio>`).join('\n')}
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  const rise = (sel, at) => tl.fromTo(sel, { y: 46, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, ease: 'power3.out' }, at);
  tl.fromTo('#hook .ch', { opacity: 0 }, { opacity: 1, duration: 0.01, stagger: 0.034 }, 0.25);
  rise('#cap2', 3.27); // beat-grid 3.27
  rise('#cap3', 6.7);
  rise('#cap4', 9.5);
  rise('#cap5', 13.11); // beat-locked: 13.11 (permission card lands on the strong cue)
  tl.fromTo('#cap5b', { opacity: 0 }, { opacity: 1, duration: 0.3 }, 15.3);
  rise('#cap6', 17.9);
  tl.fromTo('#cap6b', { opacity: 0 }, { opacity: 1, duration: 0.3 }, 19.1);
  const feats = ${JSON.stringify(feats.map((f) => f[0]))};
  feats.forEach((k, i) => { // beat-grid: every second beat from 22.93 (strong cue)
    const t = ${F0} + i * ${FS};
    tl.fromTo('#f-' + k, { x: -36, opacity: 0 }, { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out' }, t);
    tl.fromTo('#p-' + k, { x: 90, opacity: 0 }, { x: 0, opacity: 1, duration: 0.36, ease: 'power3.out' }, t);
  });
  tl.fromTo('#e1', { scale: 1.12, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'power3.out' }, 29.5);
  rise('#e2', 30.02); rise('#e3', 30.55); rise('#e4', 30.7);
  // audio-reactive: only the glow behind the name breathes with the low end of the bed
  const rms = ${JSON.stringify(rms.slice(884))};
  const glow = document.getElementById('glow');
  rms.forEach((v, i) => tl.set(glow, { opacity: 0.35 + v * 0.65 }, 29.48 + i / 30));
  window.__timelines['main'] = tl;
</script>
</body>
</html>
`;
fs.writeFileSync('composition/index.html', html);
