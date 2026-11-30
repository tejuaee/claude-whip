const test = require('node:test');
const assert = require('node:assert');
const { parseProcesses } = require('../src/detect');

test('detects desktop app, CLI, VS Code extension and browsers', () => {
  const ps = [
    '/Applications/Claude.app/Contents/MacOS/Claude',
    '/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper --type=gpu',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].join('\n');
  const r = parseProcesses(ps);
  assert.deepStrictEqual(r, { desktop: true, cli: false, browsers: ['Google Chrome'] });

  assert.ok(parseProcesses('claude').cli);
  assert.ok(parseProcesses('/Users/me/.local/bin/claude --resume').cli);
  assert.ok(parseProcesses('node /usr/local/lib/node_modules/@anthropic-ai/claude-code/cli.js').cli);
  assert.ok(parseProcesses('/Users/me/.vscode/extensions/anthropic.claude-code-2.1.0-darwin-arm64/resources/native-binary/claude --output-format stream-json').cli);
});

test('does not mistake itself or unrelated processes for Claude', () => {
  const ps = [
    '/Users/me/claude-whip/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .',
    'node /Users/me/claude-whip/hooks/whip-hook.js',
    'vim claude-notes.md',
    '/Applications/Claude Whip.app/Contents/MacOS/Claude Whip',
  ].join('\n');
  assert.deepStrictEqual(parseProcesses(ps), { desktop: false, cli: false, browsers: [] });
});
