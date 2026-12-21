'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.HIVEDESK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-home-'));
delete process.env.AGENT_ID; // the suite may be run by a Hivedesk agent

const { Hive } = require('../src/main/hive');
const { createOps, startControl, controlFile } = require('../src/main/control');
const { handle, ask } = require('../claude-plugin/server.cjs');

function setup() {
  const hive = new Hive(fs.mkdtempSync(path.join(os.tmpdir(), 'hd-plug-')));
  hive.init();
  hive.addAgent({ id: 'orion', name: 'Orion', isGod: true });
  hive.addAgent({ name: 'Pam' });
  hive.addAgent({ name: 'Shadow', secret: true, reportsTo: 'human' });
  const calls = [];
  const channels = {
    'agents:list': () => hive.agents().map((a) => ({ ...a, status: 'idle', unread: 0 })),
    'state:get': () => ({ presets: { qa: { name: 'QA Tester', role: 'tests' }, secret: { name: 'Shadow', role: 's', secret: true } } }),
    'agent:create': (input) => ({ ok: true, agent: hive.addAgent(input) }),
    'agent:kill': (id) => hive.killAgent(id),
    'hive:send': (m) => hive.send(m, 'human').length,
    'hive:human': () => hive.unread('human'),
    'hive:humanDone': (f) => hive.markDone('human', f),
    'hive:log': (n) => hive.readLog(n),
    'floors:list': () => hive.floors(),
    'floor:setTheme': (id, theme) => hive.setFloorTheme(id, theme),
    'lobby:theme': (theme) => (theme === 'nope' ? { ok: false, error: 'Unknown theme' } : { ok: true, theme }),
    'session:start': ({ brief, title, conversation }) => { // what main.js does: a floor, the orchestrator on it, the brief sent
      const floor = hive.createFloor({ title });
      hive.joinFloor('orion', floor.id);
      hive.send({ to: 'orion', act: 'request', floor: floor.id, subject: title, body: brief, conversation }, 'human');
      return { ok: true, floor, recalled: 0 };
    },
  };
  const call = async (channel, ...args) => { calls.push([channel, ...args]); return channels[channel](...args); };
  return { hive, call, calls, ops: createOps({ call, hive: () => hive }) };
}

test('the secret office does not exist for the plugin', async () => {
  const { hive, ops } = setup();
  const { agents, presets } = await ops.list();
  assert.deepEqual(agents.map((a) => a.id), ['orion', 'pam']);
  assert.deepEqual(presets.map((p) => p.id), ['qa']);
  await assert.rejects(ops.send({ to: 'Shadow', body: 'x' }), /No agent/);
  await assert.rejects(ops.hire({ presets: ['secret'] }), /Unknown preset/);
  hive.send({ to: 'pam', act: 'request', subject: 'do it' }, 'shadow'); // held for approval
  const box = await ops.inbox();
  assert.equal(box.messages.length, 0);
  assert.equal(box.heldForApprovalInApp, 1);
  await assert.rejects(ops.ack({ file: hive.unread('human')[0]._file }), /No such message/);
  assert.ok(!(await ops.activity({ what: 'log' })).some((e) => e.agent === 'shadow' || e.from === 'shadow'));
});

test('a chat cannot grant full auto, custom commands or unsafe values', async () => {
  const { ops, calls } = setup();
  await assert.rejects(ops.hire({ name: 'X', autonomy: 'full' }), /Full auto/);
  await assert.rejects(ops.update({ id: 'pam', autonomy: 'full' }), /Full auto/);
  await assert.rejects(ops.hire({ name: 'X', provider: 'custom' }), /Engine/);
  await assert.rejects(ops.hire({ name: 'X', provider: 'gemini', autonomy: 'edits' }), /full auto/);
  await assert.rejects(ops.hire({ name: 'X', model: '--dangerously-skip-permissions' }), /model/);
  await assert.rejects(ops.hire({ name: 'X', cwd: 'relative' }), /absolute/);
  assert.ok(!calls.some(([c]) => c === 'agent:create'));
  await ops.hire({ name: 'Gem', provider: 'gemini' });
  await ops.hire({ name: 'Dev', command: 'evil.exe', isGod: true });
  const [gem, dev] = calls.filter(([c]) => c === 'agent:create').map(([, input]) => input);
  assert.equal(gem.autonomy, 'ask');
  assert.equal(dev.command, undefined);
  assert.equal(dev.isGod, undefined);
});

test('kill needs the exact name', async () => {
  const { ops, hive } = setup();
  await assert.rejects(ops.kill({ id: 'pam' }), /permanent/);
  assert.ok(hive.getAgent('pam'));
  await ops.kill({ id: 'pam', confirm: 'Pam' });
  assert.equal(hive.getAgent('pam'), null);
});

