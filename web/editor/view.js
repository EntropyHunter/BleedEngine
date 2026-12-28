/* The 3D view: draws frames and passes the mouse and the keys to the engine. */

const SHIFT = 1, CONTROL = 2, ALT = 4;
const FLIGHT = { KeyW: [0, 0, 1], KeyS: [0, 0, -1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };

export class View {
  constructor(desk, canvas) {
    this.desk = desk;
    this.canvas = canvas;
    this.held = new Set();
    this.looking = false;
    this.lastClick = { time: 0, x: 0, y: 0 };
    /** Points of the picture for one point of the screen; the game itself draws big points. */
    this.sharpness = 1;
    this.listen();
    let before = performance.now();
    const draw = (now) => {
      requestAnimationFrame(draw);
      if (this.canvas.offsetParent === null) return;
      this.fit();
      this.desk.frame(Math.min(0.1, (now - before) / 1000));
      before = now;
    };
    requestAnimationFrame(draw);
  }

  fit() {
    const width = Math.max(1, Math.round(this.canvas.clientWidth * this.sharpness));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * this.sharpness));
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.desk.ask('size', { width, height });
  }

  place(event) {
    const box = this.canvas.getBoundingClientRect();
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  }

  listen() {
    const { canvas, desk } = this;
    const keys = (e) => (e.shiftKey ? SHIFT : 0) | (e.ctrlKey || e.metaKey ? CONTROL : 0) | (e.altKey ? ALT : 0);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      canvas.focus();
      canvas.setPointerCapture(e.pointerId);
      this.looking = e.button === 2;
      desk.mouse(1, e.button, ...this.place(e), keys(e));
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => desk.mouse(0, 0, ...this.place(e), keys(e)));
    canvas.addEventListener('pointerup', (e) => {
      const { time, x, y } = this.lastClick;
      const double = e.timeStamp - time < 350 && Math.hypot(e.clientX - x, e.clientY - y) < 6;
      this.lastClick = { time: double ? 0 : e.timeStamp, x: e.clientX, y: e.clientY };
      this.looking = false;
      this.fly();
      desk.mouse(double ? 3 : 2, e.button, ...this.place(e), keys(e));
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      desk.wheel(-Math.sign(e.deltaY));
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (!FLIGHT[e.code] && !e.code.startsWith('Shift')) return;
      if (e.ctrlKey || e.metaKey || !this.looking) return;
      this.held.add(e.code);
      this.fly();
      e.preventDefault();
      e.stopPropagation();
    });
    canvas.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      this.fly();
    });
    canvas.addEventListener('blur', () => {
      this.held.clear();
      this.fly();
    });
  }

  /** Letters fly only while the right button is held; otherwise they choose tools. */
  fly() {
    const way = [0, 0, 0];
    if (this.looking) for (const code of this.held) FLIGHT[code]?.forEach((x, i) => (way[i] += x));
    const speed = this.held.has('ShiftLeft') || this.held.has('ShiftRight') ? 3 : 1;
    this.desk.fly(...way.map((x) => x * speed));
  }
}
