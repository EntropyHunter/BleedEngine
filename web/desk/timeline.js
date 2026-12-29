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
      this.buffer(what.name).then((buffer) => {
        if (round === this.round) this.start(buffer, what, from + what.delay);
      });
    }
  }

  start(buffer, what, at) {
    const context = this.context;
    const late = Math.max(0, context.currentTime - at);
    if (late >= what.length) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = what.speed;
    source.loop = what.loop;
    if (what.loop) {
      source.loopStart = what.offset;
      source.loopEnd = buffer.duration;
    }
    const gain = context.createGain();
    let started = false;
    for (const [time, level] of what.envelope) {
      if (time < late) continue;
      if (!started) gain.gain.setValueAtTime(level, at + late);
      started = true;
      gain.gain.linearRampToValueAtTime(level, at + time);
    }
    const panner = context.createStereoPanner();
    panner.pan.value = what.side;
    source.connect(gain).connect(panner).connect(context.destination);
    source.start(at + late, what.offset + late * what.speed);
    source.stop(at + what.length);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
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
