// Detects whether Claude is running: the desktop app, Claude Code (terminal
// or the VS Code extension, both run a `claude` process) or a claude.ai tab.
// Works on macOS, Windows and Linux.
const { execFile } = require('child_process');

const PLATFORM = process.platform;

function run(cmd, args, timeout = 2500) {
  return new Promise((resolve) =>
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, out) =>
      resolve(err ? '' : String(out))
    )
  );
}

// Path separator in a command line: / on macOS and Linux, \ (or /) on Windows.
const SEP = '[\\\\/]';

const BROWSERS = [
  // macOS app bundles
  { name: 'Google Chrome', re: /Google Chrome\.app\/Contents\/MacOS\/Google Chrome(\s|$)/ },
  { name: 'Arc', re: /Arc\.app\/Contents\/MacOS\/Arc(\s|$)/ },
  { name: 'Brave Browser', re: /Brave Browser\.app\/Contents\/MacOS\/Brave Browser(\s|$)/ },
  { name: 'Microsoft Edge', re: /Microsoft Edge\.app\/Contents\/MacOS\/Microsoft Edge(\s|$)/ },
  { name: 'Safari', re: /Safari\.app\/Contents\/MacOS\/Safari(\s|$)/ },
  // Windows executables
  { name: 'Google Chrome', re: new RegExp(`${SEP}chrome\\.exe"?(\\s|$)`, 'i') },
  { name: 'Microsoft Edge', re: new RegExp(`${SEP}msedge\\.exe"?(\\s|$)`, 'i') },
  { name: 'Brave Browser', re: new RegExp(`${SEP}brave\\.exe"?(\\s|$)`, 'i') },
  { name: 'Firefox', re: new RegExp(`${SEP}firefox\\.exe"?(\\s|$)`, 'i') },
  { name: 'Arc', re: new RegExp(`${SEP}arc\\.exe"?(\\s|$)`, 'i') },
  // Linux binaries
  { name: 'Google Chrome', re: /(^|\/)(chrome|google-chrome(-stable)?)(\s|$)/ },
  { name: 'Chromium', re: /(^|\/)chromium(-browser)?(\s|$)/ },
  { name: 'Brave Browser', re: /(^|\/)brave(-browser)?(\s|$)/ },
  { name: 'Microsoft Edge', re: /(^|\/)(msedge|microsoft-edge(-stable)?)(\s|$)/ },
  { name: 'Firefox', re: /(^|\/)firefox(-bin|-esr)?(\s|$)/ },
];

// The Claude desktop app: macOS bundle, Windows install (Squirrel or Store)
// and the community Linux builds.
const DESKTOP = [
  /\/Claude\.app\/Contents\/MacOS\/Claude(\s|$)/,
  new RegExp(`${SEP}AnthropicClaude${SEP}.*claude\\.exe"?(\\s|$)`, 'i'),
  new RegExp(`${SEP}WindowsApps${SEP}[^\\\\/]*Claude[^\\\\/]*${SEP}.*claude\\.exe"?(\\s|$)`, 'i'),
  /(^|\/)claude-desktop(\s|$)/,
];

// Claude Code: the `claude` binary, the npm package, or the VS Code extension.
const CLI = [
  new RegExp(`(^|${SEP}|")claude"?(\\s|$)`),
  new RegExp(`(^|${SEP}|")claude\\.exe"?(\\s|$)`, 'i'),
  new RegExp(`@anthropic-ai${SEP}claude-code${SEP}`),
  new RegExp(`anthropic\\.claude-code-[^\\\\/]*${SEP}.*claude(\\.exe)?"?(\\s|$)`, 'i'),
];

function parseProcesses(psOut) {
  const result = { desktop: false, cli: false, browsers: [] };
  for (const line of psOut.split(/\r?\n/)) {
    const cmd = line.trim();
    if (!cmd) continue;
    if (DESKTOP.some((re) => re.test(cmd))) result.desktop = true;
    else if (CLI.some((re) => re.test(cmd))) result.cli = true;
    for (const b of BROWSERS) if (b.re.test(cmd) && !result.browsers.includes(b.name)) result.browsers.push(b.name);
  }
  return result;
}

const WIN_PROCS =
  'Get-CimInstance Win32_Process | ForEach-Object { if ($_.CommandLine) { $_.CommandLine } elseif ($_.ExecutablePath) { $_.ExecutablePath } }';

async function listProcesses() {
  if (PLATFORM === 'win32') return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_PROCS], 8000);
  if (PLATFORM === 'darwin') return run('ps', ['-axo', 'command=']);
  return run('ps', ['-eo', 'args=']); // Linux (procps / busybox)
}

async function processes() {
  return parseProcesses(await listProcesses());
}

// A claude.ai tab shows up in a window title as "Claude" or "<chat> - Claude".
function titlesHaveClaude(titles) {
  return titles
    .split(/\r?\n/)
    .some((t) => /(^|\s[-–—]\s)Claude(\s[-–—]\s|$)/.test(t.trim()));
}

const WIN_TITLES =
  'Get-Process -Name chrome,msedge,brave,firefox,arc -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle } | ForEach-Object { $_.MainWindowTitle }';

// Only asks browsers that are already running (so nothing gets launched).
// macOS: reads every tab URL over AppleScript (asks for permission once).
// Windows / Linux: looks at window titles, which show each window's active tab.
async function claudeTabOpen(browsers) {
  if (!browsers.length) return false;
  if (PLATFORM === 'darwin') {
    for (const name of browsers) {
      const out = await run('osascript', ['-e', `tell application "${name}" to get URL of every tab of every window`]);
      if (/claude\.ai/.test(out)) return true;
    }
    return false;
  }
  if (PLATFORM === 'win32') {
    return titlesHaveClaude(await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_TITLES], 8000));
  }
  // Linux: needs wmctrl (X11 / XWayland windows); without it this quietly finds nothing.
  // `wmctrl -l` prints "<id> <desktop> <host> <title>": keep only the title.
  const out = await run('wmctrl', ['-l']);
  return titlesHaveClaude(out.split('\n').map((l) => l.replace(/^\S+\s+\S+\s+\S+\s?/, '')).join('\n'));
}

module.exports = { parseProcesses, processes, claudeTabOpen, titlesHaveClaude };
