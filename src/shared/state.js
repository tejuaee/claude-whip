// Shared state between the desktop app (sole writer of state.json) and the
// Claude Code hook (which only writes its own per-session "seen" files).
const fs = require('fs');
const path = require('path');
const os = require('os');

const HALF_LIFE_MS = 10 * 60 * 1000; // motivation level halves every 10 min
const STALE_MS = 15 * 60 * 1000;     // whips older than this are ignored by the hook
const COOLDOWN_MS = 60 * 1000;       // at most one nudge per Claude Code session per minute

const DEFAULTS = {
  armed: true,          // whip in hand
  motivation: false,    // whips nudge Claude Code to work faster/better
  advisor: false,       // turns on Claude Code's advisor (/advisor) and whips ask Claude to consult it
  advisorOwned: false,  // true when Claude Whip set advisorModel (so it may unset it)
  alwaysShow: false,    // show mini Claude even when no Claude is running
  browserDetect: true,  // look for claude.ai tabs
  sound: true,
  sensitivity: 3,        // 1 (needs a hard flick) .. 5 (cracks easily)
  pos: null,            // saved mascot position {x, y}
  hits: 0,              // lifetime hits (fun stat)
  totalWhips: 0,        // whips that counted toward motivation
  level: 0,             // motivation level at levelAt (decays)
  levelAt: 0,
  lastWhipAt: 0,
};

function dir() {
  return process.env.CLAUDE_WHIP_DIR || path.join(os.homedir(), '.claude-whip');
}
function stateFile() {
  return path.join(dir(), 'state.json');
}

function read() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(stateFile(), 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

function writeAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  try {
    fs.renameSync(tmp, file);
  } catch {
    // Windows refuses to replace a file another process has open (EPERM/EBUSY):
    // write it in place instead of losing the update.
    fs.writeFileSync(file, JSON.stringify(obj, null, 2));
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

function write(s) {
  writeAtomic(stateFile(), s);
}

function update(fn) {
  const next = fn(read());
  write(next);
  return next;
}

function decayedLevel(s, now) {
  if (!s.level) return 0;
  const dt = Math.max(0, now - (s.levelAt || 0));
  return s.level * Math.pow(0.5, dt / HALF_LIFE_MS);
}

// Every hit adds to the level; it builds up and only slowly cools down,
// so each whip "keeps going" rather than being a one-off.
function recordHit(s, now, strength = 1) {
  const next = { ...s, hits: (s.hits || 0) + 1 };
  if (!s.motivation) return next;
  return {
    ...next,
    level: decayedLevel(s, now) + strength,
    levelAt: now,
    totalWhips: (s.totalWhips || 0) + 1,
    lastWhipAt: now,
  };
}

function calmDown(s) {
  return { ...s, level: 0, levelAt: 0 };
}

function sessionFile(id) {
  const safe = String(id || 'default').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'default';
  return path.join(dir(), 'sessions', `${safe}.json`);
}

// Called by the hook. Returns {newWhips, level, advisor} when this Claude
// Code session has unseen whips to react to, otherwise null. Whips that land
// during the cooldown wait and arrive together in the next nudge.
function consumeForSession(sessionId, now, cooldownMs = COOLDOWN_MS) {
  const s = read();
  const file = sessionFile(sessionId);
  let rec;
  try {
    rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    rec = null;
  }
  const total = s.totalWhips || 0;
  const markSeen = (nudgedAt) => writeAtomic(file, { seen: total, nudgedAt });
  const lastNudge = (rec && rec.nudgedAt) || 0;

  // First time we see a session: baseline only; earlier whips weren't meant for it.
  if (!rec) { markSeen(0); return null; }
  const newWhips = total - rec.seen;
  if (newWhips <= 0) return null;
  if (!s.motivation || now - (s.lastWhipAt || 0) > STALE_MS) { markSeen(lastNudge); return null; }
  if (now - lastNudge < cooldownMs) return null; // keep them for the next nudge
  markSeen(now);
  return { newWhips, level: decayedLevel(s, now), advisor: !!s.advisor };
}

module.exports = {
  DEFAULTS, HALF_LIFE_MS, STALE_MS, COOLDOWN_MS,
  dir, read, write, update, decayedLevel, recordHit, calmDown, consumeForSession,
};
