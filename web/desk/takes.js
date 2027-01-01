/*
 * The page's part of the recordings of lines (desk/takes_state.blood): the files of the packs, the microphone, files
 * from the computer and how long and how loud a recording is. Which file is what, and what becomes of a recording that
 * gives way to another, is decided in Blood; this file only does what it is told, and never over an existing file.
 */

const FOLDERS = ['sounds/voices/', 'sounds/takes/'];
const SOUND = /\.(mp3|ogg|wav)$/i;
/** Columns of the small picture of a recording. */
const PEAKS = 48;
/** How loud a voice is when there is nothing to compare with: the root of the mean square of its loud parts. */
const USUAL_LOUDNESS = 0.1;

/** Loudness of every 10 ms. */
function loudness(samples, rate) {
  const step = Math.max(1, Math.round(rate / 100));
  const out = [];
  for (let from = 0; from < samples.length; from += step) {
    const to = Math.min(samples.length, from + step);
    let sum = 0;
    for (let i = from; i < to; i++) sum += samples[i] * samples[i];
    out.push(Math.sqrt(sum / (to - from)));
  }
  return { parts: out, step };
}

/** Where the voice is, and how loud it is there; nothing when the recording is silent. */
export function voiceIn(samples, rate) {
  const { parts, step } = loudness(samples, rate);
  const most = parts.reduce((a, b) => Math.max(a, b), 0);
  if (most < 0.003) return null;
  const floor = Math.max(0.003, most * 0.05);
  const loud = parts.map((value, i) => [value, i]).filter(([value]) => value > floor);
  const mean = Math.sqrt(loud.reduce((sum, [value]) => sum + value * value, 0) / loud.length);
  return { from: loud[0][1] * step, to: Math.min(samples.length, (loud.at(-1)[1] + 1) * step), loudness: mean };
}

/** A recording ready to keep: the silence at both ends cut short, as loud as the others, no clipping. */
export function finishVoice(samples, rate, target = USUAL_LOUDNESS) {
  const voice = voiceIn(samples, rate);
  if (!voice) return null;
  // A little is left around the words, so that no soft first or last sound is lost.
  const from = Math.max(0, voice.from - Math.round(rate * 0.12));
  const to = Math.min(samples.length, voice.to + Math.round(rate * 0.25));
  const out = samples.slice(from, to);
  const peak = out.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const gain = Math.min(target / voice.loudness, 0.95 / peak);
  const fade = Math.min(Math.round(rate * 0.008), out.length >> 1);
  for (let i = 0; i < out.length; i++) {
    const edge = Math.min(i, out.length - 1 - i);
    out[i] *= gain * Math.min(1, edge / fade);
  }
  return out;
}

async function samplesOf(bytes) {
  const decoded = await new OfflineAudioContext(1, 1, SoundEdits.RATE).decodeAudioData(bytes);
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const channel = decoded.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels;
  }
  return mono;
}

function peaksOf(samples) {
  const out = [];
  for (let c = 0; c < PEAKS; c++) {
    let most = 0;
    for (let i = Math.floor((c * samples.length) / PEAKS); i < Math.floor(((c + 1) * samples.length) / PEAKS); i++) {
      most = Math.max(most, Math.abs(samples[i]));
    }
    out.push(most);
  }
  const top = Math.max(0.001, ...out);
  return out.map((value) => Math.round((value / top) * 100) / 100);
}

/** Why the browser gave no microphone, in plain words. */
function troubleOf(error) {
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return 'The browser did not let the editor use the microphone. Allow it in the address bar and try again.';
  }
  if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return 'No microphone was found.';
  if (error.name === 'NotReadableError') return 'Another program holds the microphone.';
  return `The microphone cannot be used: ${error.message}`;
}

export class Takes {
  constructor(files, importer, hear) {
    Object.assign(this, { files, importer, hear });
    /** Files of the computer that wait for a line, and the recording just made. */
    this.chosen = [];
    this.made = null;
    this.mic = null;
  }

  /** Tells the window all recordings of lines; `changed` are names that hold other bytes than before. */
  tell(changed = []) {
    const list = FOLDERS.flatMap((folder) => Packs.list(folder)).map((name) => Packs.info(name));
    this.hear({ do: 'recordings', list, changed });
  }

  // ---- files ----

  async source(step) {
    if (step.how !== 'put') return Packs.bytes(step.from);
    const bytes = step.source === 'mic' ? this.made.slice(0) : await this.chosen[Number(step.source)].arrayBuffer();
    // A file that no player can read is refused before anything is moved.
    await samplesOf(bytes.slice(0)).catch(() => {
      throw new Error('This file cannot be read as a sound.');
    });
    return bytes;
  }

  /** Does the moves, copies and new files of one change, all of them or none. */
  async apply({ steps }) {
    const gone = new Set();
    const taken = new Set();
    const writes = [];
    for (const step of steps) {
      const there = (Packs.info(step.to) && !gone.has(step.to)) || taken.has(step.to);
      if (there) throw new Error(`There is a recording “${step.to}” already; nothing was changed.`);
      writes.push({ ...step, bytes: await this.source(step) });
      taken.add(step.to);
      if (step.how === 'move') gone.add(step.from);
    }
    for (const { how, from, to, info, bytes } of writes) {
      if (how === 'move') Packs.remove(from);
      Packs.put(to, bytes, info);
    }
    await Packs.save();
    // A copied file is as it was: only names that hold other bytes than before are said to have changed.
    this.tell(writes.flatMap((write) => [write.how === 'move' ? write.from : '', write.to]).filter(Boolean));
  }

