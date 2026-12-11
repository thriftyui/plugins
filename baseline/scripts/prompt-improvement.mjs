// UserPromptSubmit: prompt improvement. Every message that asks for something
// reaches Claude with a reminder to rewrite it first, as the clear request a
// senior practitioner in the field would act on, and to work from the
// rewrite (rules/core.md, "The user's input, rewritten first").
//
// The pattern is the field's: severity1's claude-code-prompt-improver (MIT,
// github.com/severity1/claude-code-prompt-improver, read 2026-12-05) checks
// each prompt from a UserPromptSubmit hook, researches before asking, asks
// only grounded questions, then does the request "as if it had been clear
// from the start"; Anthropic's feature-dev plugin puts "Clarifying
// Questions" before any design (github.com/anthropics/claude-plugins-official,
// plugins/feature-dev/commands/feature-dev.md, Phase 3).
//
// A UserPromptSubmit hook "can't replace the prompt; it only injects
// additionalContext alongside it" (code.claude.com/docs/en/hooks.md,
// UserPromptSubmit): the user's words reach Claude unchanged, and the
// rewrite is Claude's, shown at the top of its reply.
//
// Skipped, as the prompt-improver skips them: a message starting with `*`
// (the user's way to skip it) or `/` (a command); harness messages (a task
// notification, a scheduled loop); and a short answer -- a go, a stop, a
// yes or no -- which is a decision already worded, not a request to rewrite.

import { pathToFileURL } from 'node:url'
import { input } from './lib.mjs'

const SHORT = /^(yes|yeah|yep|yea|no|nope|ok|okay|k|go|go ahead|do it|do it now|stop|wait|hold|thanks|thank you|ty|sure|right|correct|exactly|agreed|good|great|perfect|done|next|continue|keep going|proceed)[.!]*$/i

/** Whether `prompt` is a message to rewrite. */
export function wanted(prompt) {
  const p = (prompt ?? '').trim()
  if (!p) return false
  if (p.startsWith('*') || p.startsWith('/')) return false
  if (/^<(task-notification|system-reminder|local-command|command-name)/.test(p)) return false
  if (p.startsWith('<<autonomous-loop')) return false
  if (SHORT.test(p)) return false
  return true
}

export const REMINDER =
  "[baseline] Prompt improvement: before any work, rewrite this message as the clear request a senior practitioner " +
  "in its field would act on (rules, \"The user's input, rewritten first\"). Research what it rests on first -- the " +
  "conversation, the project's files and records, the maker's documentation -- and do not ask what research settles. " +
  "Open the reply with \"Your request: ...\" in the field's own terms, unless the message is already that request. " +
  "If the rewrite narrows, widens or adds to what was asked, say so in one line, and wait for a yes when it changes " +
  "scope or direction. Ask only what research cannot settle. Then work from the rewrite. The user's words are kept " +
  "as they are, verbatim wherever they are recorded."

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const i = input()
  if (i && wanted(i.prompt)) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: REMINDER } }))
  }
  process.exit(0)
}
