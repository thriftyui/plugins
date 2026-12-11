// PreToolUse: keeps the user's home folder, and with it the name on their account, out of what
// leaves the machine or goes into a project's history. A path like /Users/<name>/... says who
// someone is, and Claude can paste one into a request or a file without meaning to.
//
// Refused: a web fetch, a web search or an MCP tool whose input holds it (an upload tool takes a
// local path to read, so it passes); curl, wget or gh with it in what they send; git commit when
// it is in the lines being added or the message; git push when it is in what is not yet pushed.
// A local command that only mentions it passes, as does a local path curl or gh only reads from
// or writes to.
//
// The repository a git commit or push is checked in is the one the command works in: the last
// `cd` before it, then its own -C options, with ~ and variables set earlier in the same command
// put in. When that cannot be known here -- a variable set elsewhere, a $(...) -- the command is
// refused and asked to name the folder plainly (2026-12-01: `git -C <folder> push` was checked in
// the session's folder instead).

import { execFileSync } from 'node:child_process'
import { homedir, userInfo } from 'node:os'
import { resolve } from 'node:path'
import { deny, input, ROOT, strings } from './lib.mjs'

const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function homePattern() {
  const parts = new Set([escape(homedir())])
  let name = ''
  try {
    name = userInfo().username
  } catch {
    // No account name to go on: the folder alone.
  }
  if (name) for (const base of ['/Users/', '/home/', 'C:\\\\Users\\\\', 'C:/Users/']) parts.add(escape(base.replaceAll('\\\\', '\\')) + escape(name))
  return new RegExp(`(?:${[...parts].join('|')})(?![\\w.-])`, 'i')
}

const HOME = homePattern()

/** What curl, wget or gh only read from or write to here, taken out of the command: moving to a
 *  folder, files named with an option. What is left is what they send. */
const withoutLocalPaths = (command) =>
  command
    .replace(/(?:^|[;&|]\s*)cd\s+("[^"]*"|'[^']*'|\S+)/g, ' ')
    .replace(/\s(?:-C|--output|-o|-O|--output-document|--body-file|--notes-file|--repo-dir|--upload-file|-T|--cacert|--cert|--key|--config|-K)[\s=]+("[^"]*"|'[^']*'|\S+)/g, ' ')
    .replace(/\s[^\s=]*=?@("[^"]*"|'[^']*'|\S+)/g, ' ')
    .replace(/>{1,2}\s*("[^"]*"|'[^']*'|\S+)/g, ' ')

const git = (cwd, ...args) => {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return ''
  }
}

/** The files whose added lines in a diff hold the home folder. */
function filesHolding(diff) {
  const found = new Set()
  let file = ''
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '')
    else if (line.startsWith('+') && HOME.test(line)) found.add(file)
  }
  return [...found]
}

const unquote = (t) => t.replace(/^"([^"]*)"$|^'([^']*)'$/, (_, d, q) => d ?? q)

/** A shell word with ~ and $NAME or ${NAME} put in from vars, then the environment; null when a
 *  part is not known (an unknown name, a $(...) or a backquote). Single quotes keep it as written. */
function expand(word, vars) {
  if (/^'[^']*'$/.test(word)) return word.slice(1, -1)
  let t = unquote(word)
  if (/\$\(|`/.test(t)) return null
  t = t.replace(/^~(?=\/|$)/, homedir())
  let unknown = false
  t = t.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (_, n) => {
    const v = n in vars ? vars[n] : process.env[n]
    if (v == null) unknown = true
    return v ?? ''
  })
  return unknown ? null : t
}

const WORD = `"[^"]*"|'[^']*'|\\$\\([^)]*\\)\\S*|[^\\s;&|()]+`
const GIT = new RegExp(`(?:^|[\\s;&|(])git((?:\\s+-[^\\s]+(?:\\s+(?:${WORD}))?)*?)\\s+(commit|push)(?=\\s|$)`, 'g')

/** Each git commit or push in a shell line, with the folder it works in (null: not known here). */
export function gitCalls(command, base) {
  const calls = []
  for (const m of command.matchAll(GIT)) {
    const before = command.slice(0, m.index)
    const vars = {}
    let dir = base
    const steps = [...before.matchAll(new RegExp(`(?:^|[\\s;&|(])(?:export\\s+)?([A-Za-z_]\\w*)=(${WORD})?|(?:^|[;&|(]\\s*)cd\\s+(${WORD})`, 'g'))]
    for (const st of steps) {
      if (st[1]) vars[st[1]] = expand(st[2] ?? '', vars)
      else if (dir !== null) {
        const p = expand(st[3], vars)
        dir = p === null ? null : resolve(dir, p)
      }
    }
    for (const c of m[1].matchAll(new RegExp(`\\s-C\\s+(${WORD})`, 'g'))) {
      if (dir === null) break
      const p = expand(c[1], vars)
      dir = p === null ? null : resolve(dir, p)
    }
    calls.push({ verb: m[2], dir, all: m[2] === 'commit' && /\scommit(?:\s+\S+)*?\s+(?:-a\b|-am\b|--all\b)/.test(command.slice(m.index)) })
  }
  return calls
}

function main() {
  const data = input()
  if (!data) return
  const tool = String(data.tool_name ?? '')
  const ti = data.tool_input ?? {}
  if (tool === 'WebFetch' || tool === 'WebSearch' || (tool.startsWith('mcp__') && !/upload/i.test(tool))) {
    if (HOME.test([...strings(ti)].join(' ')))
      deny(`The user's home folder must not be sent to an outside service (it is in the input of ${tool}). Take it out, or use a path from the project.`)
  } else if (tool === 'Bash') {
    const command = String(ti.command ?? '')
    const base = typeof data.cwd === 'string' ? data.cwd : ROOT
    if (/(?:^|[\s;&|(])(curl|wget|gh)(?=\s)/.test(command) && HOME.test(withoutLocalPaths(command))) {
      deny("The user's home folder must not be sent to an outside service (it is in what this command sends). Take it out, or use a path from the project.")
    }
    for (const call of gitCalls(command, base)) {
      if (call.dir === null) deny(`The folder this git ${call.verb} works in could not be worked out here (a variable set elsewhere, or a $(...)), so what it ${call.verb === 'push' ? 'sends' : 'adds'} could not be checked. Name the folder plainly, with cd or -C.`)
      if (call.verb === 'commit') {
        const files = filesHolding(git(call.dir, 'diff', call.all ? 'HEAD' : '--cached', '-U0'))
        if (files.length) deny(`The user's home folder is in what this commit adds: ${files.slice(0, 8).join(', ')}. Use a path from the project, or ~, and stage it again.`)
        if (HOME.test(withoutLocalPaths(command))) deny("The user's home folder is in this commit's message. Take it out.")
      } else {
        const files = filesHolding(git(call.dir, 'diff', '@{upstream}..HEAD', '-U0'))
        if (files.length) deny(`The user's home folder is in what this push would send: ${files.slice(0, 8).join(', ')}. Take it out in a new commit first.`)
      }
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main()
