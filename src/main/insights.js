'use strict';
// Numbers and rules for the UI: project progress, token usage per agent, and the auto-approval rule.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ---------- progress: the "| M1 | name | status |" table of IMPLEMENTATION_PLAN.md ----------
function parsePlan(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\|\s*(M\d+)\s*\|([^|]+)\|([^|]+)\|/);
    if (!m || out.some((x) => x.id === m[1])) continue;
    const note = m[3].replace(/\*/g, '').trim();
    const state = /^done/i.test(note) ? 'done' : /^(in progress|doing|started)/i.test(note) ? 'doing' : /^blocked/i.test(note) ? 'blocked' : 'planned';
    out.push({ id: m[1], name: m[2].trim(), state, note });
  }
  return out;
}

function progress(dir, tasks = []) {
  let text = '';
  try { if (dir) text = fs.readFileSync(path.join(dir, 'IMPLEMENTATION_PLAN.md'), 'utf8'); } catch { /* no plan yet */ }
  const milestones = parsePlan(text);
  const done = milestones.filter((m) => m.state === 'done').length;
  return { milestones, done, total: milestones.length, percent: milestones.length ? Math.round((done / milestones.length) * 100) : null, tasks };
}

// ---------- token usage from Claude Code transcripts (read incrementally, usage fields only) ----------
class TokenMeter {
  constructor(root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects')) {
    this.root = root;
    this.files = new Map(); // file -> { offset, rest }
    this.sessions = new Map(); // sessionId -> { files, scanned, messages: Map(id -> usage) }
  }

  list(sessionId) {
    const out = [];
    let dirs = [];
    try { dirs = fs.readdirSync(this.root); } catch { return out; }
    for (const d of dirs) {
      const main = path.join(this.root, d, `${sessionId}.jsonl`);
      if (fs.existsSync(main)) out.push(main);
      const sub = path.join(this.root, d, sessionId, 'subagents'); // advisors and sub-agents
      try { for (const f of fs.readdirSync(sub)) if (f.endsWith('.jsonl')) out.push(path.join(sub, f)); } catch { /* none */ }
    }
    return out;
  }

  read(file, messages) {
    const state = this.files.get(file) || { offset: 0, rest: Buffer.alloc(0) };
    let size = 0;
    try { size = fs.statSync(file).size; } catch { return; }
    if (size <= state.offset) return;
    const buf = Buffer.alloc(size - state.offset);
    const fd = fs.openSync(file, 'r');
    try { fs.readSync(fd, buf, 0, buf.length, state.offset); } finally { fs.closeSync(fd); }
    const all = Buffer.concat([state.rest, buf]);
    const end = all.lastIndexOf(10) + 1; // keep a half-written last line for next time
    this.files.set(file, { offset: size, rest: all.subarray(end) });
    for (const line of all.subarray(0, end).toString('utf8').split('\n')) {
      if (!line.includes('"usage"')) continue;
      try {
        const m = JSON.parse(line).message;
        if (m && m.usage && m.id) messages.set(m.id, m.usage); // one API message is written once per block
      } catch { /* not JSON */ }
    }
  }

  usage(sessionId) {
    if (!/^[\w-]+$/.test(sessionId || '')) return null;
    const s = this.sessions.get(sessionId) || { files: [], scanned: 0, messages: new Map() };
    this.sessions.set(sessionId, s);
    if (Date.now() - s.scanned > 30000 || !s.files.length) { s.files = this.list(sessionId); s.scanned = Date.now(); }
    for (const f of s.files) this.read(f, s.messages);
    if (!s.messages.size) return null;
    const t = { fresh: 0, cacheRead: 0 };
    for (const u of s.messages.values()) {
      t.fresh += (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
      t.cacheRead += u.cache_read_input_tokens || 0;
    }
    return t;
  }
}

// ---------- auto-approval: a fixed rule, never a model's judgement ----------
const WRITE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep']);
// Test and lint only. Git is deliberately absent: every git command goes to the human.
const ARG = String.raw`(?: (?:-q|-x|(?![-/])(?![^ ]*\.\.)[\w./-]+))*`;
const COMMANDS = [
  'npm test',
  String.raw`(?:\.venv/Scripts/python(?:\.exe)? -m |\.venv/bin/python -m |python -m )?pytest`,
  String.raw`(?:\.venv/Scripts/python(?:\.exe)? -m |\.venv/bin/python -m |python -m )?ruff check`,
].map((c) => new RegExp(`^${c}${ARG}$`));

function real(p) { // resolves links and short names, also for a file that does not exist yet
  const tail = [];
  let cur = path.resolve(p);
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...tail); } catch { /* climb */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    tail.unshift(path.basename(cur));
    cur = up;
  }
}

function within(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel)) ? rel : null;
}

// Git internals, agent permission/hook settings and secret files always go to the human.
const guarded = (rel) => rel.split(path.sep).some((s) => /^(\.git|\.claude|\.mcp\.json|\.env.*)$/i.test(s) || /[:~]|[. ]$/.test(s));

