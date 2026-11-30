(() => {
  const { createWhip, createFlickDetector, segPointDist } = window.WhipPhysics;
  const api = window.whipApi;
  const SHAPE = window.ClawdShape;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');

  const BODY = '#CC7B5E', INK = '#111', HEART = '#ff6b8b';
  const U = 7.5;        // screen px per pixel-art unit
  const R = 36;         // mini Claude's hit radius
  const WHIP_HZ = 120;  // whip physics steps per second (for rope point speeds)
  const FLICK_THRESHOLD = [3400, 2900, 2500, 2100, 1800]; // by sensitivity 1..5

  const LINES = {
    ow: ['ow!', 'OW!!', 'ouch!', 'yikes!', 'hey!!', 'ow ow ow', 'eep!', 'why?!'],
    faster: ['ok ok, faster!', 'shipping it!', 'on it!!', 'typing faster!', 'less talk, more code!'],
    helpers: ['calling backup!', 'spawning a helper!', 'need a co-worker!', 'two of me now!'],
    boop: ['hi!', 'boop!', 'hehe', 'hello!', 'yes?', 'wanna pair?', ':D'],
    tickle: ['hehe stop it!', 'that tickles!', 'hahaha!'],
    pet: ['hehe', "that's nice", '♥', 'mmm', 'purr...'],
    comfort: ['thanks...', 'better now ♥', 'sniff... thank you'],
    grab: ['wheee', 'up we go!', 'where are we going?'],
    drop: ['ok here is nice', 'new spot!', 'cozy'],
    greet: ['hi!', 'hello!', 'ready to code!', 'oh hi!'],
    wake: ['huh? oh hi!', '*yawn*', 'I was NOT sleeping'],
    armed: ['uh oh', 'is that a whip?', 'be nice...'],
    disarmed: ['phew!', 'thank you!', 'yay ♥'],
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rand = (a, b) => a + Math.random() * (b - a);

  let W = 0, H = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clampMascot();
  }

  // ---------- state ----------
  let settings = { armed: true, motivation: false, coworker: false, visible: false, sound: true, sensitivity: 3, levelNow: 0, levelAt: Date.now(), halfLife: 600000 };
  const cursor = { x: -9999, y: -9999, valid: false, vx: 0, vy: 0, lt: 0 };
  const m = {
    x: 80, y: 0, placed: false, appear: 0, t: 0, greetIn: -1,
    hurt: 0, hurtAgo: 99, dizzy: 0, motivated: 0, recentHits: [], tears: [],
    blinkT: 2, nextBlink: 3,
    drag: false, press: null, dox: 0, doy: 0, tilt: 0, dragVX: 0, lastDragX: 0,
    jumpY: 0, jumpV: 0, land: 0,
    happy: 0, petDist: 0, petHeartT: 0, petSaid: false, boops: [],
    hearts: [], zzz: [], zzzT: 0,
    idle: { kind: null, t: 0, dur: 0 }, nextIdle: 6,
    sleeping: false, lastActive: performance.now(),
  };
  const whip = createWhip({ segments: 22, length: 300 });
  const flick = createFlickDetector({ threshold: FLICK_THRESHOLD[2] });
  const handle = { x: 0.6, y: -0.8 };
  let whipWasActive = false;
  let strike = null;     // a flick in progress (aim assist + generous hit window)
  let hitCooldown = 0;
  const fx = [];
  let bubble = null;
  let captured = false;

  const level = () => settings.levelNow * Math.pow(0.5, (Date.now() - settings.levelAt) / settings.halfLife);
  const helperCount = (lvl) => Math.min(3, 1 + Math.floor(Math.max(0, lvl) / 4));
  const whipActive = () => settings.armed && settings.visible && cursor.valid && !m.drag;
  const shown = () => m.appear > 0.6;

  function clampMascot() {
    if (!W) return;
    if (!m.placed) {
      const p = settings.pos;
      m.x = p ? p.x : 70;
      m.y = p ? p.y : H - 90;
      m.placed = true;
    }
    m.x = Math.max(R + 10, Math.min(W - R - 10, m.x));
    m.y = Math.max(R + 60, Math.min(H - 70, m.y)); // room for bubble and meter
  }

  // ---------- IPC ----------
  api.onSettings((s) => {
    const prev = settings;
    const posReset = prev.pos && !s.pos;
    settings = s;
    flick.setThreshold(FLICK_THRESHOLD[Math.max(1, Math.min(5, s.sensitivity || 3)) - 1]);
    if (posReset || !m.placed) { m.placed = false; clampMascot(); }
    if (s.visible && !prev.visible) m.greetIn = 0.6;
    if (shown() && s.visible && prev.armed !== s.armed) {
      if (s.armed) say(pick(LINES.armed));
      else { say(pick(LINES.disarmed)); m.happy = 1.5; jump(200); }
    }
  });

  api.onCursor((p) => {
    const inside = p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H;
    if (cursor.lt) {
      const dt = Math.max(1, p.t - cursor.lt) / 1000;
      cursor.vx = cursor.vx * 0.5 + ((p.x - cursor.x) / dt) * 0.5;
      cursor.vy = cursor.vy * 0.5 + ((p.y - cursor.y) / dt) * 0.5;
    }
    if (Math.hypot(p.x - cursor.x, p.y - cursor.y) > 2) {
      m.lastActive = performance.now();
      if (m.sleeping && Math.hypot(p.x - m.x, p.y - m.y) < 160) wake();
    }
    cursor.x = p.x; cursor.y = p.y; cursor.lt = p.t; cursor.valid = inside;
    const f = flick.feed(p.x, p.y, p.t);
    if (f && whipActive()) startStrike(f);
  });

  // ---------- mouse: click to boop, drag to move (only while over mini Claude) ----------
  addEventListener('mousedown', (e) => {
    if (!captured) return;
    m.press = { x: e.clientX, y: e.clientY };
    m.dox = m.x - e.clientX; m.doy = m.y - e.clientY; m.lastDragX = e.clientX;
  });
  addEventListener('mousemove', (e) => {
    if (m.press && !m.drag && Math.hypot(e.clientX - m.press.x, e.clientY - m.press.y) > 5) {
      m.drag = true; m.sleeping = false;
      say(pick(LINES.grab));
    }
    if (!m.drag) return;
    m.dragVX = e.clientX - m.lastDragX; m.lastDragX = e.clientX;
    m.x = e.clientX + m.dox; m.y = e.clientY + m.doy;
    clampMascot();
  });
  addEventListener('mouseup', () => {
    if (m.drag) {
      m.drag = false; m.land = 1;
      if (Math.random() < 0.4) say(pick(LINES.drop));
      api.savePos({ x: m.x, y: m.y });
    } else if (m.press) boop();
    m.press = null;
  });

  // ---------- reactions ----------
  function say(text, ttl = 1.6) {
    bubble = { text, age: 0, ttl };
  }
  function jump(v) {
    if (m.jumpY === 0 && m.jumpV === 0) m.jumpV = -v;
  }
  function addHeart(x = m.x + rand(-20, 20), y = m.y - 30) {
    m.hearts.push({ x, y, vx: rand(-20, 20), age: 0, size: rand(11, 16) });
  }
  function wake() {
    m.sleeping = false; m.zzz.length = 0;
    m.lastActive = performance.now();
    say(pick(LINES.wake));
    jump(160);
  }
  function boop() {
    if (m.sleeping) return wake();
    const now = performance.now();
    m.boops = m.boops.filter((t) => now - t < 1200);
    m.boops.push(now);
    if (m.boops.length >= 3) {
      say(pick(LINES.tickle));
      m.idle = { kind: 'wiggle', t: 0, dur: 1 };
      m.happy = 2;
      addHeart(); addHeart();
    } else {
      say(pick(LINES.boop));
      m.happy = Math.max(m.happy, 1.2);
      addHeart();
    }
    jump(260);
    if (settings.sound) Sfx.boop();
  }

  function startStrike(f) {
    let dirX = f.dirX, dirY = f.dirY, target = null;
    const dx = m.x - cursor.x, dy = m.y - cursor.y, d = Math.hypot(dx, dy);
    // Aim assist: a flick roughly toward mini Claude (within ~70°) that he's in reach of lands on him.
    if (shown() && d > 10 && d < whip.length + 40 && (dx * f.dirX + dy * f.dirY) / d > 0.35) {
      dirX = dx / d; dirY = dy / d;
      target = { x: m.x - dirX * R * 0.5, y: m.y - dirY * R * 0.5 };
    }
    whip.snap(dirX, dirY, f.speed);
    strike = { age: 0, target, speed: f.speed, cracked: false };
  }

  const pointSpeed = (p) => Math.hypot(p.x - p.px, p.y - p.py) * WHIP_HZ;

  // A rope point near mini Claude that is moving fast enough to count as a lash.
  function ropeHit(radius, minSpeed) {
    const pts = whip.points;
    for (let i = Math.floor((pts.length - 1) * 0.45); i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (segPointDist(a.x, a.y, b.x, b.y, m.x, m.y + m.jumpY) < radius && Math.max(pointSpeed(a), pointSpeed(b)) > minSpeed) return a;
    }
    return null;
  }

  // fromFlick: landed during a cracked flick; otherwise a fast swing brushed through him.
  function hitMascot(speed, fromFlick) {
    const strength = Math.min(2, 0.6 + speed / 3000);
    if (settings.sound) {
      if (!fromFlick) Sfx.thwack(0.8);
      setTimeout(() => Sfx.ow(), 60);
    }
    if (m.sleeping) { m.sleeping = false; m.zzz.length = 0; }
    m.hurt = 1; m.hurtAgo = 0; m.happy = 0; m.petDist = 0; m.idle.kind = null;
    for (const side of [-1, 1]) {
      m.tears.push({ x: m.x + side * SHAPE.eyes[1].x * U, y: m.y + SHAPE.eyes[1].y * U, vx: side * rand(40, 100), vy: rand(-200, -120), age: 0 });
    }
    const now = performance.now();
    m.recentHits = m.recentHits.filter((t) => now - t < 3000);
    m.recentHits.push(now);
    if (m.recentHits.length >= 4) m.dizzy = 2.2;
    say(pick(LINES.ow));
    if (settings.motivation) {
      m.motivated = 6;
      const helper = settings.coworker && Math.random() < 0.5;
      setTimeout(() => say(pick(helper ? LINES.helpers : LINES.faster)), 850);
    }
    api.hit({ strength });
  }

  // ---------- update ----------
  function update(dt) {
    m.t += dt;
    m.appear += ((settings.visible ? 1 : 0) - m.appear) * Math.min(1, dt * 7);
    if (m.greetIn > 0 && (m.greetIn -= dt) <= 0) { say(pick(LINES.greet)); jump(200); }

    // whip
    const active = whipActive();
    if (active) {
      const sp = Math.hypot(cursor.vx, cursor.vy);
      const want = sp > 600 ? { x: cursor.vx / sp, y: cursor.vy / sp } : { x: 0.6, y: -0.8 };
      const k = Math.min(1, dt * (sp > 600 ? 4 : 2.5));
      handle.x += (want.x - handle.x) * k; handle.y += (want.y - handle.y) * k;
      const hl = Math.hypot(handle.x, handle.y) || 1;
      handle.x /= hl; handle.y /= hl;
      const ax = cursor.x + handle.x * 34, ay = cursor.y + handle.y * 34;
      if (!whipWasActive) whip.reset(ax, ay);
      whip.step(ax, ay, dt, handle.x, handle.y);
    }
    whipWasActive = active;

    if (strike) {
      strike.age += dt;
      if (strike.target && strike.age < 0.1) whip.pull(strike.target.x, strike.target.y, Math.min(1, dt * 25));
      if (!strike.cracked && strike.age > 0.04) { // the crack: same sound, tiny shockwave at the tip
        strike.cracked = true;
        fx.push({ x: whip.tip.x, y: whip.tip.y, age: 0 });
        if (settings.sound) Sfx.crack(Math.min(1, strike.speed / 3500));
      }
      if (strike.age > 0.25) strike = null;
    }
    hitCooldown -= dt;
    if (active && shown() && hitCooldown <= 0) {
      const p = strike ? ropeHit(R * 1.3, 700) : ropeHit(R * 1.05, 1500);
      if (p) { hitCooldown = 0.35; hitMascot(pointSpeed(p), !!strike); if (strike) strike.target = null; }
    }

    // petting: slow strokes over mini Claude
    const overDist = Math.hypot(cursor.x - m.x, cursor.y - m.y);
    const cSpeed = Math.hypot(cursor.vx, cursor.vy);
    if (shown() && cursor.valid && !m.drag && overDist < R * 1.15 && cSpeed > 20 && cSpeed < 1500) m.petDist += cSpeed * dt;
    else m.petDist = Math.max(0, m.petDist - 250 * dt);
    const petting = m.petDist > 200;
    if (petting) {
      m.happy = Math.max(m.happy, 0.8);
      m.hurt = Math.max(0, m.hurt - dt * 2);
      if ((m.petHeartT -= dt) <= 0) { addHeart(); m.petHeartT = 0.3; }
      if (!m.petSaid) { m.petSaid = true; say(pick(m.hurtAgo < 6 ? LINES.comfort : LINES.pet)); if (settings.sound) Sfx.boop(0.5); }
      if (m.sleeping) wake();
    } else if (m.petDist === 0) m.petSaid = false;

    // sleep after a minute of no cursor activity
    if (!m.sleeping && !m.drag && m.hurt === 0 && performance.now() - m.lastActive > 60000) {
      m.sleeping = true; m.idle.kind = null;
    }
    if (m.sleeping && (m.zzzT -= dt) <= 0) {
      m.zzz.push({ x: m.x + 22, y: m.y - 30, age: 0 });
      m.zzzT = 1;
    }

    // idle fidgets
    if (!m.sleeping && !m.drag && m.hurt < 0.05 && !petting && !m.idle.kind && (m.nextIdle -= dt) <= 0) {
      const kind = pick(['hop', 'wave', 'look', 'wiggle', 'look', 'wave']);
      m.idle = { kind, t: 0, dur: { hop: 0.6, wave: 1.4, look: 1.8, wiggle: 0.9 }[kind] };
      if (kind === 'hop') jump(180);
      m.nextIdle = rand(5, 11);
    }
    if (m.idle.kind && (m.idle.t += dt) > m.idle.dur) m.idle.kind = null;

    // jump physics
    if (m.jumpV !== 0 || m.jumpY < 0) {
      m.jumpV += 1600 * dt;
      m.jumpY += m.jumpV * dt;
      if (m.jumpY >= 0) { m.jumpY = 0; m.jumpV = 0; m.land = 1; }
    }
    m.land = Math.max(0, m.land - dt * 5);

    m.hurt = Math.max(0, m.hurt - dt * 1.5);
    m.hurtAgo += dt;
    m.happy = Math.max(0, m.happy - dt * 0.6);
    m.dizzy = Math.max(0, m.dizzy - dt);
    m.motivated = Math.max(0, m.motivated - dt);
    for (const t of m.tears) { t.age += dt; t.vy += 600 * dt; t.x += t.vx * dt; t.y += t.vy * dt; }
    m.tears = m.tears.filter((t) => t.age < 1);
    for (const h of m.hearts) { h.age += dt; h.y -= 45 * dt; h.x += h.vx * dt; }
    m.hearts = m.hearts.filter((h) => h.age < 1.4);
    for (const z of m.zzz) { z.age += dt; z.y -= 18 * dt; z.x += Math.sin(z.age * 3) * 10 * dt; }
    m.zzz = m.zzz.filter((z) => z.age < 2.5);
    for (const f of fx) f.age += dt;
    for (let i = fx.length - 1; i >= 0; i--) if (fx[i].age > FX_LIFE) fx.splice(i, 1);
    if (bubble && (bubble.age += dt) > bubble.ttl) bubble = null;

    m.tilt += ((m.drag ? Math.max(-0.6, Math.min(0.6, -m.dragVX * 0.04)) : 0) - m.tilt) * Math.min(1, dt * 8);
    m.dragVX *= 0.85;
    m.blinkT -= dt;
    if (m.blinkT < -0.12) { m.blinkT = m.nextBlink; m.nextBlink = rand(2, 5); }

    const over = shown() && cursor.valid && overDist < R * 1.3;
    const want = over || m.drag;
    if (want !== captured) { captured = want; api.setCapture(want); }
  }

  // ---------- drawing ----------
  function rect(r, dy = 0) {
    ctx.rect(r.x * U, (r.y + dy) * U, r.w * U, r.h * U);
  }

  // body + arms + legs as one path; lifts are in units (negative = up)
  function silhouette(armLift, legLift) {
    ctx.beginPath();
    rect(SHAPE.body);
    SHAPE.arms.forEach((r, i) => rect(r, armLift[i]));
    SHAPE.legs.forEach((r, i) => rect(r, -legLift[i]));
  }

  function eyeMode(scared) {
    if (m.hurt > 0.3) return 'hurt';
    if (m.dizzy > 0) return 'dizzy';
    if (m.sleeping) return 'sleep';
    if (m.happy > 0.3) return 'happy';
    if (m.blinkT < 0) return 'blink';
    return scared ? 'scared' : 'open';
  }

  function drawEyes(mode) {
    ctx.fillStyle = INK; ctx.strokeStyle = INK;
    let lx = 0, ly = 0;
    if (m.idle.kind === 'look') lx = Math.sin(m.idle.t * 3.5) * 0.35;
    else if (cursor.valid) {
      const look = Math.atan2(cursor.y - m.y, cursor.x - m.x);
      lx = Math.cos(look) * 0.25; ly = Math.sin(look) * 0.2;
    }
    SHAPE.eyes.forEach((e, i) => {
      const s = i === 0 ? 1 : -1;
      if (mode === 'hurt') { // > <
        ctx.beginPath();
        SHAPE.chevron.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo']((e.x + x * s) * U, (e.y + y) * U));
        ctx.fill();
      } else if (mode === 'happy') { // ^ ^
        ctx.lineWidth = 0.32 * U; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo((e.x - 0.55) * U, (e.y + 0.3) * U); ctx.lineTo(e.x * U, (e.y - 0.3) * U); ctx.lineTo((e.x + 0.55) * U, (e.y + 0.3) * U);
        ctx.stroke();
      } else if (mode === 'dizzy') {
        ctx.beginPath();
        for (let k = 0; k < 18; k++) {
          const ang = k * 0.7 + m.t * 8, rr = k * 0.32;
          ctx.lineTo(e.x * U + Math.cos(ang) * rr, e.y * U + Math.sin(ang) * rr);
        }
        ctx.lineWidth = 1.6; ctx.stroke();
      } else if (mode === 'sleep' || mode === 'blink') {
        ctx.fillRect((e.x - 0.45) * U, (e.y + (mode === 'sleep' ? 0.25 : -0.12)) * U, 0.9 * U, 0.25 * U);
      } else {
        const big = mode === 'scared' ? 1.3 : 1;
        const w = SHAPE.eye.w * big, hh = SHAPE.eye.h * big;
        ctx.fillRect((e.x + lx - w / 2) * U, (e.y + ly - hh / 2) * U, w * U, hh * U);
      }
    });
  }

  function drawMascot() {
    if (m.appear < 0.01) return;
    const a = Math.min(1, m.appear);
    const pop = a < 1 ? 1 + 2.7 * Math.pow(a - 1, 3) + 1.7 * Math.pow(a - 1, 2) : 1; // back-out ease
    const h = m.hurt;
    const tipNear = whipActive() && Math.hypot(whip.tip.x - m.x, whip.tip.y - m.y) < 200;
    const scared = tipNear && h < 0.2 && m.happy < 0.3 && !m.sleeping;
    const running = !m.sleeping && (m.motivated > 0 || (settings.motivation && level() > 1));
    const shake = h * 6 + (scared ? 1 : 0);
    const bob = m.drag || m.jumpY < 0 ? 0 : m.sleeping ? 0 : Math.sin(m.t * (running ? 14 : 2.4)) * (running ? 1.5 : 2);
    const feetY = (SHAPE.bounds.y + SHAPE.bounds.h) * U;
    const idle = m.idle.kind, it = m.idle.t;

    // shadow (shrinks while jumping)
    if (!m.drag) {
      const sh = Math.max(0.4, 1 + m.jumpY / 120);
      ctx.save();
      ctx.globalAlpha = 0.25 * a * sh;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(m.x, m.y + feetY + 2, 34 * pop * sh, 5 * pop * sh, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    const breathe = m.sleeping ? Math.sin(m.t * 2) * 0.03 : 0;
    const sx = pop * (1 + 0.18 * h + 0.12 * m.land - breathe);
    const sy = pop * (1 - 0.18 * h - 0.12 * m.land + breathe);
    ctx.save();
    ctx.translate(m.x + rand(-0.5, 0.5) * shake, m.y + m.jumpY + bob + rand(-0.5, 0.5) * shake + feetY);
    ctx.scale(sx, sy); // squash from the feet
    ctx.translate(0, -feetY);
    ctx.rotate(m.tilt + (h > 0.3 ? Math.sin(m.t * 40) * 0.06 * h : 0) + (idle === 'wiggle' ? Math.sin(it * 16) * 0.1 : 0));
    ctx.globalAlpha = a;

    const ph = m.t * 18;
    const legLift = [0, 1, 2, 3].map((i) =>
      m.drag ? Math.max(0, Math.sin(m.t * 22 + i * 1.7)) * 0.45
        : running ? Math.max(0, Math.sin(ph + (i % 2) * Math.PI)) * 0.5 : 0);
    const armLift = [0, 1].map((i) => {
      if (h > 0.2 || m.drag) return -0.9;
      if (idle === 'wave' && i === 1) return -1.1 + Math.sin(it * 18) * 0.35;
      if (m.jumpY < 0) return -0.6;
      if (m.happy > 0.3) return -0.25 + Math.sin(m.t * 12 + i * Math.PI) * 0.2;
      if (running) return Math.sin(ph + i * Math.PI) * 0.35;
      return 0;
    });

    silhouette(armLift, legLift);
    ctx.fillStyle = BODY; ctx.fill();
    if (h > 0) {
      ctx.save();
      silhouette(armLift, legLift); ctx.clip();
      ctx.fillStyle = `rgba(255, 50, 50, ${0.4 * h})`; ctx.fillRect(-50, -50, 100, 100);
      ctx.restore();
    }

    // blush
    const blush = Math.min(1, m.happy);
    if (blush > 0.05) {
      ctx.fillStyle = `rgba(255, 120, 150, ${0.65 * blush})`;
      for (const e of SHAPE.eyes) ctx.fillRect((e.x - 0.55 + (e.x < 0 ? -0.3 : 0.3)) * U, (e.y + 1.05) * U, 1.1 * U, 0.45 * U);
    }

    drawEyes(eyeMode(scared));

    // sweat drop
    if (scared || running) {
      ctx.fillStyle = '#7cc6ff';
      const dx = (SHAPE.body.x + SHAPE.body.w) * U - 5, dy = -24 + ((m.t * 30) % 14);
      ctx.beginPath(); ctx.moveTo(dx, dy - 6); ctx.quadraticCurveTo(dx + 5, dy, dx, dy + 3); ctx.quadraticCurveTo(dx - 5, dy, dx, dy - 6); ctx.fill();
    }
    ctx.restore();

    // speed lines when motivated
    if (running && !m.drag) {
      ctx.save();
      ctx.globalAlpha = 0.5 * a;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const yy = m.y - 10 + i * 12, off = (m.t * 160 + i * 23) % 30;
        ctx.beginPath(); ctx.moveTo(m.x - 50 - off, yy); ctx.lineTo(m.x - 64 - off, yy); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    // dizzy stars
    if (m.dizzy > 0) {
      ctx.globalAlpha = Math.min(1, m.dizzy) * a;
      ctx.fillStyle = '#ffd34d';
      ctx.font = '14px -apple-system, sans-serif';
      for (let i = 0; i < 3; i++) {
        const ang = m.t * 4 + (i * Math.PI * 2) / 3;
        ctx.fillText('★', m.x + Math.cos(ang) * 30 - 6, m.y - 50 + Math.sin(ang) * 8);
      }
    }
    // hearts
    ctx.fillStyle = HEART;
    for (const ht of m.hearts) {
      ctx.globalAlpha = a * Math.min(1, (1.4 - ht.age) * 2);
      ctx.font = `${ht.size}px -apple-system, sans-serif`;
      ctx.fillText('♥', ht.x, ht.y);
    }
    // Zzz
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3;
    for (const z of m.zzz) {
      ctx.globalAlpha = a * Math.min(1, (2.5 - z.age));
      ctx.font = `700 ${10 + z.age * 5}px -apple-system, sans-serif`;
      ctx.strokeText('z', z.x, z.y); ctx.fillText('z', z.x, z.y);
    }
    // tears
    ctx.fillStyle = '#7cc6ff';
    for (const t of m.tears) {
      ctx.globalAlpha = 1 - t.age;
      ctx.beginPath(); ctx.arc(t.x, t.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMeter() {
    if (!settings.motivation || m.appear < 0.5) return;
    const lvl = level();
    const x = m.x - 32, y = m.y + 44;
    ctx.save();
    ctx.globalAlpha = Math.min(1, m.appear);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.roundRect(x, y, 64, 6, 3); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + 64, 0);
    g.addColorStop(0, '#ffb45c'); g.addColorStop(1, '#ff3b3b');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.roundRect(x, y, 64 * Math.min(1, lvl / 10), 6, 3); ctx.fill();
    ctx.font = '600 10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const n = helperCount(lvl);
    const label = `🔥 ${lvl.toFixed(1)}${settings.coworker ? ` · ${n} helper${n > 1 ? 's' : ''}` : ''}`;
    ctx.strokeText(label, m.x, y + 18);
    ctx.fillStyle = '#fff'; ctx.fillText(label, m.x, y + 18);
    ctx.restore();
  }

  function drawBubble() {
    if (!bubble || m.appear < 0.5) return;
    const s = Math.min(1, bubble.age * 8);
    const fade = Math.min(1, (bubble.ttl - bubble.age) * 4);
    ctx.save();
    ctx.font = '700 13px -apple-system, sans-serif';
    const w = ctx.measureText(bubble.text).width + 18;
    const bx = Math.max(4, Math.min(W - w - 4, m.x - w / 2 + 20)), by = m.y - 88;
    ctx.globalAlpha = fade;
    ctx.translate(bx + w / 2, by + 13); ctx.scale(s, s); ctx.translate(-(bx + w / 2), -(by + 13));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx, by, w, 26, 10); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(m.x + 2, by + 25); ctx.lineTo(m.x - 4, by + 36); ctx.lineTo(m.x + 10, by + 25);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(m.x + 1, by + 22, 10, 3.5);
    ctx.fillStyle = INK; ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx + 9, by + 13);
    ctx.restore();
  }

  function drawWhip() {
    if (!whipActive()) return;
    const pts = whip.points, n = pts.length - 1;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) { // rope, tapering toward the tip
      ctx.strokeStyle = '#3a2416';
      ctx.lineWidth = 5.5 * (1 - i / n) + 1;
      ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 1].x, pts[i + 1].y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 220, 180, 0.22)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n * 0.7; i++) ctx.lineTo(pts[i].x - 1, pts[i].y - 1);
    ctx.stroke();
    const t = pts[n], p = pts[n - 1];
    const dl = Math.hypot(t.x - p.x, t.y - p.y) || 1;
    ctx.strokeStyle = '#e8d6b5'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + ((t.x - p.x) / dl) * 10, t.y + ((t.y - p.y) / dl) * 10); ctx.stroke();
    const hx = cursor.x + handle.x * 34, hy = cursor.y + handle.y * 34;
    ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(cursor.x, cursor.y); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = '#2d1b10'; ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      const cx = cursor.x + handle.x * 8 * i, cy = cursor.y + handle.y * 8 * i;
      ctx.beginPath(); ctx.moveTo(cx - handle.y * 4.5, cy + handle.x * 4.5); ctx.lineTo(cx + handle.y * 4.5, cy - handle.x * 4.5); ctx.stroke();
    }
    ctx.fillStyle = '#2d1b10';
    ctx.beginPath(); ctx.arc(cursor.x, cursor.y, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // A small shockwave where the whip cracked: two thin rings that expand and fade.
  const FX_LIFE = 0.3;
  function drawFx() {
    for (const f of fx) {
      const k = f.age / FX_LIFE;
      const ease = 1 - Math.pow(1 - k, 3);
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6 * (1 - k) + 0.4;
      ctx.globalAlpha = 0.85 * (1 - k);
      ctx.beginPath(); ctx.arc(f.x, f.y, 3 + 15 * ease, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.4 * (1 - k);
      ctx.beginPath(); ctx.arc(f.x, f.y, 2 + 8 * ease, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    ctx.clearRect(0, 0, W, H);
    drawMascot();
    drawMeter();
    drawBubble();
    drawWhip();
    drawFx();
    requestAnimationFrame(frame);
  }

  window.__whipDebug = {
    rect: () => ({ x: Math.round(m.x - 130), y: Math.round(m.y - 115), width: 260, height: 200 }),
    hit: () => hitMascot(3000, true),
    crack: (x, y) => fx.push({ x, y, age: 0 }),
    pet: () => { m.petDist = 400; m.happy = 1; addHeart(); addHeart(); },
    sleep: () => { m.sleeping = true; m.zzz.push({ x: m.x + 22, y: m.y - 30, age: 0.6 }); },
    boop: () => boop(),
    bg: (c) => { document.body.style.background = c; },
  };

  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
