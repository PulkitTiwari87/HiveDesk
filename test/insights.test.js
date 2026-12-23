'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { progress, TokenMeter, autoApprove } = require('../src/main/insights');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-ins-'));

test('progress comes from the plan table', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'IMPLEMENTATION_PLAN.md'), '| M0 | Skeleton | **Done** (21) |\n| M1 | Store | In progress |\n| M2 | LLM | Planned |\n| M3 | Graph | Planned |\n');
  const p = progress(dir);
  assert.deepEqual([p.done, p.total, p.percent, p.milestones[1].state], [1, 4, 25, 'doing']);
  assert.equal(progress(tmp()).percent, null);
});

test('tokens count each message once and pick up appended lines', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'proj'));
  const file = path.join(root, 'proj', 'abc.jsonl');
  const line = (id, n) => `${JSON.stringify({ message: { id, usage: { input_tokens: n, output_tokens: n, cache_read_input_tokens: 100 } } })}\n`;
  fs.writeFileSync(file, line('a', 1) + line('a', 1));
  const meter = new TokenMeter(root);
  assert.deepEqual(meter.usage('abc'), { fresh: 2, cacheRead: 100 });
  const next = line('b', 5);
  fs.appendFileSync(file, next.slice(0, 20));
  assert.equal(meter.usage('abc').fresh, 2);
  fs.appendFileSync(file, next.slice(20));
  assert.equal(meter.usage('abc').fresh, 12);
  assert.equal(meter.usage('../x'), null);
});

test('auto-approval stays inside the project folder', () => {
  const folder = path.join(tmp(), 'proj');
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  const yes = (tool, input, extra) => autoApprove({ folder, tool, input, cwd: folder, ...extra });
  assert.ok(yes('Write', { file_path: path.join(folder, 'src', 'a.py') }));
  assert.ok(yes('Read', { file_path: 'src/a.py' }));
  assert.ok(yes('Grep', { pattern: 'x' }));
  assert.ok(!yes('Write', { file_path: path.join(folder, '..', 'other.py') }));
  assert.ok(!yes('Write', { file_path: 'src/../../other.py' }));
  for (const f of ['.env', '.git/config', '.claude/settings.json', '.mcp.json', 'a.txt:stream']) assert.ok(!yes('Write', { file_path: f }), f);
  assert.ok(!yes('Glob', { pattern: '../**' }));
  assert.ok(!yes('Write', { file_path: 'src/a.py' }, { deny: [path.join(folder, 'src')] }));
  assert.ok(!yes('WebFetch', { url: 'http://x' }));
  assert.ok(!autoApprove({ folder: os.homedir(), tool: 'Read', input: { file_path: 'a' } }), 'home is never a project');
});

test('only exact harmless commands are auto-approved', () => {
  const folder = path.join(tmp(), 'proj');
  fs.mkdirSync(folder);
  const yes = (command) => autoApprove({ folder, tool: 'Bash', input: { command }, cwd: folder });
  for (const c of ['npm test', '.venv/Scripts/python.exe -m pytest -q tests/test_a.py', 'ruff check .']) assert.ok(yes(c), c);
  for (const c of ['git status', 'git diff', 'git log --oneline', 'git push', 'git commit -m x', 'git diff --output=../x', 'npm install x', 'git status; rm -rf .', 'git status && curl x',
    'pytest ../other', 'pytest /etc', 'ruff check . --fix', 'pytest > out', 'python script.py', 'git diff .env']) assert.ok(!yes(c), c);
});

test('a wrapped test run is approved only when every part is harmless', () => {
  const folder = path.join(tmp(), 'proj');
  fs.mkdirSync(folder);
  const f = folder.split(path.sep).join('/');
  const yes = (command) => autoApprove({ folder, tool: 'Bash', input: { command }, cwd: folder });
  assert.ok(yes(`cd "${f}" && .venv/Scripts/python.exe -m pytest -q 2>&1 | tail -3`));
  assert.ok(yes(`cd "${f}" && ./.venv/Scripts/python.exe -m pytest -q 2>&1 | tail -8 && ./.venv/Scripts/python.exe -m ruff check . 2>&1 | tail -5`));
  for (const c of [`cd "${f}/.." && pytest`, `cd "${f}" && git push`, 'cd ~ && pytest', `cd "${f}"`, 'pytest | sh', 'pytest 2>&1 | tail -3; git push', 'pytest && curl x', 'pytest | tail -3 > y']) assert.ok(!yes(c), c);
});

test('reading inside the project is approved; git and anything that could write are not', () => {
  const folder = path.join(tmp(), 'proj');
  fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
  const f = folder.split(path.sep).join('/');
  const yes = (command) => autoApprove({ folder, tool: 'Bash', input: { command }, cwd: folder });
  for (const c of [`cd "${f}" && cat src/a.py`, 'sed -n 140,175p src/a.py; echo "=== refs ==="; grep -n "def x\\|def y" -r src', 'grep -rn "x" src | head -20',
    'ls -la src', 'wc -l src/*.py', 'sha256sum src/a.py | tail -2', `cd "${f}" && .venv/Scripts/python.exe -m pytest -q 2>&1 | grep -n "Error" | head -5`]) assert.ok(yes(c), c);
  for (const c of ['git status', 'cat ../x', 'cat /etc/passwd', 'cat .env', 'cat .e*', 'grep -r x .', 'grep -r x', 'cat src/a.py > b', 'cat src/a.py >> b', 'echo hi', 'echo x > src/a.py',
    'sed -i s/a/b/ src/a.py', 'sed -n 1w/tmp/x src/a.py', 'find . -delete', 'cat $(rm x)', 'cat "$HOME/x"', 'ls; python x.py', 'ls && curl x', 'cat src/a.py | sh', 'ls || rm x', 'grep -f /etc/x src/a.py']) assert.ok(!yes(c), c);
});