/** Split a command into words and operators, or null when it uses anything we do not judge. */
function tokens(cmd) {
  const out = [];
  let i = 0;
  while (i < cmd.length) {
    const rest = cmd.slice(i);
    const space = rest.match(/^[ \t]+/);
    if (space) { i += space[0].length; continue; }
    if (rest.startsWith('||')) return null;
    const op = rest.match(/^(?:2>&1|2>\/dev\/null|&&|;|\|)/);
    if (op) { if (!op[0].startsWith('2>')) out.push({ op: op[0] }); i += op[0].length; continue; }
    let word = '', quoted = false;
    while (i < cmd.length && !/[ \t;|&]/.test(cmd[i])) {
      const c = cmd[i];
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < cmd.length && cmd[j] !== c) { if (c === '"' && cmd[j] === '\\') j += 1; j += 1; }
        if (j >= cmd.length) return null;
        const inner = cmd.slice(i + 1, j);
        if (c === '"' && /[$`]/.test(inner)) return null;
        word += inner; quoted = true; i = j + 1;
      } else if (/[$`<>()\\{}\r\n#]/.test(c)) return null;
      else { word += c; i += 1; }
    }
    if (!word && !quoted) return null;
    out.push({ word, quoted });
  }
  return out;
}

const FLAGS = {
  cat: /^-[nA]+$/, ls: /^-[1alhtrS]+$/, wc: /^-[lwc]+$/, sha256sum: /^(?!)/,
  head: /^-(?:n|c|\d+)$/, tail: /^-(?:n|c|\d+)$/, grep: /^(?:-[nriIlcEFhHwov]+|-[ABC]\d*|--include=[\w.*-]+)$/,
};
const TAKES_NUMBER = { head: /^-[nc]$/, tail: /^-[nc]$/, grep: /^-[ABC]$/ };

/** A read-only command: known flags only, and every file named must be inside the project. */
function readOnly(name, args, { piped, ok, root, dir }) {
  if (name === 'echo') return !piped;
  if (name === 'sed') { // only printing a range of lines
    return args.length >= 2 && args[0].word === '-n' && /^\d+(,\d+)?p$/.test(args[1].word) && args.slice(2).every((x) => ok(x.word)) && (piped || args.length > 2);
  }
  const flags = FLAGS[name];
  if (!flags) return false;
  const paths = [];
  let recursive = false, patternSeen = false;
  for (let i = 0; i < args.length; i++) {
    const { word, quoted } = args[i];
    if (!quoted && word.startsWith('-') && word.length > 1) {
      if (!flags.test(word)) return false;
      if (name === 'grep' && /^-[a-zA-Z]*r/.test(word)) recursive = true;
      if (TAKES_NUMBER[name] && TAKES_NUMBER[name].test(word) && /^\d+$/.test((args[i + 1] || {}).word || '')) i += 1;
      continue;
    }
    if (name === 'grep' && !patternSeen) { patternSeen = true; continue; }
    if (!quoted && /(^|\/)\.[^/]*[*?[]/.test(word)) return false; // a glob could pick up .env
    paths.push(word);
  }
  if (!paths.every((p) => ok(p))) return false;
  // Searching the whole project root would read .env files, so a recursive search names a sub-folder.
  if (recursive && !piped && (!paths.length || paths.some((p) => real(path.resolve(dir, p)) === root))) return false;
  return piped || paths.length > 0 || name === 'ls';
}

// "cd <project> && <test or read command> | tail -n ; echo ...": every part must pass on its own.
function commandOk(cmd, root, base, ok) {
  if (/\.env/i.test(cmd)) return false;
  const list = tokens(cmd);
  if (!list || !list.length) return false;
  let dir = base, ran = 0, part = [], piped = false;
  for (const t of [...list, { op: ';' }]) {
    if (!t.op) { part.push(t); continue; }
    if (!part.length) { if (t.op === ';') continue; return false; }
    const [head, ...args] = part;
    const name = head.word;
    const inside = (p) => ok(path.resolve(dir, p));
    if (name === 'cd' && !piped && t.op !== '|') {
      if (args.length !== 1 || !path.isAbsolute(args[0].word) || !ok(args[0].word)) return false;
      dir = args[0].word;
    } else if (!piped && COMMANDS.some((re) => re.test(part.map((x) => x.word).join(' ').replace(/^\.\//, '')))) ran += 1;
    else if (readOnly(name, args, { piped, ok: inside, root, dir })) ran += name === 'echo' ? 0 : 1;
    else return false;
    piped = t.op === '|';
    part = [];
  }
  return ran > 0;
}

/** True when this tool call may run without asking the human, for a project folder `folder`. */
function autoApprove({ folder, tool, input = {}, cwd, deny = [], home = os.homedir() }) {
  if (!folder || !path.isAbsolute(folder)) return false;
  const root = real(folder);
  if (path.dirname(root) === root || within(root, real(home)) !== null) return false; // never a drive or the home folder
  const base = cwd || root;
  const ok = (p) => {
    if (typeof p !== 'string' || !p) return false;
    const target = real(path.resolve(base, p));
    const rel = within(root, target);
    return rel !== null && !guarded(rel) && !deny.some((d) => within(real(d), target) !== null);
  };
  if (WRITE_TOOLS.has(tool)) return ok(input.file_path || input.notebook_path);
  if (READ_TOOLS.has(tool)) {
    const pattern = String((tool === 'Glob' ? input.pattern : input.glob) || '');
    if (/\.\.|^[\\/]|:|\.env/i.test(pattern)) return false;
    return ok(tool === 'Read' ? input.file_path : input.path || base);
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(input.command || '').trim();
    return ok(base) && commandOk(cmd, root, base, ok);
  }
  return false;
}

module.exports = { parsePlan, progress, TokenMeter, autoApprove };
