// Whip rope physics (verlet) + cursor flick detection. Plain script so it
// runs in the renderer (window.WhipPhysics) and in node tests (module.exports).
(function (root) {
  const H = 1 / 120; // fixed physics substep

  function createWhip({ segments = 22, length = 300, gravity = 2400, damping = 0.985, airDrag = 0.006, iterations = 12 } = {}) {
    const n = segments;
    const seg = length / n;
    const points = [];
    for (let i = 0; i <= n; i++) points.push({ x: 0, y: i * seg, px: 0, py: i * seg });
    let ax = 0, ay = 0, acc = 0, tipSpeed = 0;
    let freeTime = 0; // after a crack, air drag is off briefly so the tip can snap

    function reset(x, y) {
      ax = x; ay = y; acc = 0; tipSpeed = 0;
      points.forEach((p, i) => { p.x = p.px = x; p.y = p.py = y + i * seg; });
    }

    function substep(cx, cy, hdx, hdy) {
      for (let i = 1; i <= n; i++) {
        const p = points[i];
        let vx = (p.x - p.px) * damping;
        let vy = (p.y - p.py) * damping;
        if (freeTime <= 0) {
          // quadratic air drag: fast swings die out quickly, slow sway is barely affected
          const f = 1 / (1 + airDrag * (Math.hypot(vx, vy) / H) * H);
          vx *= f; vy *= f;
        }
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + gravity * H * H;
      }
      const p0 = points[0];
      p0.x = p0.px = cx; p0.y = p0.py = cy;
      // the first few links are stiff, continuing the handle's direction
      for (let i = 1; i <= 3; i++) {
        const w = 0.35 * (1 - (i - 1) / 3);
        points[i].x += (cx + hdx * seg * i - points[i].x) * w;
        points[i].y += (cy + hdy * seg * i - points[i].y) * w;
      }
      for (let it = 0; it < iterations; it++) {
        for (let i = 0; i < n; i++) {
          const a = points[i], b = points[i + 1];
          const dx = b.x - a.x, dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1e-6;
          const diff = (d - seg) / d;
          if (i === 0) { b.x -= dx * diff; b.y -= dy * diff; }
          else {
            a.x += dx * diff * 0.5; a.y += dy * diff * 0.5;
            b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5;
          }
        }
      }
    }

    // Move the handle end to (tx, ty) over dt seconds, interpolating substeps.
    function step(tx, ty, dt, hdx = 0, hdy = 1) {
      acc += Math.min(dt, 0.05);
      const steps = Math.floor(acc / H);
      if (!steps) return;
      acc -= steps * H;
      const sx = ax, sy = ay;
      for (let k = 1; k <= steps; k++) {
        freeTime -= H;
        const f = k / steps;
        substep(sx + (tx - sx) * f, sy + (ty - sy) * f, hdx, hdy);
      }
      ax = tx; ay = ty;
      const t = points[n];
      tipSpeed = Math.hypot(t.x - t.px, t.y - t.py) / H;
    }

    // Crack: whip the outer half of the rope forward along the flick.
    function snap(dx, dy, speed) {
      freeTime = 0.12;
      const sp = Math.min(speed, 5000) * 0.55;
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        if (f < 0.5) continue;
        const v = sp * Math.pow((f - 0.5) / 0.5, 2) * H;
        points[i].px -= dx * v;
        points[i].py -= dy * v;
      }
    }

    // Steer the outer part of the rope toward (x, y): used for aim assist.
    function pull(x, y, strength) {
      for (let i = Math.floor(n * 0.6); i <= n; i++) {
        const w = strength * Math.pow((i - n * 0.6) / (n * 0.4), 2);
        points[i].x += (x - points[i].x) * w;
        points[i].y += (y - points[i].y) * w;
      }
    }

    return {
      points, reset, step, snap, pull, length,
      get tip() { return points[n]; },
      get tipSpeed() { return tipSpeed; },
    };
  }

  // A flick = a fast move that stops dead or snaps back. A move that eases to a
  // stop (like aiming at a button) doesn't count, nor does a tiny twitch.
  function createFlickDetector({ threshold = 2500, minTravel = 60, stopWindow = 80, stopRatio = 0.3, cooldown = 250 } = {}) {
    let last = null, vx = 0, vy = 0, peak = null, lastFire = -Infinity, travel = 0;
    const reset = () => { peak = null; travel = 0; };
    return {
      setThreshold(t) { threshold = t; },
      feed(x, y, t) {
        if (!last) { last = { x, y, t }; return null; }
        const dt = (t - last.t) / 1000;
        if (dt <= 0) return null;
        if (dt > 0.1) { last = { x, y, t }; vx = vy = 0; reset(); return null; }
        const step = Math.hypot(x - last.x, y - last.y);
        vx = vx * 0.35 + ((x - last.x) / dt) * 0.65;
        vy = vy * 0.35 + ((y - last.y) / dt) * 0.65;
        last = { x, y, t };
        const speed = Math.hypot(vx, vy);
        if (speed > threshold * 0.5) travel += step;
        else if (!peak) travel = 0;
        if (speed > threshold && (!peak || speed > peak.speed)) peak = { speed, vx, vy, t };
        if (!peak) return null;

        const reversed = vx * peak.vx + vy * peak.vy < -0.15 * speed * peak.speed && speed > 250;
        const stopped = speed < peak.speed * stopRatio;
        if (reversed || stopped) {
          const abrupt = reversed || t - peak.t <= stopWindow;
          const p = peak, enough = travel >= minTravel;
          reset();
          if (abrupt && enough && t - lastFire > cooldown) {
            lastFire = t;
            return { x, y, speed: p.speed, dirX: p.vx / p.speed, dirY: p.vy / p.speed };
          }
          return null;
        }
        if (t - peak.t > 400) reset();
        return null;
      },
    };
  }

  // Distance from point (cx, cy) to segment a-b.
  function segPointDist(ax, ay, bx, by, cx, cy) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2)) : 0;
    return Math.hypot(ax + dx * t - cx, ay + dy * t - cy);
  }

  const api = { createWhip, createFlickDetector, segPointDist };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WhipPhysics = api;
})(this);
