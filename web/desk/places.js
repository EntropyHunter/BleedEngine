/* Puts the things that are not drawn by the window into the places it left for them. */

export class Places {
  constructor(files, view3d, game, thumbs, long) {
    /** The field for long texts. */
    this.long = long;
    this.files = files;
    this.view3d = view3d;
    this.game = game;
    this.thumbs = thumbs;
    this.pictures = new Map();
    /** Sharpness of the 3D picture: 1, or less for big points as in the game. */
    this.sharp = 1;
    this.size = '';
  }

  /** `surfaces` of a frame; `resize(width, height)` hears the new size of the 3D picture in pixels. */
  put(surfaces, resize) {
    const seen = new Set();
    let view = false;
    let game = false;
    let long = false;
    for (const s of surfaces) {
      if (!s.visible) continue;
      if (s.slotId === 1) {
        view = true;
        this.box(this.view3d, s);
        const scale = devicePixelRatio * this.sharp;
        const width = Math.max(1, Math.round(s.rect[2] * scale));
        const height = Math.max(1, Math.round(s.rect[3] * scale));
        if (this.size !== `${width}x${height}`) {
          this.size = `${width}x${height}`;
          this.view3d.width = width;
          this.view3d.height = height;
          resize(width, height);
        }
      } else if (s.slotId === 3) {
        long = true;
        this.box(this.long, s);
      } else if (s.slotId === 2) {
        game = true;
        this.box(this.game, s);
      } else {
        seen.add(s.slotId);
        this.thumbnail(s);
      }
    }
    this.view3d.style.display = view ? 'block' : 'none';
    this.game.style.display = game ? 'block' : 'none';
    this.long.style.display = long ? 'block' : 'none';
    for (const [id, canvas] of this.pictures) {
      if (seen.has(id)) continue;
      canvas.remove();
      this.pictures.delete(id);
    }
  }

  box(node, s) {
    const [x, y, w, h] = s.rect;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.style.width = `${w}px`;
    node.style.height = `${h}px`;
  }

  thumbnail(s) {
    let canvas = this.pictures.get(s.slotId);
    const layer = s.slotId % 100000;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const picture = this.files.pictures[layer];
      if (picture) canvas.getContext('2d').drawImage(picture, 0, 0, 64, 64);
      this.thumbs.append(canvas);
      this.pictures.set(s.slotId, canvas);
    }
    this.box(canvas, s);
    // Cut to what is seen of the row that holds it.
    const [x, y, w, h] = s.rect;
    const [cx, cy, cw, ch] = s.clip;
    const edge = (v) => `${Math.max(0, v)}px`;
    canvas.style.clipPath = cw > 0 ? `inset(${edge(cy - y)} ${edge(x + w - cx - cw)} ${edge(y + h - cy - ch)} ${edge(cx - x)})` : '';
    // Above a menu only what belongs to the menu is shown.
    canvas.style.zIndex = s.overlay ? '2' : '';
    this.thumbs.style.zIndex = [...this.pictures.values()].some((c) => c.style.zIndex) ? '5' : '';
  }
}