  async measure({ names }) {
    const list = [];
    for (const name of names) {
      try {
        const samples = await samplesOf(await Packs.bytes(name));
        list.push({ name, seconds: samples.length / SoundEdits.RATE, peaks: peaksOf(samples) });
      } catch (error) {
        console.warn(name, error);
      }
    }
    this.hear({ do: 'measured', list });
  }

  async pick() {
    const file = await this.files.pick('audio/*,.mp3,.ogg,.wav');
    if (!file) return;
    this.chosen = [file];
    this.hear({ do: 'picked', name: file.name });
  }

  list({ name, text }) {
    // The mark at the start makes spreadsheet programs read the letters rightly.
    this.files.offer(name, new Blob([`\ufeff${text}`], { type: 'text/csv' }));
  }

  // ---- dropping ----

  /** Sound files dragged over the window are offered to the line under the pointer; other files are imported. */
  listen(target) {
    const carriesFiles = (event) => event.dataTransfer?.types.includes('Files');
    let at = '';
    target.addEventListener('dragover', (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      const here = `${event.clientX},${event.clientY}`;
      if (here !== at) this.hear({ do: 'dragOver', x: event.clientX, y: event.clientY });
      at = here;
    });
    target.addEventListener('dragleave', (event) => !event.relatedTarget && this.hear({ do: 'dragEnd' }));
    target.addEventListener('drop', (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      this.dropped([...event.dataTransfer.files], event.clientX, event.clientY);
    });
  }

  dropped(files, x, y) {
    if (!files.length || !files.every((file) => SOUND.test(file.name))) {
      this.hear({ do: 'dragEnd' });
      this.importer.run(files);
      return;
    }
    this.chosen = files;
    this.hear({ do: 'soundsDropped', x, y, names: files.map((file) => file.name) });
  }

  /** Nobody wants them as recordings of lines: they are ordinary sounds. */
  importDropped() {
    this.importer.run(this.chosen);
    this.chosen = [];
  }

  forget() {
    this.chosen = [];
  }

  // ---- the microphone ----

  async start() {
    const mic = (this.mic = { stopped: false, pieces: [] });
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('this browser cannot record here.');
      mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, autoGainControl: false, echoCancellation: false } });
      if (this.mic !== mic || mic.stopped) return this.release(mic);
      mic.recorder = new MediaRecorder(mic.stream);
      mic.recorder.ondataavailable = (event) => mic.pieces.push(event.data);
      mic.recorder.start();
      this.meter(mic);
    } catch (error) {
      this.release(mic);
      if (this.mic === mic) this.mic = null;
      this.hear({ do: 'recorded', ok: false, error: troubleOf(error) });
    }
  }

  /** Tells the window the running time and the level. */
  meter(mic) {
    mic.context = new AudioContext();
    const analyser = mic.context.createAnalyser();
    mic.context.createMediaStreamSource(mic.stream).connect(analyser);
    const heard = new Float32Array(analyser.fftSize);
    const since = performance.now();
    mic.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(heard);
      const level = heard.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
      this.hear({ do: 'recording', seconds: (performance.now() - since) / 1000, level });
    }, 100);
  }

  /** Lets the microphone go. */
  release(mic) {
    clearInterval(mic.timer);
    mic.context?.close();
    mic.stream?.getTracks().forEach((track) => track.stop());
  }

  async stop({ keep, like }) {
    const mic = this.mic;
    if (!mic) return;
    this.mic = null;
    mic.stopped = true;
    if (mic.recorder) {
      const ended = new Promise((done) => (mic.recorder.onstop = done));
      mic.recorder.stop();
      await ended;
    }
    this.release(mic);
    if (!keep || !mic.recorder) return this.hear({ do: 'recorded', ok: false });
    try {
      const samples = await samplesOf(await new Blob(mic.pieces).arrayBuffer());
      const voice = finishVoice(samples, SoundEdits.RATE, await this.loudnessOf(like));
      if (!voice) return this.hear({ do: 'recorded', ok: false, error: 'Nothing was heard. Check the microphone and try again.' });
      this.made = waveFile([shortsOf(voice)], SoundEdits.RATE);
      this.hear({ do: 'recorded', ok: true });
    } catch (error) {
      this.hear({ do: 'recorded', ok: false, error: `The recording cannot be read: ${error.message}` });
    }
  }

  /** How loud the speaker's recordings are. */
  async loudnessOf(names) {
    const found = [];
    for (const name of names) {
      const voice = await Packs.bytes(name).then(samplesOf).then((samples) => voiceIn(samples, SoundEdits.RATE)).catch(() => null);
      if (voice) found.push(voice.loudness);
    }
    return found.length ? found.reduce((a, b) => a + b) / found.length : USUAL_LOUDNESS;
  }

  /** The orders of the window that are about recordings; false for any other. */
  obey(order, tell) {
    const work = {
      takesApply: () => this.apply(order),
      takesMeasure: () => this.measure(order),
      takesPick: () => this.pick(),
      offerList: () => this.list(order),
      dropImport: () => this.importDropped(),
      dropForget: () => this.forget(),
      micStart: () => this.start(),
      micStop: () => this.stop(order),
    }[order.do];
    if (!work) return false;
    const done = Promise.resolve(work()).catch((error) => tell(error.message, true));
    // Changes of the packs go one after another; a file dialog or a permission may wait for long.
    return order.do === 'takesApply' ? done : true;
  }
}
