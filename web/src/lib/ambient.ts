// Som de fundo para ler a Bíblia: chuva ou música calma, criados no próprio navegador
// (Web Audio). Não há ficheiros nem serviços de fora: não pesa, não tem anúncios nem direitos de autor.

export type AmbientKind = 'off' | 'chuva' | 'calma';

const KEY = 'lidera:biblia:fundo';
const VOLUME_KEY = 'lidera:biblia:fundo-volume';

export const loadAmbientPrefs = (): { kind: AmbientKind; volume: number } => {
  let kind: AmbientKind = 'off';
  let volume = 0.5;
  try {
    const savedKind = localStorage.getItem(KEY);
    if (savedKind === 'chuva' || savedKind === 'calma') kind = savedKind;
    const savedVolume = Number(localStorage.getItem(VOLUME_KEY));
    if (savedVolume > 0 && savedVolume <= 1) volume = savedVolume;
  } catch { /* sem armazenamento */ }
  return { kind, volume };
};

export const saveAmbientPrefs = (kind: AmbientKind, volume: number) => {
  try {
    localStorage.setItem(KEY, kind);
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch { /* sem armazenamento */ }
};

type Ctx = AudioContext;
const AudioCtx: typeof AudioContext | undefined =
  typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : undefined;

export const ambientSupported = Boolean(AudioCtx);

// Ruído (base da chuva): alguns segundos em repetição
const noiseBuffer = (ctx: Ctx, seconds: number, brown = false) => {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
  }
  return buffer;
};

interface Running { stop: () => void }

// Chuva: chiado suave + ronco grave + gotas aleatórias
const startRain = (ctx: Ctx, out: GainNode): Running => {
  const hiss = ctx.createBufferSource();
  hiss.buffer = noiseBuffer(ctx, 4);
  hiss.loop = true;
  const hissHigh = ctx.createBiquadFilter();
  hissHigh.type = 'highpass';
  hissHigh.frequency.value = 400;
  const hissLow = ctx.createBiquadFilter();
  hissLow.type = 'lowpass';
  hissLow.frequency.value = 2600;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0.22;
  hiss.connect(hissHigh).connect(hissLow).connect(hissGain).connect(out);

  const rumble = ctx.createBufferSource();
  rumble.buffer = noiseBuffer(ctx, 6, true);
  rumble.loop = true;
  const rumbleLow = ctx.createBiquadFilter();
  rumbleLow.type = 'lowpass';
  rumbleLow.frequency.value = 500;
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0.5;
  rumble.connect(rumbleLow).connect(rumbleGain).connect(out);

  // O chiado sobe e desce devagar, como a chuva a apertar e a acalmar
  const swell = ctx.createOscillator();
  swell.frequency.value = 0.05;
  const swellDepth = ctx.createGain();
  swellDepth.gain.value = 0.06;
  swell.connect(swellDepth).connect(hissGain.gain);

  const dropBuffer = noiseBuffer(ctx, 0.05);
  const drop = () => {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = dropBuffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800 + Math.random() * 3200;
    band.Q.value = 6;
    const env = ctx.createGain();
    const level = 0.05 + Math.random() * 0.12;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(level, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.04 + Math.random() * 0.05);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    source.connect(band).connect(env);
    (pan ? env.connect(pan) : env).connect(out);
    source.start(now);
    source.stop(now + 0.12);
  };
  const timer = window.setInterval(() => {
    const count = Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) window.setTimeout(drop, Math.random() * 120);
  }, 120);

  hiss.start();
  rumble.start();
  swell.start();
  return {
    stop: () => {
      window.clearInterval(timer);
      [hiss, rumble, swell].forEach(node => { try { node.stop(); } catch { /* já parado */ } });
    },
  };
};

// Música calma: acordes longos e suaves, com eco, que mudam devagar
const CHORDS = [
  [48, 55, 60, 64, 71], // Dó com sétima maior
  [45, 52, 57, 60, 67], // Lá menor
  [41, 48, 53, 57, 64], // Fá com sétima maior
  [43, 50, 55, 59, 62], // Sol
];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const startCalm = (ctx: Ctx, out: GainNode): Running => {
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 1400;
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.42;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.35;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  tone.connect(out);
  tone.connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(wet).connect(out);

  const SECONDS = 9;
  let index = 0;
  const play = () => {
    const now = ctx.currentTime;
    for (const note of CHORDS[index % CHORDS.length]) {
      for (const detune of [-6, 6]) {
        const osc = ctx.createOscillator();
        osc.type = note < 50 ? 'sine' : 'triangle';
        osc.frequency.value = hz(note);
        osc.detune.value = detune;
        const env = ctx.createGain();
        const level = note < 50 ? 0.05 : 0.022;
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(level, now + 3);
        env.gain.setValueAtTime(level, now + SECONDS - 1);
        env.gain.linearRampToValueAtTime(0, now + SECONDS + 3);
        osc.connect(env).connect(tone);
        osc.start(now);
        osc.stop(now + SECONDS + 3.2);
      }
    }
    index += 1;
  };
  play();
  const timer = window.setInterval(play, SECONDS * 1000);
  return { stop: () => window.clearInterval(timer) };
};

/** Um só som de fundo de cada vez; o volume muda sem cortes. */
export class Ambient {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private running: Running | null = null;
  private out: GainNode | null = null;
  private current: AmbientKind = 'off';

  get kind() { return this.current; }

  // Tem de ser chamado a partir de um toque da pessoa (regra dos navegadores para tocar som)
  play(kind: AmbientKind, volume: number) {
    if (!AudioCtx) return;
    if (kind === 'off') return this.stop();
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
    this.setVolume(volume);
    if (kind === this.current && this.running) return;
    this.stop();
    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0, this.ctx.currentTime);
    out.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 1.5);
    out.connect(this.master!);
    this.out = out;
    this.running = kind === 'chuva' ? startRain(this.ctx, out) : startCalm(this.ctx, out);
    this.current = kind;
  }

  setVolume(volume: number) {
    if (!this.ctx || !this.master) return;
    // Volume baixo por padrão: é fundo, não pode tapar a voz
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.5, this.ctx.currentTime, 0.15);
  }

  // Some devagar (sem estalo) e desliga tudo o que ainda soava
  stop() {
    const running = this.running;
    const out = this.out;
    this.running = null;
    this.out = null;
    this.current = 'off';
    if (!running || !out || !this.ctx) return;
    out.gain.cancelScheduledValues(this.ctx.currentTime);
    out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    window.setTimeout(() => {
      running.stop();
      out.disconnect();
    }, 1200);
  }

  close() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }
}
