// Sons feitos na hora pelo navegador (Web Audio): nenhum arquivo para baixar.
window.Som = (() => {
  let ctx, out, musicBus, noise, timer, step = 0, next = 0, song = null;
  const on = { fx: true, music: true };
  try { Object.assign(on, JSON.parse(localStorage.getItem('duelo-som') || '{}')); } catch {}
  const wake = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      // iPhone: pede para tocar como música, e não como aviso
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      out = ctx.createGain(); out.gain.value = 0.9; out.connect(comp); comp.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(out);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  // O navegador só libera o som depois de um toque: qualquer toque acorda (e reacorda) o som
  for (const e of ['touchend', 'click', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });

  const tone = (f, at, dur, { type = 'triangle', vol = 0.3, to = 0, bus = out } = {}) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(bus); o.start(at); o.stop(at + dur + 0.03);
  };
  const hiss = (at, dur, { vol = 0.2, freq = 2000, q = 0.8, type = 'bandpass', bus = out } = {}) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(at, Math.random() * 0.5); s.stop(at + dur + 0.03);
  };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const clap = (t, secs) => { for (let i = 0; i < secs * 38; i++) hiss(t + Math.random() * secs, 0.05, { vol: 0.05 + Math.random() * 0.07, freq: 1100 + Math.random() * 1700, q: 1.4 }); };
  const FX = {
    toque: (t) => tone(620, t, 0.07, { vol: 0.2, to: 880 }),
    escolhe: (t) => { tone(520, t, 0.08, { vol: 0.22 }); tone(780, t + 0.05, 0.1, { vol: 0.2 }); },
    desfaz: (t) => tone(520, t, 0.12, { vol: 0.2, to: 300 }),
    conta: (t) => tone(440, t, 0.18, { type: 'square', vol: 0.13 }),
    vai: (t) => { tone(880, t, 0.4, { type: 'square', vol: 0.15 }); hiss(t, 0.25, { vol: 0.12, freq: 5000 }); },
    relogio: (t) => { tone(1500, t, 0.035, { type: 'square', vol: 0.09 }); hiss(t, 0.03, { vol: 0.1, freq: 6000 }); },
    certo: (t) => { [72, 76, 79, 84].forEach((n, i) => tone(hz(n), t + i * 0.075, 0.32, { vol: 0.3 })); tone(hz(48), t, 0.35, { type: 'sine', vol: 0.4 }); hiss(t + 0.22, 0.5, { vol: 0.09, freq: 7500 }); },
    errado: (t) => { tone(210, t, 0.2, { type: 'sawtooth', vol: 0.2, to: 150 }); tone(150, t + 0.18, 0.4, { type: 'sawtooth', vol: 0.22, to: 80 }); },
    ninguem: (t) => [67, 66, 65, 60].forEach((n, i) => tone(hz(n), t + i * 0.16, 0.24, { vol: 0.22 })),
    rebote: (t) => { tone(300, t, 0.3, { type: 'sine', vol: 0.4, to: 900 }); tone(900, t + 0.26, 0.2, { vol: 0.2 }); },
    pista: (t) => { tone(hz(88), t, 0.25, { type: 'sine', vol: 0.24 }); tone(hz(91), t + 0.09, 0.35, { type: 'sine', vol: 0.2 }); },
    monte: (t) => { [60, 64, 67, 72, 67, 72, 76].forEach((n, i) => { tone(hz(n), t + i * 0.1, 0.28, { type: 'square', vol: 0.1 }); tone(hz(n - 12), t + i * 0.1, 0.28, { vol: 0.2 }); }); hiss(t + 0.6, 0.9, { vol: 0.12, freq: 6500 }); },
    vitoria: (t) => {
      const m = [[67, 0], [67, 0.14], [67, 0.28], [72, 0.42], [76, 0.7], [72, 0.98], [76, 1.12], [79, 1.4]];
      for (const [n, d] of m) { const l = d === 1.4 ? 1.3 : 0.26; tone(hz(n), t + d, l, { type: 'square', vol: 0.12 }); tone(hz(n - 5), t + d, l, { vol: 0.16 }); tone(hz(n - 24), t + d, l, { type: 'sine', vol: 0.3 }); }
      clap(t + 1.2, 2.6);
    },
  };
  const play = (name, delay = 0) => { if (!on.fx || !ctx || ctx.state === 'suspended') return; try { FX[name](ctx.currentTime + 0.01 + delay); } catch {} };

  // Música: muda de tom e acelera a cada monte; do 8 em diante fica em tom menor
  const PAT = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 1], BASS = [0, 0, 3, 4];
  const MAJ = [0, 2, 4, 7, 9, 12, 14], MIN = [0, 3, 5, 7, 10, 12, 15];
  const tickMusic = () => {
    if (!ctx || ctx.state !== 'running' || !song || !on.music) { next = 0; return; }
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.35) {
      const s = step % 16, bar = Math.floor(step / 16) % 4, sc = song >= 8 ? MIN : MAJ, key = 55 + (song * 5) % 12;
      const root = key + (song >= 8 ? [0, -4, 3, -2] : [0, -3, 5, 7])[bar];
      if (s % 2 === 0 || (song > 4 && s % 4 === 3)) tone(hz(root + sc[PAT[(s + bar * 2) % 16]] + 12), next, 0.2, { vol: 0.3, bus: musicBus });
      if (s % 4 === 0) tone(hz(root - 12), next, 0.3, { type: 'sine', vol: 0.75, bus: musicBus });
      if (s % 8 === 0) tone(130, next, 0.16, { type: 'sine', vol: 0.9, to: 45, bus: musicBus });
      if (s % 8 === 4) hiss(next, 0.12, { vol: 0.35, freq: 1900, bus: musicBus });
      if (s % 2 === 1 || song > 6) hiss(next, 0.035, { vol: 0.16, freq: 8000, type: 'highpass', bus: musicBus });
      step++; next += 60 / (92 + song * 5) / 4;
    }
  };
  return {
    play, wake, on,
    dorme() { ctx?.suspend().catch(() => {}); }, // saiu do jogo: silêncio até o próximo toque
    music(level) { song = level; if (level && !timer) timer = setInterval(tickMusic, 90); if (!level && timer) { clearInterval(timer); timer = null; } },
    toggle(k) { on[k] = !on[k]; try { localStorage.setItem('duelo-som', JSON.stringify(on)); } catch {} return on[k]; },
    state: () => ctx?.state || 'sem som ainda',
  };
})();
