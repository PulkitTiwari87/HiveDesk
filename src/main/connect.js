'use strict';
// Connect the Claude desktop app to Hivedesk: add the plugin's MCP server (claude-plugin/server.cjs) to
// claude_desktop_config.json so Claude can list, brief and manage the agents from its own chat.
// Merge-only: other servers and settings are kept, the original is backed up, and "remove" takes only ours out.
//   node src/main/connect.js            show what would change
//   node src/main/connect.js --apply    do it (restart the Claude app afterwards)
//   node src/main/connect.js --remove   take Hivedesk out again

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NAME = 'hivedesk';
const FILE = 'claude_desktop_config.json';

/** Where Claude desktop keeps its config, best guess first. The Microsoft Store build reads a redirected copy. */
function configPaths({ env = process.env, platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'darwin') return [path.join(home, 'Library', 'Application Support', 'Claude', FILE)];
  if (platform !== 'win32') return [path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', FILE)];
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  let store = [];
  try { store = fs.readdirSync(path.join(local, 'Packages')).filter((n) => /^Claude_/i.test(n)).map((n) => path.join(local, 'Packages', n, 'LocalCache', 'Roaming', 'Claude', FILE)); } catch { /* not a Store install */ }
  return [...store, path.join(roaming, 'Claude', FILE)];
}

/** The config to edit: an existing file, else the first location whose folder exists, else the standard one (created). */
function pickConfig(paths) {
  return paths.find((p) => fs.existsSync(p)) || paths.find((p) => fs.existsSync(path.dirname(p))) || paths[paths.length - 1];
}

/** Absolute path of node, or null. Claude desktop starts the server itself, so "node" on its PATH is not enough. */
function findNode(env = process.env) {
  if (!process.versions.electron) return process.execPath; // running under plain node
  const exts = process.platform === 'win32' ? ['.exe', '.cmd'] : [''];
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean)) {
    for (const ext of exts) { const p = path.join(dir, `node${ext}`); try { if (fs.statSync(p).isFile()) return p; } catch { /* next */ } }
  }
  return null;
}

/** claude-plugin/server.cjs inside this checkout or the installed app (a packaged app keeps it outside the asar). */
function serverPath(root = path.join(__dirname, '..', '..')) {
  return path.join(root, 'claude-plugin', 'server.cjs').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

function parse(text) {
  if (!String(text || '').trim()) return {};
  let cfg;
  try { cfg = JSON.parse(String(text).replace(/^﻿/, '')); } catch { throw new Error('The Claude config file is not valid JSON. Fix it first, nothing was changed.'); }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('The Claude config file is not a JSON object. Nothing was changed.');
  return cfg;
}

/** Pure: the config text with our server added (or removed). Everything else in the file is kept. */
function merge(text, entry, { remove = false } = {}) {
  const cfg = parse(text);
  const had = cfg.mcpServers && typeof cfg.mcpServers === 'object' && !Array.isArray(cfg.mcpServers);
  const servers = had ? cfg.mcpServers : {};
  const before = JSON.stringify(servers[NAME]);
  if (remove) delete servers[NAME]; else servers[NAME] = entry;
  if (remove && !had) { /* nothing to write back */ } else cfg.mcpServers = servers;
  return { text: `${JSON.stringify(cfg, null, 2)}\n`, changed: before !== JSON.stringify(servers[NAME]), existed: before !== undefined };
}

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

/** Show (default) or make (apply) the change. Never throws: returns { ok, ... } with a message the UI can show. */
function connect({ apply = false, remove = false, file, root, nodePath, env = process.env } = {}) {
  try {
    const target = file || pickConfig(configPaths({ env }));
    const server = serverPath(root);
    if (!remove && !fs.existsSync(server)) return { ok: false, error: `The plugin server was not found at ${server}.` };
    const node = nodePath || findNode(env);
    if (!remove && !node) return { ok: false, error: 'Node.js was not found on PATH. Claude runs the Hivedesk server with Node.js: install it from nodejs.org, then try again.' };
    const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    const m = merge(old, { command: node, args: [server] }, { remove });
    const out = { ok: true, file: target, changed: m.changed, connected: !remove, applied: false };
    if (!m.changed) return { ...out, message: remove ? 'Hivedesk was not in the Claude config.' : 'Already connected.' };
    if (!apply) return { ...out, message: `${remove ? 'Would remove' : 'Would add'} Hivedesk ${remove ? 'from' : 'to'} ${target}.` };
    if (old) {
      out.backup = `${target}.hivedesk-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
      fs.copyFileSync(target, out.backup);
    }
    atomicWrite(target, m.text);
    return { ...out, applied: true, message: `${remove ? 'Removed Hivedesk from' : 'Connected Hivedesk in'} ${target}. Restart the Claude app to ${remove ? 'finish' : 'use it'}.` };
  } catch (e) { return { ok: false, error: e.message }; }
}

/** Is Hivedesk in the Claude desktop config already? */
function status({ file, env = process.env } = {}) {
  const target = file || pickConfig(configPaths({ env }));
  try {
    const cfg = parse(fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '');
    return { file: target, connected: !!(cfg.mcpServers && cfg.mcpServers[NAME]) };
  } catch (e) { return { file: target, connected: false, error: e.message }; }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--file');
  const r = connect({ apply: args.includes('--apply'), remove: args.includes('--remove'), file: i >= 0 ? args[i + 1] : undefined });
  console.log(r.ok ? `${r.message}${r.backup ? `\nBackup: ${r.backup}` : ''}${!r.applied && r.changed ? '\nRun again with --apply to do it.' : ''}` : `Failed: ${r.error}`);
  process.exit(r.ok ? 0 : 1);
}

module.exports = { connect, status, merge, configPaths, pickConfig, serverPath, findNode, NAME };
