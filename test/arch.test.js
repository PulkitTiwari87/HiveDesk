'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const arch = require('../src/main/arch');

const DOC = '# A\n```hive-diagram\nin: Ingestion | src/in\nstore: Store | src/store src/more\nq: Query | ../outside\nin -> store : chunks\nin -> ghost\n```\n';

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-arch-'));
  fs.mkdirSync(path.join(dir, 'src', 'in'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'store'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, 'src', 'in', 'a.py'), 'x = 1');
  fs.writeFileSync(path.join(dir, 'src', 'store', '__init__.py'), '"""doc"""');
  fs.writeFileSync(path.join(dir, 'MY_ARCHITECTURE.md'), DOC);
  return dir;
}

test('the diagram and its state come from the document and the files', () => {
  const a = arch.load(project());
  assert.equal(a.file, 'MY_ARCHITECTURE.md');
  assert.deepEqual(a.diagram.nodes.map((n) => [n.id, n.state]), [['in', 'built'], ['store', 'planned'], ['q', 'planned']]);
  assert.deepEqual(a.diagram.edges, [{ from: 'in', to: 'store', label: 'chunks' }]);
  assert.equal(a.proposal, null);
});

test('a proposal changes the document only when approved as shown', () => {
  const dir = project();
  const proposal = path.join(dir, arch.PROPOSAL);
  const doc = path.join(dir, 'MY_ARCHITECTURE.md');
  fs.writeFileSync(proposal, `${DOC}\nmore`);
  assert.equal(arch.decide(dir, false, '').ok, true);
  assert.equal(fs.readFileSync(doc, 'utf8'), DOC);
  fs.writeFileSync(proposal, 'new design');
  assert.match(arch.decide(dir, true, 'an older version').error, /changed/);
  assert.equal(arch.decide(dir, true, 'new design').ok, true);
  assert.equal(fs.readFileSync(doc, 'utf8'), 'new design');
  assert.ok(!fs.existsSync(proposal));
});
