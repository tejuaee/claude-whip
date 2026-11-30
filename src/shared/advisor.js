// Advisor mode: turns Claude Code's advisor on (the same `advisorModel` setting
// that /advisor changes) in ~/.claude/settings.json, and turns it back off,
// but only if we were the ones who turned it on. A user-chosen advisor is never touched.
const fs = require('fs');
const path = require('path');
const os = require('os');

const ADVISOR_MODEL = 'opus';

function settingsPath() {
  return process.env.CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json');
}

function readSettings(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  return text.trim() ? JSON.parse(text) : {}; // throws on bad JSON: we then leave the file alone
}

function writeSettings(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

// Returns whether the advisor is now owned by Claude Whip (true = we set it).
function setAdvisor(on, ownedByUs, file = settingsPath()) {
  const s = readSettings(file);
  if (on) {
    if (s.advisorModel) return ownedByUs && s.advisorModel === ADVISOR_MODEL; // already on: keep theirs
    writeSettings(file, { ...s, advisorModel: ADVISOR_MODEL });
    return true;
  }
  if (ownedByUs && s.advisorModel === ADVISOR_MODEL) {
    const { advisorModel, ...rest } = s;
    writeSettings(file, rest);
  }
  return false;
}

module.exports = { ADVISOR_MODEL, settingsPath, setAdvisor };
