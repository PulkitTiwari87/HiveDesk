'use strict';
// Why an agent died, what is stuck, and the gate that checks a task before it may show "done".
const { exec } = require('node:child_process');

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g;
const KNOWN = [
  ['not-logged-in', /not logged in|please run \/login|invalid api key|oauth token has expired/i, 'Not logged in. Run /login once in its terminal.'],
  ['resume-failed', /no conversation found|could not resume|session[^\n]{0,40}not found|already in use/i, 'Its saved session cannot be resumed. A fresh session will fix it.'],
  ['trust', /do you trust|trust this folder/i, 'It stopped at the "trust this folder" prompt.'],
];

/** Explain an exit from the last terminal output. */
function diagnose(output, code) {
  const tail = String(output || '').slice(-4000).replace(ANSI, '').split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).slice(-6).join('\n');
  const hit = KNOWN.find(([, re]) => re.test(tail));
  return { kind: hit ? hit[0] : 'exit', message: hit ? hit[2] : `Exited with code ${code}.`, tail };
}

const RUNNING = ['working', 'idle', 'waiting', 'starting'];

/** Unread messages nobody is going to pick up soon. `statusOf(id)` gives an agent's live status. */
function staleItems(hive, statusOf, { now = Date.now(), minutes = 10 } = {}) {
  const out = [];
  for (const a of hive.agents()) {
    if (a.secret) continue;
    const running = RUNNING.includes(statusOf(a.id));
    for (const m of hive.unread(a.id)) {
      const age = Math.round((now - Date.parse(m.created_at)) / 60000);
      if (age < (running ? minutes : 1)) continue;
      out.push({ agent: a.id, name: a.name, from: m.from, subject: m.subject, minutes: age, why: running ? 'not picked up' : 'agent is not running' });
    }
  }
  return out.sort((x, y) => y.minutes - x.minutes);
}

const floorTasks = (tasks, floorId) => tasks.filter((t) => t.floor === floorId || new RegExp(`Floor ${floorId}\\b`).test(String(t.notes || '')));

function runCommand(command, cwd) {
  return new Promise((resolve) => {
    exec(command, { cwd, windowsHide: true, timeout: 10 * 60000, maxBuffer: 4e6 }, (err, stdout, stderr) => {
      resolve({ ok: !err, output: `${stdout}${stderr}`.trim().slice(-800) });
    });
  });
}

/**
 * A task marked done on a floor with checks is held at "doing" while the commands run.
 * The commands come only from the floor record (set by the human in the app), never from a task or message.
 */
class Gate {
  constructor({ hive, run = runCommand, onResult = () => {} }) {
    Object.assign(this, { hive, run, onResult, busy: false });
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const floor of this.hive.floors()) {
        if (!floor.checks || !floor.checks.length || !floor.cwd) continue;
        const passed = new Set(floor.verified || []);
        const tasks = floorTasks(this.hive.tasks(), floor.id);
        // A task that leaves "done" has to pass again next time.
        for (const t of tasks) if (passed.has(t.id) && t.status !== 'done' && !t.checking) passed.delete(t.id);
        this.hive.setFloorVerified(floor.id, [...passed]);
        const next = tasks.find((t) => t.checking || (t.status === 'done' && !passed.has(t.id)));
        if (next) { await this.check(floor, next.id); return; }
      }
    } finally { this.busy = false; }
  }

  async check(floor, taskId) {
    this.patch(taskId, { status: 'doing', checking: true });
    let failed = null;
    for (const command of floor.checks) {
      const r = await this.run(command, floor.cwd);
      if (!r.ok) { failed = { command, output: r.output }; break; }
    }
    if (failed) {
      this.patch(taskId, { status: 'blocked', checking: false, check: `failed: ${failed.command}` });
    } else {
      this.patch(taskId, { status: 'done', checking: false, check: 'passed' });
      this.hive.setFloorVerified(floor.id, [...new Set([...(this.hive.getFloor(floor.id).verified || []), taskId])]);
    }
    this.hive.log({ type: failed ? 'check-failed' : 'check-passed', floor: floor.id, task: taskId, command: failed ? failed.command : undefined });
    this.onResult({ floor, taskId, failed });
  }

  patch(id, change) { // re-read each time: the orchestrator writes this file too
    const all = this.hive.tasks();
    const t = all.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, change);
    this.hive.saveTasks(all);
  }
}

module.exports = { diagnose, staleItems, floorTasks, Gate };