test('MCP tool call goes through the token-protected control API', async () => {
  const { call, hive } = setup();
  const changed = [];
  const control = await startControl({ call, hive: () => hive, onChange: (op) => changed.push(op) });
  const { port } = JSON.parse(fs.readFileSync(controlFile(), 'utf8'));
  const refused = await fetch(`http://127.0.0.1:${port}/api`, { method: 'POST', headers: { Authorization: 'Bearer nope' }, body: '{"op":"list"}' });
  assert.equal(refused.status, 404);

  const rpc = (name, args) => handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const list = await rpc('list_agents', {});
  assert.match(list.result.content[0].text, /"orion"/);
  assert.deepEqual(changed, [], 'reads do not refresh the UI');
  await rpc('broadcast', { message: 'hello' });
  assert.deepEqual(changed, ['send']);
  assert.equal(hive.unread('pam')[0].from, 'human');

  process.env.AGENT_ID = 'pam';
  process.env.HIVE_ROOT = hive.root;
  const asAgent = await rpc('list_agents', {});
  assert.equal(asAgent.result.isError, true);
  assert.deepEqual((await handle({ jsonrpc: '2.0', id: 3, method: 'tools/list' })).result.tools, [], 'hive agents see no tools');
  assert.equal((await handle({ jsonrpc: '2.0', id: 4, method: 'initialize' })).result.instructions, undefined);
  delete process.env.AGENT_ID;
  delete process.env.HIVE_ROOT;

  control.close();
  assert.ok(!fs.existsSync(controlFile()));
  const down = await rpc('list_agents', {});
  assert.match(down.result.content[0].text, /not running/);
});

test('protocol: initialize, tools/list, notifications', async () => {
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const { result } = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.ok(result.tools.some((t) => t.name === 'ask_agent'));
  assert.ok(result.tools.every((t) => t.inputSchema.type === 'object' && !t.run));
});

test('ask_agent returns the reply to its own request, not older mail', async () => {
  const { ops, hive } = setup();
  hive.send({ to: 'human', act: 'inform', subject: 'old news' }, 'pam');
  const call = async (op, args = {}) => {
    const out = await ops[op](args);
    if (op === 'send') hive.send({ to: 'human', act: 'done', subject: 're', body: '42', conversation: args.conversation }, 'pam');
    return out;
  };
  const r = await ask({ agent: 'Pam', task: 'answer', cwd: '/proj', wait_seconds: 5 }, { call, pollMs: 10 });
  assert.equal(r.status, 'replied');
  assert.equal(r.matched, 'conversation');
  assert.equal(r.reply.body, '42');
  assert.match(hive.unread('pam')[0].body, /Project folder for this task: \/proj/);
  assert.equal((await ask({ agent: 'pam', task: 'x', wait_seconds: 0 }, { call: (op, a = {}) => ops[op](a), pollMs: 10 })).status, 'sent');
});

test('a brief to the orchestrator opens a floor; other agents and opt-out do not', async () => {
  const { ops, hive, calls } = setup();
  const r = await ops.send({ to: 'god', subject: 'Build the barbershop app', body: 'Build it.\nWith tests.' });
  assert.deepEqual([r.floor, r.n, r.title, r.to], ['f1', 1, 'Build the barbershop app', 'orion']);
  assert.equal(hive.unread('orion')[0].floor, 'f1');
  assert.deepEqual(hive.getAgent('orion').floors, ['f1']);
  await ops.send({ to: 'Orion', body: 'a follow-up in the same session', newFloor: false });
  assert.equal(hive.floors().length, 1, 'newFloor:false opens no second floor');
  await ops.send({ to: 'pam', body: 'plain message' });
  await ops.send({ to: 'broadcast', body: 'all hands' });
  assert.equal(calls.filter(([c]) => c === 'session:start').length, 1, 'only the first message opened a session');
  await assert.rejects(ops.send({ to: 'god', body: '  ' }), /empty/);
  await assert.rejects(ops.send({ to: 'god', body: 'x', cwd: 'relative' }), /absolute/);
});

test('ask_agent to the orchestrator reports the floor and keeps the reply matching', async () => {
  const { ops, hive } = setup();
  const call = async (op, args = {}) => {
    const out = await ops[op](args);
    if (op === 'send') hive.send({ to: 'human', act: 'done', subject: 're', body: 'on it', conversation: args.conversation }, 'orion');
    return out;
  };
  const r = await ask({ agent: 'god', task: 'plan the launch', wait_seconds: 5 }, { call, pollMs: 10 });
  assert.equal(r.status, 'replied');
  assert.deepEqual([r.floor, r.floorTitle, r.matched], ['f1', 'plan the launch', 'conversation']);
  const same = await ask({ agent: 'god', task: 'one more thing', new_floor: false, wait_seconds: 0 }, { call, pollMs: 10 });
  assert.equal(same.floor, undefined);
  assert.equal(hive.floors().length, 1);
});

test('set_theme changes a floor or the lobby and rejects unknown themes', async () => {
  const { ops, hive } = setup();
  await ops.send({ to: 'god', body: 'brief' });
  assert.equal((await ops.theme({ floor: 'f1', theme: 'christmas' })).theme, 'christmas');
  assert.equal(hive.getFloor('f1').theme, 'christmas');
  assert.equal((await ops.theme({ theme: 'winter' })).lobby, 'winter');
  await assert.rejects(ops.theme({ floor: 'f1', theme: 'nope' }), /Unknown theme/);
  await assert.rejects(ops.theme({ floor: 'lobby', theme: 'nope' }), /Unknown theme/);
  await assert.rejects(ops.theme({ floor: 'f9', theme: 'winter' }), /No floor "f9"/);
  assert.deepEqual((await ops.list()).floors.map((f) => f.id), ['f1']);
});
