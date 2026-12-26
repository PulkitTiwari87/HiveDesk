'use strict';
// node harness-png.cjs: harness.svg -> ../harness.png with a title
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'rig.cjs'), 'utf8');
const pick = (n) => new Function('require', 'process', '__dirname', src.match(new RegExp(`const ${n} = [^;]+;`))[0] + `return ${n};`)(require, process, __dirname);
const { chromium } = require(pick('NPX'));
// The app draws this arrow behind two boxes; for the still image it goes round them instead.
const svg = fs.readFileSync(path.join(__dirname, 'harness.svg'), 'utf8')
  .replace('M540 54 C540 169 216 169 216 284', 'M600 54 V254 Q600 264 590 264 H226 Q216 264 216 274 V284').replace('x="378" y="169"', 'x="566" y="184"');
(async () => {
  const b = await chromium.launch({ executablePath: pick('EXE') });
  const p = await b.newPage({ viewport: { width: 1200, height: 880 }, deviceScaleFactor: 2 });
  await p.setContent(`<body style="margin:0;background:#faf4e6;font-family:Segoe UI,sans-serif;color:#1d1a16"><h1 style="font-size:44px;margin:44px 60px 0">How Hivedesk is put together</h1><style>svg path+text{paint-order:stroke;stroke:#faf4e6;stroke-width:5px;stroke-linejoin:round}svg{width:1080px;height:auto;display:block;margin:26px 60px 0}</style>${svg}</body>`);
  await p.screenshot({ path: path.join(__dirname, '../harness.png') });
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
