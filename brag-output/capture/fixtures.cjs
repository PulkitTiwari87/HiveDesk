'use strict';
// Fictional data for filming the real Hivedesk UI. Presets and architecture boards come from the app's own modules.
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.resolve(__dirname, '../..');
const P = require(path.join(root, 'src/main/presets.js'));
const arch = require(path.join(root, 'src/main/arch.js'));

// A throwaway project, so built / partial / planned are computed by the app from files that do or do not exist.
const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-film-'));
const touch = (f) => { const p = path.join(proj, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x\n'); };
['web/src/pages.tsx', 'web/src/calendar.tsx', 'api/src/routes.ts', 'api/src/auth.ts', 'api/src/slots.ts', 'db/schema.sql', 'api/src/reminders.ts'].forEach(touch);
const doc = (extra = '') => `# Architecture\n\n\`\`\`hive-diagram
web: Booking web app | web/src/pages.tsx
owner: Owner calendar | web/src/calendar.tsx
api: REST API | api/src/routes.ts
auth: Sign-in | api/src/auth.ts
slots: Slot engine | api/src/slots.ts
remind: Reminders | api/src/reminders.ts api/src/sms.ts
db: Postgres | db/schema.sql
pay: Deposits | api/src/payments.ts
${extra}web -> api : book a slot
owner -> api : manage hours
api -> auth
api -> slots
api -> remind
api -> pay
auth -> db
slots -> db : no double booking
remind -> db
\`\`\`\n`;
fs.writeFileSync(path.join(proj, 'ARCHITECTURE.md'), doc());
const booking = arch.load(proj);

// Hivedesk's own architecture; states are computed against this repository's real files.
const self = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-self-'));
fs.cpSync(path.join(root, 'src'), path.join(self, 'src'), { recursive: true });
fs.cpSync(path.join(root, 'claude-plugin'), path.join(self, 'claude-plugin'), { recursive: true });
fs.writeFileSync(path.join(self, 'ARCHITECTURE.md'), `# Hivedesk\n\n\`\`\`hive-diagram
you: You (desktop app) | src/renderer/app.js src/renderer/office.js
chat: Claude Code plugin | claude-plugin/server.cjs
orch: Orchestrator + playbook | src/main/presets.js
ctl: Loopback control API | src/main/control.js
router: Hive router | src/main/hive.js
policy: Approval rules | src/main/policy.js src/main/insights.js
agents: Agent runtime (PTY) | src/main/agents.js
mem: Memory + lessons | src/main/hive.js
tree: Git worktrees | src/main/worktree.js
health: Health + recovery | src/main/health.js
you -> orch : brief
chat -> ctl
orch -> router : outbox
ctl -> router
router -> agents : inbox
router -> mem
policy -> agents : allow / ask
agents -> tree : checkpoints
agents -> health : exit reasons
\`\`\`\n`);
const harness = arch.load(self);

const A = (id, name, o) => ({ id, name, role: '', status: 'working', provider: 'claude', model: '', effort: 'high', lastTool: '', ask: '', unread: 0, isGod: false, cwd: 'C:\\Workspace\\booking-app', floors: ['f1'], ...o });
const from = (pid, o) => A(pid, P.PRESETS[pid].name, { role: P.PRESETS[pid].role, presetId: pid, lead: true, reportsTo: P.PRESETS[pid].reportsTo === 'god' ? 'orion' : P.PRESETS[pid].reportsTo, ...o });
const orion = A('orion', 'Orion', { isGod: true, role: 'Orchestrator', lastTool: 'Task', model: 'opus', reportsTo: 'human' });
const tools = { product: 'Write', architect: 'Edit', designer: 'Read', frontend: 'Edit', backend: 'Bash', reviewer: 'Grep', qa: 'Bash', security: 'Read', deploy: 'Read', docs: 'Write' };
const team = P.PRODUCTION_TEAM.map((p) => from(p, { lastTool: tools[p] }));
const shadow = A('shadow', 'Shadow', { presetId: 'secret', secret: true, provider: 'local', role: P.PRESETS.secret.role, reportsTo: 'human', status: 'working', lastTool: 'Read', floors: [] });

const now = Date.parse('2026-12-18T10:24:00');
const iso = (m) => new Date(now - m * 60000).toISOString();
const msg = (m, f, to, act, subject) => ({ ts: iso(m), type: 'message', from: f, to: [to], act, subject });
module.exports = {
  proj, self,
  data: {
    P: { presets: P.mergedPresets({}), productionTeam: P.PRODUCTION_TEAM, researchTeam: P.RESEARCH_TEAM, workflow: P.WORKFLOW },
    orion, team, shadow,
    booking: { ...booking, chat: [
      { who: 'you', text: 'How do we stop two people booking the same slot?' },
      { who: 'Orion', text: 'The Slot engine owns that: one transaction per slot, enforced by Postgres. No other block writes bookings.' }],
      tasks: [{ id: 't1', title: 'Slot engine: hold a slot for 5 minutes', notes: '', status: 'done' }, { id: 't2', title: 'Slot engine: owner blocks a day', notes: '', status: 'doing' }] },
    harness: { ...harness, chat: [], tasks: [] },
    tasks: [
      ['Agree CONTRACT.md', 'frontend', 'done', 'Endpoints, errors, auth'], ['Booking page', 'frontend', 'doing', 'Pick a barber, pick a slot'], ['Slot engine', 'backend', 'doing', 'No double bookings'],
      ['Threat model', 'security', 'done', 'SECURITY.md'], ['Owner calendar', 'frontend', 'todo', 'Block days and breaks'], ['SMS reminders', 'backend', 'blocked', 'Needs your OK for a provider'], ['Test plan', 'qa', 'todo', 'One check per acceptance rule'], ['Canary release', 'deploy', 'todo', 'After QA, review, security'],
    ].map(([title, assignee, status, notes], i) => ({ id: `t${i}`, title, assignee, status, notes })),
    memory: '# Memory: Backend Lead\n\n- Postgres is the only writer of bookings. Slots are unique on (barber, start).\n- All times are stored in UTC and shown in the shop\'s time zone.\n- Errors follow CONTRACT.md: { code, message, field }.\n- Run `npm test` before every "done" message.\n- The owner calendar reads /hours, never the bookings table.\n',
    lessons: [['Backend Lead', 'Lock the slot row before the insert', 'When two customers book at the same second'], ['QA Tester', 'Freeze the clock in calendar tests', 'When tests pass locally and fail at midnight'], ['Frontend Lead', 'Agree error shapes before building forms', 'When a screen depends on a new endpoint'], ['Tech Lead', 'Keep one owner per table', 'When two agents edit the same module']].map(([name, title, desc], i) => ({ name, title, desc, rel: `l${i}` })),
    human: [{ _file: 'p1', secret: true, from: 'shadow', act: 'propose', created_at: iso(4), subject: 'Proposal: ask for a small deposit at booking', body: 'Findings: no-shows are the owner\'s biggest complaint in the notes you gave me.\nRecommended: 1) Backend Lead adds Deposits behind a flag. 2) Designer drafts the checkout step.\nNothing has been sent to the team.' }],
    mirror: [{ id: 'm1', project: 'booking-app', title: 'Fix the time zone bug on the calendar page', cwd: 'C:\\Workspace\\booking-app', model: 'opus', mtime: now, working: true }, { id: 'm2', project: 'landing-page', title: 'Tighten the hero copy', cwd: 'C:\\Workspace\\landing-page', model: 'sonnet', mtime: now - 3e6, working: false }, { id: 'm3', project: 'notes-cli', title: 'Add a search command', cwd: 'C:\\Workspace\\notes-cli', model: 'haiku', mtime: now - 9e6, working: false }],
    mirrorMsgs: [{ role: 'user', t: iso(6), text: 'Bookings show one hour late on the calendar page. Find out why.' }, { role: 'tool', name: 'Grep', text: 'toLocaleString  web/src' }, { role: 'tool', name: 'Read', text: 'web/src/calendar.tsx' }, { role: 'assistant', t: iso(3), text: 'The page formats times in the browser\'s zone instead of the shop\'s. I will pass the shop\'s zone into the formatter and add a test for it.' }, { role: 'tool', name: 'Edit', text: 'web/src/calendar.tsx' }],
    log: [msg(42, 'human', 'orion', 'request', 'A booking web app for a barbershop'), msg(38, 'orion', 'product', 'request', 'Write SPEC.md'), msg(30, 'product', 'architect', 'inform', 'SPEC.md is ready'), msg(22, 'backend', 'frontend', 'request', 'Review CONTRACT.md'), msg(18, 'frontend', 'backend', 'done', 'Contract agreed'), msg(9, 'architect', 'orion', 'inform', 'Build is under way'), msg(2, 'orion', 'human', 'inform', 'Report: contract agreed, build started')],
    now,
  },
};
