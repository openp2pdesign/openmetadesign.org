// Read files from a git repository at a branch, never from the working tree,
// so a build sees exactly what is committed.
import { execFileSync } from 'node:child_process';

const run = (repo, args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

export const sha = (repo, branch) => run(repo, ['rev-parse', branch]).toString().trim();
export const exists = (repo, branch, path) => {
  try { run(repo, ['cat-file', '-e', `${branch}:${path}`]); return true; } catch { return false; }
};
export const readBuffer = (repo, branch, path) => run(repo, ['show', `${branch}:${path}`]);
export const readText = (repo, branch, path) => readBuffer(repo, branch, path).toString('utf8');
export const isDir = (repo, branch, path) => {
  try { return run(repo, ['cat-file', '-t', `${branch}:${path}`]).toString().trim() === 'tree'; } catch { return false; }
};
// Names of the files directly inside a directory
export const list = (repo, branch, dir) => {
  try { return run(repo, ['ls-tree', '--name-only', `${branch}:${dir}`]).toString().split('\n').filter(Boolean); } catch { return []; }
};
// How many commits the local branch has that origin/<branch> hasn't (null if unknown)
export const aheadOfOrigin = (repo, branch) => {
  try { return Number(run(repo, ['rev-list', '--count', `origin/${branch}..${branch}`]).toString().trim()); } catch { return null; }
};
