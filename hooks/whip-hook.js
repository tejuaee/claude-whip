#!/usr/bin/env node
// Claude Code hook (UserPromptSubmit + PostToolUse). If the desktop app has
// recorded new whips with Motivation mode on, inject a "work faster" nudge.
// Must be fast and must never break Claude Code: every failure exits 0 silently.
const state = require('../src/shared/state');
const { buildMessage } = require('../src/shared/motivation');

function run(raw) {
  const input = raw ? JSON.parse(raw) : {};
  const result = state.consumeForSession(input.session_id, Date.now());
  if (!result) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: input.hook_event_name || 'PostToolUse',
        additionalContext: buildMessage(result),
      },
    })
  );
}

let raw = '';
const bail = setTimeout(() => process.exit(0), 3000);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (raw += d));
process.stdin.on('end', () => {
  clearTimeout(bail);
  try {
    run(raw);
  } catch {
    /* never block Claude */
  }
  process.exit(0);
});
