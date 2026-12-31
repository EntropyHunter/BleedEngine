/* Puts the things that are not drawn by the window into the places it left for them. */

/** Surfaces numbered from here are the 3D views that are not live. */
const VIEWS = 9000000;
/** Slots of textures numbered from here are shown large (desk/textures.blood). */
const LARGE = 800000;
/** Slots between these hold whole people in a pose: their pictures are higher than wide (desk/own_view.blood). */
const TALL = [7000000, 7004001];
/** Slots from here hold the camera's pictures of the strip (desk/strip_shots.blood). */
const SHOTS = 8000000;
const SQUARES = 'repeating-conic-gradient(#2a2d31 0 25%,#1d2023 0 50%) 0 0/16px 16px';

export class Places {
  constructor(files, view3d, game, thumbs, long) {
    /** The field for long texts. */
    this.long = long;
    this.files = files;
    this.view3d = view3d;
    this.game = game;
    this.thumbs = thumbs;
    this.big = pictureCanvas(thumbs.parentNode);
    this.tiled = pictureCanvas(thumbs.parentNode);
    this.pictures = new Map();
    /** Small pictures of models, drawn once. */
    this.portraits = new Map();
    /** Sharpness of the 3D picture: 1, or less for big points as in the game. */
    this.sharp = 1;
    /** Less than 1 while a slow graphics card moves the picture. */
    this.ease = 1;
    this.wide = 0;
    this.high = 0;
    this.size = '';
    /** The pictures of the 3D views that are not live, by their slot. */
    this.views = new Map();
  }

