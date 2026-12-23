'use strict';
// Control API: lets the Claude Code plugin (claude-plugin/) manage the running app over loopback.
// Operations reuse the app's IPC handlers. Deliberately absent, so a chat can never do them:
// answering permission prompts, typing into terminals, settings, secret office decisions,
// full autonomy and custom commands.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { EFFORTS, MODEL_RE } = require('./agents');

const ENGINES = ['claude', 'local', 'codex', 'gemini', 'copilot'];
const FIELDS = ['id', 'name', 'role', 'provider', 'model', 'effort', 'autonomy', 'reportsTo', 'cwd', 'isGod', 'floors', 'status', 'ask', 'lastTool', 'error', 'unread'];
const ACTIONS = { start: 'agent:start', stop: 'agent:stop', fresh: 'agent:fresh', archive: 'agent:remove' };
const READ_ONLY = new Set(['refresh', 'list', 'profile', 'inbox', 'tasks', 'activity']);

const controlFile = () => path.join(process.env.HIVEDESK_HOME || path.join(os.homedir(), '.hivedesk'), 'control.json');
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
function fail(message) { throw new Error(message); }
function checked(r) { if (r && r.ok === false) fail(r.error || 'failed'); return r; }

/** `call(channel, ...args)` runs an IPC handler; `hive()` returns the current hive. */
function createOps({ call, hive }) {
  const secretIds = () => new Set(hive().agents({ includeArchived: true }).filter((a) => a.secret).map((a) => a.id));
  // Secret office agents are managed in the app only: to this API they do not exist.
  const find = (ref) => {
    const key = String(ref || '').trim().toLowerCase();
    const live = hive().agents().filter((a) => !a.secret);
    const hit = key === 'god' ? live.find((a) => a.isGod) : live.find((a) => a.id === key) || live.find((a) => a.name.toLowerCase() === key);
    return hit || fail(`No agent called "${ref}".`);
  };
  const manager = (ref) => (ref === 'human' ? 'human' : ref === 'god' || !ref ? '' : find(ref).id);
  const folder = (dir) => (!dir || path.isAbsolute(dir) ? dir || '' : fail('cwd must be an absolute path.'));

  /** Validate the editable agent fields. `provider` decides what each autonomy level really allows. */
  function fields(args, provider) {
    const out = pick(args, ['name', 'role', 'instructions', 'model', 'effort', 'autonomy']);
    for (const k of Object.keys(out)) out[k] = String(out[k]);
    if (out.name !== undefined && !(out.name = out.name.trim().slice(0, 40))) fail('Name cannot be empty.');
    if (out.model && (!MODEL_RE.test(out.model) || out.model.startsWith('-'))) fail('That is not a valid model name.');
    if (out.effort && !EFFORTS.includes(out.effort)) fail(`Effort must be one of: ${EFFORTS.join(', ')}.`);
    if (out.autonomy !== undefined && !['ask', 'edits'].includes(out.autonomy)) fail('Autonomy from a chat can be "ask" or "edits". Full auto is only set in the Hivedesk app.');
    // Gemini has no "accept edits" mode: anything but "ask" launches it with --yolo.
    if (provider === 'gemini' && out.autonomy === 'edits') fail('Gemini has no "edits" level (it would run full auto). Use "ask".');
    return out;
  }

  const view = (a) => pick(a, FIELDS);
  const visibleInbox = async () => (await call('hive:human')).filter((m) => !m.secret);

  // A brief to the orchestrator is a session: it gets its own floor in the office, like a brief typed in the app.
  async function openSession(god, { subject, body, conversation, cwd }) {
    const text = String(body || '').trim();
    if (!text) fail('The message is empty.');
    const r = checked(await call('session:start', { brief: text, title: String(subject || text).split('\n')[0].slice(0, 60), cwd: folder(cwd), conversation }));
    return { to: god.id, delivered: 1, floor: r.floor.id, n: r.floor.n, title: r.floor.title, theme: r.floor.theme, recalledLessons: r.recalled };
  }

  return {
    async refresh() { await call('window:reload'); return { refreshed: true }; },
    async list() {
      const { presets } = await call('state:get');
      return {
        agents: (await call('agents:list')).filter((a) => !a.secret).map(view),
        floors: (await call('floors:list')).map((f) => pick(f, ['id', 'n', 'title', 'theme'])),
        presets: Object.entries(presets).filter(([, p]) => !p.secret).map(([id, p]) => ({ id, name: p.name, role: p.role })),
      };
    },
    async profile({ id }) {
      const a = find(id);
      const full = (await call('agents:list')).find((x) => x.id === a.id);
      return { ...view(full), instructions: a.instructions, memory: String(await call('hive:memory', a.id)).slice(-8000), knowledge: await call('kb:list', a.id) };
    },
    async hire(args) {
      const cwd = folder(args.cwd);
      if (args.presets && args.presets.length) {
        const { presets } = await call('state:get');
        const bad = args.presets.find((p) => !Object.hasOwn(presets, p) || presets[p].secret);
        if (bad) fail(`Unknown preset "${bad}".`);
        return checked(await call('team:hire', { wanted: args.presets, cwd }));
      }
      if (!args.name) fail('Give a name, or one or more presets.');
      const provider = args.provider || 'claude';
      if (!ENGINES.includes(provider)) fail(`Engine must be one of: ${ENGINES.join(', ')}.`);
      const input = { autonomy: provider === 'gemini' ? 'ask' : 'edits', ...fields(args, provider), provider, cwd };
      if (args.reportsTo) input.reportsTo = manager(args.reportsTo) || undefined;
      if (args.objective) input.objective = String(args.objective);
      const r = await call('agent:create', input);
      return { id: r.agent.id, name: r.agent.name, started: r.ok, error: r.error || null };
    },
    async update(args) {
      const a = find(args.id);
      const patch = fields(args, a.provider);
      if (args.reportsTo !== undefined) patch.reportsTo = manager(args.reportsTo);
      if (!Object.keys(patch).length) fail('Nothing to change.');
      return pick(checked(await call('agent:update', a.id, patch)), ['applied', 'needsRestart']);
    },
    async state({ id, action, force }) {
      const a = find(id);
      if (!Object.hasOwn(ACTIONS, action)) fail(`Action must be one of: ${Object.keys(ACTIONS).join(', ')}.`);
      if (action === 'archive' && a.isGod) fail('The orchestrator can only be archived in the app.');
      if (action === 'archive' && !force) { // archiving a busy agent loses its work in progress
        const live = (await call('agents:list')).find((x) => x.id === a.id) || {};
        if (live.status === 'working' || live.status === 'waiting' || live.unread) fail(`${a.name} is mid-task or has ${live.unread || 0} unread message(s). Ask the user, then pass force=true.`);
      }
      checked(await call(ACTIONS[action], a.id));
      return { id: a.id, action };
    },
    async kill({ id, confirm }) {
      const a = find(id);
      if (confirm !== a.name) fail(`Killing is permanent. Pass confirm="${a.name}" once the user has agreed.`);
      return pick(checked(await call('agent:kill', a.id)), ['name', 'removed']);
    },
    async theme({ floor, theme }) {
      if (!theme) fail('Give a theme id.');
      if (String(floor || 'lobby') === 'lobby') return { lobby: checked(await call('lobby:theme', String(theme))).theme };
      const hit = (await call('floors:list')).find((f) => f.id === String(floor));
      if (!hit) fail(`No floor "${floor}". Floors: ${(await call('floors:list')).map((f) => f.id).join(', ') || 'none yet'}.`);
      return pick(checked(await call('floor:setTheme', hit.id, String(theme))).floor, ['id', 'title', 'theme']);
    },
    async send({ to, subject, body, conversation, newFloor, cwd }) {
      if (to !== 'broadcast') { const hit = find(to); if (hit.isGod && newFloor !== false) return openSession(hit, { subject, body, conversation, cwd }); }
      const target = to === 'broadcast' ? 'broadcast' : find(to).id;
      if (!String(body || '').trim()) fail('The message is empty.');
      const delivered = await call('hive:send', { to: target, act: 'request', subject: String(subject || body).split('\n')[0].slice(0, 120), body: String(body), conversation });
      return delivered ? { to: target, delivered } : fail('Nobody received the message.');
    },
    async inbox() {
      const all = await call('hive:human');
      return {
        messages: all.filter((m) => !m.secret).map((m) => ({ file: m._file, ...pick(m, ['from', 'act', 'subject', 'body', 'conversation', 'created_at']) })),
        heldForApprovalInApp: all.filter((m) => m.secret).length,
      };
    },
    async ack({ file }) {
      if (!(await visibleInbox()).some((m) => m._file === file)) fail('No such message.');
      return { done: await call('hive:humanDone', file) };
    },
    async tasks() { return call('hive:tasks'); },
    async taskSave(args) {
      const patch = pick(args, ['title', 'status', 'assignee', 'notes']);
      if (patch.status && !['todo', 'doing', 'blocked', 'done'].includes(patch.status)) fail('Status must be todo, doing, blocked or done.');
      if (patch.assignee) patch.assignee = find(patch.assignee).id;
      const tasks = await call('hive:tasks');
      let task = args.id ? tasks.find((t) => t.id === args.id) || fail(`No task "${args.id}".`) : null;
      if (task) Object.assign(task, patch);
      else {
        if (!patch.title) fail('A new task needs a title.');
        task = { id: `t-${crypto.randomBytes(3).toString('hex')}`, status: 'todo', assignee: '', notes: '', ...patch };
        tasks.push(task);
      }
      await call('hive:saveTasks', tasks);
      return task;
    },
    async activity({ what }) {
      if (what === 'board') return call('hive:board');
      const hidden = secretIds();
      return (await call('hive:log', 100)).filter((e) => ![e.agent, e.from, ...(Array.isArray(e.to) ? e.to : [])].some((x) => hidden.has(x)));
    },
    async knowledge({ id, name, text }) {
      const a = find(id);
      if (text !== undefined) return checked(await call('kb:write', a.id, name, String(text)));
      if (name) return (await call('kb:read', a.id, name)) ?? fail('No such note.');
      return call('kb:list', a.id);
    },
  };
}

