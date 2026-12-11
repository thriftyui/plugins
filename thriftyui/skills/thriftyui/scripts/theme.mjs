#!/usr/bin/env node
// The app's theme between the person and Claude, in an app Thrifty Builder made. Builder's theme columns write
// .thrifty-builder/theme.json as the person picks; Claude sets a look asked for in words through this script, never
// with its file editing tools, so Claude Code's undo (/rewind) never holds theme.json and cannot take back the
// person's own picks ("External changes can be lost", Checkpointing; ThriftyUI research/claude-code-hooks-and-
// checkpoints.md). Three uses:
//
//   node .claude/skills/thriftyui/skills/thriftyui/scripts/theme.mjs set '{"picks":{"accent":"orange"}}'
//       Claude: the keys given are merged into theme.json; the rest kept. Builder writes src/theme.css from it.
//   theme.mjs notice   (hook: UserPromptSubmit, PostToolBatch)
//       Tells Claude what changed in theme.json since this session last saw it, when Claude did not change it.
//   theme.mjs guard    (hook: PreToolUse on Edit and Write)
//       Refuses Claude's file tools on theme.json and src/theme.css, with the way to do it instead.
//
// What each session last saw is kept in .thrifty-builder/claude-seen.json (left out of git). Any fault in a hook
// is silent: a hook never stands in Claude's way.

import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// The app's folder: the project Claude Code names to hooks, else the nearest folder up from where this runs that
// holds .thrifty-builder, else the nearest up from this script (in an app Builder made, at
// <app>/.claude/skills/thriftyui/skills/thriftyui/scripts/theme.mjs).
const HERE = dirname(realpathSync(fileURLToPath(import.meta.url)))
function appFolder() {
  const up = (from) => {
    for (let d = resolve(from); ; d = dirname(d)) {
      if (existsSync(join(d, '.thrifty-builder'))) return d
      if (dirname(d) === d) return null
    }
  }
  const named = process.env.CLAUDE_PROJECT_DIR
  return (named && existsSync(join(named, '.thrifty-builder')) ? resolve(named) : null) ?? up(process.cwd()) ?? up(HERE) ?? resolve(process.cwd())
}
const ROOT = appFolder()
// How Claude runs this script, from the app's folder.
const RUN = `node ${relative(ROOT, join(HERE, 'theme.mjs')).split(sep).join('/')}`
const PICKS = join(ROOT, '.thrifty-builder/theme.json')
const THEME_CSS = join(ROOT, 'src/theme.css')
const SEEN = join(ROOT, '.thrifty-builder/claude-seen.json')
const KEYS = ['picks', 'style', 'palette', 'tailwind', 'shadcn']
const KEPT = 8

const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null)
const writeAtomic = (file, text) => {
  mkdirSync(dirname(file), { recursive: true })
  const part = `${file}.${process.pid}.part`
  writeFileSync(part, text)
  renameSync(part, file)
}
const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function seen() {
  const s = parse(read(SEEN) ?? '')
  return s && typeof s.sessions === 'object' && s.sessions ? s : { sessions: {} }
}
function remember(state) {
  const ids = Object.keys(state.sessions).sort((a, b) => state.sessions[b].at - state.sessions[a].at)
  for (const id of ids.slice(KEPT)) delete state.sessions[id]
  writeAtomic(SEEN, JSON.stringify(state, null, 2) + '\n')
}

// Every leaf of a theme, by its path: "picks.accent" -> "pink".
function leaves(value, at = '', out = new Map()) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) leaves(v, at ? `${at}.${k}` : k, out)
  } else if (at) {
    out.set(at, JSON.stringify(value))
  }
  return out
}
const shown = (v) => (v === undefined ? '(none)' : v === '"funfetti"' ? 'funfetti (shown as Sprinkles)' : v.replace(/^"|"$/g, ''))
function changes(before, after) {
  const a = leaves(parse(before) ?? {})
  const b = leaves(parse(after) ?? {})
  const lines = []
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    if (a.get(path) !== b.get(path)) lines.push(`- ${path}: ${shown(a.get(path))} -> ${shown(b.get(path))}`)
  }
  return lines
}

