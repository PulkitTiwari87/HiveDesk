'use strict';
// A git worktree per agent, with checkpoints and rollback. Only folders created here are ever reset.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const MARK = '.hivedesk-worktrees';

/** New worktree on branch hive/<name>, next to (never inside) the project. The human's checkout is not touched. */
function create(project, name) {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(name)) return { ok: false, error: 'Bad worktree name.' };
  try {
    const top = path.resolve(git(project, 'rev-parse', '--show-toplevel'));
    try { git(top, 'rev-parse', 'HEAD'); } catch { return { ok: false, error: 'The project has no commit yet, so there is nothing to branch from.' }; }
    const dir = path.join(path.dirname(top), MARK, `${path.basename(top)}-${name}`);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      const exists = git(top, 'branch', '--list', `hive/${name}`);
      git(top, 'worktree', 'add', ...(exists ? [dir, `hive/${name}`] : ['-b', `hive/${name}`, dir]));
    }
    return { ok: true, dir, branch: `hive/${name}` };
  } catch (e) { return { ok: false, error: String(e.stderr || e.message).trim().split('\n').pop() }; }
}

function guard(dir) { // refuse anything that is not one of ours, on its own hive/ branch
  if (path.basename(path.dirname(path.resolve(dir))) !== MARK) throw new Error('Not a Hivedesk worktree.');
  if (!git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').startsWith('hive/')) throw new Error('That worktree is not on a hive/ branch.');
}

/** Commit everything in the agent's worktree on its own branch. */
function checkpoint(dir, label = 'checkpoint') {
  try {
    guard(dir);
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=Hivedesk', '-c', 'user.email=hive@hivedesk.local', 'commit', '-q', '--allow-empty', '--no-verify', '-m', `hive: ${String(label).slice(0, 80)}`);
    return { ok: true, sha: git(dir, 'rev-parse', '--short', 'HEAD') };
  } catch (e) { return { ok: false, error: String(e.stderr || e.message).trim() }; }
}

/** Back to a checkpoint. The current state is checkpointed first, so a rollback can itself be undone. */
function rollback(dir, sha) {
  if (!/^[0-9a-f]{6,40}$/i.test(sha || '')) return { ok: false, error: 'Bad checkpoint id.' };
  const saved = checkpoint(dir, `before rollback to ${sha}`);
  if (!saved.ok) return saved;
  try {
    git(dir, 'reset', '--hard', '-q', sha);
    return { ok: true, undo: saved.sha };
  } catch (e) { return { ok: false, error: String(e.stderr || e.message).trim() }; }
}

function history(dir) {
  try {
    guard(dir);
    return git(dir, 'log', '--grep=^hive:', '-n', '20', '--format=%h%x09%cI%x09%s').split('\n').filter(Boolean)
      .map((l) => { const [sha, at, subject] = l.split('\t'); return { sha, at, label: subject.replace(/^hive: /, '') }; });
  } catch { return []; }
}

module.exports = { create, checkpoint, rollback, history };
