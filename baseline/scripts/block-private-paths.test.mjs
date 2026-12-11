// node --test plugins/baseline/scripts/block-private-paths.test.mjs
//
// Criterion, declared before the run: a git push or commit is checked in the repository it works in, however that
// folder is named -- the session's folder, a leading cd, -C (absolute or relative), a variable set in the same line,
// ~ -- and refused when what it sends or adds holds the home folder; the same commands on a clean repository pass;
// a folder that cannot be known here ($(...), a variable set elsewhere) is refused. Null reading: the old hook, which
// checked only the session's folder or a leading cd, passes the -C and variable cases, so they fail against it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOOK = fileURLToPath(new URL('./block-private-paths.mjs', import.meta.url))
const hook = (command, cwd) =>
  execFileSync('node', [HOOK], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }), encoding: 'utf8' })
const denied = (out) => out.includes('"permissionDecision":"deny"')
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

/** A clone of a bare origin with one pushed commit, then one commit not pushed whose file holds `line`. */
function repo(root, name, line) {
  const origin = join(root, `${name}-origin.git`)
  const dir = join(root, name)
  execFileSync('git', ['init', '-q', '--bare', origin])
  execFileSync('git', ['clone', '-q', origin, dir], { stdio: 'ignore' })
  writeFileSync(join(dir, 'a.txt'), 'first\n')
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'first'); git(dir, 'push', '-q', 'origin', 'HEAD')
  writeFileSync(join(dir, 'b.txt'), `${line}\n`)
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'second')
  return dir
}

const root = mkdtempSync(join(tmpdir(), 'private-paths-'))
const dirty = repo(root, 'dirty', `see ${homedir()}/notes`)
const clean = repo(root, 'clean', 'see ~/notes')
const elsewhere = join(root, 'elsewhere')
mkdirSync(elsewhere)
// A staged, uncommitted file holding the home folder, for the commit cases.
writeFileSync(join(dirty, 'c.txt'), `${homedir()}/x\n`); git(dirty, 'add', 'c.txt')
writeFileSync(join(clean, 'c.txt'), 'nothing private\n'); git(clean, 'add', 'c.txt')

const CASES = [
  ['push, in the session folder', 'git push', dirty, true],
  ['push, after a leading cd', `cd "${dirty}" && git push`, elsewhere, true],
  ['push, with -C, absolute', `git -C "${dirty}" push`, elsewhere, true],
  ['push, with -C, relative', `git -C ${relative(elsewhere, dirty)} push`, elsewhere, true],
  ['push, -C after a cd', `cd "${root}" && git -C dirty push origin HEAD`, elsewhere, true],
  ['push, folder in a variable', `D="${dirty}"; git -C "$D" push`, elsewhere, true],
  ['push, folder from $(...)', 'git -C "$(pwd)" push', clean, true],
  ['push, a variable set elsewhere', 'git -C "$NOT_SET_HERE_9" push', clean, true],
  ['commit, with -C', `git -C "${dirty}" commit -m x`, elsewhere, true],
  ['commit, folder in a variable', `export D=${dirty} && git -C $D commit -m x`, elsewhere, true],
  ['push, clean, session folder', 'git push', clean, false],
  ['push, clean, with -C', `git -C "${clean}" push`, dirty, false],
  ['push, clean, in a variable', `D="${clean}"; git -C "$D" push`, dirty, false],
  ['commit, clean, with -C', `git -C "${clean}" commit -m x`, dirty, false],
  ['a git command that is neither', `git -C "${dirty}" status`, elsewhere, false],
]

for (const [name, command, cwd, refuse] of CASES) {
  test(name, () => {
    assert.equal(denied(hook(command, cwd)), refuse, `${refuse ? 'should refuse' : 'should pass'}: ${command}`)
  })
}