function merge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch
  const out = base && typeof base === 'object' && !Array.isArray(base) ? { ...base } : {}
  for (const [k, v] of Object.entries(patch)) out[k] = merge(out[k], v)
  return out
}

async function input() {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  return parse(text) ?? {}
}

function set(arg) {
  const patch = parse(arg ?? '')
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    console.error(`Give the keys to change as JSON, e.g. ${RUN} set '{"picks":{"accent":"orange"}}'`)
    process.exit(2)
  }
  const unknown = Object.keys(patch).filter((k) => !KEYS.includes(k))
  if (unknown.length) {
    console.error(`theme.json has no ${unknown.join(', ')}: its keys are ${KEYS.join(', ')} (theme-json.md).`)
    process.exit(2)
  }
  const before = read(PICKS) ?? '{}'
  const next = JSON.stringify(merge(parse(before) ?? {}, patch), null, 2)
  writeAtomic(PICKS, next)
  // Claude's own change: every session's record moves with it, so none is told of it as the person's.
  const state = seen()
  for (const id of Object.keys(state.sessions)) state.sessions[id] = { text: next, at: Date.now() }
  remember(state)
  const lines = changes(before, next)
  console.log(lines.length ? `Set in .thrifty-builder/theme.json:\n${lines.join('\n')}` : 'theme.json already had these.')
  console.log('Builder writes src/theme.css from it within a moment while the app is open in Builder.')
}

async function notice() {
  const hook = await input()
  const now = read(PICKS)
  const id = String(hook.session_id ?? '')
  if (now === null || !id) return
  const state = seen()
  const last = state.sessions[id]
  state.sessions[id] = { text: now, at: Date.now() }
  if (!last) return remember(state)
  if (last.text === now) return
  remember(state)
  const lines = changes(last.text, now)
  if (!lines.length) return
  const shownLines = lines.length > 40 ? [...lines.slice(0, 40), `- and ${lines.length - 40} more`] : lines
  const context = [
    "The person changed this app's theme themselves since you last saw it -- in Builder's theme columns -- not you:",
    ...shownLines,
    'It is in .thrifty-builder/theme.json now, and Builder writes src/theme.css from it. Their picks stand: build to',
    'them, and where you set a look earlier that they have since changed, theirs replaces it.',
  ].join('\n')
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: hook.hook_event_name, additionalContext: context } }))
}

async function guard() {
  const hook = await input()
  const file = hook.tool_input?.file_path ?? hook.tool_input?.notebook_path
  if (!file) return
  // Real paths both sides, so a folder reached through a link is still this one.
  const real = (f) => (existsSync(f) ? realpathSync(f) : dirname(f) === f ? f : join(real(dirname(f)), basename(f)))
  const path = real(resolve(String(file)))
  if (path !== real(PICKS) && path !== real(THEME_CSS)) return
  const reason =
    path === real(PICKS)
      ? "Set the theme with the thriftyui skill's script, not the file tools, so Claude Code's undo can never take back " +
        `the person's own picks: ${RUN} set '<the keys to change, as JSON>' (values: theme-json.md, beside the ` +
        'thriftyui skill).'
      : 'src/theme.css is written by Thrifty Builder from .thrifty-builder/theme.json: set the theme there with ' +
        `${RUN} set '<the keys to change, as JSON>'.`
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }),
  )
}

const [use, arg] = process.argv.slice(2)
if (use === 'set') set(arg)
else if (use === 'notice') await notice().catch(() => {})
else if (use === 'guard') await guard().catch(() => {})
else {
  console.error('Use: theme.mjs set <json> | notice | guard')
  process.exit(2)
}
