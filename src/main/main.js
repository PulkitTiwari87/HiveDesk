'use strict';
// Electron main process: owns the hive, the agents, the hook server, the
// router loop and the single git committer. The renderer only talks via IPC.

const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { Hive, MEMORY_MAX, readJson, writeJson } = require('./hive');
const { AgentManager, PROVIDERS, resolveCommand } = require('./agents');
const { Mirror } = require('./mirror');
const { mergedPresets, planTeam, PRODUCTION_TEAM, RESEARCH_TEAM, WORKFLOW, PLAYBOOK } = require('./presets');
const localmodel = require('./localmodel');
const { startControl } = require('./control');
const { THEME_IDS } = require('../renderer/seasons');
const claudeApp = require('./connect');
const mirror = new Mirror();

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const DEFAULT_SETTINGS = {
  workspace: path.join(app.getPath('documents'), 'Hivedesk'),
  autoGod: true,
  godName: 'Orion',
  godProvider: 'claude',
  godAutonomy: 'edits',
  godModel: '',
  restoreAgents: true,
  gitCommit: true,
  lobbyTheme: 'auto', // the Lobby's look: "auto" follows the calendar (season or holiday), or any theme id (see renderer/seasons.js)
  presetOverrides: {}, // { <presetId>: { name, role, model, effort, autonomy, instructions, reportsTo } }
  localModel: { ...localmodel.DEFAULTS }, // optional: Claude Code against a local Ollama model
};
let settings = { ...DEFAULT_SETTINGS, ...readJson(settingsFile(), {}) };
settings.localModel = { ...localmodel.DEFAULTS, ...(settings.localModel || {}) };
if (process.env.HIVEDESK_WORKSPACE) settings.workspace = process.env.HIVEDESK_WORKSPACE; // used by tests

let win = null;
let hive = null;
let agents = null;
let hookServer = null;
let hookPort = 0;
const hookToken = crypto.randomBytes(16).toString('hex');
const timers = [];

function send(channel, ...args) {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return;
  try { win.webContents.send(channel, ...args); } catch { /* window is closing */ }
}

// ---------------- single git committer ----------------
let gitAvailable = null;
let commitTimer = null;
let committing = Promise.resolve();
function git(args) {
  const cwd = hive.root;
  return new Promise((resolve) => execFile('git', args, { cwd, windowsHide: true }, (err, stdout) => resolve({ ok: !err, out: String(stdout || '') })));
}
async function gitInit() {
  if (!settings.gitCommit) return;
  gitAvailable = await new Promise((r) => execFile('git', ['--version'], { windowsHide: true }, (e) => r(!e)));
  if (!gitAvailable) return;
  if (!fs.existsSync(path.join(hive.root, '.git'))) {
    await git(['init', '-q']);
    await git(['config', 'user.name', 'Hivedesk']);
    await git(['config', 'user.email', 'hive@hivedesk.local']);
  }
}
function scheduleCommit(reason) {
  if (!settings.gitCommit || !gitAvailable) return;
  clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    committing = committing.then(async () => {
      await git(['add', '-A']);
      await git(['commit', '-q', '-m', reason || 'hive update']);
    });
  }, 3000);
}

// ---------------- hook server (Claude Code hooks -> harness) ----------------
function startHookServer() {
  return new Promise((resolve) => {
    hookServer = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const m = url.pathname.match(/^\/hook\/([a-z0-9-]+)$/);
      if (req.method !== 'POST' || !m || url.searchParams.get('t') !== hookToken) { res.writeHead(404); res.end(); return; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
      req.on('end', () => {
        let payload = {};
        try { payload = JSON.parse(body || '{}'); } catch {}
        let out = {};
        try { out = agents.onHook(m[1], payload) || {}; } catch (e) { console.error('hook', e); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      });
    });
    hookServer.listen(0, '127.0.0.1', () => { hookPort = hookServer.address().port; resolve(); });
  });
}
const hookUrl = (id) => `http://127.0.0.1:${hookPort}/hook/${id}?t=${hookToken}`;

