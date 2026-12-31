/* Mouse, wheel and keys of the page, given to the window as events of `ui`. */
import { EV } from '../ui/abi.js';

const KEY_UP = 18;
/** Keys that are not letters, in the codes of the window. */
const KEYS = {
  Tab: 9, Enter: 13, Escape: 27, Backspace: 127, ' ': 32, ArrowUp: 63232, ArrowDown: 63233, ArrowLeft: 63234,
  ArrowRight: 63235, F1: 63236, F2: 63237, F3: 63238, F5: 63240, F9: 63244, F10: 63245, Insert: 63271, Delete: 63272, Home: 63273, End: 63275,
  PageUp: 63276, PageDown: 63277,
};
/** Buttons of the browser (left, middle, right) as the window counts them. */
const BUTTONS = [0, 2, 1];

const held = (e) => (e.ctrlKey || e.metaKey ? 1 : 0) | (e.shiftKey ? 2 : 0) | (e.altKey ? 4 : 0);
const isInput = (node) => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;

/** The number pad is told apart from the digits above the letters: its own codes, for moving the view. */
const PAD = { Numpad0: 0xe000, Numpad1: 0xe001, Numpad3: 0xe003, Numpad5: 0xe005, Numpad7: 0xe007, NumpadDecimal: 0xe00a };

function keyCode(e) {
  if (e.code in PAD) return PAD[e.code];
  if (e.key in KEYS) return KEYS[e.key];
  // By the place of the key, so that shortcuts work with any layout of letters.
  if (/^Key[A-Z]$/.test(e.code) && (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key.codePointAt(0) > 127)) {
    return e.code.codePointAt(3) + 32;
  }
  if (e.key.length !== 1) return 0;
  return e.ctrlKey || e.metaKey ? e.key.toLowerCase().codePointAt(0) : e.key.codePointAt(0);
}

// ---- typing into the text look of a script (desk/text_keys.blood) ----

/** The window knows keys only as shortcuts, so while a text has them they reach it as messages with their letters. */
let typing = false;
let pause = 0;
/** Keys with names, taken also alone; with Ctrl or Cmd only the second list, so that the browser keeps the rest. */
const PLAIN = ['Enter', 'Tab', 'Backspace', 'Delete', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'];
const COMMANDS = ['a', 'c', 'x', 'z', 'y', 'f', ' ', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];

export function setTyping(on) {
  typing = on;
}

/** True when the key was for the text. */
function typed(e, say) {
  const letter = [...e.key].length === 1;
  // AltGr writes letters such as „ą”; on Windows it comes as Ctrl with Alt.
  const command = (e.ctrlKey || e.metaKey) && !e.altKey;
  let key = e.key;
  // The paste itself comes with its own event, which carries what is in the clipboard.
  if (command && e.code === 'KeyV') return true;
  if (command) {
    // By the place of the key, so that shortcuts work with any layout of letters.
    if (/^Key[A-Z]$/.test(e.code)) key = e.shiftKey ? e.code[3] : e.code[3].toLowerCase();
    if (!COMMANDS.includes(key === 'Z' ? 'z' : key)) return false;
  } else if (!letter && !PLAIN.includes(key)) return false;
  e.preventDefault();
  e.stopPropagation();
  say({ do: 'typed', key, ctrl: command, shift: e.shiftKey, alt: e.altKey });
  // What was typed goes into the script once the hands rest.
  clearTimeout(pause);
  pause = setTimeout(() => say({ do: 'typingPause' }), 500);
  return true;
}

/** `send(kind, mods, a, b)` passes an event on, `say(message)` a message. */
export function listen(surface, send, say) {
  addEventListener('paste', (e) => {
    if (!typing || isInput(e.target)) return;
    e.preventDefault();
    say({ do: 'pasted', text: e.clipboardData.getData('text/plain') });
  });
  const point = (e) => [Math.round(e.clientX * 16), Math.round(e.clientY * 16)];
  let button = -1;

  surface.addEventListener('contextmenu', (e) => e.preventDefault());
  surface.addEventListener('pointerdown', (e) => {
    if (button >= 0 || e.button > 2) return;
    if (!isInput(e.target)) {
      // A field that is left gives its text first.
      if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
      e.preventDefault();
      surface.setPointerCapture(e.pointerId);
    }
    button = e.button;
    send(EV.down, held(e) | (BUTTONS[button] << 16), ...point(e));
    if (isInput(e.target)) {
      button = -1;
      send(EV.blur, 0, 0, 0);
    }
  });
  surface.addEventListener('pointermove', (e) => {
    if (isInput(e.target) && button < 0) return;
    send(EV.move, held(e) | (button > 0 ? BUTTONS[button] << 16 : 0), ...point(e));
  });
  surface.addEventListener('pointerup', (e) => {
    if (e.button !== button) return;
    send(EV.up, held(e) | (BUTTONS[button] << 16), ...point(e));
    button = -1;
  });
  surface.addEventListener('pointercancel', () => {
    button = -1;
    send(EV.blur, 0, 0, 0);
  });
  surface.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 24 : 1;
    send(EV.move, held(e), ...point(e));
    send(EV.scroll, held(e), Math.round(-e.deltaX * unit * 16), Math.round(-e.deltaY * unit * 16));
  }, { passive: false });
  surface.addEventListener('dragstart', (e) => e.preventDefault());

  addEventListener('keydown', (e) => {
    if (typing && !isInput(e.target) && typed(e, say)) return;
    const command = e.ctrlKey || e.metaKey;
    const always = e.key === 'F5' || (command && (e.code === 'KeyS' || e.code === 'KeyP'));
    // Up and down move through what was found.
    const through = e.target.getAttribute?.('aria-label') === 'Search everywhere' && (e.key === 'ArrowUp' || e.key === 'ArrowDown');
    // A field keeps its keys, but the end of typing is for the window.
    // In the large field Enter makes a new line.
    const ends = e.key === 'Escape' || (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement));
    // Tab goes from a typed number to the next field.
    const label = e.target.getAttribute?.('aria-label');
    const next = ['number', 'value', 'step value', 'step', 'line'].includes(label) && e.key === 'Tab';
    // Backspace in an empty line of a talk takes the line away.
    const drop = label === 'line' && e.key === 'Backspace' && !e.target.value;
    // A step being typed has a list of suggestions under it.
    const picking = (label === 'step' || label === 'step value') && (e.key === 'ArrowUp' || e.key === 'ArrowDown');
    if (isInput(e.target) && !always && !ends && !through && !next && !picking && !drop) return;
    if ((ends || drop) && isInput(e.target)) surface.focus({ preventScroll: true });
    const code = keyCode(e);
    if (!code) return;
    e.preventDefault();
    e.stopPropagation();
    send(EV.key, held(e), code, 0);
  }, true);
  addEventListener('keyup', (e) => {
    const code = keyCode(e);
    if (code && !isInput(e.target)) send(KEY_UP, held(e), code, 0);
  }, true);
  addEventListener('blur', () => send(EV.blur, 0, 0, 0));
}
