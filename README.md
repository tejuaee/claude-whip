# claude-whip 🪢

A mini Claude lives in the bottom-left corner of your screen whenever Claude is running
(the Claude desktop app, Claude Code in a terminal or VS Code, or a claude.ai tab).
A whip follows your cursor: **flick your mouse** to crack it. If the whip hits mini Claude,
he gets hurt (cartoon pain only, nothing real is harmed).

## Run it

```bash
npm install
npm start
```

It lives in the menu bar. **Click the mini Claude icon** to open the control panel
(a Control Center-style popover): toggle the whip, sound, Motivation and Co-worker modes,
set whip sensitivity, and watch the motivation meter. Everything else on screen stays
click-through, so you can keep working.

**Whip**
- A sharp **flick** (a fast move that stops dead or snaps back) cracks the whip with a small
  shockwave. Normal mouse movement doesn't. Tune it with *Whip sensitivity*.
- Flick roughly toward mini Claude and the lash lands on him (aim assist). He flinches, gets
  > < eyes, and cries a little. No lasting marks.
- **⌃⌥W** puts the whip away or picks it up again (or use the Whip tile).

**Being nice to him**
- **Click** him to boop him: he hops and says hi. Boop three times fast and he gets tickled.
- **Pet** him by slowly moving your cursor back and forth over him: ^ ^ eyes, blush, hearts.
  Petting after a whipping comforts him.
- **Drag** him anywhere; his spot is remembered.
- Left alone, he fidgets (waves, hops, looks around) and falls asleep after a minute of no
  mouse activity.

## Optional (and off by default): make whips speed Claude up

Not everyone wants to whip Claude, so both of these are opt-in from the menu bar:

| Toggle | What a whip does |
| --- | --- |
| **Motivation mode** | Your next Claude Code step gets a nudge: go straight to the next step, run tool calls in parallel, skip recaps, verify once. It never trades correctness for speed. |
| **Co-worker mode** | Also asks Claude to hand independent parts of the task to background helper subagents (1–3, depending on the level) while it works on the rest. |

Whips **stack up**: each hit adds to a motivation level that halves every 10 minutes, so
repeated whipping keeps escalating instead of resetting. The 🔥 meter under mini Claude
shows the level. Use *Calm Claude down* to reset it.

This works through a Claude Code hook, which you install once:

```bash
npm run install-hook     # adds the hook to ~/.claude/settings.json (backs it up first)
npm run uninstall-hook
```

The hook runs after each tool call and on each prompt. If there are new whips, it injects
the nudge into that session, so it lands while Claude is mid-task. Each session only reacts
to whips made while it's running. To keep usage low, each session gets **at most one nudge per minute**.
Whips in between are not lost; they are bundled into the next nudge.

**Limits:** this only affects **Claude Code** (terminal and VS Code). The desktop app and
claude.ai have no hook API, so there mini Claude just suffers for fun. A nudge makes Claude
skip wasted steps; it doesn't make the model itself run faster. Co-worker mode can finish
parallel work sooner, but it uses more tokens.

## Notes

- macOS only for now (process detection uses `ps` and AppleScript).
- Browser tab detection asks macOS for permission to control your browser the first time.
  You can turn it off in the menu.
- State lives in `~/.claude-whip/`.
- `npm test` runs the physics, flick, detection, hook and installer tests.
- `npm run make-icons` regenerates the menu bar icons from `src/renderer/shape.js`.
