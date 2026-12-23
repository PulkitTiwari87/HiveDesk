'use strict';
// The hive: file-based coordination layer shared by every agent.
// Layout (under <workspace>/hive):
//   PROTOCOL.md  registry.json  board.md  tasks.json  log.jsonl
//   spawn-requests/{.done,.failed}/   human/inbox/{.done}/
//   agents/<id>/{identity.md, memory.md, inbox/, inbox/.done/, outbox/}
// Rules: every agent writes only inside its own folder; only the harness moves
// messages (outbox -> inbox) and only the harness runs git.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { THEME_IDS } = require('../renderer/seasons');

const HOP_CAP = 8;
const KB_MAX = 200000; // characters per knowledge note
const MEMORY_MAX = 3000; // characters of memory.md injected into an agent's prompt (Hermes-style bounded memory)
const LESSON_INDEX_MAX = 20; // lessons listed (title + one line) in a prompt; the bodies are opened on demand
const LESSON_DESC_MAX = 110;
const PROMPT_MAX = 26000; // characters: memory and lessons are only added while the whole prompt stays under this
const FLOOR_THEMES = ['loft', 'lab', 'studio', 'garden', 'night', 'sunset']; // office.js draws one look per theme
const STOP = new Set('the and for with that this from into your you are was were will have has had not but all can use using add new make get set per via any out its our their then than when what how why who'.split(' '));
const ACTS = ['request', 'inform', 'propose', 'query', 'agree', 'refuse', 'done'];
const REPLY_ACTS = ['request', 'query', 'propose'];

function stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }
function rand() { return crypto.randomBytes(3).toString('hex'); }
function slug(s) { return String(s || 'agent').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent'; }

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; }
}
function atomicWrite(file, text) {
  const tmp = `${file}.${process.pid}.${rand()}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}
function writeJson(file, data) { atomicWrite(file, JSON.stringify(data, null, 2) + '\n'); }
function listJson(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch { return []; }
}

const PROTOCOL_MD = `# Hive protocol

You are one of several AI agents sharing this hive. Coordination is entirely
file-based. The harness is the only thing that moves messages and runs git.

## Your workspace: agents/<your-id>/
- identity.md   who you are (read-only, the harness writes it)
- memory.md     your long-term memory, BOUNDED (about ${MEMORY_MAX} characters are loaded into your prompt).
                Merge and replace facts to stay under the cap; do not append forever.
- lessons/      what you learned from past tasks, one short file each (see "Lessons" below).
- inbox/        messages addressed to you. Read them at the start of a task.
- inbox/.done/  handled messages. For Claude agents the harness moves them here; other CLIs move them themselves.
- outbox/       drop messages here to send them. The harness delivers them.

Never write into another agent's folder. Write to your own outbox/.

## Sending a message
Write ONE JSON file into your outbox/ (any name ending in .json):

\`\`\`json
{
  "to": "<agent-id> | god | broadcast | human",
  "act": "request | inform | propose | query | agree | refuse | done",
  "subject": "one-line summary",
  "body": "the details (markdown ok)",
  "conversation": "carry this across a thread (optional)",
  "in_reply_to": "<id of the message you are answering> (optional)",
  "floor": "<floor id of the session this work belongs to, e.g. f2> (optional)"
}
\`\`\`

The harness fills in id, from, hops and created_at.

## Floors (sessions)
Every brief the human gives the orchestrator opens a session with its own floor in the pixel office (floors.json).
Put the floor id on every message and spawn request that belongs to that session: the sender and the recipients
then work on that floor. A reply to a message inherits its floor. Unknown floor ids are ignored.

## Lessons (learning from past sessions without re-reading them)
After a non-trivial task write ONE short lesson to agents/<your-id>/lessons/<slug>.md (update an existing one instead of
duplicating): line 1 "# Title", line 2 one line saying when it applies, then 3-8 lines of steps and gotchas (what worked,
what failed). Your prompt lists the newest ${LESSON_INDEX_MAX} lessons of the whole hive as title + one line. Open a lesson only when it
matches the task; never load them all. The Memory tab searches every agent's memory.md and lessons.

## Rules
- Only request, query and propose expect a reply. inform and done are terminal: do not reply to them.
- Each reply increments hops. Past ${HOP_CAP} hops a thread is escalated to the human.
- For anything ambiguous, cross-cutting or needing sign-off, message "god" (the orchestrator).
- Use "to": "human" only for decisions only the human can make. Keep it short, start with one bold sentence.
- board.md is the shared plan. Only god edits it; others propose changes to god.
- tasks.json is the task ledger: [{ "id", "title", "status": "todo|doing|blocked|done", "assignee", "notes" }].
  Keep the status of the task you work on accurate.
- Re-reading a message already in .done/ is a no-op. Do not reprocess.

## Spawning a worker (god; leads may ask god)
Write ONE JSON file into spawn-requests/<anything>.json in the hive root:
\`\`\`json
{ "name": "Dwight", "role": "what this worker is for", "objective": "the task", "reportsTo": "<manager agent id, default god>", "floor": "<floor id of the session> (optional)", "cwd": "C:/abs/path (optional)", "provider": "claude | codex | gemini | copilot (optional)" }
\`\`\`
The harness spawns it, delivers the objective to its inbox and moves the request to .done/ (or .failed/ with a reason).
`;

class Hive {
  constructor(root) {
    this.root = root;
    this.hops = new Map(); // message id -> hops, used to count reply depth
    this.msgFloor = new Map(); // message id -> floor id, so a reply stays on the floor of the request
    this.onLog = null;
  }

  p(...parts) { return path.join(this.root, ...parts); }
  agentDir(id) { return this.p('agents', id); }

  init() {
    for (const d of ['agents', 'spawn-requests/.done', 'spawn-requests/.failed', 'human/inbox/.done']) {
      fs.mkdirSync(this.p(d), { recursive: true });
    }
    fs.writeFileSync(this.p('PROTOCOL.md'), PROTOCOL_MD, 'utf8');
    if (!fs.existsSync(this.p('registry.json'))) writeJson(this.p('registry.json'), { agents: [] });
    if (!fs.existsSync(this.p('tasks.json'))) writeJson(this.p('tasks.json'), []);
    if (!fs.existsSync(this.p('floors.json'))) writeJson(this.p('floors.json'), []);
    if (!fs.existsSync(this.p('board.md'))) fs.writeFileSync(this.p('board.md'), '# Board\n\n_The shared plan. God is the only scribe._\n', 'utf8');
    if (!fs.existsSync(this.p('log.jsonl'))) fs.writeFileSync(this.p('log.jsonl'), '', 'utf8');
    if (!fs.existsSync(this.p('.gitignore'))) fs.writeFileSync(this.p('.gitignore'), '*.tmp\nagents/*/settings.json\n', 'utf8');
    // Rebuild the hop index from history so reply depth survives restarts.
    for (const ev of this.readLog(2000)) {
      if (ev.type !== 'message' || !ev.id) continue;
      this.hops.set(ev.id, ev.hops || 0);
      if (ev.floor) this.msgFloor.set(ev.id, ev.floor);
    }
  }

  // ---------- registry ----------
  registry() { return readJson(this.p('registry.json'), { agents: [] }); }
  saveRegistry(reg) { writeJson(this.p('registry.json'), reg); }
  agents({ includeArchived = false } = {}) {
    return this.registry().agents.filter((a) => includeArchived || !a.archived);
  }
  getAgent(id) { return this.registry().agents.find((a) => a.id === id) || null; }
  god() { return this.agents().find((a) => a.isGod) || null; }

  uniqueId(name) {
    const taken = new Set(this.registry().agents.map((a) => a.id).concat(['god', 'human', 'broadcast']));
    const base = slug(name);
    let id = base, n = 2;
    while (taken.has(id)) id = `${base}-${n++}`;
    return id;
  }

  addAgent(input) {
    const reg = this.registry();
    const meta = {
      id: input.id || this.uniqueId(input.name),
      name: input.name || 'Agent',
      role: input.role || 'General purpose engineer',
      provider: input.provider || 'claude',
      command: input.command || '',
      model: input.model || '',
      effort: input.effort || '',
      instructions: input.instructions || '',
      autonomy: input.autonomy || 'edits',
      cwd: input.cwd || '',
      isGod: !!input.isGod,
      presetId: input.presetId || '',
      lead: !!input.lead,
      secret: !!input.secret, // works for the human only: hidden from the roster, its messages are held for approval
      reportsTo: input.isGod ? null : this.validManager(input.id || '', input.reportsTo, reg),
      sessionId: input.sessionId || crypto.randomUUID(),
      started: false,
      createdAt: new Date().toISOString(),
      archived: false,
    };
    // Floors this agent works on. Explicit ones win; otherwise a worker joins its (non-orchestrator) manager's floors.
    const given = [].concat(input.floors || input.floor || []).filter((f) => this.getFloor(f));
    const boss = reg.agents.find((a) => a.id === meta.reportsTo);
    meta.floors = meta.secret ? [] : given.length ? [...new Set(given)] : (boss && !boss.isGod && boss.floors ? [...boss.floors] : []);
    reg.agents = reg.agents.filter((a) => a.id !== meta.id);
    reg.agents.push(meta);
    this.saveRegistry(reg);
    this.ensureAgentFiles(meta);
    this.log({ type: 'agent-hired', agent: meta.id, name: meta.name, provider: meta.provider });
    return meta;
  }

  updateAgent(id, patch) {
    const reg = this.registry();
    const a = reg.agents.find((x) => x.id === id);
    if (!a) return null;
    Object.assign(a, patch);
    this.saveRegistry(reg);
    if (!a.archived) this.ensureAgentFiles(a);
    return a;
  }

  archiveAgent(id) {
    const a = this.updateAgent(id, { archived: true });
    if (a) {
      // Employees of an archived manager move up to that manager's own manager.
      const reg = this.registry();
      const up = this.validManager(id, a.reportsTo, reg);
      reg.agents.forEach((x) => { if (x.reportsTo === id) x.reportsTo = up; });
      this.saveRegistry(reg);
      this.log({ type: 'agent-archived', agent: id });
    }
    return a;
  }

  // ---------- hierarchy: orchestrator > managers > employees ----------
  /** Live manager id for `reportsTo`, or the orchestrator when it is missing, archived or would make a cycle. */
  validManager(id, reportsTo, reg = this.registry()) {
    if (reportsTo === 'human') return 'human'; // managed directly by the user, no orchestrator in between
    const live = reg.agents.filter((a) => !a.archived);
    const g = live.find((a) => a.isGod);
    const fallback = g && g.id !== id ? g.id : null;
    if (!reportsTo || reportsTo === id || !live.some((a) => a.id === reportsTo)) return fallback;
    for (let cur = reportsTo, n = 0; cur && n < 50; n++) { // walk up: reaching `id` means a cycle
      if (cur === id) return fallback;
      const up = live.find((a) => a.id === cur);
      cur = up ? up.reportsTo : null;
    }
    return reportsTo;
  }

  /** Strict version for the UI: returns an error string or null after saving. */
  setManager(id, managerId) {
    const a = this.getAgent(id);
    if (!a || a.archived) return 'unknown agent';
    if (a.isGod) return 'The orchestrator reports to you, not to another agent.';
    if (managerId === id) return 'An agent cannot report to itself.';
    if (this.validManager(id, managerId) !== managerId) return 'That would create a reporting loop or point to an unknown agent.';
    this.updateAgent(id, { reportsTo: managerId });
    return null;
  }

  manager(id) { const a = this.getAgent(id); return a && !a.isGod ? this.getAgent(this.validManager(id, a.reportsTo)) : null; }
  reports(id) { return this.agents().filter((a) => !a.isGod && !a.secret && this.validManager(a.id, a.reportsTo) === id); }

  /** Permanently remove an agent: its registry entry and hive folder. Its reports move up. The audit log keeps a record. */
  killAgent(id) {
    const reg = this.registry();
    const a = reg.agents.find((x) => x.id === id);
    if (!a) return { ok: false, error: 'unknown agent' };
    if (a.isGod) return { ok: false, error: 'The orchestrator cannot be killed. Archive it or turn it off in Settings.' };
    const up = this.validManager(id, a.reportsTo, reg);
    reg.agents = reg.agents.filter((x) => x.id !== id);
    reg.agents.forEach((x) => { if (x.reportsTo === id) x.reportsTo = up; });
    this.saveRegistry(reg);
    const dir = path.resolve(this.agentDir(id)), base = path.resolve(this.p('agents'));
    let removed = false;
    if (dir.startsWith(base + path.sep)) { // never delete anything outside hive/agents
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); removed = true; } catch { /* a locked file: report it */ }
    }
    this.log({ type: 'agent-killed', agent: id, name: a.name });
    return { ok: true, name: a.name, sessionId: a.sessionId, removed };
  }

  // ---------- knowledge base: notes the human curates for each agent ----------
  kbDir(id) { return path.join(this.agentDir(id), 'knowledge'); }
  /** Basename only, .md or .txt, safe characters. Returns null for anything else. */
  kbName(name) {
    const n = path.basename(String(name || '')).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
    return /^[a-z0-9][a-z0-9._-]{0,60}\.(md|txt)$/.test(n) ? n : null;
  }
  kbList(id) {
    try {
      return fs.readdirSync(this.kbDir(id)).filter((f) => this.kbName(f) === f).sort()
        .map((f) => ({ name: f, size: fs.statSync(path.join(this.kbDir(id), f)).size }));
    } catch { return []; }
  }
  kbRead(id, name) { const n = this.kbName(name); try { return n ? fs.readFileSync(path.join(this.kbDir(id), n), 'utf8') : null; } catch { return null; } }
  kbWrite(id, name, text) {
    const n = this.kbName(name);
    if (!n) return { ok: false, error: 'Use a simple file name ending in .md or .txt.' };
    if (!this.getAgent(id)) return { ok: false, error: 'unknown agent' };
    if (String(text).length > KB_MAX) return { ok: false, error: `Each note is limited to ${KB_MAX / 1000} KB.` };
    fs.mkdirSync(this.kbDir(id), { recursive: true });
    atomicWrite(path.join(this.kbDir(id), n), String(text));
    return { ok: true, name: n };
  }
  kbDelete(id, name) { const n = this.kbName(name); try { if (n) fs.unlinkSync(path.join(this.kbDir(id), n)); return !!n; } catch { return false; } }

  // ---------- floors: one per session (a brief to the orchestrator) ----------
  floors() { const f = readJson(this.p('floors.json'), []); return Array.isArray(f) ? f : []; }
  getFloor(id) { return id ? this.floors().find((f) => f.id === id) || null : null; }
  createFloor({ title, cwd, mode } = {}) {
    const all = this.floors();
    const n = all.length + 1;
    const floor = {
      id: `f${n}`, n, title: String(title || '').trim().replace(/\s+/g, ' ').slice(0, 60) || `Session ${n}`,
      theme: FLOOR_THEMES[(n - 1) % FLOOR_THEMES.length], cwd: cwd || '', mode: mode === 'solo' ? 'solo' : 'team', createdAt: new Date().toISOString(),
    };
    all.push(floor);
    writeJson(this.p('floors.json'), all);
    this.log({ type: 'floor-created', floor: floor.id, title: floor.title, theme: floor.theme });
    return floor;
  }
  setFloorAutoApprove(id, on) {
    const all = this.floors(), floor = all.find((f) => f.id === id);
    if (!floor) return { ok: false, error: 'No such floor.' };
    if (on && !floor.cwd) return { ok: false, error: 'This floor has no project folder.' };
    floor.autoApprove = !!on;
    writeJson(this.p('floors.json'), all);
    this.log({ type: 'auto-approve', floor: id, on: !!on, folder: floor.cwd });
    return { ok: true, floor };
  }
  /** Commands a task must pass before it may show "done". Set by the human in the app only. */
  setFloorChecks(id, checks) {
    const all = this.floors(), floor = all.find((f) => f.id === id);
    if (!floor) return { ok: false, error: 'No such floor.' };
    const list = [].concat(checks || []).map((c) => String(c).trim()).filter(Boolean).slice(0, 6);
    if (list.length && !floor.cwd) return { ok: false, error: 'This floor has no project folder.' };
    if (list.length && !(floor.checks || []).length) { // work finished before the gate existed stays done
      floor.verified = this.tasks().filter((t) => t.status === 'done').map((t) => t.id);
    }
    floor.checks = list;
    writeJson(this.p('floors.json'), all);
    this.log({ type: 'checks-set', floor: id, count: list.length });
    return { ok: true, floor };
  }
  setFloorVerified(id, verified) {
    const all = this.floors(), floor = all.find((f) => f.id === id);
    if (!floor || JSON.stringify(floor.verified || []) === JSON.stringify(verified)) return;
    floor.verified = verified;
    writeJson(this.p('floors.json'), all);
  }
  restoreAgent(id) {
    const a = this.getAgent(id);
    if (!a || !a.archived) return { ok: false, error: 'That agent is not archived.' };
    this.updateAgent(id, { archived: false, reportsTo: a.isGod ? null : this.validManager(id, a.reportsTo) });
    this.log({ type: 'agent-restored', agent: id });
    return { ok: true };
  }
  /** Name, visibility, token caps and per-agent worktrees. App only. */
  setFloorOptions(id, o = {}) {
    const all = this.floors(), floor = all.find((f) => f.id === id);
    if (!floor) return { ok: false, error: 'No such floor.' };
    const cap = (v) => Math.max(0, Math.round(Number(v)) || 0);
    if (o.title !== undefined && String(o.title).trim()) floor.title = String(o.title).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (o.closed !== undefined) floor.closed = !!o.closed;
    if (o.agentCap !== undefined) floor.agentCap = cap(o.agentCap);
    if (o.floorCap !== undefined) floor.floorCap = cap(o.floorCap);
    if (o.worktrees !== undefined) floor.worktrees = !!o.worktrees;
    writeJson(this.p('floors.json'), all);
    this.log({ type: 'floor-options', floor: id });
    return { ok: true, floor };
  }
  setFloorTheme(id, theme) {
    const all = this.floors(), floor = all.find((f) => f.id === id);
    if (!floor) return { ok: false, error: 'No such floor.' };
    if (!THEME_IDS.includes(theme)) return { ok: false, error: `Unknown theme "${theme}".` };
    floor.theme = theme;
    writeJson(this.p('floors.json'), all);
    this.log({ type: 'floor-theme', floor: id, theme });
    return { ok: true, floor };
  }
  /** Put an agent on a floor (an agent can work on several). Unknown floors, agents and the secret office are ignored. */
  joinFloor(agentId, floorId) {
    const a = this.getAgent(agentId);
    if (!a || a.secret || !this.getFloor(floorId)) return false;
    if (!(a.floors || []).includes(floorId)) this.updateAgent(agentId, { floors: [...(a.floors || []), floorId] });
    return true;
  }

  // ---------- learning: bounded memory + lessons, cheap to load, searched on demand ----------
  /** memory.md as it goes into the prompt: at most MEMORY_MAX characters (the newest part), with a nudge to consolidate. */
  memorySnapshot(id) {
    const text = this.memory(id).trim();
    if (text.length <= MEMORY_MAX) return text;
    return `[memory.md is ${text.length} chars, over its ${MEMORY_MAX} cap: only the newest part is shown. Merge and rewrite it.]\n${text.slice(-MEMORY_MAX)}`;
  }
  /** Every lesson of the hive (secret office excluded), newest first. A lesson is lessons/<slug>.md: "# Title", one line on when it applies, then the steps. */
  lessons() {
    const out = [];
    for (const a of this.agents({ includeArchived: true })) {
      if (a.secret) continue;
      const dir = path.join(this.agentDir(a.id), 'lessons');
      let files = [];
      try { files = fs.readdirSync(dir).filter((f) => /^[a-z0-9][a-z0-9._-]*\.md$/i.test(f)); } catch { continue; }
      for (const f of files) {
        let text = '', mtime = 0;
        try { text = fs.readFileSync(path.join(dir, f), 'utf8'); mtime = fs.statSync(path.join(dir, f)).mtimeMs; } catch { continue; }
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        out.push({
          agent: a.id, name: a.name, file: f, rel: `agents/${a.id}/lessons/${f}`, mtime, text,
          title: (lines[0] || f).replace(/^#+\s*/, '').slice(0, 80),
          desc: (lines[1] || '').replace(/^[>*_\s-]+/, '').slice(0, LESSON_DESC_MAX),
        });
      }
    }
    return out.sort((x, y) => y.mtime - x.mtime);
  }
  lessonIndex(n = LESSON_INDEX_MAX) {
    return this.lessons().slice(0, n).map((l) => `- ${l.rel}: ${l.title}${l.desc ? ` | ${l.desc}` : ''}`);
  }
  words(s) { return new Set((String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w))); }
  /** The lessons that best match a task description: plain keyword overlap (title/description count more than body). No LLM, no embeddings. */
  recallLessons(query, k = 3) {
    const q = this.words(query);
    if (!q.size) return [];
    return this.lessons().map((l) => {
      const head = this.words(`${l.title} ${l.desc} ${l.file}`), body = this.words(l.text);
      let score = 0;
      for (const w of q) score += head.has(w) ? 3 : body.has(w) ? 1 : 0;
      return { agent: l.agent, name: l.name, rel: l.rel, title: l.title, desc: l.desc, mtime: l.mtime, score };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.mtime - a.mtime).slice(0, k);
  }

  ensureAgentFiles(meta) {
    const dir = this.agentDir(meta.id);
    for (const d of ['inbox/.done', 'outbox', 'knowledge', 'lessons']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    const kb = path.join(dir, 'knowledge', 'readme.md');
    if (!fs.existsSync(kb) && !this.kbList(meta.id).length) fs.writeFileSync(kb, `# Knowledge base: ${meta.name}\n\nNotes the human curated for this agent. Add .md or .txt files here (or from the Knowledge tab).\n`, 'utf8');
    fs.writeFileSync(path.join(dir, 'identity.md'),
      `# ${meta.name} (${meta.id})\n\n- Role: ${meta.role}\n- Engine: ${meta.provider}\n- Orchestrator: ${meta.isGod ? 'yes (god)' : 'no'}\n`, 'utf8');
    const mem = path.join(dir, 'memory.md');
    if (!fs.existsSync(mem)) fs.writeFileSync(mem, `# Memory: ${meta.name}\n\n_Durable facts only: decisions, conventions, preferences. Keep under ${MEMORY_MAX} characters: merge and replace, do not append forever._\n`, 'utf8');
  }

  // ---------- prompt injected into every agent ----------
  prompt(meta) {
    const dir = this.agentDir(meta.id);
    const roster = this.agents().filter((a) => !a.secret || meta.secret).map((a) => `${a.id} (${a.name}: ${a.role}${a.isGod ? ', orchestrator' : ''})`).join('; ');
    const lines = [
      `You are "${meta.name}" (agent id: ${meta.id}), an autonomous agent in a collaborating hive of AI agents. Your role: ${meta.role}.`,
      `Your private hive folder is ${dir}. The shared hive is ${this.root}. Full protocol: ${this.p('PROTOCOL.md')}.`,
      'HIVE PROTOCOL, follow it on every task:',
      `1. At the START of a task read EVERY file in ${path.join(dir, 'inbox')}. ${(meta.provider || 'claude') === 'claude' ? 'Do not move or delete inbox files: the harness files each message into .done/ when the turn that was told about it ends.' : `After handling a message move its file into ${path.join(dir, 'inbox', '.done')}.`} Your memory snapshot is below, you do not need to re-read memory.md.`,
      `2. To ask another agent for something or report back, write ONE message JSON into ${path.join(dir, 'outbox')} (schema in PROTOCOL.md). NEVER write into another agent's folder.`,
      '3. When you finish work that someone requested, send them an "act":"done" message with the result.',
      `4. MEMORY IS BOUNDED: ${path.join(dir, 'memory.md')} is loaded into your prompt up to ${MEMORY_MAX} characters. Keep it under that: durable facts only (decisions, conventions, user preferences, environment quirks). Merge and replace outdated lines instead of appending forever.`,
      `5. KNOWLEDGE BASE: ${path.join(dir, 'knowledge')} holds notes the human curated for you. List it at the start of a task and read only what is relevant.`,
      ...(meta.secret ? [] : [`6. LESSONS (how the hive learns across sessions without re-reading them): after a non-trivial task write ONE short lesson to ${path.join(dir, 'lessons', '<slug>.md')} (update an existing one rather than duplicating): line 1 "# Title", line 2 one line saying when it applies, then 3-8 lines of steps and gotchas. Before unfamiliar work check the lesson index below and open ONLY a lesson that matches. Never load them all.`]),
      `Current roster: ${roster || 'just you'}. The live roster is always in ${this.p('registry.json')}.`,
    ];
    const learn = []; // memory snapshot, then lesson index: added last, and only while the prompt stays under PROMPT_MAX
    const mem = this.memorySnapshot(meta.id);
    if (mem.split('\n').some((l) => l.trim() && !/^[#_]/.test(l.trim()))) learn.push([`MEMORY SNAPSHOT (memory.md, ${Math.min(this.memory(meta.id).trim().length, MEMORY_MAX)}/${MEMORY_MAX} chars):`, mem]);
    const idx = meta.secret ? [] : this.lessonIndex();
    if (idx.length) learn.push([`LESSON INDEX (newest ${idx.length}; paths are under ${this.root}):`, ...idx]);
    if (meta.isGod) {
      lines.push(
        'You are the GOD / ORCHESTRATOR of this hive. Your job is to ORCHESTRATE, not to implement.',
        '(1) AWARENESS: know every agent (registry.json), every task (tasks.json) and all in-flight work; drain your inbox continually and answer other agents so the team runs autonomously.',
        '(2) DELEGATE: break the human\'s requests into tasks and dispatch them to agents via messages. Prefer an existing agent whose role fits; spawn a worker (spawn-requests/, see PROTOCOL.md) only when none fits.',
        'Write each dispatch as a contract: OBJECTIVE, OUTPUT, TOOLS/REFERENCES, BOUNDARIES + definition of done. Pass file paths, not pasted content.',
        `(3) You are the sole scribe of ${this.p('board.md')} and keep ${this.p('tasks.json')} accurate (set "assignee" when you dispatch).`,
        'SESSIONS AND FLOORS: every brief from the human is a session with its own floor in the office; its id arrives as "floor" in the brief. Put that "floor" on every dispatch message and every spawn request for that session so its sub-teams show up on that floor. Prefer the sub-team leads already on the floor. The brief also lists lessons from past sessions that look relevant: pass their paths to the workers they help, do not paste them.',
        'Escalate to the human (a message "to":"human") only for destructive actions, spending money, scope changes or unresolvable conflicts.',
        'CHAIN OF COMMAND: you report to the human, like a manager reports to their senior. Every other agent is your employee (or an employee of one of your managers) and reports up to you. Collect their reports, then send the human short status reports ("to":"human", "act":"inform", subject starting "Report:") at milestones, when blocked, and when done: done / in progress / risks / what you need from them.'
      );
      const staff = this.reports(meta.id);
      if (staff.length) lines.push(`Your direct reports: ${staff.map((a) => `${a.id} (${a.name})`).join(', ')}. Managers among them run their own reports; check ${this.p('registry.json')} for the full tree.`);
    } else {
      const boss = this.manager(meta.id);
      const staff = this.reports(meta.id);
      const direct = this.validManager(meta.id, meta.reportsTo) === 'human';
      lines.push(direct
        ? 'CHAIN OF COMMAND: you report DIRECTLY to the human (the user), not to the orchestrator. Send status updates, questions and your "done" message with "to":"human". The human assigns your tasks and manages you personally.'
        : `CHAIN OF COMMAND: you report to ${boss ? `${boss.id} (${boss.name})` : 'the orchestrator'}. Send status updates and your "done" message there. Peers may message you directly for collaboration; escalate ambiguous, cross-cutting or sign-off questions to your manager, and to "god" (the orchestrator) when your manager cannot decide.`);
      if (meta.secret) lines.push('SECRET OFFICE: you work privately for the human. Other agents cannot see you, and anything you send to another agent is delivered to the human instead. Research and plan; write findings and proposals to the human as act:"propose" (subject starting "Proposal:"), listing the exact tasks and which role should do each. Only the human can approve work: implementers start only after the human confirms.');
      if (staff.length) lines.push(`Your direct reports: ${staff.map((a) => `${a.id} (${a.name})`).join(', ')}. Delegate to them by message and consolidate their reports for your manager.`);
      lines.push('FLOORS: when a message you received carries a "floor" id, put the same "floor" on the messages and spawn requests you send about that work.');
      if (meta.lead) lines.push('You are a LEAD for your function. If your lane is overloaded, ask "god" for a worker: write a spawn request (see PROTOCOL.md) with "reportsTo": "' + meta.id + '".');
    }
    // The secret office runs on a small local model with a small context: it gets the one-line version.
    lines.push(...(meta.secret ? ['CODING METHOD: CAVEMEN (minimum tokens, terse reports) + PONYTAIL (YAGNI, smallest correct change).'] : [
      'CODING METHOD (every agent that writes code follows it; the orchestrator puts it in every code dispatch): CAVEMEN + PONYTAIL. Load the "caveman" and "ponytail" skills with the Skill tool if installed.',
      'CAVEMEN = minimum tokens for a correct result: TARGET > INSPECT > IMPLEMENT > TEST > VERIFY. Read only the files the task needs, use targeted searches, do not re-read unchanged files, do not scan the whole repo, plan in a few lines, then implement directly. Keep messages and reports terse: result, files changed, tests run, open risks.',
      'PONYTAIL (full) = smallest correct change: YAGNI (only what the task needs), reuse existing code first, standard library first, a new dependency only with a concrete reason, smallest working diff, fix root causes not symptoms, explicit readable code, no premature optimization or generalization, no unrelated refactors or formatting churn. Test behavior, run the smallest relevant test first, then broader ones.',
    ]));
    if (meta.instructions) lines.push('STANDING INSTRUCTIONS FOR YOUR ROLE:', meta.instructions);
    lines.push('Env vars available: AGENT_ID, AGENT_NAME, HIVE_ROOT, AGENT_DIR.');
    let total = lines.join('\n').length;
    for (const block of learn) { // the prompt is one command-line argument (Windows allows about 32k): never let memory or lessons push a spawn over it
      const n = block.join('\n').length + 1;
      if (total + n <= PROMPT_MAX) { lines.push(...block); total += n; }
    }
    return lines.join('\n');
  }

  // ---------- messaging ----------
  normalize(partial, from) {
    const act = ACTS.includes(partial.act) ? partial.act : 'inform';
    let hops = 0;
    if (partial.in_reply_to && this.hops.has(partial.in_reply_to)) hops = this.hops.get(partial.in_reply_to) + 1;
    const floor = this.getFloor(partial.floor) ? String(partial.floor) : (partial.in_reply_to && this.msgFloor.get(partial.in_reply_to)) || '';
    return {
      id: `${stamp()}-${rand()}`,
      conversation: partial.conversation || `conv-${rand()}`,
      in_reply_to: partial.in_reply_to || null,
      floor,
      from,
      to: String(partial.to || 'god'),
      act,
      subject: String(partial.subject || '').slice(0, 300),
      body: typeof partial.body === 'string' ? partial.body : JSON.stringify(partial.body ?? ''),
      hops,
      requires_reply: REPLY_ACTS.includes(act),
      needs_human: !!partial.needs_human,
      created_at: new Date().toISOString(),
    };
  }

  /** Resolve a "to" field into concrete recipient ids ('human' allowed). */
  resolve(to, from) {
    const key = String(to).trim().toLowerCase();
    const live = this.agents();
    if (key === 'human' || key === 'user') return ['human'];
    if (key === 'broadcast' || key === 'all') return live.filter((a) => a.id !== from && !a.secret).map((a) => a.id);
    if (key === 'god' || key === 'orchestrator') {
      const g = live.find((a) => a.isGod);
      return g ? [g.id] : ['human'];
    }
    const hit = live.find((a) => a.id === key) || live.find((a) => a.name.toLowerCase() === key);
    return hit && (!hit.secret || from === 'human') ? [hit.id] : []; // only the human can reach the secret office
  }

  inboxDir(id) { return id === 'human' ? this.p('human', 'inbox') : path.join(this.agentDir(id), 'inbox'); }

  deliverTo(msg, id) {
    const dir = this.inboxDir(id);
    if (!fs.existsSync(dir)) return false;
    writeJson(path.join(dir, `${msg.id}.json`), msg);
    return true;
  }

  /** Normalize + route one message. Returns [{msg, to}] deliveries. */
  send(partial, from) {
    const msg = this.normalize(partial, from);
    let targets = this.resolve(msg.to, from);
    const sender = from === 'human' ? null : this.getAgent(from);
    if (sender && sender.secret) { // the approval gate: nothing from the secret office reaches an agent until the human sends it on
      msg.secret = true;
      const held = targets.filter((t) => t !== 'human');
      if (held.length || !targets.length) {
        msg.subject = `[secret office, held for your approval${held.length ? `; was to ${held.join(', ')}` : ''}] ${msg.subject}`;
        msg.needs_human = true;
        targets = ['human'];
      }
    }
    let escalated = false;
    if (msg.hops > HOP_CAP) { targets = ['human']; escalated = true; msg.needs_human = true; }
    if (!targets.length) {
      // Unknown recipient: bounce to god (or to the human when god sent it / no god).
      const g = this.god();
      msg.subject = `[undeliverable to "${msg.to}"] ${msg.subject}`;
      targets = [g && g.id !== from ? g.id : 'human'];
    }
    const out = [];
    this.hops.set(msg.id, msg.hops);
    if (msg.floor) { // work on a floor puts the sender and the recipients on it
      this.msgFloor.set(msg.id, msg.floor);
      for (const t of new Set([from, ...targets])) this.joinFloor(t, msg.floor);
    }
    for (const t of targets) if (this.deliverTo(msg, t)) out.push({ msg, to: t });
    this.log({ type: 'message', id: msg.id, from, to: targets, act: msg.act, subject: msg.subject, hops: msg.hops, floor: msg.floor || undefined, escalated });
    return out;
  }

  /** Drain every outbox once. Returns all deliveries made. */
  routeOnce() {
    const deliveries = [];
    for (const a of this.agents()) {
      const outbox = path.join(this.agentDir(a.id), 'outbox');
      for (const f of listJson(outbox)) {
        const file = path.join(outbox, f);
        let partial;
        try {
          partial = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
        } catch (e) {
          // Possibly mid-write by the agent: retry next tick unless it is stale.
          let age = 0;
          try { age = Date.now() - fs.statSync(file).mtimeMs; } catch {}
          if (age > 10000) {
            fs.mkdirSync(path.join(outbox, '.bad'), { recursive: true });
            try { fs.renameSync(file, path.join(outbox, '.bad', f)); } catch {}
            this.log({ type: 'bad-message', agent: a.id, file: f, error: String(e.message) });
          }
          continue;
        }
        const list = Array.isArray(partial) ? partial : [partial];
        for (const m of list) if (m && typeof m === 'object') deliveries.push(...this.send(m, a.id));
        try { fs.unlinkSync(file); } catch {}
      }
    }
    return deliveries;
  }

  unread(id) {
    const dir = this.inboxDir(id);
    return listJson(dir).map((f) => {
      const m = readJson(path.join(dir, f), null);
      return m ? { ...m, _file: f } : null;
    }).filter(Boolean);
  }

  markDone(id, file) {
    const dir = this.inboxDir(id);
    const base = path.basename(file);
    try { fs.renameSync(path.join(dir, base), path.join(dir, '.done', base)); return true; } catch { return false; }
  }

  // ---------- spawn requests (god -> harness) ----------
  takeSpawnRequests() {
    const dir = this.p('spawn-requests');
    const out = [];
    for (const f of listJson(dir)) {
      const file = path.join(dir, f);
      const req = readJson(file, null);
      if (!req) {
        let age = 0;
        try { age = Date.now() - fs.statSync(file).mtimeMs; } catch {}
        if (age > 10000) this.finishSpawnRequest(f, false, 'invalid JSON');
        continue;
      }
      out.push({ file: f, req });
    }
    return out;
  }

  finishSpawnRequest(f, ok, reason) {
    const dir = this.p('spawn-requests');
    const dest = path.join(dir, ok ? '.done' : '.failed', f);
    try { fs.renameSync(path.join(dir, f), dest); } catch {}
    if (!ok && reason) { try { fs.writeFileSync(dest + '.reason.txt', reason, 'utf8'); } catch {} }
    this.log({ type: ok ? 'spawn-request-done' : 'spawn-request-failed', file: f, reason: reason || '' });
  }

  // ---------- shared surfaces ----------
  log(ev) {
    const entry = { ts: new Date().toISOString(), ...ev };
    fs.appendFileSync(this.p('log.jsonl'), JSON.stringify(entry) + '\n', 'utf8');
    if (this.onLog) this.onLog(entry);
  }
  readLog(n = 200) {
    let text = '';
    try { text = fs.readFileSync(this.p('log.jsonl'), 'utf8'); } catch { return []; }
    const lines = text.trim() ? text.trim().split('\n') : [];
    return lines.slice(-n).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  }
  tasks() { const t = readJson(this.p('tasks.json'), []); return Array.isArray(t) ? t : (t.tasks || []); }
  saveTasks(tasks) { writeJson(this.p('tasks.json'), tasks); }
  board() { try { return fs.readFileSync(this.p('board.md'), 'utf8'); } catch { return ''; } }
  saveBoard(text) { atomicWrite(this.p('board.md'), text); }
  memory(id) { try { return fs.readFileSync(path.join(this.agentDir(id), 'memory.md'), 'utf8'); } catch { return ''; } }

  searchMemory(q) {
    const needle = String(q || '').toLowerCase().trim();
    if (!needle) return [];
    const hits = [];
    for (const a of this.agents({ includeArchived: true })) {
      this.memory(a.id).split('\n').forEach((text, i) => {
        if (text.toLowerCase().includes(needle)) hits.push({ agent: a.id, name: a.name, line: i + 1, text });
      });
    }
    for (const l of this.lessons()) {
      l.text.split('\n').forEach((text, i) => {
        if (text.toLowerCase().includes(needle)) hits.push({ agent: l.agent, name: `${l.name} / lesson ${l.file}`, line: i + 1, text });
      });
    }
    return hits.slice(0, 300);
  }
}

module.exports = { Hive, HOP_CAP, MEMORY_MAX, LESSON_INDEX_MAX, FLOOR_THEMES, slug, readJson, writeJson, atomicWrite };
