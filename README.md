<p align="center">
  <img src="assets/readme-art.svg" width="508" alt="Animated ASCII mini Claude: says hi, gets whipped, cries, then gets petted and says thank you">
</p>

<h1 align="center">claude-whip</h1>

<p align="center">
  A tiny Claude that lives on your desktop while Claude is running.<br>
  Boop him, pet him, or flick your cursor to crack the whip. 🪢
</p>

---

## What is this?

Whenever the **Claude desktop app**, **Claude Code** (terminal or VS Code) or a **claude.ai** tab
is open, a mini Claude shows up in the bottom-left corner of your screen. A whip hangs from your
cursor. Everything else on screen stays click-through, so you can keep working.

| | |
|---|---|
| 🪢 **Flick** your mouse sharply | the whip cracks with a little shockwave |
| 🎯 Flick **toward** him | the lash lands: > < eyes, tears, "OW!!" (cartoon pain only, no marks) |
| 👆 **Click** him | boop! he hops and says hi (three quick boops tickle him) |
| 🫶 Slowly **stroke** him | ^ ^ eyes, blushing, floating hearts |
| ✋ **Drag** him | put him anywhere; he remembers his spot |
| 💤 Leave him alone | he fidgets, waves, looks around, then falls asleep |

## Quick start

```bash
npm install
npm start
```

Click the mini Claude icon in the menu bar to open the **control panel**: toggle the whip, sound,
Motivation and Advisor modes, tune whip sensitivity, and watch the motivation meter.
**⌃⌥W** puts the whip away or picks it up.

## Motivation mode (optional, off by default)

Not everyone wants to whip Claude, so these are opt-in from the control panel:

- **Motivation**: whipping mini Claude nudges **Claude Code** to work faster and better. It skips
  preamble, runs independent steps in parallel, avoids redoing work, and verifies once. It never
  trades correctness for speed.
- **Advisor**: turns on Claude Code's advisor, the same thing `/advisor` does, by setting
  `"advisorModel": "opus"` in `~/.claude/settings.json`. Whips then also ask Claude to check with
  the advisor before committing to an approach and before saying it's done. Turning the tile off
  removes the setting, but only if Claude Whip added it. An advisor you picked yourself stays as is.

Whips **stack** into a 🔥 motivation level that halves every 10 minutes.

It works through a Claude Code hook, which you install once:

```bash
npm run install-hook     # adds the hook to ~/.claude/settings.json (backs it up first)
npm run uninstall-hook
```

Then **start a new Claude Code session** (sessions that were already open won't see the hook).

<details>
<summary><b>How it works, and what it costs</b></summary>

<br>

- The app counts your whips in `~/.claude-whip/state.json`.
- The hook runs after each tool call and each prompt. If there are new whips, it adds a short
  note to that session's context ("the user cracked the whip, skip preamble, parallelize, verify
  once…"). Otherwise it does nothing and sends nothing.
- **Cap:** at most **one nudge per session per minute**. Whips in between aren't lost; they're
  bundled into the next nudge.
- **Cost:** a nudge is roughly 150–250 tokens. Advisor mode costs more, since each advisor call
  runs a second model over the conversation.
- **No lasting effect:** nudges only live in that session's conversation. Nothing changes in the
  model, nothing is saved to memory, and new sessions start clean.
- It only affects **Claude Code**. The desktop app and claude.ai have no hook API, so there mini
  Claude just suffers for fun.

</details>

## Development

```bash
npm test                 # physics, flick detection, process detection, hook, cap, installer
npm run make-icons       # regenerate menu bar icons from src/renderer/shape.js
node scripts/make-readme-art.js   # regenerate the animated README art
```

macOS only for now (process detection uses `ps`, browser tab detection uses AppleScript and asks
for permission once; you can turn it off in the panel). State lives in `~/.claude-whip/`.
