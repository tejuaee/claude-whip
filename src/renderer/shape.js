// Mini Claude's blocky shape in "pixel-art units", centered on (0, 0).
// Shared by the on-screen mascot (window.ClawdShape) and the menu bar icon
// generator (module.exports).
(function (root) {
  const shape = {
    body: { x: -4.5, y: -4.35, w: 9, h: 6.5 },
    // arms tuck 0.1 into the body so there's no seam between the shapes
    arms: [
      { x: -5.5, y: -2.2, w: 1.1, h: 2.1 },
      { x: 4.4, y: -2.2, w: 1.1, h: 2.1 },
    ],
    // two pairs of legs with a wide gap in the middle
    legs: [-4.5, -2.5, 1.5, 3.5].map((x) => ({ x, y: 2.0, w: 1, h: 2.35 })),
    eyes: [
      { x: -2.9, y: -1.7 },
      { x: 2.9, y: -1.7 },
    ],
    eye: { w: 0.7, h: 1.3 },
    bounds: { x: -5.5, y: -4.35, w: 11, h: 8.7 },
    // ">" eye as a filled polygon (tip points +x); mirror x for "<"
    chevron: [[-0.7, -0.8], [0.7, -0.15], [0.7, 0.15], [-0.7, 0.8], [-0.7, 0.42], [0.15, 0], [-0.7, -0.42]],
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = shape;
  else root.ClawdShape = shape;
})(this);
