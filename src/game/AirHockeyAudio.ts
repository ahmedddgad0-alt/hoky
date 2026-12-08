export class AirHockeyAudio {
  private ctx: AudioContext | null = null;
  private soundEnabled = true;
  private musicEnabled = true;
  private sfxVolume = 0.75;
  private musicVolume = 0.35;
  private musicTimer = 0;
  private stepIdx = 0;
  private masterMusicGain: GainNode | null = null;

  public setConfig(
    soundEnabled: boolean,
    musicEnabled: boolean,
    sfxVolume: number,
    musicVolume: number
  ) {
    this.soundEnabled = soundEnabled;
    this.musicEnabled = musicEnabled;
    this.sfxVolume = sfxVolume;
    this.musicVolume = musicVolume;
    if (this.masterMusicGain && this.ctx) {
      const target = musicEnabled ? Math.max(0.0001, musicVolume * 0.14) : 0.0001;
      this.masterMusicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    }
  }

  public unlock() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const gain = this.ctx.createGain();
      gain.gain.value = this.musicEnabled ? this.musicVolume * 0.14 : 0.0001;
      gain.connect(this.ctx.destination);
      this.masterMusicGain = gain;

      this.startAmbientSynthLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private startAmbientSynthLoop() {
    const bassNotes = [65.41, 65.41, 82.41, 73.42, 98.0, 82.41];
    const arpNotes = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterMusicGain || !this.musicEnabled || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this.stepIdx % bassNotes.length;
      this.stepIdx++;

      // Warm electronic sub-pulse
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassNotes[idx], now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterMusicGain);
      osc.start(now);
      osc.stop(now + 0.5);

      // Gentle futuristic synth pluck every other beat
      if (this.stepIdx % 2 === 0) {
        const arp = this.ctx.createOscillator();
        const ag = this.ctx.createGain();
        arp.type = 'triangle';
        arp.frequency.setValueAtTime(arpNotes[(this.stepIdx / 2) % arpNotes.length], now);
        ag.gain.setValueAtTime(0.001, now);
        ag.gain.linearRampToValueAtTime(0.14, now + 0.03);
        ag.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        arp.connect(ag);
        ag.connect(this.masterMusicGain);
        arp.start(now);
        arp.stop(now + 0.45);
      }
    }, 520);
  }

  public playMalletHit(speed: number) {
    if (!this.ctx || !this.soundEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const norm = Math.min(1, Math.max(0.15, speed / 24));
    const vol = norm * this.sfxVolume * 0.28;

    // Punchy acrylic-on-puck thwack
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260 + norm * 220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.075);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    // Bright harmonic click
    const click = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(880 + norm * 420, now);
    click.frequency.exponentialRampToValueAtTime(340, now + 0.035);
    cg.gain.setValueAtTime(vol * 0.55, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    click.connect(cg);
    cg.connect(this.ctx.destination);
    click.start(now);
    click.stop(now + 0.045);
  }

  public playWallHit(speed: number) {
    if (!this.ctx || !this.soundEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const norm = Math.min(1, Math.max(0.12, speed / 22));
    const vol = norm * this.sfxVolume * 0.2;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 + norm * 180, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.055);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playGoal(isPlayerOne: boolean) {
    if (!this.ctx || !this.soundEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = this.sfxVolume * 0.22;
    const chord = isPlayerOne ? [392.0, 493.88, 587.33, 783.99] : [329.63, 415.3, 493.88, 659.25];

    chord.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sawtooth';
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;

      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playMatchStart() {
    if (!this.ctx || !this.soundEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = this.sfxVolume * 0.2;
    [440, 554.37, 659.25].forEach((f, idx) => {
      const t = now + idx * 0.09;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playMatchEnd(won: boolean) {
    if (!this.ctx || !this.soundEnabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = this.sfxVolume * 0.24;
    const seq = won ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13, 261.63];

    seq.forEach((f, idx) => {
      const t = now + idx * 0.12;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = won ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  public dispose() {
    clearInterval(this.musicTimer);
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