// ---------------- hive bootstrap ----------------
function agentView(a) {
  return { ...a, ...agents.info(a.id), unread: hive.unread(a.id).length };
}

function ensureGod() {
  if (!settings.autoGod || hive.god()) return;
  hive.addAgent({
    id: 'orion',
    name: settings.godName || 'Orion',
    role: 'Orchestrator and manager. Runs the team, delegates work, tracks tasks, reports to the human.',
    provider: settings.godProvider,
    autonomy: settings.godAutonomy,
    model: settings.godModel,
    cwd: settings.workspace,
    isGod: true,
  });
}

// Local-model agents need the Ollama server up first (started on demand, only when the local model is enabled).
async function startAgent(meta, opts) {
  if (meta.provider === 'local' && settings.localModel.enabled) {
    const s = await localmodel.ensureServer(settings.localModel);
    if (!s.ok) return agents.failed(meta.id, s.error);
  }
  return agents.start(meta, opts);
}

// A session is one brief to the orchestrator and gets its own floor in the office. The orchestrator works on every floor.
function newFloor(brief, title, cwd) {
  const f = hive.createFloor({ title: title || String(brief).trim().split('\n')[0], cwd });
  hive.joinFloor(hive.god().id, f.id);
  return f;
}
// Send the brief to the orchestrator with the floor id and the few past lessons that match it (keyword recall, one line each, no history replay).
function briefGod(floor, subject, text, conversation) {
  const g = hive.god();
  const lessons = hive.recallLessons(text, 3);
  const recall = lessons.length ? `\n\nLessons from past sessions that look relevant (open one only if it helps; give the path to the worker it helps):\n${lessons.map((l) => `- ${l.rel}: ${l.title}${l.desc ? ` | ${l.desc}` : ''}`).join('\n')}` : '';
  hive.send({ to: g.id, act: 'request', floor: floor.id, conversation, subject, body: `SESSION ${floor.n}, floor "${floor.id}". Put "floor":"${floor.id}" on every dispatch and spawn request for this work.\n\n${text}${recall}` }, 'human');
  agents.maybeWake(g.id);
  send('agents:changed');
  return lessons.length;
}

// Hire the presets in `wantList` that are not hired yet (managers first); `reportsTo` falls back to the orchestrator.
function hirePresets(wantList, dir, floor) {
  const g = hive.god();
  const presets = mergedPresets(settings.presetOverrides);
  const idOf = new Map(hive.agents().filter((a) => a.presetId).map((a) => [a.presetId, a.id]));
  const hired = [];
  for (const h of planTeam(hive.agents(), presets, wantList)) {
    let mgr = h.reportsTo;
    if (String(mgr).startsWith('preset:')) mgr = idOf.get(mgr.slice(7)) || (g && g.id); // manager not in this batch
    const { id: _templateId, ...tpl } = presets[h.presetId]; // never reuse the template id: addAgent would overwrite an archived agent with it
    const meta = hive.addAgent({ ...tpl, presetId: h.presetId, reportsTo: mgr, cwd: dir, floor });
    idOf.set(h.presetId, meta.id);
    startAgent(meta);
    hired.push(meta.name);
  }
  return { hired, idOf, presets };
}

function boot() {
  fs.mkdirSync(settings.workspace, { recursive: true });
  hive = new Hive(path.join(settings.workspace, 'hive'));
  hive.init();
  hive.onLog = (ev) => send('hive:log', ev);
  agents = new AgentManager({ hive, hookUrl, workspace: settings.workspace, localModel: () => (settings.localModel.enabled ? { baseUrl: settings.localModel.baseUrl, model: settings.localModel.name } : null) });
  agents.on('data', (id, d) => send('pty:data', id, d));
  agents.on('status', (id, info) => {
    send('agent:status', id, info);
    if (info.status === 'idle') setTimeout(() => agents.maybeWake(id), 300);
  });
  agents.on('tool', (id, tool) => send('agent:tool', id, tool));
  hive.log({ type: 'app-start', version: app.getVersion() });
  gitInit().then(() => scheduleCommit('app start'));
  ensureGod();
  const toStart = settings.restoreAgents ? hive.agents() : hive.agents().filter((a) => a.isGod);
  for (const a of toStart) startAgent(a, { resume: true });
  timers.push(setInterval(routerTick, 1000));
  timers.push(setInterval(spawnTick, 2000));
}

