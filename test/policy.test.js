'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Hive } = require('../src/main/hive');
const { overBudget, repeated, routedModel, telemetryEnv, phoneAlert, compareFloors } = require('../src/main/policy');
const worktree = require('../src/main/worktree');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-pol-'));

test('token caps per agent and per floor', () => {
  const a = { id: 'a', floors: ['f1'] };
  const b = { id: 'b', floors: ['f1'] };
  const usage = () => ({ fresh: 600 });
  const run = (floor, agent = a) => overBudget({ agent, floors: [{ id: 'f1', n: 1, ...floor }], agents: [a, b], usage });
  assert.equal(run({}), '');
  assert.match(run({ agentCap: 500 }), /per agent/);
  assert.match(run({ floorCap: 1000 }), /Floor 1/);
  assert.equal(run({ floorCap: 2000 }), '');
  assert.equal(run({ floorCap: 100 }, { id: 'o', isGod: true, floors: ['f1'] }), '');
});

test('the same error three times stops; a different one resets', () => {
  const s = {};
  assert.equal(repeated(s, 'Bash', 'exit 1 at line 5'), false);
  assert.equal(repeated(s, 'Bash', 'exit 1 at line 9'), false);
  assert.equal(repeated(s, 'Bash', 'exit 1 at line 12'), true);
  assert.equal(repeated(s, 'Bash', 'other'), false);
});

test('model routing by role, never over an explicit model', () => {
  const s = { planModel: 'p', reviewModel: 'r', routineModel: 'x' };
  assert.equal(routedModel({ isGod: true }, s), 'p');
  assert.equal(routedModel({ role: 'Code Reviewer: reads diffs' }, s), 'r');
  assert.equal(routedModel({ role: 'Architecture and technical plan' }, s), 'p');
  assert.equal(routedModel({ presetId: 'backend', role: 'Builds APIs' }, s), 'x');
  assert.equal(routedModel({ role: 'M1 Implementer', model: 'mine' }, s), 'mine');
  assert.equal(routedModel({ role: 'M1 Implementer' }, {}), '');
});

test('nothing leaves the machine unless configured', async () => {
  assert.deepEqual(telemetryEnv(''), {});
  assert.equal(telemetryEnv('http://localhost:4318').CLAUDE_CODE_ENABLE_TELEMETRY, '1');
  let sent = 0;
  const send = async () => { sent += 1; };
  assert.equal(await phoneAlert('', 'x', send), false);
  assert.equal(await phoneAlert('http://insecure.example', 'x', send), false);
  assert.equal(await phoneAlert('https://ntfy.example/t', 'x', send), true);
  assert.equal(sent, 1);
});

test('floors can be compared, renamed and closed', () => {
  const hive = new Hive(tmp());
  hive.init();
  const f = hive.createFloor({ title: 'a', mode: 'solo' });
  assert.equal(hive.setFloorOptions(f.id, { title: ' New name ', closed: true, agentCap: '5000', floorCap: 'junk' }).ok, true);
  const g = hive.getFloor(f.id);
  assert.deepEqual([g.title, g.closed, g.agentCap, g.floorCap, g.mode], ['New name', true, 5000, 0, 'solo']);
  const rows = compareFloors({ floors: [g], agents: [{ id: 'a', floors: [f.id] }], usage: () => ({ fresh: 10 }), tasks: () => [{ status: 'done' }], log: hive.readLog() });
  assert.deepEqual([rows[0].mode, rows[0].tokens, rows[0].done, rows[0].total], ['solo', 10, 1, 1]);
});

test('worktree checkpoint and rollback never touch the human checkout', () => {
  const base = tmp();
  const project = path.join(base, 'proj');
  fs.mkdirSync(project);
  const git = (...a) => execFileSync('git', ['-C', project, ...a], { stdio: 'pipe' });
  git('init', '-q');
  assert.match(worktree.create(project, 'pam').error, /no commit/);
  fs.writeFileSync(path.join(project, 'a.txt'), 'one');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  fs.writeFileSync(path.join(project, 'a.txt'), 'human work, not committed');
  const w = worktree.create(project, 'pam');
  assert.equal(w.ok, true, w.error);
  const file = path.join(w.dir, 'a.txt');
  fs.writeFileSync(file, 'good');
  const good = worktree.checkpoint(w.dir, 'good');
  fs.writeFileSync(file, 'bad');
  fs.writeFileSync(path.join(w.dir, 'extra.txt'), 'x');
  const back = worktree.rollback(w.dir, good.sha);
  assert.equal(back.ok, true, back.error);
  assert.equal(fs.readFileSync(file, 'utf8'), 'good');
  assert.ok(!fs.existsSync(path.join(w.dir, 'extra.txt')));
  assert.equal(worktree.rollback(w.dir, back.undo).ok, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'bad', 'a rollback can be undone');
  assert.equal(fs.readFileSync(path.join(project, 'a.txt'), 'utf8'), 'human work, not committed');
  assert.equal(worktree.checkpoint(project, 'x').ok, false, 'the project itself is never committed');
});
