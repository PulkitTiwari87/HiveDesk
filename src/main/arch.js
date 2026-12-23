'use strict';
// Architecture board: the diagram lives in the project's architecture document, the chat goes to the
// orchestrator, and a change reaches the document only when the human approves a proposal file.
const fs = require('node:fs');
const path = require('node:path');

const PROPOSAL = path.join('docs', 'architecture-proposal.md');
const CANDIDATES = ['ARCHITECTURE.md', 'docs/ARCHITECTURE.md', 'docs/architecture.md'];

function docPath(dir) {
  if (!dir) return '';
  let named = [];
  try { named = fs.readdirSync(dir).filter((f) => /architecture\.md$/i.test(f)); } catch { return ''; }
  return [...named, ...CANDIDATES].map((f) => path.join(dir, f)).find((p) => fs.existsSync(p)) || '';
}

/**
 * The diagram block:  ```hive-diagram
 *                     store: Graph store | src/graphrag/storage src/graphrag/graph
 *                     ingest -> store : chunks
 */
function parseDiagram(text) {
  const block = String(text).match(/```hive-diagram\r?\n([\s\S]*?)```/);
  const nodes = [], edges = [];
  for (const line of block ? block[1].split(/\r?\n/) : []) {
    const edge = line.match(/^\s*([\w-]+)\s*->\s*([\w-]+)\s*(?::\s*(.*))?$/);
    if (edge) { edges.push({ from: edge[1], to: edge[2], label: (edge[3] || '').trim() }); continue; }
    const node = line.match(/^\s*([\w-]+)\s*:\s*([^|]+)(?:\|(.*))?$/);
    if (node) nodes.push({ id: node[1], label: node[2].trim(), files: (node[3] || '').trim().split(/\s+/).filter(Boolean) });
  }
  const known = new Set(nodes.map((n) => n.id));
  return { nodes, edges: edges.filter((e) => known.has(e.from) && known.has(e.to)) };
}

function hasCode(p) {
  try {
    const s = fs.statSync(p);
    if (s.isFile()) return s.size > 0;
    return fs.readdirSync(p, { withFileTypes: true }).some((e) => e.name !== '__pycache__' && e.name !== '__init__.py' && hasCode(path.join(p, e.name)));
  } catch { return false; }
}

/** built = every listed path has code, partial = some, planned = none. */
function withState(diagram, dir) {
  const root = path.resolve(dir);
  for (const n of diagram.nodes) {
    n.files = n.files.map((f) => {
      const p = path.resolve(root, f);
      return { path: f, exists: p.startsWith(root + path.sep) && hasCode(p) };
    });
    const found = n.files.filter((f) => f.exists).length;
    n.state = !found ? 'planned' : found === n.files.length ? 'built' : 'partial';
  }
  return diagram;
}

const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

function load(dir) {
  const file = docPath(dir);
  const text = file ? read(file) : '';
  const proposed = dir ? read(path.join(dir, PROPOSAL)) : '';
  return {
    file: file ? path.relative(dir, file) : '', text, diagram: file ? withState(parseDiagram(text), dir) : { nodes: [], edges: [] },
    proposal: proposed && proposed !== text ? { text: proposed, diagram: withState(parseDiagram(proposed), dir) } : null,
  };
}

/** The human's decision on the proposal. `seen` is the text they were shown: a changed file is not applied. */
function decide(dir, approve, seen) {
  const file = path.join(dir, PROPOSAL);
  const proposed = read(file);
  if (!proposed) return { ok: false, error: 'There is no proposal.' };
  if (approve) {
    if (proposed !== seen) return { ok: false, error: 'The proposal changed since you read it. Look again.' };
    fs.writeFileSync(docPath(dir) || path.join(dir, 'ARCHITECTURE.md'), proposed, 'utf8');
  }
  fs.unlinkSync(file);
  return { ok: true };
}

/** What the orchestrator is told along with a chat line. */
function brief(floor, dir, question) {
  const doc = docPath(dir);
  return `ARCHITECTURE BOARD, floor "${floor.id}". The human asks:\n\n${question}\n\nProject: ${dir}. Architecture document: ${doc ? path.relative(dir, doc) : 'none yet'}.\nReply to "human" (act "inform", same conversation) with a short answer.\nIf the design should change, do NOT edit the document: write the complete new version to ${PROPOSAL} (keep the \`\`\`hive-diagram block: "id: Label | paths" and "a -> b : label" lines) and say what changed. The human approves or rejects it in the app. Do not change code from this chat.`;
}

module.exports = { docPath, parseDiagram, load, decide, brief, PROPOSAL };
