// node --test plugins/baseline/scripts/prompt-improvement.test.mjs
//
// Criterion, declared before the run: a message that asks for something -- rough, half a sentence, thinking aloud --
// gets the reminder as UserPromptSubmit additionalContext, valid JSON; a go, a stop, a yes or no, a message starting
// with * or /, and a harness message get nothing; unreadable input gets nothing and exits 0.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HOOK = fileURLToPath(new URL('./prompt-improvement.mjs', import.meta.url))
const run = (stdin) => execFileSync('node', [HOOK], { input: stdin, encoding: 'utf8' })
const hook = (prompt) => run(JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt }))

test('a rough request gets the reminder', () => {
  for (const p of [
    'i feel like the orchestrator needs to be available for users to use it with terminal and files.. im confused even trying to explain this',
    'Claude corrects a users input in orchestrator?',
    'fix the bug',
  ]) {
    const out = JSON.parse(hook(p))
    assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit')
    assert.match(out.hookSpecificOutput.additionalContext, /Your request:/)
  }
})

test('decisions already worded, skips and harness messages get nothing', () => {
  for (const p of ['yes', 'Go', 'do it now', 'stop', 'ok.', '* just run it', '/baseline:session-close', '<task-notification>x</task-notification>', '<<autonomous-loop-dynamic>>', '', '   ']) {
    assert.equal(hook(p), '', `expected nothing for ${JSON.stringify(p)}`)
  }
})

test('unreadable input gets nothing', () => {
  assert.equal(run('not json'), '')
})
