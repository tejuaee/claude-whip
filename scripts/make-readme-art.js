#!/usr/bin/env node
// Generates assets/readme-art.svg: an animated ASCII mini Claude in a little
// terminal window (pure SVG + CSS, so it animates right in the GitHub README).
//   node scripts/make-readme-art.js            -> animated SVG
//   node scripts/make-readme-art.js --frame 4  -> static SVG of one frame (for previews)
const fs = require('fs');
const path = require('path');

const CW = 10, RH = 24, FONT = 18;           // cell width, row height, font size
const BIG = 30;                              // block glyphs are drawn oversized so rows touch (no gaps)
const COLS = 46, ROWS = 13;
const PAD = 24, BAR = 34;
const W = COLS * CW + PAD * 2, H = BAR + ROWS * RH + PAD + 8;
const C = { body: '#CC7B5E', eye: '#141414', rope: '#b5834f', tip: '#fff3c4', bubble: '#f2f2f2', dim: '#7d7d7d', tear: '#7cc6ff', heart: '#ff6b8b', blush: '#ff9ab0' };

const X0 = 4, Y0 = 3; // mini Claude's top-left cell
const BODY = [
  '  ██████████████████  ',
  '  ██████████████████  ',
  '██████████████████████',
  '██████████████████████',
  '  ██████████████████  ',
  '  ██  ██      ██  ██  ',
  '  ██  ██      ██  ██  ',
];
const EYES = [X0 + 5, X0 + 16];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// one <text> per run of non-space characters, stretched to exact cells so it lines up in any monospace font
function text(row, col, str, color, bold = false, size) {
  let out = '';
  str.replace(/\S+/g, (run, i) => {
    out += `<text x="${(col + i) * CW}" y="${row * RH}" textLength="${run.length * CW}" lengthAdjust="spacingAndGlyphs" fill="${color}"${bold ? ' font-weight="bold"' : ''}${size ? ` style="font-size:${size}px"` : ''}>${esc(run)}</text>`;
  });
  return out;
}

function claude({ eyes = '█', blush = false, tears = 0 }) {
  let s = BODY.map((line, r) => text(Y0 + r, X0, line, C.body, false, BIG)).join('');
  for (const [i, x] of EYES.entries()) {
    const ch = eyes === '><' ? '><'[i] : eyes;
    s += text(Y0 + 2, x, ch, C.eye, ch !== '█', ch === '█' || ch === '▁' ? BIG : 26);
    if (blush) s += text(Y0 + 3, x - 1 + i, '▒▒', C.blush, false, BIG);
    if (tears) s += text(Y0 + 2 + tears, x + (i ? 1 : -1), ',', C.tear, true);
  }
  return s;
}

const whip = {
  hang: () => text(5, 40, 'o', C.rope, true) + [6, 7, 8, 9].map((r) => text(r, 40, '|', C.rope, true)).join('') + text(10, 40, "'", C.rope),
  windup: () => text(5, 40, 'o', C.rope, true) + text(4, 41, '/', C.rope, true) + text(3, 42, '/', C.rope, true) + text(2, 43, '/', C.rope, true) + text(1, 44, '~', C.rope, true),
  strike: () => text(5, 40, 'o', C.rope, true) + text(5, 27, '~'.repeat(13), C.rope, true) + text(5, 26, '*', C.tip, true) + text(4, 26, "'", C.tip) + text(6, 26, ',', C.tip),
};
const bubble = (msg, col = 11) => text(1, col, `< ${msg} >`, C.bubble, true) + text(2, col + 3, '\\', C.bubble);
const shadow = () => text(10, X0 + 2, '▔'.repeat(18), '#3a3a3a', false, BIG);

// [duration in seconds, mini Claude group, extras, shake x]
const FRAMES = [
  [1.1, claude({}), whip.hang() + bubble('hi!')],
  [0.15, claude({ eyes: '▁' }), whip.hang()],
  [0.9, claude({}), whip.hang()],
  [0.7, claude({}), whip.windup() + bubble('uh oh')],
  [0.25, claude({ eyes: '><' }), whip.strike(), 3],
  [0.4, claude({ eyes: '><', tears: 1 }), whip.hang() + bubble('OW!!'), -3],
  [0.5, claude({ eyes: '><', tears: 2 }), whip.hang() + bubble('OW!!'), 2],
  [0.9, claude({ eyes: '^', blush: true }), whip.hang() + bubble('hehe') + text(2, X0 + 3, '♥', C.heart) + text(2, X0 + 19, '♥', C.heart)],
  [1.1, claude({ eyes: '^', blush: true }), whip.hang() + bubble('thank u ♥', 9) + text(0, X0 + 2, '♥', C.heart) + text(1, X0 + 20, '♥', C.heart) + text(0, X0 + 12, '♥', C.heart)],
];
const TOTAL = FRAMES.reduce((t, f) => t + f[0], 0);

function build(onlyFrame) {
  let css = `text{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace;font-size:${FONT}px}`;
  let groups = '';
  let t = 0;
  FRAMES.forEach(([dur, body, extras, shake = 0], i) => {
    const a = ((t / TOTAL) * 100).toFixed(3), b = (((t + dur) / TOTAL) * 100).toFixed(3);
    t += dur;
    if (onlyFrame === undefined) {
      css += `@keyframes k${i}{${i ? `0%{opacity:0}${a}%{opacity:1}` : '0%{opacity:1}'}${b}%,100%{opacity:0}}`;
      css += `.f${i}{opacity:0;animation:k${i} ${TOTAL}s step-end infinite}`;
    } else if (i !== onlyFrame) return;
    groups += `<g class="f${i}"><g transform="translate(${shake} 0)">${body}</g>${extras}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="ASCII mini Claude getting whipped, then petted">
<style>${css}</style>
<rect width="${W}" height="${H}" rx="12" fill="#1c1b1a"/>
<rect width="${W}" height="${BAR}" rx="12" fill="#2a2827"/><rect y="${BAR - 12}" width="${W}" height="12" fill="#2a2827"/>
<circle cx="22" cy="17" r="6" fill="#ff5f57"/><circle cx="42" cy="17" r="6" fill="#febc2e"/><circle cx="62" cy="17" r="6" fill="#28c840"/>
<text x="${W / 2}" y="22" text-anchor="middle" fill="${C.dim}" style="font-size:13px">mini-claude — zsh</text>
<g transform="translate(${PAD} ${BAR + RH})">
${shadow()}
${groups}
<text x="${COLS * CW / 2}" y="${12 * RH}" text-anchor="middle" fill="${C.dim}" style="font-size:13px">flick → crack   ·   click → boop   ·   stroke → ♥</text>
</g>
</svg>
`;
}

const i = process.argv.indexOf('--frame');
const frame = i > -1 ? Number(process.argv[i + 1]) : undefined;
const svg = build(frame);
if (frame === undefined) {
  const out = path.join(__dirname, '..', 'assets', 'readme-art.svg');
  fs.writeFileSync(out, svg);
  console.log(`Wrote ${out} (${FRAMES.length} frames, ${TOTAL.toFixed(2)}s loop)`);
} else process.stdout.write(svg);
