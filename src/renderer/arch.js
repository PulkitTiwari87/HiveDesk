'use strict';
// Architecture board: draws the diagram as layered SVG, shows a block's files and tasks, and runs the chat.
window.ArchBoard = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLOR = { built: ['#d9f2df', '#2fa84f'], partial: ['#fff1c2', '#d99a00'], planned: ['#f2efe8', '#a59c8c'] };
  const W = 190, H = 46, GAPX = 26, GAPY = 46;
  let data = null, toast = () => {}, floor = '', timer = null, drawn = '';

  // Each block sits one row below the lowest block that feeds it (cycles stop after a few passes).
  function layout({ nodes, edges }) {
    const depth = new Map(nodes.map((n) => [n.id, 0]));
    for (let pass = 0; pass < nodes.length; pass++) {
      for (const e of edges) if (depth.get(e.to) <= depth.get(e.from) && depth.get(e.from) < nodes.length - 1) depth.set(e.to, depth.get(e.from) + 1);
    }
    const rows = [];
    for (const n of nodes) (rows[depth.get(n.id)] ||= []).push(n);
    const list = rows.filter(Boolean);
    const width = Math.max(1, ...list.map((r) => r.length)) * (W + GAPX);
    const at = new Map();
    list.forEach((r, y) => r.forEach((n, x) => at.set(n.id, { x: (width - r.length * (W + GAPX)) / 2 + x * (W + GAPX) + GAPX / 2, y: y * (H + GAPY) + 8 })));
    return { at, width, height: list.length * (H + GAPY) };
  }

  function svg(diagram) {
    if (!diagram.nodes.length) return '<p class="hint">No diagram yet. Ask in the chat: "add a hive-diagram block to the architecture document".</p>';
    const { at, width, height } = layout(diagram);
    const lines = diagram.edges.map((e) => {
      const a = at.get(e.from), b = at.get(e.to);
      const down = b.y > a.y;
      const x1 = a.x + W / 2, y1 = down ? a.y + H : a.y, x2 = b.x + W / 2, y2 = down ? b.y : b.y + H;
      return `<path d="M${x1} ${y1} C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}" fill="none" stroke="#8a8172" marker-end="url(#arw)"/>`
        + (e.label ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2}" font-size="10" text-anchor="middle" fill="#6b6357">${esc(e.label)}</text>` : '');
    }).join('');
    const boxes = diagram.nodes.map((n) => {
      const p = at.get(n.id), [fill, line] = COLOR[n.state];
      return `<g class="node" data-id="${esc(n.id)}"><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="9" fill="${fill}" stroke="${line}" stroke-width="1.5"${n.state === 'planned' ? ' stroke-dasharray="5 4"' : ''}/>`
        + `<text x="${p.x + W / 2}" y="${p.y + 19}" font-size="12" font-weight="600" text-anchor="middle">${esc(n.label.slice(0, 30))}</text>`
        + `<text x="${p.x + W / 2}" y="${p.y + 35}" font-size="10" text-anchor="middle" fill="#6b6357">${n.state}</text></g>`;
    }).join('');
    return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="arw" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#8a8172"/></marker></defs>${lines}${boxes}</svg>`;
  }

  async function load() {
    data = floor ? await window.hd.arch(floor) : null;
    const sig = JSON.stringify(data);
    if (sig === drawn) return; // do not redraw under the reader
    drawn = sig;
    $('#archFile').textContent = !data ? 'This floor has no project folder.' : data.file ? `From ${data.file}. Green is built, yellow partly, dashed planned (by which files exist).` : 'No architecture document in the project yet.';
    $('#archDiagram').innerHTML = data ? svg(data.diagram) : '';
    $('#archDoc').textContent = data ? data.text : '';
    $('#archChat').innerHTML = data && data.chat.length ? data.chat.map((m) => `<div class="${m.who === 'you' ? 'you' : ''}"><b>${esc(m.who)}</b>\n${esc(m.text)}</div>`).join('') : '<span class="hint">The orchestrator answers here.</span>';
    $('#archChat').scrollTop = $('#archChat').scrollHeight;
    $('#archProposal').innerHTML = data && data.proposal ? `<div class="team-sec diag"><h3>Proposed change</h3>${svg(data.proposal.diagram)}
      <details><summary>Read the proposed document</summary><pre class="doc">${esc(data.proposal.text)}</pre></details>
      <div class="row-actions"><button class="primary" data-decide="1">Approve</button><button data-decide="0">Reject</button></div></div>` : '';
  }

  function open(floors, current, say) {
    toast = say;
    const usable = floors.filter((f) => !f.closed);
    $('#archFloor').innerHTML = usable.map((f) => `<option value="${esc(f.id)}">${esc(f.n)} · ${esc(f.title)}</option>`).join('');
    floor = usable.some((f) => f.id === current) ? current : (usable[usable.length - 1] || {}).id || '';
    $('#archFloor').value = floor;
    drawn = '';
    load();
    clearInterval(timer);
    timer = setInterval(() => { if ($('#tab-arch').classList.contains('active')) load(); else clearInterval(timer); }, 4000);
  }

  $('#archFloor').onchange = (e) => { floor = e.target.value; drawn = ''; load(); };
  $('#archSend').onclick = async () => {
    const text = $('#archText').value.trim();
    if (!text || !floor) return;
    const r = await window.hd.archAsk(floor, text);
    if (!r.ok) { toast(r.error, true); return; }
    $('#archText').value = '';
    load();
  };
  $('#tab-arch').addEventListener('click', async (e) => {
    const node = e.target.closest('g.node');
    if (node && data) {
      const n = [...data.diagram.nodes, ...((data.proposal || {}).diagram || { nodes: [] }).nodes].find((x) => x.id === node.dataset.id);
      if (!n) return;
      const words = [n.id, n.label].map((w) => w.toLowerCase());
      const tasks = data.tasks.filter((t) => words.some((w) => `${t.id} ${t.title} ${t.notes}`.toLowerCase().includes(w)));
      $('#archBlock').innerHTML = `<b>${esc(n.label)}</b> (${n.state})<br>${n.files.map((f) => `${f.exists ? '✅' : '○'} <span class="mono">${esc(f.path)}</span>`).join('<br>') || 'no files listed'}${tasks.length ? `<br><b>Tasks</b><br>${tasks.map((t) => `${esc(t.title)} · ${esc(t.status)}`).join('<br>')}` : ''}`;
    }
    const { decide } = e.target.dataset;
    if (decide !== undefined && data && data.proposal) {
      const approve = decide === '1';
      if (approve && !confirm('Replace the architecture document with this proposal?')) return;
      const r = await window.hd.archDecide(floor, approve, data.proposal.text);
      if (!r.ok) toast(r.error, true);
      drawn = '';
      load();
    }
  });
  return { open };
})();
