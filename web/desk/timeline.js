/* What the timeline of the editor needs from the browser: sounds laid on the audio clock, and decoded samples. */

export class TimelineAudio {
  constructor(files) {
    this.files = files;
    this.context = null;
    /** Decoded recordings by name (promises). */
    this.buffers = new Map();
    this.sources = new Set();
  }

  buffer(name) {
    this.context ??= new AudioContext();
    let coming = this.buffers.get(name);
    if (!coming) {
      coming = SoundEdits.sound(name, this.context);
      this.buffers.set(name, coming);
    }
    return coming;
  }

  /** Plays each sound `delay` seconds from now, with its volume line. */
  async mix(sounds) {
    this.context ??= new AudioContext();
    await this.context.resume();
    const from = this.context.currentTime;
    const round = this.round;
    for (const what of sounds) {
      if (what.wave) {
        this.start(null, what, from + what.delay);
        continue;
      }
      this.buffer(what.name).then((buffer) => {
        if (round === this.round) this.start(buffer, what, from + what.delay);
      });
    }
  }

  start(buffer, what, at) {
    const context = this.context;
    const late = Math.max(0, context.currentTime - at);
    if (late >= what.length) return;
    if (what.decay) return this.struck(what, at + late);
    // A recording, or a wave of the given frequency; the speed goes with either.
    const source = what.wave ? context.createOscillator() : context.createBufferSource();
    let rate;
    let pace;
    if (what.wave) {
      source.type = what.wave;
      rate = source.frequency;
      pace = what.frequency * what.speed;
    } else {
      source.buffer = buffer;
      source.loop = what.loop;
      if (what.loop) {
        source.loopStart = what.offset;
        source.loopEnd = buffer.duration;
      }
      rate = source.playbackRate;
      pace = what.speed;
    }
    rate.value = pace;
    this.line(rate, what.speeds, at, late, pace);
    let out = source;
    if (what.lowpass) {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      this.line(filter.frequency, what.lowpass, at, late, 1);
      out = source.connect(filter);
    }
    const gain = context.createGain();
    this.line(gain.gain, what.envelope, at, late, 1);
    const panner = context.createStereoPanner();
    panner.pan.value = what.side;
    out.connect(gain).connect(panner).connect(context.destination);
    source.start(at + late, what.wave ? undefined : what.offset + late * what.speed);
    source.stop(at + what.length);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
  }

  /** A struck sound: a short straight rise and an exponential fall; a wave, or white noise through a filter. */
  struck(what, at) {
    const context = this.context;
    const long = what.length;
    const noise = what.wave === 'noise';
    const source = noise ? context.createBufferSource() : context.createOscillator();
    let filter = null;
    if (noise) {
      this.white ??= context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
      const samples = this.white.getChannelData(0);
      if (!samples[1]) for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      source.buffer = this.white;
      filter = context.createBiquadFilter();
      filter.type = what.filter || 'bandpass';
      filter.Q.value = what.q;
    } else source.type = what.wave;
    const frequency = noise ? filter.frequency : source.frequency;
    frequency.setValueAtTime(what.frequency * what.speed, at);
    if (what.to) frequency.exponentialRampToValueAtTime(what.to * what.speed, at + long);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(what.volume, at + (what.fadeIn || (noise ? Math.min(0.012, long * 0.2) : 0.006)));
    gain.gain.exponentialRampToValueAtTime(0.0005, at + long);
    const panner = context.createStereoPanner();
    panner.pan.value = what.side;
    if (filter) source.connect(filter).connect(gain);
    else source.connect(gain);
    gain.connect(panner).connect(context.destination);
    if (noise) source.start(at, Math.random() * 2, long + 0.05);
    else source.start(at);
    source.stop(at + long + 0.05);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
  }

  /** Leads a value along points [seconds, value] counted from `at`; those before `late` are over. */
  line(param, points, at, late, factor) {
    let started = false;
    for (const [time, value] of points ?? []) {
      if (time < late) continue;
      if (!started) param.setValueAtTime(value * factor, at + late);
      started = true;
      param.linearRampToValueAtTime(value * factor, at + time);
    }
  }

  /** Stops everything, also what is still being decoded. */
  hush() {
    this.round = (this.round ?? 0) + 1;
    for (const source of this.sources) source.stop();
    this.sources.clear();
  }

  /** The first channel of a recording as 16 bit samples, with its rate. */
  async samples(name) {
    const buffer = await this.buffer(name);
    const data = buffer.getChannelData(0);
    const out = new Int16Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(data[i] * 32768)));
    return { rate: buffer.sampleRate, bytes: new Uint8Array(out.buffer) };
  }
}
