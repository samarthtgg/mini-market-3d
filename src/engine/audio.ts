/**
 * Web Audio mixer with music and SFX buses. Browsers only allow audio after a user gesture, so
 * call `unlock()` from the first click/key press (the title screen does this).
 *
 * On phones the context can stay suspended for a moment after the tap. The music waits for the
 * running state, fades in slowly and passes through a compressor and filters so it never pops,
 * crackles or buzzes through a phone speaker.
 */
export type Sfx = 'pickup' | 'barcode' | 'checkout' | 'cash' | 'jump' | 'land' | 'hurt' | 'ui' | 'win' | 'lose' | 'dash'

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private musicTimer = 0
  private musicOn = false
  private buffers = new Map<string, AudioBuffer>()

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.85
    this.music = this.ctx.createGain()
    this.music.gain.value = 0.16
    this.sfx = this.ctx.createGain()
    this.sfx.gain.value = 0.55
    const highpass = this.ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 85
    const lowpass = this.ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 4200
    const compressor = this.ctx.createDynamicsCompressor()
    compressor.threshold.value = -20
    compressor.knee.value = 18
    compressor.ratio.value = 5
    compressor.attack.value = 0.008
    compressor.release.value = 0.25
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.master.connect(highpass)
    highpass.connect(lowpass)
    lowpass.connect(compressor)
    compressor.connect(this.ctx.destination)
  }

  unlock(): void {
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined)
  }

  /** Volumes in 0..1. */
  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
    this.music.gain.setTargetAtTime(muted ? 0 : clamp01(music) * 0.34, t, 0.08)
    this.sfx.gain.setTargetAtTime(muted ? 0 : clamp01(sfx) * 0.7, t, 0.05)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.linearRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }
    switch (name) {
      case 'pickup': tone(880, 1320, 0.12, 'triangle', 0.35); tone(1320, 1760, 0.16, 'sine', 0.25, 0.06); break
      case 'barcode': tone(1480, 1480, 0.055, 'square', 0.2); tone(1960, 1960, 0.04, 'square', 0.14, 0.065); break
      case 'checkout': tone(520, 700, 0.12, 'sine', 0.18); tone(700, 980, 0.16, 'triangle', 0.18, 0.1); break
      case 'cash': tone(210, 240, 0.1, 'triangle', 0.2); tone(330, 420, 0.16, 'triangle', 0.16, 0.08); break
      case 'jump': tone(300, 620, 0.14, 'square', 0.12); break
      case 'land': tone(160, 70, 0.1, 'sine', 0.25); break
      case 'hurt': tone(220, 90, 0.28, 'sawtooth', 0.22); break
      case 'ui': tone(660, 700, 0.06, 'triangle', 0.18); break
      case 'dash': tone(500, 180, 0.18, 'sawtooth', 0.1); break
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.3, 'triangle', 0.25, i * 0.11)); break
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.38, 'sine', 0.25, i * 0.16)); break
    }
  }

  /** Generative ambient pad: slow chord changes on a pentatonic set, scheduled ahead of time. */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 261.6, 329.6]]
    let bar = 0
    const schedule = () => {
      if (!this.musicOn) return
      // On mobile the context can stay suspended for a moment after the tap. Wait for it to run
      // before scheduling any note so the first chord does not burst out all at once.
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => undefined)
        this.musicTimer = window.setTimeout(schedule, 120)
        return
      }
      const t = this.ctx.currentTime + 0.25
      const chord = chords[bar % chords.length]
      for (const f of chord) {
        for (const detune of [-5, 5]) {
          const o = this.ctx.createOscillator()
          const g = this.ctx.createGain()
          o.type = 'sine'
          o.frequency.value = f / 2
          o.detune.value = detune
          g.gain.setValueAtTime(0.0001, t)
          g.gain.linearRampToValueAtTime(0.045, t + 1.8)
          g.gain.linearRampToValueAtTime(0.0001, t + 5.2)
          o.connect(g).connect(this.music)
          o.start(t)
          o.stop(t + 5.4)
        }
      }
      bar += 1
      this.musicTimer = window.setTimeout(schedule, 5000)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