/** Listen on a random loopback port and publish {port, token} where the plugin looks for it. */
function startControl({ call, hive, onChange }) {
  const ops = createOps({ call, hive });
  // Its own token, never the hook token (every agent can read that one) and never in the environment.
  const token = crypto.randomBytes(32).toString('hex');
  const expected = Buffer.from(`Bearer ${token}`);
  const file = controlFile();
  const server = http.createServer((req, res) => {
    const got = Buffer.from(req.headers.authorization || '');
    if (req.method !== 'POST' || req.url !== '/api' || got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) { res.writeHead(404); res.end(); return; }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      let out;
      try {
        const { op, args } = JSON.parse(body);
        if (!Object.hasOwn(ops, op)) fail('Unknown operation.');
        out = { ok: true, result: await ops[op](args || {}) };
        const wrote = !READ_ONLY.has(op) && !(op === 'knowledge' && args.text === undefined);
        if (wrote && onChange) onChange(op);
      } catch (e) { out = { ok: false, error: e.message }; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify({ port: server.address().port, token, pid: process.pid }), { mode: 0o600 });
      } catch (e) { server.close(); reject(e); return; }
      resolve({
        close() {
          server.close();
          try { if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file); } catch { /* already gone */ }
        },
      });
    });
  });
}

module.exports = { createOps, startControl, controlFile };
