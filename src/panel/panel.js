(() => {
  const api = window.panelApi;
  const $ = (id) => document.getElementById(id);
  const SENS = ['Hard flicks only', 'Firm', 'Normal', 'Easy', 'Very easy'];
  let s = null;

  // tiny mini Claude in the header, drawn from the shared shape
  function drawAvatar(hurt) {
    const S = window.ClawdShape;
    const c = $('avatar'), ctx = c.getContext('2d');
    const u = c.width / (S.bounds.w + 1);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(c.width / 2, c.height / 2);
    ctx.fillStyle = '#CC7B5E';
    ctx.beginPath();
    for (const r of [S.body, ...S.arms, ...S.legs]) ctx.rect(r.x * u, r.y * u, r.w * u, r.h * u);
    ctx.fill();
    ctx.fillStyle = '#111';
    S.eyes.forEach((e, i) => {
      ctx.beginPath();
      if (hurt) S.chevron.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo']((e.x + x * (i ? -1 : 1)) * u, (e.y + y) * u));
      else ctx.rect((e.x - S.eye.w / 2) * u, (e.y - S.eye.h / 2) * u, S.eye.w * u, S.eye.h * u);
      ctx.fill();
    });
    ctx.restore();
  }

  const level = () => (s ? s.levelNow * Math.pow(0.5, (Date.now() - s.levelAt) / s.halfLife) : 0);
  const helperCount = (lvl) => Math.min(3, 1 + Math.floor(Math.max(0, lvl) / 4));

  function renderLevel() {
    if (!s) return;
    const lvl = level();
    $('level-v').textContent = s.coworker ? `${lvl.toFixed(1)} · up to ${helperCount(lvl)} helper${helperCount(lvl) > 1 ? 's' : ''}` : lvl.toFixed(1);
    $('level-bar').style.width = `${Math.min(100, lvl * 10)}%`;
  }

  function render() {
    const d = s.detected || {};
    const found = [d.desktop && 'Desktop', d.cli && 'Code', d.web && 'claude.ai'].filter(Boolean);
    $('status').textContent = found.length ? `Hanging out with Claude ${found.join(' + ')}` : s.alwaysShow ? 'Always visible' : 'Napping. No Claude running';
    $('hits').textContent = s.hits || 0;
    document.querySelectorAll('[data-key]').forEach((el) => el.classList.toggle('on', !!s[el.dataset.key]));
    $('armed-s').textContent = s.armed ? 'In hand' : 'Put away';
    $('sound-s').textContent = s.sound ? 'On' : 'Off';
    $('coworker').disabled = !s.motivation;
    const sens = s.sensitivity || 3;
    $('sens').value = sens;
    $('sens').style.setProperty('--fill', `${((sens - 1) / 4) * 100}%`);
    $('sens-v').textContent = SENS[sens - 1];
    $('motivation-block').classList.toggle('hidden', !s.motivation);
    renderLevel();
    api.resize(document.body.scrollHeight);
  }

  document.querySelectorAll('[data-key]').forEach((el) =>
    el.addEventListener('click', () => s && api.set({ [el.dataset.key]: !s[el.dataset.key] })));
  document.querySelectorAll('[data-action]').forEach((el) =>
    el.addEventListener('click', () => api.action(el.dataset.action)));
  $('sens').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    e.target.style.setProperty('--fill', `${((v - 1) / 4) * 100}%`);
    $('sens-v').textContent = SENS[v - 1];
    api.set({ sensitivity: v });
  });

  let hurtTimer = null;
  api.onSettings((next) => {
    const wasHit = s && next.hits > s.hits;
    s = next;
    render();
    if (wasHit) {
      drawAvatar(true);
      clearTimeout(hurtTimer);
      hurtTimer = setTimeout(() => drawAvatar(false), 600);
    }
  });
  setInterval(renderLevel, 1000);
  drawAvatar(false);
})();
