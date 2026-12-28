/* Small pieces of the page used by all panels. */

/** Makes an element: `el('button', { class: 'on', onclick }, 'Tekst', other)`. */
export function el(tag, options = {}, ...inside) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(options)) {
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'class') element.className = value;
    else if (name === 'data') Object.assign(element.dataset, value);
    else if (name in element) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...inside.filter((x) => x !== null && x !== undefined));
  return element;
}

const box = () => document.getElementById('menu');

/** Opens a menu under an element or at a place. Items: { text, key, on, checked }, '-' or an element. */
export function openMenu(where, items) {
  const menu = box();
  const shut = () => (menu.hidden = true);
  menu.replaceChildren(
    ...items.map((item) => {
      if (item === '-') return el('hr');
      if (item instanceof Node) return item;
      const tick = item.checked === undefined ? null : el('input', { type: 'checkbox', checked: item.checked, tabIndex: -1 });
      return el('button', {
        onclick: () => {
          if (item.checked === undefined) shut();
          else tick.checked = !tick.checked;
          item.on(tick?.checked);
        },
      }, tick, item.text, item.key ? el('span', { class: 'key' }, item.key) : null);
    }),
  );
  menu.hidden = false;
  const at = where instanceof Element ? where.getBoundingClientRect() : { left: where.x, bottom: where.y };
  menu.style.left = `${Math.max(4, Math.min(at.left, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(4, Math.min(at.bottom + 4, innerHeight - menu.offsetHeight - 8))}px`;
  menu.querySelector('input[type=search]')?.focus();
  return shut;
}

addEventListener('pointerdown', (event) => {
  if (!box().hidden && !box().contains(event.target)) box().hidden = true;
}, true);

let clear = 0;
/** A message in the bottom bar; bad news stay until something else happens. */
export function say(text, bad = false) {
  const message = document.getElementById('message');
  message.textContent = text;
  message.className = bad ? 'bad' : '';
  clearTimeout(clear);
  if (!bad) clear = setTimeout(() => (message.textContent = ''), 6000);
}
