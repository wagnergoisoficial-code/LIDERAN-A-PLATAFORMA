// Sons feitos na hora pelo navegador (Web Audio): nenhum arquivo para baixar.
window.Som = (() => {
  let ctx, out, musicBus, noise, timer, step = 0, next = 0, song = null;
  const on = { fx: true, music: true };
  try { Object.assign(on, JSON.parse(localStorage.getItem('canaa-som') || '{}')); } catch {}
  const wake = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // iPhone: toca como música, e não como aviso
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      out = ctx.createGain(); out.gain.value = 0.9; out.connect(comp); comp.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.26; musicBus.connect(out);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  for (const e of ['touchend', 'click', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });
  const tone = (f, at, dur, { type = 'triangle', vol = 0.3, to = 0, bus = out, ataque = 0.012, corta = 0 } = {}) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + ataque); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    if (corta) { const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = corta; q.Q.value = 2; o.connect(q); q.connect(g); } else o.connect(g);
    g.connect(bus); o.start(at); o.stop(at + dur + 0.03);
  };
  const hiss = (at, dur, { vol = 0.2, freq = 2000, q = 0.8, type = 'bandpass', bus = out, to = 0 } = {}) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur); f.Q.value = q;
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(at, Math.random() * 0.5); s.stop(at + dur + 0.03);
  };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const tambor = (t, v = 0.7, bus = out) => { tone(150, t, 0.26, { type: 'sine', vol: v, to: 48, bus }); hiss(t, 0.05, { vol: v * 0.2, freq: 900, bus }); };
  const chifre = (n, t, d, v = 0.16) => { tone(hz(n) * 0.94, t, d, { type: 'sawtooth', vol: v, to: hz(n), ataque: 0.07, corta: 1500 }); tone(hz(n), t, d, { type: 'square', vol: v * 0.35, ataque: 0.09, corta: 1100 }); };
  const metal = (t, v = 0.2) => { for (const f of [1870, 2630, 3410, 4730]) tone(f * (0.97 + Math.random() * 0.06), t, 0.22 + Math.random() * 0.15, { type: 'square', vol: v * 0.16, corta: 7000 }); hiss(t, 0.09, { vol: v, freq: 5200 }); };
  const FX = {
    toque: (t) => tone(560, t, 0.06, { vol: 0.16, to: 760 }),
    terra: (t) => { tone(392, t, 0.09, { vol: 0.2 }); tone(587, t + 0.05, 0.12, { vol: 0.17 }); },
    companhia: (t) => { tambor(t, 0.55); tambor(t + 0.09, 0.35); metal(t + 0.02, 0.07); },
    volta: (t) => tone(420, t, 0.14, { vol: 0.2, to: 240 }),
    nega: (t) => { tone(180, t, 0.12, { type: 'square', vol: 0.12 }); tone(150, t + 0.11, 0.16, { type: 'square', vol: 0.12 }); },
    carta: (t) => { hiss(t, 0.14, { vol: 0.2, freq: 2500, to: 6500 }); [76, 80, 83].forEach((n, i) => tone(hz(n), t + 0.08 + i * 0.05, 0.3, { type: 'sine', vol: 0.18 })); },
    alianca: (t) => [57, 64, 69, 73, 76, 81].forEach((n, i) => tone(hz(n), t + i * 0.07, 0.7, { vol: 0.17 })),
    traicao: (t) => { [64, 63, 57].forEach((n, i) => tone(hz(n), t + i * 0.2, 0.4, { type: 'sawtooth', vol: 0.13, corta: 1400 })); tambor(t + 0.6, 0.9); },
    noite: (t) => { chifre(45, t, 1.1, 0.2); tone(hz(33), t, 1.8, { type: 'sine', vol: 0.5 }); for (let i = 0; i < 9; i++) tone(4300, t + 0.9 + i * 0.11, 0.04, { type: 'sine', vol: 0.03 }); },
    marcha: (t) => [0, 0.16, 0.32, 0.4, 0.48].forEach((d, i) => tambor(t + d, i % 2 ? 0.35 : 0.6)),
    suspense: (t) => { for (let i = 0; i < 16; i++) tambor(t + i * 0.055, 0.1 + i * 0.035); hiss(t, 0.9, { vol: 0.03, freq: 300, to: 3000 }); },
    choque: (t) => { metal(t, 0.26); metal(t + 0.1, 0.18); tambor(t, 0.8); },
    muralha: (t) => { hiss(t, 0.9, { vol: 0.5, freq: 420, to: 90, type: 'lowpass' }); for (let i = 0; i < 6; i++) hiss(t + Math.random() * 0.5, 0.08, { vol: 0.22, freq: 500 + Math.random() * 900 }); },
    conquista: (t) => { chifre(57, t, 0.2); chifre(64, t + 0.17, 0.2); chifre(69, t + 0.34, 0.65, 0.2); tambor(t + 0.34, 0.8); hiss(t + 0.34, 0.6, { vol: 0.1, freq: 6500 }); },
    perdeu: (t) => { tone(260, t, 0.4, { type: 'sawtooth', vol: 0.16, to: 120, corta: 1200 }); tambor(t + 0.12, 0.8); },
    segurou: (t) => { metal(t, 0.16); tone(hz(64), t + 0.08, 0.3, { vol: 0.2 }); tone(hz(68), t + 0.08, 0.3, { vol: 0.15 }); },
    dia: (t) => [64, 68, 71, 76].forEach((n, i) => tone(hz(n), t + i * 0.09, 0.45, { type: 'sine', vol: 0.18 })),
    estrela: (t) => { tone(hz(88), t, 0.22, { type: 'sine', vol: 0.2 }); tone(hz(95), t + 0.05, 0.3, { type: 'sine', vol: 0.14 }); },
    vitoria: (t) => { [[57, 0, 0.2], [57, 0.2, 0.12], [57, 0.33, 0.12], [64, 0.46, 0.35], [61, 0.85, 0.2], [64, 1.05, 0.2], [69, 1.25, 1.5]].forEach(([n, d, l]) => { chifre(n, t + d, l, 0.17); chifre(n - 12, t + d, l, 0.1); }); [0, 0.46, 0.85, 1.05, 1.25, 1.5, 1.75].forEach((d) => tambor(t + d, 0.7)); for (let i = 0; i < 90; i++) hiss(t + 1.2 + Math.random() * 2.4, 0.05, { vol: 0.05 + Math.random() * 0.07, freq: 1100 + Math.random() * 1700, q: 1.4 }); },
    derrota: (t) => [57, 56, 53, 52].forEach((n, i) => { tone(hz(n), t + i * 0.32, 0.6, { type: 'sawtooth', vol: 0.12, corta: 900 }); tone(hz(n - 12), t + i * 0.32, 0.6, { type: 'sine', vol: 0.3 }); }),
  };
  const play = (name, delay = 0) => { if (!on.fx || !ctx || ctx.state === 'suspended') return; try { FX[name](ctx.currentTime + 0.01 + delay); } catch {} };
  // Música: tambor de mão e escala do Oriente; de noite fica mais lenta e grave
  const ESC = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], MEL = [0, 2, 3, 2, 4, 3, 2, 1, 0, 1, 2, 4, 5, 4, 3, 2, 4, 5, 7, 5, 4, 3, 4, 2, 3, 2, 1, 2, 1, 0, 0, 0], BASE = [0, 0, 5, 1];
  const tick = () => {
    if (!ctx || ctx.state !== 'running' || !song || !on.music) { next = 0; return; }
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.35) {
      const s = step % 16, bar = Math.floor(step / 16) % 4, noite = song === 'noite', raiz = noite ? 45 : 50, b = musicBus;
      if (!noite && s % 2 === 0 && (step >> 6) % 2 === 0) tone(hz(raiz + 12 + ESC[MEL[(step / 2) % 32]]), next, 0.24, { vol: 0.3, bus: b });
      if (!noite && s % 4 === 2 && (step >> 6) % 2) tone(hz(raiz + 24 + ESC[MEL[(step >> 1) % 32]]), next, 0.4, { type: 'sine', vol: 0.22, bus: b });
      if (s === 0 || s === 8) tone(hz(raiz - 12 + BASE[bar]), next, 0.7, { type: 'sine', vol: 0.6, bus: b });
      if ([0, 6, 8].includes(s)) tambor(next, noite ? 0.7 : 0.85, b);
      if ([2, 4, 12, 14].includes(s) && !noite) hiss(next, 0.07, { vol: 0.4, freq: 1700, bus: b });
      if (s % 2 && !noite) hiss(next, 0.03, { vol: 0.13, freq: 7800, type: 'highpass', bus: b });
      step++; next += 60 / (noite ? 76 : 98) / 4;
    }
  };
  return {
    play, wake, on,
    dorme() { ctx?.suspend().catch(() => {}); },
    music(qual) { song = qual; if (qual && !timer) timer = setInterval(tick, 90); if (!qual && timer) { clearInterval(timer); timer = null; } },
    toggle() { const v = !(on.fx || on.music); on.fx = on.music = v; try { localStorage.setItem('canaa-som', JSON.stringify(on)); } catch {} return v; },
    state: () => ctx?.state || 'sem som ainda',
  };
})();
