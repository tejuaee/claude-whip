#!/usr/bin/env node
// Adds (or with --uninstall removes) the whip hook in ~/.claude/settings.json.
// A timestamped backup of the settings file is written first.
const fs = require('fs');
const path = require('path');
const os = require('os');

const uninstall = process.argv.includes('--uninstall');
const settingsPath = process.env.CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
const hookPath = path.resolve(__dirname, '..', 'hooks', 'whip-hook.js');
// Forward slashes work for both cmd.exe and Git Bash, which Claude Code uses on Windows.
const slash = (p) => (process.platform === 'win32' ? p.replace(/\\/g, '/') : p);
const command = `"${slash(process.execPath)}" "${slash(hookPath)}"`;
const EVENTS = ['UserPromptSubmit', 'PostToolUse'];

let settings = {};
if (fs.existsSync(settingsPath)) {
  const text = fs.readFileSync(settingsPath, 'utf8');
  settings = text.trim() ? JSON.parse(text) : {};
  const backup = `${settingsPath}.bak-claude-whip-${Date.now()}`;
  fs.writeFileSync(backup, text);
  console.log(`Backed up settings to ${backup}`);
}

settings.hooks = settings.hooks || {};
const isOurs = (h) => typeof h.command === 'string' && h.command.includes('whip-hook.js');

for (const ev of EVENTS) {
  const groups = (settings.hooks[ev] || [])
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length > 0);
  if (!uninstall) {
    const entry = { hooks: [{ type: 'command', command, timeout: 5 }] };
    if (ev === 'PostToolUse') entry.matcher = '*';
    groups.push(entry);
  }
  if (groups.length) settings.hooks[ev] = groups;
  else delete settings.hooks[ev];
}
if (!Object.keys(settings.hooks).length) delete settings.hooks;

fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
console.log(uninstall ? 'Claude Whip hook removed.' : `Claude Whip hook installed in ${settingsPath}`);
