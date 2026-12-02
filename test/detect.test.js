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

test('detects Claude on Windows', () => {
  const procs = [
    'C:\\Users\\me\\AppData\\Local\\AnthropicClaude\\app-0.14.10\\claude.exe',
    '"C:\\Users\\me\\AppData\\Local\\AnthropicClaude\\app-0.14.10\\claude.exe" --type=renderer',
    '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --flag-switches-begin',
    '"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"',
  ].join('\r\n');
  assert.deepStrictEqual(parseProcesses(procs), { desktop: true, cli: false, browsers: ['Google Chrome', 'Microsoft Edge'] });

  assert.ok(parseProcesses('C:\\Program Files\\WindowsApps\\Claude_1.0.0.0_x64__abc\\app\\claude.exe').desktop);
  assert.ok(parseProcesses('"C:\\Users\\me\\.local\\bin\\claude.exe" --resume').cli);
  assert.ok(parseProcesses('C:\\Users\\me\\.local\\bin\\claude.exe').cli);
  assert.ok(parseProcesses('"C:\\Program Files\\nodejs\\node.exe" C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js').cli);
  assert.ok(parseProcesses('c:\\Users\\me\\.vscode\\extensions\\anthropic.claude-code-2.1.0-win32-x64\\resources\\native-binary\\claude.exe --output-format stream-json').cli);
  assert.ok(!parseProcesses('"C:\\Program Files\\Claude Whip\\Claude Whip.exe"').cli);
  assert.ok(!parseProcesses('notepad.exe C:\\notes\\claude.txt').cli);
});

test('detects Claude on Linux', () => {
  const procs = [
    '/usr/lib/claude-desktop/claude-desktop --no-sandbox',
    '/opt/google/chrome/chrome --type=renderer',
    '/usr/lib/firefox/firefox',
  ].join('\n');
  assert.deepStrictEqual(parseProcesses(procs), { desktop: true, cli: false, browsers: ['Google Chrome', 'Firefox'] });
  assert.ok(parseProcesses('/home/me/.local/bin/claude').cli);
  assert.ok(parseProcesses('node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js').cli);
  assert.ok(!parseProcesses('/home/me/claude-whip/node_modules/electron/dist/electron .').cli);
});

test('finds claude.ai in browser window titles', () => {
  const { titlesHaveClaude } = require('../src/detect');
  assert.ok(titlesHaveClaude('Claude - Google Chrome'));
  assert.ok(titlesHaveClaude('Inbox - Gmail\r\nRefactor plan - Claude - Microsoft Edge'));
  assert.ok(titlesHaveClaude('Claude — Mozilla Firefox'));
  assert.ok(!titlesHaveClaude('claude-whip - GitHub - Google Chrome'));
  assert.ok(!titlesHaveClaude('Claude Shannon - Wikipedia - Google Chrome'));
});
