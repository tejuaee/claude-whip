// Detects whether Claude is running: the desktop app, Claude Code (terminal
// or the VS Code extension, both run a `claude` process) or a claude.ai tab.
const { execFile } = require('child_process');

function run(cmd, args, timeout = 2500) {
  return new Promise((resolve) =>
    execFile(cmd, args, { timeout }, (err, out) => resolve(err ? '' : String(out)))
  );
}

const BROWSERS = [
  { name: 'Google Chrome', re: /Google Chrome\.app\/Contents\/MacOS\/Google Chrome(\s|$)/ },
  { name: 'Arc', re: /Arc\.app\/Contents\/MacOS\/Arc(\s|$)/ },
  { name: 'Brave Browser', re: /Brave Browser\.app\/Contents\/MacOS\/Brave Browser(\s|$)/ },
  { name: 'Microsoft Edge', re: /Microsoft Edge\.app\/Contents\/MacOS\/Microsoft Edge(\s|$)/ },
  { name: 'Safari', re: /Safari\.app\/Contents\/MacOS\/Safari(\s|$)/ },
];

function parseProcesses(psOut) {
  const result = { desktop: false, cli: false, browsers: [] };
  for (const line of psOut.split('\n')) {
    const cmd = line.trim();
    if (!cmd) continue;
    if (/\/Claude\.app\/Contents\/MacOS\/Claude(\s|$)/.test(cmd)) result.desktop = true;
    else if (
      /(^|\/)claude(\s|$)/.test(cmd) ||
      /@anthropic-ai\/claude-code\//.test(cmd) ||
      /anthropic\.claude-code-[^/]*\/.*claude(\s|$)/.test(cmd)
    ) result.cli = true;
    for (const b of BROWSERS) if (b.re.test(cmd) && !result.browsers.includes(b.name)) result.browsers.push(b.name);
  }
  return result;
}

async function processes() {
  return parseProcesses(await run('ps', ['-axo', 'command=']));
}

// Only asks browsers that are already running (so nothing gets launched).
// macOS will ask once for permission to let Claude Whip read tab URLs.
async function claudeTabOpen(browsers) {
  for (const name of browsers) {
    const out = await run('osascript', ['-e', `tell application "${name}" to get URL of every tab of every window`]);
    if (/claude\.ai/.test(out)) return true;
  }
  return false;
}

module.exports = { parseProcesses, processes, claudeTabOpen };