function shutdownHive() {
  timers.splice(0).forEach(clearInterval);
  if (agents) agents.stopAll();
}

// Router: drain outboxes, deliver, animate, wake recipients.
function routerTick() {
  let deliveries = [];
  try { deliveries = hive.routeOnce(); } catch (e) { console.error('router', e); }
  if (!deliveries.length) return;
  for (const { msg, to } of deliveries) {
    send('hive:message', { id: msg.id, from: msg.from, to, act: msg.act, subject: msg.subject });
    if (to === 'human') send('human:new', msg);
    else agents.maybeWake(to);
  }
  scheduleCommit(`route ${deliveries.length} message(s)`);
}

// Spawn requests written by god.
const spawning = new Set(); // requests whose agent is still starting (a local model can take a while): never spawn twice
function spawnTick() {
  for (const { file, req } of hive.takeSpawnRequests()) {
    if (spawning.has(file)) continue;
    spawning.add(file);
    if (!req.objective) { hive.finishSpawnRequest(file, false, 'missing "objective"'); continue; }
    const meta = hive.addAgent({
      name: req.name || `Worker ${hive.agents().length}`,
      role: req.role || String(req.objective).slice(0, 120),
      provider: PROVIDERS[req.provider] ? req.provider : 'claude',
      model: req.model || '',
      autonomy: req.autonomy || 'edits',
      cwd: req.cwd || settings.workspace,
      command: req.command || '',
      reportsTo: req.reportsTo, // validated by the hive: unknown or looping managers fall back to god
      floor: req.floor, // unknown floors are ignored; without one the worker joins its manager's floors
    });
    const g = hive.god();
    hive.send({ to: meta.id, act: 'request', floor: req.floor, subject: 'Your assignment', body: String(req.objective) }, g ? g.id : 'human');
    startAgent(meta).then((r) => {
      spawning.delete(file);
      hive.finishSpawnRequest(file, r.ok, r.error);
      send('agents:changed');
      scheduleCommit(`spawn ${meta.id}`);
    });
  }
}

// ---------------- window ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 920, minWidth: 1000, minHeight: 640,
    backgroundColor: '#14161c',
    title: 'Hivedesk',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // Opt-in visual check: HIVEDESK_SCREENSHOT=<file.png> captures the window and quits.
  if (process.env.HIVEDESK_SCREENSHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.HIVEDESK_TAB) await win.webContents.executeJavaScript(`document.querySelector('#tabs [data-tab="${process.env.HIVEDESK_TAB}"]').click()`).catch(() => {});
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.HIVEDESK_SCREENSHOT, img.toPNG());
        app.quit();
      }, 1500);
    }, Number(process.env.HIVEDESK_SCREENSHOT_DELAY || 6000)));
  }
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------------- IPC ----------------
// Handlers are kept by channel so the control API (Claude Code plugin) runs the same code as the UI.
const handlers = new Map();
const handle = (channel, fn) => { handlers.set(channel, fn); ipcMain.handle(channel, fn); };
let control = null;

