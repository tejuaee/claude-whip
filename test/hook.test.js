const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whip-'));
process.env.CLAUDE_WHIP_DIR = tmp;
const state = require('../src/shared/state');
const { buildMessage, helperCount } = require('../src/shared/motivation');
const HOOK = path.join(__dirname, '..', 'hooks', 'whip-hook.js');

function runHook(input) {
  return execFileSync(process.execPath, [HOOK], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_WHIP_DIR: tmp } }).toString();
}

test('whips stack up and decay slowly instead of resetting', () => {
  let s = { ...state.DEFAULTS, motivation: true };
  const t0 = 1_000_000;
  s = state.recordHit(s, t0); s = state.recordHit(s, t0); s = state.recordHit(s, t0);
  assert.strictEqual(s.level, 3);
  assert.ok(Math.abs(state.decayedLevel(s, t0 + state.HALF_LIFE_MS) - 1.5) < 1e-9);
  s = state.recordHit(s, t0 + state.HALF_LIFE_MS);
  assert.ok(Math.abs(s.level - 2.5) < 1e-9);
});

test('hits do not count toward motivation when it is off', () => {
  const s = state.recordHit({ ...state.DEFAULTS }, 5);
  assert.strictEqual(s.hits, 1);
  assert.strictEqual(s.totalWhips, 0);
  assert.strictEqual(s.level, 0);
});

test('hook: silent when no whips, injects once per new whip, per session', () => {
  state.write({ ...state.DEFAULTS, motivation: true });
  assert.strictEqual(runHook({ session_id: 'a', hook_event_name: 'PostToolUse' }), ''); // baseline
  assert.strictEqual(runHook({ session_id: 'a', hook_event_name: 'PostToolUse' }), '');

  state.update((s) => state.recordHit(state.recordHit(s, Date.now()), Date.now()));
  const out = JSON.parse(runHook({ session_id: 'a', hook_event_name: 'PostToolUse' }));
  assert.strictEqual(out.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(out.hookSpecificOutput.additionalContext, /2 new lashes/);
  assert.doesNotMatch(out.hookSpecificOutput.additionalContext, /Co-worker/);
  assert.strictEqual(runHook({ session_id: 'a', hook_event_name: 'PostToolUse' }), ''); // consumed

  // a session that starts later doesn't get old whips
  assert.strictEqual(runHook({ session_id: 'b', hook_event_name: 'UserPromptSubmit' }), '');
});

test('hook: co-worker mode asks for helpers; motivation off stays silent', () => {
  state.update((s) => state.recordHit({ ...s, coworker: true }, Date.now()));
  const out = JSON.parse(runHook({ session_id: 'b', hook_event_name: 'UserPromptSubmit' }));
  assert.strictEqual(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(out.hookSpecificOutput.additionalContext, /Co-worker mode is ON/);

  state.update((s) => ({ ...state.recordHit(s, Date.now()), motivation: false }));
  assert.strictEqual(runHook({ session_id: 'b', hook_event_name: 'PostToolUse' }), '');
});

test('hook never fails on garbage input', () => {
  assert.strictEqual(runHook('not json'), '');
});

test('messages escalate with level and helper count is capped', () => {
  const low = buildMessage({ newWhips: 1, level: 1 });
  const high = buildMessage({ newWhips: 5, level: 12, coworker: true });
  assert.ok(high.split('\n').length > low.split('\n').length);
  assert.match(high, /up to 3 parts/);
  assert.match(low, /Never trade correctness/);
  assert.deepStrictEqual([0, 4, 8, 50].map(helperCount), [1, 2, 3, 3]);
});

test('installer adds and removes the hook without touching other settings', () => {
  const settingsPath = path.join(tmp, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify({ model: 'x', hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] }] } }));
  const env = { ...process.env, CLAUDE_SETTINGS: settingsPath };
  const script = path.join(__dirname, '..', 'scripts', 'install-hook.js');
  execFileSync(process.execPath, [script], { env });
  execFileSync(process.execPath, [script], { env }); // idempotent
  let s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.strictEqual(s.model, 'x');
  assert.strictEqual(s.hooks.PostToolUse.length, 2);
  assert.strictEqual(s.hooks.UserPromptSubmit.length, 1);
  execFileSync(process.execPath, [script, '--uninstall'], { env });
  s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  assert.deepStrictEqual(s.hooks, { PostToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] }] });
});

test('cap: at most one nudge per minute per session; whips in between are batched, not lost', () => {
  state.write({ ...state.DEFAULTS, motivation: true });
  const t0 = Date.now();
  const hit = (t) => state.update((s) => state.recordHit(s, t));
  assert.strictEqual(state.consumeForSession('cap', t0), null); // baseline
  hit(t0);
  assert.strictEqual(state.consumeForSession('cap', t0 + 1000).newWhips, 1);
  hit(t0 + 2000); hit(t0 + 3000); hit(t0 + 4000);
  assert.strictEqual(state.consumeForSession('cap', t0 + 5000), null);  // cooling down
  assert.strictEqual(state.consumeForSession('cap', t0 + 30000), null); // still cooling down
  const batched = state.consumeForSession('cap', t0 + 61500);
  assert.strictEqual(batched.newWhips, 3);
  assert.strictEqual(state.consumeForSession('cap', t0 + 200000), null); // nothing new
});
