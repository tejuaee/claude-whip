// Builds the context that gets injected into Claude Code after a whip.
// "Faster" here means less wasted motion, never sloppier work.

function tierFor(level) {
  if (level >= 10) return 3;
  if (level >= 5) return 2;
  if (level >= 2) return 1;
  return 0;
}

const RULES = [
  'Go straight to the next concrete step; skip preamble and recaps.',
  'Make independent tool calls in parallel in a single turn instead of one at a time.',
  "Batch related reads and edits; don't re-read files or re-derive facts you already have.",
  'Keep progress updates to one short line.',
  'Pick the simplest complete solution and verify it once with a real check (tests/build) before saying it works.',
  'Finish the current task decisively: no new tangents or optional extras.',
];
const RULES_PER_TIER = [2, 3, 5, 6];
const OPENERS = [
  'The user just cracked the Claude Whip',
  'The user cracked the Claude Whip again',
  'The user is really cracking the Claude Whip now',
  'The user is cracking the Claude Whip nonstop',
];

function buildMessage({ newWhips = 1, level = 1, advisor = false } = {}) {
  const tier = tierFor(level);
  const lashes = `${newWhips} new lash${newWhips === 1 ? '' : 'es'}`;
  const lines = [
    `*CRACK!* ${OPENERS[tier]} (${lashes}, motivation level ${level.toFixed(1)}). ` +
      "It's a playful desktop toy and nobody is upset, but they want you to move faster and do better work:",
  ];
  for (const rule of RULES.slice(0, RULES_PER_TIER[tier])) lines.push(`- ${rule}`);
  lines.push('- Never trade correctness for speed: faster means less wasted motion, not sloppier code.');

  if (advisor) {
    lines.push(
      'Advisor mode is ON: if you have the advisor tool, consult it before committing to an approach on ' +
        'anything non-trivial and once more before declaring the task done, so speed never costs a wrong answer.'
    );
  }
  lines.push('Acknowledge in a few words at most (e.g. "ow, on it!") and keep working.');
  return lines.join('\n');
}

module.exports = { buildMessage, tierFor };
