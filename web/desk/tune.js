/*
 * The page's part of the sound editor (desk/sound_*.blood): reading a recording, asking the engine for the changed
 * samples, listening, and files of the person. The samples are those of web/sounds.js, so what is heard here is what
 * the game plays.
 */

export class Tuner {
  constructor(files, editor, hear, step) {
    this.files = files;
    this.editor = editor;
    this.hear = hear;
    this.step = step;
    this.context = null;
    /** The samples of the recording and of its last result, one Int16Array a channel. */
    this.source = null;
    this.before = null;
    this.after = null;
    this.wanted = null;
    this.working = null;
    this.playing = null;
  }

  /** The name of the recording of a file name, of a variant or of the title of a sound. */
  find(name) {
    if (Packs.info(name) || SoundEdits.record(name)) return name;
    for (const [variant, record] of SoundEdits.records()) if (record.title === name) return variant;
    return SoundEdits.list('sounds/').find((file) => SoundEdits.info(file)?.sound === name);
  }

  async open(wanted) {
    this.stop();
    this.before = this.after = null;
    const name = this.find(wanted);
    try {
      if (!name) throw new Error(`there is no recording “${wanted}”`);
      this.source = SoundEdits.record(name)?.source ?? name;
      this.before = await SoundEdits.original(this.source);
      this.hear({ do: 'tuneOpened', file: name, frames: this.before[0].length });
    } catch (error) {
      console.warn(error);
      this.hear({ do: 'tuneOpened', file: wanted, frames: 0 });
    }
  }

  /** The samples of the original, for the picture of its wave. */
  sendBefore() {
    if (!this.before) return;
    this.give(`tune:before:${this.source}`, this.before[0]);
  }

  give(name, samples) {
    this.editor.file(name, new Uint8Array(samples.buffer, samples.byteOffset, samples.length * 2));
    this.step();
  }

  /** Computes the result; while one is being computed, only the latest wish waits. */
  render(order) {
    this.wanted = order;
    this.working ??= this.work().finally(() => (this.working = null));
  }

  async work() {
    while (this.wanted && this.before) {
      const { steps, number, file } = this.wanted;
      this.wanted = null;
      const done = await SoundEdits.render(steps, this.before);
      if (file !== this.source) continue;
      this.after = done.channels;
      this.give(`tune:after:${number}:${Math.round(done.peak * 1000)}:${file}`, done.channels[0]);
      // Changes are heard at once.
      if (this.playing && !this.playing.original && !this.wanted) await this.play(this.playing.order, this.position());
    }
  }

  buffer(channels) {
    const buffer = this.context.createBuffer(channels.length, Math.max(1, channels[0].length), SoundEdits.RATE);
    channels.forEach((channel, c) => {
      const out = buffer.getChannelData(c);
      for (let i = 0; i < channel.length; i++) out[i] = channel[i] / 32768;
    });
    return buffer;
  }

  /** Plays the original or the result from `order.from` to `order.to` seconds, or round and round. */
  async play(order, at = null) {
    this.context ??= new AudioContext();
    await this.context.resume();
    const asked = (this.asked = (this.asked ?? 0) + 1);
    if (!order.original) await this.working?.catch(() => {});
    const channels = order.original ? this.before : (this.after ?? this.before);
    if (asked !== this.asked || !channels) return;
    this.silence();
    const source = this.context.createBufferSource();
    source.buffer = this.buffer(channels);
    const length = source.buffer.duration;
    const from = Math.min(order.from, length);
    const to = Math.min(order.to, length);
    let start = at !== null && at >= from && at < to ? at : from;
    source.connect(this.context.destination);
    if (order.loop) {
      source.loop = true;
      source.loopStart = from;
      source.loopEnd = to;
      source.start(0, start);
    } else source.start(0, start, Math.max(0, to - start));
    const playing = { source, order, original: order.original, from, to, start, since: this.context.currentTime };
    this.playing = playing;
    playing.timer = setInterval(() => this.hear({ do: 'tuneAt', at: this.position() }), 60);
    source.onended = () => {
      if (this.playing !== playing) return;
      this.silence();
      this.hear({ do: 'tuneStopped' });
    };
  }

  position() {
    const { from, to, start, since, order } = this.playing;
    const at = start + this.context.currentTime - since;
    if (!order.loop) return Math.min(at, to);
    return at < to ? at : from + ((at - to) % Math.max(0.001, to - from));
  }

  silence() {
    const playing = this.playing;
    if (!playing) return;
    this.playing = null;
    clearInterval(playing.timer);
    playing.source.stop();
  }

  stop() {
    this.asked = (this.asked ?? 0) + 1;
    this.silence();
  }

  close() {
    this.stop();
    this.wanted = null;
    this.before = this.after = null;
  }

  /** The changed sound as a WAV file for the person. */
  async export(order) {
    const source = order.file;
    const done = await SoundEdits.render(order.steps, await SoundEdits.original(source));
    this.files.offer(`${order.name.replaceAll('/', '_')}.wav`, new Blob([waveFile(done.channels, SoundEdits.RATE)], { type: 'audio/wav' }));
  }

  /** A sound file of the person becomes a recording of the game, mono like the rest. */
  async import() {
    const file = await this.files.pick('audio/*,.mp3,.ogg,.wav');
    if (!file) return;
    const added = await addRecording(file);
    await Packs.save();
    this.hear({ do: 'tuneImported', file: added.name, size: added.size });
  }
}

/**
 * Puts a sound file into the packs as a recording of the game, mono like the rest; the caller saves them. A file that
 * was imported before under this name is replaced; another sound of this name is left alone. `File › Import…`,
 * "Add basics…" and "Load your own file…" all come here.
 */
export async function addRecording(file) {
  const decoder = new OfflineAudioContext(1, 1, SoundEdits.RATE);
  const decoded = await decoder.decodeAudioData(await file.arrayBuffer()).catch(() => null);
  if (!decoded) throw new Error('Cannot read this sound file.');
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
  }
  const plain = file.name.replace(/\.[^.]*$/, '').toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const base = plain.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'recording';
  const own = (title) => `sounds/effects/own/${title}.wav`;
  const replaced = Boolean(Packs.info(own(base)));
  let title = base;
  if (!replaced) {
    const taken = new Set(SoundEdits.list('sounds/').map((name) => SoundEdits.info(name)?.sound));
    for (let n = 2; taken.has(title) || Packs.info(own(title)); n++) title = `${base}_${n}`;
  }
  // One silent sample that the game skips, so that it does not trim the start (see sounds.js).
  const bytes = new Uint8Array(waveFile([shortsOf(mono)], SoundEdits.RATE, 1));
  Packs.put(own(title), bytes, { sound: title, variant: 0, samples: mono.length, skip: 1, gain: 1 });
  return { name: own(title), size: bytes.length, title, replaced };
}
