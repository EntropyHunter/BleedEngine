/* Files of the game: all of them lie in the packs; here they are opened, changed, saved and taken out. */

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const isJson = (name) => name.endsWith('.json');

export class Project extends EventTarget {
  constructor(desk) {
    super();
    this.desk = desk;
    /** Files changed since the last save; scripts with their texts, JSON files live in the engine. */
    this.scripts = new Map();
    this.changed = new Set();
    /** Everything saved here since the project was opened: these files can be taken out. */
    this.saved = new Set();
    desk.on('files', (files) => {
      for (const [name, state] of Object.entries(files)) this.mark(name, state.changed);
    });
  }

  mark(name, changed) {
    if (changed) this.changed.add(name);
    else this.changed.delete(name);
    this.dispatchEvent(new Event('change'));
  }

  names(folder) {
    const known = Packs.list(folder);
    const fresh = [...this.changed].filter((name) => name.startsWith(folder) && !known.includes(name));
    return [...known, ...fresh].sort((a, b) => a.localeCompare(b, 'pl'));
  }

  async read(name) {
    return decoder.decode(await Packs.bytes(name));
  }

  /** Opens a JSON file in the engine, once. */
  async openData(name) {
    if (this.desk.ask('files').files.some((f) => f.file === name)) return true;
    return this.desk.ask('open', { file: name, text: await this.read(name) }).ok;
  }

  async script(name) {
    return this.scripts.get(name) ?? this.read(name);
  }

  changeScript(name, text) {
    this.scripts.set(name, text);
    this.mark(name, true);
  }

  /** Puts every change into the packs; they stay on this computer. Returns how many files were changed. */
  async save() {
    const names = [...this.changed];
    for (const name of names) {
      const text = isJson(name) ? this.desk.ask('text', { file: name }).text : this.scripts.get(name);
      Packs.put(name, encoder.encode(text), Packs.info(name));
      this.saved.add(name);
    }
    if (names.length) await Packs.save();
    for (const name of names) {
      if (isJson(name)) this.desk.ask('saved', { file: name });
      this.mark(name, false);
    }
    return names.length;
  }

  /** Writes the saved files into a folder on the disk that the person points at. */
  async writeToFolder() {
    const root = await window.showDirectoryPicker({ mode: 'readwrite' });
    for (const name of this.saved) {
      const steps = name.split('/');
      const file = steps.pop();
      let folder = root;
      for (const step of steps) folder = await folder.getDirectoryHandle(step, { create: true });
      const out = await (await folder.getFileHandle(file, { create: true })).createWritable();
      await out.write(await Packs.bytes(name));
      await out.close();
    }
    return this.saved.size;
  }

  /** Gives the containers that hold changed files, and the new list of containers, to be put on a server. */
  async downloadPacks() {
    const files = new Set([...this.saved].map((name) => Packs.fileOf(name)));
    for (const file of files) download(file, await Packs.blob(file));
    download('packs.json', new Blob([JSON.stringify(Packs.manifest)]));
    return files.size;
  }

  async downloadFile(name) {
    download(name.split('/').pop(), new Blob([await Packs.bytes(name)]));
  }
}

function download(name, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
