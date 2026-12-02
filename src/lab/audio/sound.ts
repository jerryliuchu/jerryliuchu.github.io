/**
 * Every sound in the lab, synthesized with the Web Audio API: no audio files to download. Browsers only allow audio
 * after a user gesture, so nothing plays until `unlock()` runs from the "Enter the lab" click.
 */
export type SoundName =
  | 'step'
  | 'jump'
  | 'land'
  | 'beep'
  | 'click'
  | 'slide'
  | 'door'
  | 'chime'
  | 'success'
  | 'fail'
  | 'swish'
  | 'rim'
  | 'bounce'
  | 'rep'
  | 'miss'
  | 'print'
  | 'pour'
  | 'tube'
  | 'whoosh'

interface PlayOptions {
  /** Multiplies the sound's own volume. */
  volume?: number
  /** Multiplies its pitch, for variety (footsteps). */
  pitch?: number
}

const MASTER_VOLUME = 0.8

class SoundEngine {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private muted = false

  /** Starts audio; must run inside a user gesture (a click or key press). */
  unlock(): void {
    try {
      if (this.context === null) {
        this.context = new AudioContext()
        this.master = this.context.createGain()
        this.master.gain.value = this.muted ? 0 : MASTER_VOLUME
        this.master.connect(this.context.destination)
        this.noise = this.createNoise(2)
        this.startAmbience()
        console.info('lab.audio.started', { sampleRate: this.context.sampleRate })
      }
      if (this.context.state === 'suspended') {
        void this.context.resume()
      }
    } catch (error) {
      console.warn('lab.audio.unavailable', { error })
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.master !== null && this.context !== null) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.context.currentTime, 0.05)
    }
  }

  /** Pauses all audio while the tab is hidden, to save battery. */
  setPaused(paused: boolean): void {
    if (this.context === null) {
      return
    }
    if (paused && this.context.state === 'running') {
      void this.context.suspend()
    } else if (!paused && this.context.state === 'suspended') {
      void this.context.resume()
    }
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const context = this.context
    if (context === null || this.master === null || this.muted || context.state !== 'running') {
      return
    }
    const volume = options.volume ?? 1
    const pitch = options.pitch ?? 1
    switch (name) {
      case 'step':
        this.noiseBurst({ filter: 'bandpass', frequency: 850 * pitch, q: 1.1, duration: 0.07, gain: 0.11 * volume })
        break
      case 'jump':
        this.tone({ type: 'sine', from: 220 * pitch, to: 430 * pitch, duration: 0.11, gain: 0.06 * volume })
        break
      case 'land':
        this.noiseBurst({ filter: 'lowpass', frequency: 280, q: 0.8, duration: 0.14, gain: 0.3 * volume })
        this.tone({ type: 'sine', from: 95, to: 60, duration: 0.1, gain: 0.18 * volume })
        break
      case 'beep':
        this.tone({ type: 'square', from: 880 * pitch, to: 880 * pitch, duration: 0.06, gain: 0.035 * volume, lowpass: 3200 })
        break
      case 'click':
        this.tone({ type: 'square', from: 2100, to: 1800, duration: 0.02, gain: 0.03 * volume, lowpass: 5000 })
        break
      case 'slide':
        this.noiseBurst({ filter: 'bandpass', frequency: 500, toFrequency: 2600, q: 2, duration: 0.22, gain: 0.09 * volume })
        break
      case 'door':
        this.noiseBurst({ filter: 'highpass', frequency: 1800, q: 0.7, duration: 0.5, gain: 0.05 * volume })
        this.tone({ type: 'sine', from: 140, to: 110, duration: 0.25, gain: 0.05 * volume })
        break
      case 'chime':
        ;[1046.5, 1318.5, 1568, 2093].forEach((frequency, index) =>
          this.tone({ type: 'sine', from: frequency, to: frequency, duration: 0.35, gain: 0.06 * volume, delay: index * 0.08 }),
        )
        break
      case 'success':
        ;[523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) =>
          this.tone({ type: 'triangle', from: frequency, to: frequency, duration: 0.3, gain: 0.07 * volume, delay: index * 0.09 }),
        )
        break
      case 'fail':
        this.tone({ type: 'sawtooth', from: 240, to: 130, duration: 0.32, gain: 0.05 * volume, lowpass: 900 })
        break
      case 'swish':
        this.noiseBurst({ filter: 'bandpass', frequency: 3200, toFrequency: 1800, q: 1.4, duration: 0.25, gain: 0.08 * volume })
        this.tone({ type: 'sine', from: 1318.5, to: 1318.5, duration: 0.25, gain: 0.04 * volume, delay: 0.12 })
        break
      case 'rim':
        this.tone({ type: 'sine', from: 640, to: 600, duration: 0.3, gain: 0.07 * volume })
        this.tone({ type: 'sine', from: 960, to: 900, duration: 0.25, gain: 0.04 * volume })
        break
      case 'bounce':
        this.tone({ type: 'sine', from: 150, to: 85, duration: 0.12, gain: 0.22 * volume })
        this.noiseBurst({ filter: 'lowpass', frequency: 400, q: 0.7, duration: 0.06, gain: 0.08 * volume })
        break
      case 'rep':
        this.tone({ type: 'triangle', from: 660, to: 660, duration: 0.08, gain: 0.06 * volume })
        this.tone({ type: 'triangle', from: 990, to: 990, duration: 0.1, gain: 0.05 * volume, delay: 0.06 })
        break
      case 'miss':
        this.tone({ type: 'square', from: 190, to: 160, duration: 0.1, gain: 0.03 * volume, lowpass: 1200 })
        break
      case 'print':
        for (let pulse = 0; pulse < 6; pulse++) {
          this.tone({ type: 'square', from: 130, to: 120, duration: 0.07, gain: 0.025 * volume, lowpass: 800, delay: pulse * 0.1 })
        }
        break
      case 'pour':
        this.noiseBurst({ filter: 'bandpass', frequency: 1300, q: 3, duration: 1.1, gain: 0.04 * volume })
        break
      case 'tube':
        this.noiseBurst({ filter: 'bandpass', frequency: 250, toFrequency: 1700, q: 1.5, duration: 0.55, gain: 0.1 * volume })
        break
      case 'whoosh':
        this.noiseBurst({ filter: 'lowpass', frequency: 1800, toFrequency: 300, q: 0.9, duration: 0.35, gain: 0.08 * volume })
        break
    }
  }

  private startAmbience(): void {
    const context = this.context
    const master = this.master
    if (context === null || master === null || this.noise === null) {
      return
    }
    // A soft low hum: filtered noise plus two quiet low tones, slowly breathing.
    const hum = context.createBufferSource()
    hum.buffer = this.noise
    hum.loop = true
    const lowpass = context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 220
    const humGain = context.createGain()
    humGain.gain.value = 0.05
    hum.connect(lowpass).connect(humGain).connect(master)
    hum.start()
    const toneGain = context.createGain()
    toneGain.gain.value = 0.012
    toneGain.connect(master)
    const tones = [55, 82.41].map((frequency) => {
      const oscillator = context.createOscillator()
      oscillator.frequency.value = frequency
      oscillator.connect(toneGain)
      oscillator.start()
      return oscillator
    })
    const breath = context.createOscillator()
    breath.frequency.value = 0.08
    const breathDepth = context.createGain()
    breathDepth.gain.value = 0.006
    breath.connect(breathDepth).connect(toneGain.gain)
    breath.start()
    console.info('lab.audio.ambienceStarted', { tones: tones.length })
  }

  private createNoise(seconds: number): AudioBuffer {
    const context = this.context!
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let index = 0; index < data.length; index++) {
      data[index] = Math.random() * 2 - 1
    }
    return buffer
  }

  private tone(spec: {
    type: OscillatorType
    from: number
    to: number
    duration: number
    gain: number
    delay?: number
    lowpass?: number
  }): void {
    const context = this.context!
    const start = context.currentTime + (spec.delay ?? 0)
    const oscillator = context.createOscillator()
    oscillator.type = spec.type
    oscillator.frequency.setValueAtTime(spec.from, start)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, spec.to), start + spec.duration)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(spec.gain, start + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration)
    let node: AudioNode = oscillator
    if (spec.lowpass !== undefined) {
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = spec.lowpass
      node = oscillator.connect(filter)
    }
    node.connect(gain).connect(this.master!)
    oscillator.start(start)
    oscillator.stop(start + spec.duration + 0.05)
  }

  private noiseBurst(spec: {
    filter: BiquadFilterType
    frequency: number
    toFrequency?: number
    q: number
    duration: number
    gain: number
  }): void {
    const context = this.context!
    const start = context.currentTime
    const source = context.createBufferSource()
    source.buffer = this.noise
    const filter = context.createBiquadFilter()
    filter.type = spec.filter
    filter.Q.value = spec.q
    filter.frequency.setValueAtTime(spec.frequency, start)
    if (spec.toFrequency !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(spec.toFrequency, start + spec.duration)
    }
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(spec.gain, start + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration)
    source.connect(filter).connect(gain).connect(this.master!)
    source.start(start, Math.random() * 1.5)
    source.stop(start + spec.duration + 0.05)
  }
}

export const sound = new SoundEngine()
