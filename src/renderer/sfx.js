// Synthesized sounds: no audio files needed.
window.Sfx = (() => {
  let ctx = null;
  const ac = () => (ctx = ctx || new AudioContext());

  function noise(a, seconds, shape) {
    const len = Math.floor(a.sampleRate * seconds);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * shape(i / len);
    const src = a.createBufferSource();
    src.buffer = buf;
    return src;
  }

  function crack(vol = 1) {
    const a = ac();
    const src = noise(a, 0.12, (f) => (f < 0.01 ? 1 : Math.pow(1 - f, 7)));
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;
    const g = a.createGain();
    g.gain.value = 0.55 * vol;
    src.connect(hp).connect(g).connect(a.destination);
    src.start();
  }

  function thwack(vol = 1) {
    const a = ac();
    const src = noise(a, 0.09, (f) => Math.pow(1 - f, 3));
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = a.createGain();
    g.gain.value = 0.7 * vol;
    src.connect(lp).connect(g).connect(a.destination);
    src.start();
  }

  function ow() {
    const a = ac();
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'triangle';
    const base = 820 + Math.random() * 260;
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * 0.45, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.26);
  }

  // a soft, happy blip for boops and pets
  function boop(vol = 1) {
    const a = ac();
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(980, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.15 * vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.15);
  }

  return { crack, thwack, ow, boop };
})();
