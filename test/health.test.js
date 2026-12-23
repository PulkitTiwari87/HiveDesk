'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Hive } = require('../src/main/hive');
const { diagnose, staleItems, Gate } = require('../src/main/health');

function setup() {
  const hive = new Hive(fs.mkdtempSync(path.join(os.tmpdir(), 'hd-health-')));
  hive.init();
  hive.addAgent({ id: 'orion', name: 'Orion', isGod: true });
  hive.addAgent({ name: 'Pam' });
  return hive;
}

test('exits are explained', () => {
  assert.equal(diagnose('\x1b[31mNot logged in · Please run /login\x1b[0m', 1).kind, 'not-logged-in');
  assert.equal(diagnose('No conversation found with session ID: x', 1).kind, 'resume-failed');
  const d = diagnose('boom', 3);
  assert.deepEqual([d.kind, d.message, d.tail], ['exit', 'Exited with code 3.', 'boom']);
});

test('unread mail is flagged when old or the agent is down', () => {
  const hive = setup();
  hive.send({ to: 'pam', act: 'request', subject: 'do it' }, 'orion');
  const later = Date.now() + 5 * 60000;
  assert.equal(staleItems(hive, () => 'idle', { now: later }).length, 0);
  assert.equal(staleItems(hive, () => 'exited', { now: later })[0].why, 'agent is not running');
  assert.equal(staleItems(hive, () => 'idle', { now: later + 10 * 60000 })[0].why, 'not picked up');
});

test('a done task must pass the checks', async () => {
  const hive = setup();
  const f = hive.createFloor({ title: 't', cwd: hive.root });
  hive.saveTasks([{ id: 'old', status: 'done', notes: `Floor ${f.id}` }, { id: 'a', status: 'doing', notes: `Floor ${f.id}` }]);
  assert.equal(hive.setFloorChecks(f.id, ['run tests', '  ']).floor.checks.length, 1);
  assert.deepEqual(hive.getFloor(f.id).verified, ['old'], 'work finished before the gate is left alone');
  let ok = false;
  const ran = [];
  const gate = new Gate({ hive, run: async (c) => { ran.push(c); assert.equal(hive.tasks()[1].status, 'doing'); return { ok, output: '' }; } });
  const mark = () => { const t = hive.tasks(); t[1].status = 'done'; hive.saveTasks(t); };
  await gate.tick();
  assert.equal(ran.length, 0);
  mark(); await gate.tick();
  assert.deepEqual([hive.tasks()[1].status, hive.tasks()[1].check], ['blocked', 'failed: run tests']);
  ok = true; mark(); await gate.tick(); await gate.tick();
  assert.deepEqual([hive.tasks()[1].status, ran.length], ['done', 2], 'passes once and is not run again');
});

test('an archived agent can be restored', () => {
  const hive = setup();
  hive.archiveAgent('pam');
  assert.equal(hive.agents().some((a) => a.id === 'pam'), false);
  assert.equal(hive.restoreAgent('pam').ok, true);
  assert.equal(hive.agents().some((a) => a.id === 'pam'), true);
  assert.equal(hive.restoreAgent('pam').ok, false);
});