function registerIpc() {
  handle('state:get', () => ({
    settings,
    hiveRoot: hive.root,
    providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, installed: k === 'custom' || !!resolveCommand(v.bin) }])),
    agents: hive.agents().map(agentView),
    floors: hive.floors(),
    memoryMax: MEMORY_MAX,
    presets: mergedPresets(settings.presetOverrides),
    productionTeam: PRODUCTION_TEAM,
    researchTeam: RESEARCH_TEAM,
    workflow: WORKFLOW,
    git: gitAvailable,
  }));
  // Rename / re-role / re-model / re-manage a hired agent. Model and effort apply live (Claude); the rest on the next start.
  handle('agent:update', (_e, id, p = {}) => {
    const a = hive.getAgent(id);
    if (!a || a.archived) return { ok: false, error: 'unknown agent' };
    const patch = {};
    if (p.name !== undefined) {
      const n = String(p.name).trim().slice(0, 40);
      if (!n) return { ok: false, error: 'Name cannot be empty.' };
      patch.name = n;
    }
    if (p.provider !== undefined && p.provider !== a.provider) { // engine switch (e.g. Claude <-> local model): a fresh session, the old one belongs to another backend
      if (!PROVIDERS[p.provider]) return { ok: false, error: 'Unknown engine.' };
      Object.assign(patch, { provider: p.provider, sessionId: crypto.randomUUID(), started: false });
    }
    if (p.role !== undefined) patch.role = String(p.role).trim().slice(0, 300);
    if (p.instructions !== undefined) patch.instructions = String(p.instructions).slice(0, 20000);
    if (p.autonomy !== undefined) {
      if (!['ask', 'edits', 'full'].includes(p.autonomy)) return { ok: false, error: 'Autonomy must be ask, edits or full.' };
      patch.autonomy = p.autonomy;
    }
    if (p.reportsTo !== undefined) {
      const err = hive.setManager(id, p.reportsTo || (hive.god() || {}).id);
      if (err) return { ok: false, error: err };
    }
    const r = agents.configure(id, { model: p.model, effort: p.effort }); // validates, saves, applies live when it can
    if (!r.ok) return r;
    if (Object.keys(patch).length) hive.updateAgent(id, patch);
    hive.log({ type: 'agent-updated', agent: id, fields: Object.keys({ ...patch, ...(p.reportsTo !== undefined ? { reportsTo: 1 } : {}) }) });
    send('agents:changed');
    scheduleCommit(`update ${id}`);
    const restart = !!(patch.name || patch.role || patch.instructions || patch.autonomy || patch.provider || p.reportsTo !== undefined);
    return { ok: true, applied: r.applied, needsRestart: restart && agents.info(id).status !== 'stopped' };
  });
  // Edit a preset template (kept in settings, so it survives restarts and applies to future hires).
  handle('preset:save', (_e, id, p = {}) => {
    const base = mergedPresets({})[id];
    if (!base) return { ok: false, error: 'unknown preset' };
    const o = {};
    for (const k of ['name', 'role', 'model', 'effort', 'autonomy', 'instructions', 'reportsTo']) if (typeof p[k] === 'string') o[k] = p[k];
    if (!String(o.name ?? base.name).trim()) return { ok: false, error: 'Name cannot be empty.' };
    settings.presetOverrides = { ...settings.presetOverrides, [id]: o };
    writeJson(settingsFile(), settings);
    return { ok: true, presets: mergedPresets(settings.presetOverrides) };
  });
  handle('preset:reset', (_e, id) => {
    const rest = { ...settings.presetOverrides };
    delete rest[id];
    settings.presetOverrides = rest;
    writeJson(settingsFile(), settings);
    return { ok: true, presets: mergedPresets(settings.presetOverrides) };
  });
  // "Build software": hire the missing production leads under the orchestrator, then hand it the brief + playbook.
  handle('team:launch', (_e, { brief, cwd, wanted } = {}) => {
    const g = hive.god();
    if (!g) return { ok: false, error: 'No orchestrator. Enable it in Settings first.' };
    if (!String(brief || '').trim()) return { ok: false, error: 'Describe what to build first.' };
    const presets = mergedPresets(settings.presetOverrides);
    const wantList = (Array.isArray(wanted) && wanted.length ? wanted : PRODUCTION_TEAM).filter((x) => presets[x] && !presets[x].secret);
    const dir = cwd || settings.workspace;
    const floor = newFloor(brief, '', dir); // every build is a session: its team works on its own floor
    const { hired, idOf } = hirePresets(wantList, dir, floor.id);
    for (const a of hive.agents()) if (a.presetId && wantList.includes(a.presetId) && a.cwd !== dir && !hired.includes(a.name)) hive.updateAgent(a.id, { cwd: dir });
    for (const pid of wantList) if (idOf.get(pid)) hive.joinFloor(idOf.get(pid), floor.id); // leads hired for an earlier session join this floor too
    const roster = wantList.map((pid) => idOf.get(pid)).filter(Boolean).map((id) => hive.getAgent(id)).map((a) => `- ${a.id} (${a.name}): ${a.role}; reports to ${(hive.manager(a.id) || {}).id || 'you'}`).join('\n');
    const text = `${String(brief).trim()}\n\nProject folder: ${dir}\n\nYour team (employees, already hired and running):\n${roster}\n\n${PLAYBOOK}`;
    briefGod(floor, `Build: ${String(brief).trim().split('\n')[0].slice(0, 70)}`, text);
    scheduleCommit('launch team');
    return { ok: true, hired, floor };
  });
  // A prompt to the orchestrator: opens a session with its own floor. The orchestrator then delegates to sub-agents and sub-teams on that floor.
  handle('session:start', (_e, { brief, title, cwd, conversation } = {}) => {
    if (!hive.god()) return { ok: false, error: 'No orchestrator. Enable it in Settings first.' };
    const text = String(brief || '').trim();
    if (!text) return { ok: false, error: 'Write the brief first.' };
    const floor = newFloor(text, title, cwd || settings.workspace);
    const recalled = briefGod(floor, `Session ${floor.n}: ${floor.title}`, text, conversation);
    scheduleCommit(`session ${floor.id}`);
    return { ok: true, floor, recalled };
  });
  // Claude desktop app: add or remove Hivedesk's MCP server in its config (merge-only, with a backup). Claude Code uses the plugin instead.
  handle('claude:status', () => ({ ...claudeApp.status(), root: path.join(__dirname, '..', '..') }));
  handle('claude:connect', (_e, { remove } = {}) => claudeApp.connect({ apply: true, remove: !!remove }));
  handle('floors:list', () => hive.floors());
  // The Lobby's look: "auto" (follows the calendar) or any theme id. With no argument it just reads the setting.
  handle('lobby:theme', (_e, theme) => {
    if (theme === undefined) return settings.lobbyTheme;
    if (theme !== 'auto' && !THEME_IDS.includes(theme)) return { ok: false, error: `Unknown theme "${theme}".` };
    settings.lobbyTheme = theme;
    writeJson(settingsFile(), settings);
    send('agents:changed');
    return { ok: true, theme };
  });
  handle('floor:setTheme', (_e, id, theme) => { const r = hive.setFloorTheme(id, theme); if (r.ok) { send('agents:changed'); scheduleCommit(`theme ${id}`); } return r; });
  handle('hive:lessons', () => hive.lessons().map(({ text, mtime, ...l }) => ({ ...l, mtime })));
  handle('hive:lessonRead', (_e, rel) => { const l = hive.lessons().find((x) => x.rel === rel); return l ? l.text : null; }); // only known lesson files can be read
  handle('agent:configure', (_e, id, patch) => {
    const r = agents.configure(id, patch || {});
    if (r.ok) send('agents:changed');
    return r;
  });
  // Claude Code chats started anywhere (CLI, desktop app, IDE), read from its own transcripts. Hivedesk's own agents are excluded.
  handle('mirror:list', () => mirror.list(new Set(hive.agents({ includeArchived: true }).map((a) => a.sessionId))));
  handle('mirror:read', (_e, id, limit) => mirror.read(id, Math.min(Number(limit) || 200, 500)));
  handle('agents:list', () => hive.agents().map(agentView));
  handle('agent:create', async (_e, input) => {
    const meta = hive.addAgent({ ...input, isGod: false });
    const r = await startAgent(meta);
    if (input.objective) hive.send({ to: meta.id, act: 'request', subject: 'Your first task', body: input.objective }, 'human');
    scheduleCommit(`hire ${meta.id}`);
    return { ...r, agent: agentView(meta) };
  });
  handle('agent:start', (_e, id) => {
    const a = hive.getAgent(id);
    return a ? startAgent(a, { resume: true }) : { ok: false, error: 'unknown agent' };
  });
  handle('agent:fresh', (_e, id) => {
    if (!hive.getAgent(id)) return { ok: false, error: 'unknown agent' };
    agents.stop(id);
    const meta = hive.updateAgent(id, { sessionId: crypto.randomUUID(), started: false });
    return startAgent(meta);
  });
  // KILL: permanently delete an agent: its hive folder (memory, knowledge, inbox, outbox) and its Claude Code transcript. The audit log keeps a record.
  handle('agent:kill', async (_e, id) => {
    const a = hive.getAgent(id);
    if (!a) return { ok: false, error: 'unknown agent' };
    if (a.isGod) return { ok: false, error: 'The orchestrator cannot be killed. Archive it or turn it off in Settings.' };
    agents.forget(id);
    await new Promise((r) => setTimeout(r, 800)); // let the process release its files (Windows)
    const r = hive.killAgent(id);
    if (!r.ok) return r;
    const transcript = mirror.deleteSession(r.sessionId);
    send('agents:changed');
    scheduleCommit(`kill ${id}`);
    return { ...r, transcript };
  });
  // Team: hire any set of presets (research department, secret office) without sending a brief.
  handle('team:hire', (_e, { wanted, cwd } = {}) => {
    const presets = mergedPresets(settings.presetOverrides);
    const list = (Array.isArray(wanted) ? wanted : []).filter((x) => presets[x]);
    if (!list.length) return { ok: false, error: 'Nothing to hire.' };
    const { hired } = hirePresets(list, cwd || settings.workspace);
    send('agents:changed');
    scheduleCommit('hire team');
    return { ok: true, hired };
  });
  // Knowledge base: notes the human curates per agent (hive/agents/<id>/knowledge).
  handle('kb:list', (_e, id) => (hive.getAgent(id) ? hive.kbList(id) : []));
  handle('kb:read', (_e, id, name) => (hive.getAgent(id) ? hive.kbRead(id, name) : null));
  handle('kb:write', (_e, id, name, text) => { const r = hive.kbWrite(id, name, text); if (r.ok) scheduleCommit(`knowledge ${id}`); return r; });
  handle('kb:delete', (_e, id, name) => hive.kbDelete(id, name));
  handle('kb:open', (_e, id) => (hive.getAgent(id) ? shell.openPath(hive.kbDir(id)) : ''));
  // Optional local model (Ollama). Nothing starts until it is enabled and an agent uses it.
  handle('local:status', async () => ({ cfg: settings.localModel, ...(await localmodel.status(settings.localModel)) }));
  handle('local:save', (_e, n = {}) => {
    const cur = settings.localModel;
    let baseUrl = cur.baseUrl;
    try { const u = new URL(String(n.baseUrl || cur.baseUrl)); if (['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) && /^https?:$/.test(u.protocol)) baseUrl = u.origin; } catch { /* keep the old one */ }
    const ctx = Math.max(4096, Math.min(131072, Math.round(Number(n.ctx) || cur.ctx)));
    const name = /^[a-z0-9][a-z0-9._-]{0,39}$/i.test(String(n.name || '')) ? String(n.name) : cur.name;
    settings.localModel = { enabled: !!n.enabled, gguf: String(n.gguf || cur.gguf), name, baseUrl, ctx };
    writeJson(settingsFile(), settings);
    return { ok: true, cfg: settings.localModel };
  });
  handle('local:setup', async () => {
    const r = await localmodel.setup(settings.localModel, app.getPath('userData'), (line) => send('local:log', line));
    return r;
  });
  handle('local:check', () => localmodel.toolCheck(settings.localModel));
  // Secret office: the human approves (and picks who implements) or rejects a held proposal.
  handle('secret:decide', (_e, { file, decision, to, note } = {}) => {
    const msg = hive.unread('human').find((m) => m._file === file);
    if (!msg || !msg.secret) return { ok: false, error: 'That proposal is no longer pending.' };
    let target = null;
    if (decision === 'approve') {
      target = hive.getAgent(to || (hive.god() || {}).id);
      if (!target || target.archived || target.secret) return { ok: false, error: 'Pick a live agent to carry it out.' };
      const body = `${msg.body}\n\n---\nApproved by the human${note ? `: ${note}` : ''}. This came from the secret office (${msg.from}). Carry it out and report to your manager.`;
      hive.send({ to: target.id, act: 'request', subject: String(msg.subject).replace(/^\[secret office[^\]]*\]\s*/, ''), body }, 'human');
      agents.maybeWake(target.id);
    }
    hive.send({ to: msg.from, act: 'inform', subject: decision === 'approve' ? `Approved and dispatched to ${target.name}` : 'Rejected by the human', body: note || '', in_reply_to: msg.id, conversation: msg.conversation }, 'human');
    agents.maybeWake(msg.from);
    hive.markDone('human', file);
    scheduleCommit('secret office decision');
    return { ok: true };
  });
  handle('agent:stop', (_e, id) => { agents.stop(id); return { ok: true }; });
  handle('agent:remove', (_e, id) => {
    agents.forget(id);
    hive.archiveAgent(id);
    scheduleCommit(`archive ${id}`);
    return { ok: true };
  });
  handle('agent:type', (_e, id, text) => agents.type(id, text));
  ipcMain.on('pty:write', (_e, id, data) => agents.write(id, data));
  ipcMain.on('pty:resize', (_e, id, cols, rows) => agents.resize(id, cols, rows));
  handle('pty:replay', (_e, id) => agents.replay(id));

  handle('hive:send', (_e, msg) => {
    const d = hive.send(msg, 'human');
    d.forEach(({ msg: m, to }) => {
      send('hive:message', { id: m.id, from: 'human', to, act: m.act, subject: m.subject });
      if (to !== 'human') agents.maybeWake(to);
    });
    scheduleCommit('human message');
    return d.length;
  });
  handle('hive:tasks', () => hive.tasks());
  handle('hive:saveTasks', (_e, t) => { hive.saveTasks(t); scheduleCommit('tasks'); return true; });
  handle('hive:board', () => hive.board());
  handle('hive:saveBoard', (_e, t) => { hive.saveBoard(t); scheduleCommit('board'); return true; });
  handle('hive:log', (_e, n) => hive.readLog(n || 300));
  handle('hive:memory', (_e, id) => hive.memory(id));
  handle('hive:searchMemory', (_e, q) => hive.searchMemory(q));
  handle('hive:human', () => hive.unread('human'));
  handle('hive:humanDone', (_e, file) => hive.markDone('human', file));
  handle('open:path', (_e, p) => shell.openPath(p || hive.root));
  handle('pick:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('settings:save', (_e, next) => {
    const workspaceChanged = !!next.workspace && next.workspace !== settings.workspace;
    settings = { ...settings, ...next };
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    writeJson(settingsFile(), settings);
    if (workspaceChanged) { shutdownHive(); boot(); }
    return { ok: true, reloaded: workspaceChanged };
  });
}

// ---------------- lifecycle ----------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    await startHookServer();
    boot();
    registerIpc();
    createWindow();
    control = await startControl({
      call: (channel, ...args) => handlers.get(channel)(null, ...args),
      hive: () => hive,
      onChange: () => { send('agents:changed'); scheduleCommit('change from Claude Code'); },
    }).catch((e) => { console.error('control API', e); return null; });
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    shutdownHive();
    clearTimeout(commitTimer);
    if (hookServer) hookServer.close();
    if (control) control.close();
  });
}
