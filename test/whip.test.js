const test = require('node:test');
const assert = require('node:assert');
const { createFlickDetector, createWhip, segPointDist } = require('../src/renderer/whip.js');

function feedPath(det, moves) {
  let x = 0, y = 0, t = 0; const fired = [];
  for (const [dx, dy] of moves) { x += dx; y += dy; t += 16; const f = det.feed(x, y, t); if (f) fired.push(f); }
  return fired;
}

test('fast flick that stops dead cracks once, in the flick direction', () => {
  const moves = [[0, 0], ...Array(5).fill([60, 0]), ...Array(10).fill([0, 0])];
  const fired = feedPath(createFlickDetector(), moves);
  assert.strictEqual(fired.length, 1);
  assert.ok(fired[0].dirX > 0.99);
});

test('fast flick that snaps back cracks', () => {
  const moves = [[0, 0], ...Array(4).fill([0, -60]), ...Array(3).fill([0, 40])];
  assert.strictEqual(feedPath(createFlickDetector(), moves).length, 1);
});

test('a fast move that eases to a stop (aiming at a button) does not crack', () => {
  const steps = [20, 45, 65, 70, 68, 60, 50, 40, 31, 23, 16, 10, 6, 3, 1, 0, 0, 0];
  assert.strictEqual(feedPath(createFlickDetector(), steps.map((d) => [d, 0])).length, 0);
});

test('tiny twitches and slow movement do not crack', () => {
  const det = createFlickDetector();
  assert.strictEqual(feedPath(det, [[0, 0], [55, 0], [0, 0], [0, 0], [0, 0]]).length, 0);
  assert.strictEqual(feedPath(det, [[0, 0], ...Array(30).fill([12, 6]), ...Array(10).fill([0, 0])]).length, 0);
});

test('sensitivity changes how hard you have to flick', () => {
  const moves = [[0, 0], ...Array(5).fill([40, 0]), ...Array(8).fill([0, 0])]; // ~2500 px/s
  const soft = createFlickDetector(); soft.setThreshold(3400);
  const easy = createFlickDetector(); easy.setThreshold(1800);
  assert.strictEqual(feedPath(soft, moves).length, 0);
  assert.strictEqual(feedPath(easy, moves).length, 1);
});

test('whip rope keeps its length and settles hanging below the handle', () => {
  const w = createWhip({ segments: 20, length: 200 });
  w.reset(100, 100);
  for (let i = 0; i < 300; i++) w.step(100, 100, 1 / 60, 0, 1);
  const tip = w.tip;
  assert.ok(Math.abs(tip.x - 100) < 5, `tip x ${tip.x}`);
  assert.ok(tip.y > 280 && tip.y < 306, `tip y ${tip.y}`);
  assert.ok(w.tipSpeed < 50);
});

test('snap accelerates the tip', () => {
  const w = createWhip();
  w.reset(0, 0);
  for (let i = 0; i < 60; i++) w.step(0, 0, 1 / 60);
  w.snap(1, 0, 3000);
  w.step(0, 0, 1 / 60);
  assert.ok(w.tipSpeed > 500, `tipSpeed ${w.tipSpeed}`);
});

test('segPointDist', () => {
  assert.strictEqual(segPointDist(0, 0, 10, 0, 5, 3), 3);
  assert.strictEqual(segPointDist(0, 0, 10, 0, 13, 4), 5);
});

test('rope stops swinging soon after the cursor stops', () => {
  const w = createWhip();
  w.reset(0, 0);
  for (let i = 0; i < 60; i++) w.step(0, 0, 1 / 60);
  for (let i = 1; i <= 10; i++) w.step(i * 30, 0, 1 / 60); // fast sideways move
  let highest = Infinity;
  for (let i = 0; i < 90; i++) { w.step(300, 0, 1 / 60); highest = Math.min(highest, w.tip.y); } // 1.5s still
  assert.ok(highest > -40, `rope wrapped over the handle (tip reached y=${highest.toFixed(0)})`);
  assert.ok(w.tipSpeed < 60, `tip still moving at ${w.tipSpeed.toFixed(0)} px/s`);
});

test('pull (aim assist) brings the tip to the target', () => {
  const w = createWhip();
  w.reset(0, 0);
  for (let i = 0; i < 60; i++) w.step(0, 0, 1 / 60);
  const before = Math.hypot(w.tip.x - 200, w.tip.y - 100);
  for (let i = 0; i < 6; i++) { w.pull(200, 100, 0.4); w.step(0, 0, 1 / 60); }
  const after = Math.hypot(w.tip.x - 200, w.tip.y - 100);
  assert.ok(after < before * 0.5, `before ${before.toFixed(0)} after ${after.toFixed(0)}`);
});
