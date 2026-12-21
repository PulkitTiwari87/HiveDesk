'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { connect, status, merge, configPaths, pickConfig, serverPath } = require('../src/main/connect');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hd-connect-'));
const ENTRY = { command: 'C:/node/node.exe', args: ['C:/hd/claude-plugin/server.cjs'] };

test('merge adds only our server and keeps everything else', () => {
  const old = JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } });
  const m = merge(old, ENTRY);
  const cfg = JSON.parse(m.text);
  assert.deepEqual(cfg.mcpServers.other, { command: 'x' });
  assert.deepEqual(cfg.mcpServers.hivedesk, ENTRY);
  assert.equal(cfg.theme, 'dark');
  assert.deepEqual([m.changed, m.existed], [true, false]);
  assert.equal(merge(m.text, ENTRY).changed, false, 'idempotent');
  assert.equal(merge('', ENTRY).changed, true, 'an empty or missing file is fine');
});

test('remove takes out only ours', () => {
  const both = merge(JSON.stringify({ mcpServers: { other: { command: 'x' } } }), ENTRY).text;
  const gone = JSON.parse(merge(both, ENTRY, { remove: true }).text);
  assert.deepEqual(Object.keys(gone.mcpServers), ['other']);
  assert.equal(merge('{}', ENTRY, { remove: true }).changed, false);
});

test('bad config is refused and never overwritten', () => {
  const dir = tmp(), file = path.join(dir, 'claude_desktop_config.json');
  fs.writeFileSync(file, '{ not json');
  const r = connect({ apply: true, file, nodePath: 'node' });
  assert.equal(r.ok, false);
  assert.match(r.error, /not valid JSON/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ not json');
  fs.writeFileSync(file, '[1,2]');
  assert.match(connect({ apply: true, file, nodePath: 'node' }).error, /not a JSON object/);
});

test('dry run writes nothing; apply writes with a backup; remove undoes it', () => {
  const dir = tmp(), file = path.join(dir, 'claude_desktop_config.json');
  const original = JSON.stringify({ mcpServers: { other: { command: 'x' } }, keep: 1 }, null, 2);
  fs.writeFileSync(file, original);
  const dry = connect({ file, nodePath: 'C:/node/node.exe' });
  assert.deepEqual([dry.ok, dry.changed, dry.applied], [true, true, false]);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(status({ file }).connected, false);

  const done = connect({ apply: true, file, nodePath: 'C:/node/node.exe' });
  assert.equal(done.applied, true);
  assert.equal(fs.readFileSync(done.backup, 'utf8'), original, 'the backup is the file as it was');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(cfg.mcpServers.hivedesk.args, [serverPath()]);
  assert.deepEqual([cfg.keep, cfg.mcpServers.other.command], [1, 'x']);
  assert.equal(status({ file }).connected, true);
  assert.equal(connect({ apply: true, file, nodePath: 'C:/node/node.exe' }).message, 'Already connected.');

  const off = connect({ apply: true, remove: true, file });
  assert.equal(off.applied, true);
  assert.equal(status({ file }).connected, false);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers.other.command, 'x');
});

test('a new config file is created when Claude has none yet', () => {
  const file = path.join(tmp(), 'Claude', 'claude_desktop_config.json');
  const r = connect({ apply: true, file, nodePath: 'C:/node/node.exe' });
  assert.deepEqual([r.ok, r.applied, r.backup], [true, true, undefined]);
  assert.equal(status({ file }).connected, true);
});

test('config location: Store build first, then the standard one; asar paths are unpacked', () => {
  const home = tmp();
  const local = path.join(home, 'Local'), roaming = path.join(home, 'Roaming');
  fs.mkdirSync(path.join(local, 'Packages', 'Claude_abc123', 'LocalCache', 'Roaming', 'Claude'), { recursive: true });
  fs.mkdirSync(path.join(roaming, 'Claude'), { recursive: true });
  const paths = configPaths({ env: { LOCALAPPDATA: local, APPDATA: roaming }, platform: 'win32', home });
  assert.match(paths[0], /Packages[\\/]Claude_abc123[\\/]LocalCache[\\/]Roaming[\\/]Claude[\\/]claude_desktop_config\.json$/);
  assert.equal(paths.length, 2);
  assert.equal(pickConfig(paths), paths[0], 'the Store folder exists, so that is the one Claude reads');
  assert.equal(configPaths({ platform: 'darwin', home })[0], path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'));
  assert.match(serverPath('C:/R/app.asar/'), /app\.asar\.unpacked[\\/]claude-plugin[\\/]server\.cjs$/);
});