  /** Shows the points of the painted picture: enlarged with what is chosen, and laid three by three. */
  picture(bytes, width, height, part) {
    const small = document.createElement('canvas');
    small.width = width;
    small.height = height;
    small.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bytes), width, height), 0, 0);
    this.last = small;
    const grain = Math.max(1, Math.floor(768 / Math.max(width, height)));
    for (const [canvas, times] of [[this.big, 1], [this.tiled, 3]]) {
      const scale = times === 1 ? grain : Math.max(1, Math.floor(384 / (3 * Math.max(width, height))));
      canvas.width = width * scale * times;
      canvas.height = height * scale * times;
      const ink = canvas.getContext('2d');
      ink.imageSmoothingEnabled = false;
      for (let x = 0; x < times; x++) for (let y = 0; y < times; y++) ink.drawImage(small, x * width * scale, y * height * scale, width * scale, height * scale);
      if (times === 1 && part) {
        ink.strokeStyle = '#ffb224';
        ink.lineWidth = 2;
        ink.strokeRect(part[0] * scale, part[1] * scale, part[2] * scale, part[3] * scale);
      }
    }
  }

  /** A texture was painted: its small pictures are made again when they are next placed. */
  repainted() {
    for (const canvas of this.pictures.values()) canvas.remove();
    this.pictures.clear();
  }

  /** `surfaces` of a frame; `resize(width, height)` hears the new size of the 3D picture in pixels. */
  put(surfaces, resize) {
    const seen = new Set();
    let view = false;
    let game = false;
    let long = false;
    const painting = new Set();
    for (const s of surfaces) {
      if (!s.visible) continue;
      if (s.slotId >= VIEWS) {
        this.otherView(s);
        seen.add(s.slotId);
      } else if (s.slotId === 1) {
        view = true;
        this.box(this.view3d, s);
        [, , this.wide, this.high] = s.rect;
        this.fit(resize);
      } else if (s.slotId >= 5 && s.slotId <= 8) {
        // The painter's two pictures; 7 and 8: under a menu, so out of sight.
        const canvas = s.slotId === 5 || s.slotId === 7 ? this.big : this.tiled;
        painting.add(canvas);
        this.box(canvas, s);
        canvas.style.visibility = s.slotId < 7 ? '' : 'hidden';
      } else if (s.slotId === 3) {
        long = true;
        this.box(this.long, s);
      } else if (s.slotId === 2 || s.slotId === 4) {
        game = true;
        this.box(this.game, s);
        this.game.style.visibility = s.slotId === 2 ? '' : 'hidden';
      } else {
        seen.add(s.slotId);
        this.thumbnail(s);
      }
    }
    this.view3d.style.display = view ? 'block' : 'none';
    this.game.style.display = game ? 'block' : 'none';
    this.long.style.display = long ? 'block' : 'none';
    for (const canvas of [this.big, this.tiled]) canvas.style.display = painting.has(canvas) ? 'block' : 'none';
    for (const [id, canvas] of this.views) {
      if (seen.has(id)) continue;
      canvas.remove();
      this.views.delete(id);
    }
    for (const [id, canvas] of this.pictures) {
      if (seen.has(id)) continue;
      canvas.remove();
      this.pictures.delete(id);
    }
  }

  /** Gives the 3D picture the points it should have now. */
  fit(resize) {
    if (!this.wide) return;
    const scale = devicePixelRatio * this.sharp * this.ease;
    const width = Math.max(1, Math.round(this.wide * scale));
    const height = Math.max(1, Math.round(this.high * scale));
    if (this.size === `${width}x${height}`) return;
    this.size = `${width}x${height}`;
    this.view3d.width = width;
    this.view3d.height = height;
    resize(width, height);
  }

  /** A canvas under the window, beside the live picture, for a view that only keeps what it was last shown. */
  otherView(s) {
    let canvas = this.views.get(s.slotId);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;pointer-events:none';
      this.view3d.after(canvas);
      this.views.set(s.slotId, canvas);
      canvas.fresh = true;
    }
    this.box(canvas, s);
    const scale = devicePixelRatio * this.sharp;
    const width = Math.max(1, Math.round(s.rect[2] * scale));
    const height = Math.max(1, Math.round(s.rect[3] * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.fresh = true;
    }
  }

  /** Draws again those other views whose picture is out of date, in the live canvas, and copies them out. */
  drawViews(editor) {
    const live = [this.view3d.width, this.view3d.height];
    let drawn = false;
    for (const [slot, canvas] of this.views) {
      const node = slot - VIEWS;
      if (!editor.wasm.desk_stale(editor.handle, node, canvas.width, canvas.height, canvas.fresh ? 1 : 0)) continue;
      canvas.fresh = false;
      drawn = true;
      [this.view3d.width, this.view3d.height] = [canvas.width, canvas.height];
      editor.wasm.desk_view(editor.handle, canvas.width, canvas.height);
      editor.wasm.desk_other(editor.handle, node);
      canvas.getContext('2d').drawImage(this.view3d, 0, 0);
    }
    if (!drawn) return false;
    [this.view3d.width, this.view3d.height] = live;
    editor.wasm.desk_view(editor.handle, ...live);
    return true;
  }

  box(node, s) {
    const [x, y, w, h] = s.rect;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.style.width = `${w}px`;
    node.style.height = `${h}px`;
  }

  /** Keeps the middle of the 3D picture as a small picture; true when the window has to be painted again to show it. */
  portrait(slot) {
    const from = this.view3d;
    // The camera's pictures of the strip are wide.
    if (slot >= SHOTS) {
      const picture = document.createElement('canvas');
      [picture.width, picture.height] = [192, 108];
      // Drawn in the lower left corner of the view, at this size.
      picture.getContext('2d').drawImage(from, 0, from.height - 108, 192, 108, 0, 0, 192, 108);
      this.portraits.set(slot, picture);
      const shown = this.pictures.get(slot);
      if (shown) [shown.width, shown.height] = [192, 108];
      shown?.getContext('2d').drawImage(picture, 0, 0);
      return true;
    }
    const tall = slot >= TALL[0] && slot < TALL[1];
    const high = Math.min(from.width, from.height);
    const wide = tall ? (high * 3) / 4 : high;
    const picture = document.createElement('canvas');
    [picture.width, picture.height] = tall ? [144, 192] : [96, 96];
    picture.getContext('2d').drawImage(from, (from.width - wide) / 2, (from.height - high) / 2, wide, high, 0, 0, picture.width, picture.height);
    this.portraits.set(slot, picture);
    const shown = this.pictures.get(slot);
    if (shown) [shown.width, shown.height] = [picture.width, picture.height];
    shown?.getContext('2d').drawImage(picture, 0, 0);
  }

  thumbnail(s) {
    let canvas = this.pictures.get(s.slotId);
    const layer = s.slotId % 100000;
    if (!canvas) {
      canvas = document.createElement('canvas');
      const portrait = s.slotId >= 2000000;
      const picture = portrait ? this.portraits.get(s.slotId) : this.files.pictures[layer];
      // The large ones keep the texture's own pixels, enlarged without smoothing; the small ones are drawn smoothly.
      const large = !portrait && s.slotId >= LARGE;
      const shot = s.slotId >= SHOTS;
      // A copy of the 3D picture keeps the size it was taken in.
      const own = large || (portrait && !shot);
      canvas.width = own && picture ? picture.width : shot ? 192 : portrait ? 96 : 64;
      canvas.height = own && picture ? picture.height : shot ? 108 : portrait ? 96 : 64;
      if (large) canvas.style.imageRendering = 'pixelated';
      // A squared ground shows where a texture is see-through.
      if (!portrait) canvas.style.background = SQUARES;
      if (picture) canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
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

function pictureCanvas(parent) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:absolute;display:none;pointer-events:none;image-rendering:pixelated;background:${SQUARES}`;
  parent.append(canvas);
  return canvas;
}
