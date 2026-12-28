/* Talks to the editor in the engine (engine/exports_editor.blood): requests, the mouse, frames and news. */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class Desk extends EventTarget {
  /** `machine` is a Krew.Machine that has the functions of WebGL. */
  constructor(machine) {
    super();
    this.machine = machine;
    this.wasm = machine.wasm;
    this.editor = this.wasm.krew_editor_new();
  }

  answer(length) {
    const at = this.wasm.krew_editor_answer(this.editor) >>> 0;
    return JSON.parse(decoder.decode(new Uint8Array(this.wasm.memory.buffer).slice(at, at + length)));
  }

  /** Asks the editor to do something, e.g. `ask('put', { file, path, value })`. The answer has `ok`. */
  ask(deed, rest = {}) {
    const request = encoder.encode(JSON.stringify({ do: deed, ...rest }));
    const at = this.wasm.krew_editor_room(this.editor, request.length) >>> 0;
    new Uint8Array(this.wasm.memory.buffer).set(request, at);
    const answer = this.answer(this.wasm.krew_editor_command(this.editor, request.length));
    if (answer.error) this.dispatchEvent(new CustomEvent('wrong', { detail: answer.error }));
    this.hear();
    return answer;
  }

  /** Passes what has changed to whoever listens: events `chosen`, `files`, `light`, `problems`, `pull`. */
  hear() {
    const length = this.wasm.krew_editor_news(this.editor);
    if (!length) return;
    for (const [subject, detail] of Object.entries(this.answer(length))) this.dispatchEvent(new CustomEvent(subject, { detail }));
  }

  frame(seconds) {
    this.wasm.krew_editor_frame(this.editor, seconds);
    this.hear();
  }

  mouse(what, button, x, y, keys) {
    this.wasm.krew_editor_mouse(this.editor, what, button, x, y, keys);
    this.hear();
  }

  wheel(steps) {
    this.wasm.krew_editor_wheel(this.editor, steps);
  }

  fly(right, up, ahead) {
    this.wasm.krew_editor_fly(this.editor, right, up, ahead);
  }

  on(subject, work) {
    this.addEventListener(subject, (event) => work(event.detail));
  }
}
