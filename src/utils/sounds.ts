// Synthesized Game-Show Sound Engine using Web Audio API (100% offline, zero external files)

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('jogo_familia_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(value: boolean) {
    this.muted = value;
    try {
      localStorage.setItem('jogo_familia_muted', value ? '1' : '0');
    } catch {
      // ignore
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.2,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, volume = 0.12, delay = 0, filterFreq = 1200) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const sampleRate = ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration + 0.02);
  }

  // Clue reveal (step 1, 2, 3 - pitch rises for drama!)
  clueReveal(clueIndex: number) {
    const base = clueIndex === 1 ? 392 : clueIndex === 2 ? 440 : 493.88; // G4, A4, B4
    this.playTone(base * 0.75, 0.12, 'triangle', 0.18, 0);
    this.playTone(base, 0.18, 'triangle', 0.22, 0.09);
    this.playTone(base * 1.5, 0.35, 'sine', 0.18, 0.18);
  }

  // Round intro whoosh + chime
  nextRound() {
    this.playTone(261.63, 0.12, 'triangle', 0.16, 0);
    this.playTone(329.63, 0.12, 'triangle', 0.18, 0.08);
    this.playTone(392.0, 0.12, 'triangle', 0.2, 0.16);
    this.playTone(523.25, 0.32, 'sine', 0.22, 0.24);
  }

  // Answer reveal / correct fanfare (Silvio Santos / game show vibe!)
  correct() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, i === 3 ? 0.55 : 0.15, 'triangle', 0.24, i * 0.09);
      this.playTone(n * 0.5, i === 3 ? 0.55 : 0.15, 'sine', 0.12, i * 0.09);
    });
  }

  // Score point ding
  points() {
    this.playTone(659.25, 0.1, 'sine', 0.2, 0);
    this.playTone(987.77, 0.28, 'sine', 0.22, 0.08);
  }

  // Playful wrong / pass buzzer
  buzzer() {
    this.playTone(170, 0.35, 'sawtooth', 0.14, 0, 125);
    this.playTone(155, 0.35, 'square', 0.08, 0.04, 115);
  }

  // Wooden gavel knock for Tribunal da Família!
  gavel() {
    // Double knock
    [0, 0.22].forEach((offset) => {
      this.playTone(190, 0.09, 'triangle', 0.32, offset, 70);
      this.playNoise(0.07, 0.25, offset, 850);
    });
    // Dramatic court chord
    this.playTone(293.66, 0.45, 'triangle', 0.15, 0.44);
    this.playTone(349.23, 0.45, 'triangle', 0.15, 0.44);
    this.playTone(440.0, 0.5, 'sine', 0.16, 0.44);
  }

  // Suspense drumroll right before Tribunal reveal
  drumroll() {
    for (let i = 0; i < 12; i++) {
      this.playNoise(0.06, 0.08 + i * 0.012, i * 0.075, 500 + i * 80);
    }
  }

  // Big winner fanfare + sparkle
  winner() {
    const fanfare = [
      { f: 523.25, d: 0.14, t: 0 },
      { f: 523.25, d: 0.14, t: 0.14 },
      { f: 523.25, d: 0.14, t: 0.28 },
      { f: 659.25, d: 0.26, t: 0.42 },
      { f: 587.33, d: 0.16, t: 0.68 },
      { f: 659.25, d: 0.16, t: 0.84 },
      { f: 783.99, d: 0.7, t: 1.0 },
    ];
    for (const n of fanfare) {
      this.playTone(n.f, n.d, 'triangle', 0.24, n.t);
      this.playTone(n.f * 0.5, n.d, 'sine', 0.12, n.t);
    }
    // Simulated applause shimmer
    this.playNoise(0.9, 0.09, 1.0, 2200);
  }

  // Friendly pop when someone joins the room
  playerJoin() {
    this.playTone(440, 0.09, 'sine', 0.16, 0, 620);
    this.playTone(660, 0.16, 'sine', 0.16, 0.07);
  }

  // Soft tick when a vote arrives
  voteTick() {
    this.playTone(740, 0.07, 'sine', 0.12, 0, 880);
  }

  // Subtle button click
  click() {
    this.playTone(520, 0.05, 'sine', 0.09, 0, 420);
  }
}

export const sound = new SoundEngine();
