/* The page's side of engine/gl/gl.blood: WebGL2 for the engine. */
'use strict';

/** The picture on a new square canvas. */
function drawn(picture, side) {
  const canvas = new OffscreenCanvas(side, side);
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(picture, 0, 0, side, side);
  return canvas;
}

/** All pictures of a stack have one size: one that is larger or smaller is drawn anew. */
const squared = (picture, side) => (picture.width === side && picture.height === side ? picture : drawn(picture, side));

/** Bytes of one point of a texture, by its format. */
const POINT = { rgba8: 4, rgba16f: 8, rgba32f: 16, depth: 4 };

/** Bytes of a texture with its smaller copies, `levels` in all. */
function textureBytes(width, height, layers, point, levels = 1) {
  let points = 0;
  for (let level = 0; level < levels; level++) points += Math.max(1, width >> level) * Math.max(1, height >> level);
  return points * layers * point;
}

/**
 * Counts what `gl` is told to draw from now until `stop()`, for the performance overlay; set `calls` and `triangles`
 * back to 0 where a frame begins.
 */
function countDraws(gl) {
  const count = { calls: 0, triangles: 0 };
  const add = (mode, vertices, copies) => {
    count.calls++;
    count.triangles += (mode === 4 ? vertices / 3 : mode >= 5 ? vertices - 2 : 0) * copies;
  };
  const { drawArrays, drawElements, drawArraysInstanced, drawElementsInstanced } = gl;
  gl.drawArrays = (mode, first, n) => (add(mode, n, 1), drawArrays.call(gl, mode, first, n));
  gl.drawElements = (mode, n, type, at) => (add(mode, n, 1), drawElements.call(gl, mode, n, type, at));
  gl.drawArraysInstanced = (mode, first, n, copies) => (add(mode, n, copies), drawArraysInstanced.call(gl, mode, first, n, copies));
  gl.drawElementsInstanced = (mode, n, type, at, copies) => (add(mode, n, copies), drawElementsInstanced.call(gl, mode, n, type, at, copies));
  count.stop = () => {
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) delete gl[name];
  };
  return count;
}

/** The time of the graphics card for what is drawn between `begin` and `end`; null where it can't be measured. */
function gpuTimer(gl) {
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!clock) return null;
  // A few, used in turn: an answer comes some frames later.
  const queries = [0, 1, 2, 3].map(() => gl.createQuery());
  const waiting = [];
  let next = 0;
  let open = false;
  let last = -1;
  return {
    begin() {
      if (open || waiting.length === queries.length) return;
      gl.beginQuery(clock.TIME_ELAPSED_EXT, queries[next]);
      open = true;
    },
    /** `drew`: false when nothing was drawn, so there is nothing to learn. */
    end(drew = true) {
      if (!open) return;
      open = false;
      gl.endQuery(clock.TIME_ELAPSED_EXT);
      if (!drew) return;
      waiting.push(queries[next]);
      next = (next + 1) % queries.length;
    },
    /** Milliseconds of the newest frame that is answered, below 0 before the first. */
    read() {
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const query = waiting.shift();
        if (!gl.getParameter(clock.GPU_DISJOINT_EXT)) last = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      }
      return last;
    },
  };
}

/**
 * Functions for the engine; `machine` gives its memory, `pictures` are images waiting for textures. When the page has
 * no canvas yet, `gl` is null and `open(gl)` gives it later. `wantsDeep`: keep depths from 1 near to 0 far if the card
 * can, so that it leaves out hidden points by itself (engine/draw/depth.blood).
 */
function glForEngine(gl, machine, pictures, wantsDeep = false) {
  const things = [null];
  const free = [];
  const keep = (thing) => {
    const n = free.length ? free.pop() : things.length;
    things[n] = thing;
    return n;
  };
  const drop = (n) => {
    things[n] = null;
    free.push(n);
  };
  const text = (at, n) => new TextDecoder().decode(new Uint8Array(machine.wasm.memory.buffer, at, n).slice());
  const numbers = (at, n) => new Float32Array(machine.wasm.memory.buffer, at, n);
  const bytes = (at, n) => new Uint8Array(machine.wasm.memory.buffer, at, n);
  /** The slot in which textures are made and changed, so that those of the scene stay in theirs. */
  const BENCH = 15;
  let empty = null;
  /** Setters of uniforms by their kind, for `gl_set`. */
  let setters = null;
  /** Bytes of the buffers, textures and render targets that exist, for the performance overlay. */
  let held = 0;
  /** `thing` (a buffer or a texture) has `size` bytes from now on. */
  const holds = (thing, size) => {
    held += size - (thing.held ?? 0);
    thing.held = size;
  };

  function shader(kind, source) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return s;
    throw new Error(gl.getShaderInfoLog(s));
  }

  function setting(target, values) {
    for (const v of values) gl.texParameteri(target, v[0], v[1]);
  }

  function open(context) {
    gl = context;
    held = 0;
    usedArray = nothing = null;
    usedTextures.length = 0;
    usedProgram = usedBlend = usedDepth = usedView = null;
    switched.clear();
    deep = wantsDeep && deepen();
    gl.activeTexture(gl.TEXTURE0 + BENCH);
    empty = gl.createVertexArray();
    const whole = (set) => (place, values) => gl[set](place, Int32Array.from(values));
    const plain = (set) => (place, values) => gl[set](place, values);
    setters = new Map([
      [gl.FLOAT, plain('uniform1fv')], [gl.FLOAT_VEC2, plain('uniform2fv')], [gl.FLOAT_VEC3, plain('uniform3fv')],
      [gl.FLOAT_VEC4, plain('uniform4fv')], [gl.FLOAT_MAT4, (place, values) => gl.uniformMatrix4fv(place, false, values)],
      [gl.INT, whole('uniform1iv')], [gl.INT_VEC2, whole('uniform2iv')], [gl.INT_VEC3, whole('uniform3iv')],
      [gl.INT_VEC4, whole('uniform4iv')],
    ]);
  }

  let deep = false;
  function deepen() {
    const clip = gl.getExtension('EXT_clip_control');
    if (!clip) return false;
    clip.clipControlEXT(clip.LOWER_LEFT_EXT, clip.ZERO_TO_ONE_EXT);
    gl.depthFunc(gl.GREATER);
    gl.clearDepth(0);
    return true;
  }

  /* What the card uses now; telling it the same again takes time in every frame. */
  let usedArray = null;
  let nothing = null;
  let usedProgram = null;
  let usedBlend = null;
  let usedDepth = null;
  let usedView = null;
  const usedTextures = [];
  const switched = new Map();

  /** Switches a feature of the card on or off. */
  function turn(feature, on) {
    if (switched.get(feature) === on) return;
    switched.set(feature, on);
    if (on) gl.enable(feature);
    else gl.disable(feature);
  }

  function useView(x, y, width, height) {
    if (usedView && usedView[0] === x && usedView[1] === y && usedView[2] === width && usedView[3] === height) return;
    usedView = [x, y, width, height];
    gl.viewport(x, y, width, height);
  }

  function useArray(array) {
    if (array !== usedArray) gl.bindVertexArray(array);
    usedArray = array;
  }

  /** A buffer whose numbers are shared out to attributes from `first` on; `each` 1 = a new set for every copy, 0 = for every vertex. */
  function shareOut(at, n, sizesAt, sizesCount, first, each) {
    const sizes = Array.from(new Uint32Array(machine.wasm.memory.buffer, sizesAt, sizesCount));
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, numbers(at, n), gl.STATIC_DRAW);
    holds(buffer, n * 4);
    const whole = sizes.reduce((sum, size) => sum + size, 0) * 4;
    let from = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, size, gl.FLOAT, false, whole, from);
      gl.vertexAttribDivisor(first + i, each);
      from += size * 4;
    });
    return buffer;
  }

  function useTexture(slot, { kind, texture }) {
    if (usedTextures[slot] === texture && slot !== BENCH) return;
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(kind, texture);
    gl.activeTexture(gl.TEXTURE0 + BENCH);
    usedTextures[slot] = texture;
  }

  /** What a program reads where no texture was given: a black point. */
  function makeNothing() {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + BENCH);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    holds(texture, POINT.rgba8);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    return { kind: gl.TEXTURE_2D, texture };
  }

  function forgetTexture(texture) {
    gl.deleteTexture(texture);
    holds(texture, 0);
    usedTextures.forEach((used, slot) => { if (used === texture) usedTextures[slot] = null; });
  }

  /** Remembers the kinds of all uniforms of a program by name. */
  function noteKinds(program) {
    program.kinds = new Map();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveUniform(program, i);
      program.kinds.set(name.replace('[0]', ''), type);
    }
  }

  /** A texture with this depth of colour that takes the nearest point, or mixes the neighbours. */
  function flatTexture(kind, mixed) {
    const filter = mixed ? gl.LINEAR : gl.NEAREST;
    setting(kind, [
      [gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]);
  }

  /** Where a single picture gets its smaller copies, and the frame that layers are read through. */
  let lateStack = null;
  let lateFrame = null;
  let lateSide = 0;

  /** A mesh of vertices of 32 bytes: with these bytes, or with room for so many. */
  function litMesh(content) {
    const array = gl.createVertexArray();
    const buffer = gl.createBuffer();
    useArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, content, gl.STATIC_DRAW);
    holds(buffer, content.byteLength ?? content);
    // place, texture, layer, two lights (always on, electric), blinking lamp and its strength
    [
      [0, 3, gl.FLOAT, false, 0], [1, 2, gl.FLOAT, false, 12], [2, 1, gl.UNSIGNED_SHORT, false, 20],
      [5, 2, gl.UNSIGNED_BYTE, false, 22], [3, 4, gl.UNSIGNED_INT_2_10_10_10_REV, true, 24],
      [4, 4, gl.UNSIGNED_INT_2_10_10_10_REV, true, 28],
    ].forEach(([i, size, kind, normalized, from]) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, kind, normalized, 32, from);
    });
    return keep({ array, buffer });
  }

  if (gl) open(gl);
  return {
    open,
    /** For the performance overlay: the bytes held on the card, and what draws. */
    bytesHeld: () => held,
    context: () => gl,
    gl_program(vertexAt, vertexSize, fragmentAt, fragmentSize, namesAt, namesSize) {
      try {
        const program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, text(vertexAt, vertexSize)));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, text(fragmentAt, fragmentSize)));
        const names = text(namesAt, namesSize);
        if (names) names.split(' ').forEach((name, i) => gl.bindAttribLocation(program, i, name));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        noteKinds(program);
        return keep(program);
      } catch (error) {
        console.error(error);
        return 0;
      }
    },
    gl_use_program(program) {
      if (usedProgram !== program) gl.useProgram(things[program]);
      usedProgram = program;
    },
    gl_uniform(program, at, n) {
      const name = text(at, n);
      const place = gl.getUniformLocation(things[program], name);
      if (!place) return 0;
      place.set = setters.get(things[program].kinds.get(name)) ?? ((where, values) => gl.uniform1i(where, values[0]));
      return keep(place);
    },
    /** Any uniform from plain numbers; a texture takes the number of its slot. */
    gl_set(place, at, n) {
      const where = things[place];
      if (where) where.set(where, numbers(at, n));
    },
    gl_set_texture(place, slot, texture) {
      useTexture(slot, things[texture]);
      if (things[place]) gl.uniform1i(things[place], slot);
    },
    gl_uniform_int: (place, x) => gl.uniform1i(things[place], x),
    gl_uniform_1: (place, x) => gl.uniform1f(things[place], x),
    gl_uniform_2: (place, x, y) => gl.uniform2f(things[place], x, y),
    gl_uniform_3: (place, x, y, z) => gl.uniform3f(things[place], x, y, z),
    gl_uniform_4: (place, x, y, z, w) => gl.uniform4f(things[place], x, y, z, w),
    gl_uniform_list: (place, size, at, n) => gl[`uniform${size}fv`](things[place], numbers(at, n)),
    gl_uniform_matrix: (place, at, n) => gl.uniformMatrix4fv(things[place], false, numbers(at, n)),

    gl_mesh: (at, n) => litMesh(new Uint8Array(machine.wasm.memory.buffer, at, n)),
    gl_empty_mesh: (n) => litMesh(n),
    gl_simple_mesh(size) {
      const array = gl.createVertexArray();
      const buffer = gl.createBuffer();
      useArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
      return keep({ array, buffer });
    },
    gl_fill_simple_mesh(mesh, at, n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, things[mesh].buffer);
      gl.bufferData(gl.ARRAY_BUFFER, numbers(at, n), gl.DYNAMIC_DRAW);
      holds(things[mesh].buffer, n * 4);
    },
    gl_change_mesh(mesh, from, at, n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, things[mesh].buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, from, new Uint8Array(machine.wasm.memory.buffer, at, n));
    },
    gl_drop_mesh(mesh) {
      if (!mesh) return;
      if (usedArray === things[mesh].array) useArray(empty);
      gl.deleteVertexArray(things[mesh].array);
      gl.deleteBuffer(things[mesh].buffer);
      holds(things[mesh].buffer, 0);
      if (things[mesh].shape) {
        gl.deleteBuffer(things[mesh].shape);
        holds(things[mesh].shape, 0);
      }
      drop(mesh);
    },
    gl_bind_mesh: (mesh) => useArray(mesh ? things[mesh].array : empty),
    gl_draw: (mode, first, count) => gl.drawArrays(mode, first, count),
    gl_draw_sides(first, count) {
      turn(gl.CULL_FACE, true);
      gl.cullFace(gl.BACK);
      gl.drawArrays(gl.TRIANGLES, first, count);
      turn(gl.POLYGON_OFFSET_FILL, true);
      gl.polygonOffset(0, -200);
      gl.cullFace(gl.FRONT);
      gl.drawArrays(gl.TRIANGLES, first, count);
      turn(gl.POLYGON_OFFSET_FILL, false);
      turn(gl.CULL_FACE, false);
    },
    gl_layout(at, n, sizesAt, sizesCount) {
      const array = gl.createVertexArray();
      useArray(array);
      return keep({ array, buffer: shareOut(at, n, sizesAt, sizesCount, 0, 1) });
    },
    gl_shaped_layout(at, n, sizesAt, sizesCount, shapeAt, shapeN, partsAt, partsCount) {
      const array = gl.createVertexArray();
      useArray(array);
      const buffer = shareOut(at, n, sizesAt, sizesCount, 0, 1);
      return keep({ array, buffer, shape: shareOut(shapeAt, shapeN, partsAt, partsCount, sizesCount, 0) });
    },
    gl_write_mesh(mesh, from, at, n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, things[mesh].buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, from * 4, numbers(at, n));
    },
    gl_draw_many: (mode, count, copies) => gl.drawArraysInstanced(mode, 0, count, copies),

    gl_texture_stack(side, layers) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 6, gl.RGBA8, side, side, Math.max(1, layers));
      holds(texture, textureBytes(side, side, Math.max(1, layers), POINT.rgba8, 6));
      setting(gl.TEXTURE_2D_ARRAY, [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT],
      ]);
      return keep({ texture, kind: gl.TEXTURE_2D_ARRAY, side });
    },
    gl_put_picture(stack, layer, picture) {
      const { texture, side } = things[stack];
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, squared(pictures[picture], side));
    },
    /**
     * One picture with its smaller copies. Those of a whole stack take long to make, so the picture gets them in a
     * stack of its own and all of them are copied over: they are the same as if the whole stack had come at once.
     */
    gl_late_picture(stack, layer, picture) {
      const { texture, side } = things[stack];
      lateStack ??= gl.createTexture();
      lateFrame ??= gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, lateStack);
      if (lateSide !== side) {
        gl.deleteTexture(lateStack);
        lateStack = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, lateStack);
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 6, gl.RGBA8, side, side, 1);
        lateSide = side;
      }
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, squared(pictures[picture], side));
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, lateFrame);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      for (let step = 0, size = side; step < 6 && size; step++, size >>= 1) {
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, lateStack, step, 0);
        gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, step, 0, 0, layer, 0, 0, size, size);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
    },
    gl_copy_layer(stack, layer, picture) {
      const { texture, side } = things[stack];
      const points = new ImageData(side, side);
      const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      lateFrame ??= gl.createFramebuffer();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, lateFrame);
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer);
      gl.readPixels(0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(points.data.buffer));
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
      pictures[picture].getContext('2d').putImageData(points, 0, 0);
    },
    gl_make_smaller(stack) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, things[stack].texture);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    },
    /** The points of a picture of the page. */
    gl_read_picture(picture, side, at, n) {
      const from = pictures[picture];
      const canvas = from.getContext ? squared(from, side) : drawn(from, side);
      const points = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, side, side);
      bytes(at, n * 4).set(points.data);
    },
    /** One of the copies of a picture in a stack changes. */
    gl_change_layer(stack, layer, step, side, at, n) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, things[stack].texture);
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY, step, 0, 0, layer, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes(at, n * 4),
      );
    },
    /** A stack of pictures without smaller copies, given as bytes. */
    gl_byte_stack(side, layers) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, side, side, Math.max(1, layers));
      holds(texture, textureBytes(side, side, Math.max(1, layers), POINT.rgba8));
      flatTexture(gl.TEXTURE_2D_ARRAY, true);
      return keep({ texture, kind: gl.TEXTURE_2D_ARRAY, side });
    },
    gl_put_bytes(stack, layer, at, n) {
      const { texture, side } = things[stack];
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes(at, n),
      );
    },
    /** A map of numbers, four in every point; `mixed` maps are read between their points too. */
    gl_map(width, height, mixed) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, mixed ? gl.RGBA16F : gl.RGBA32F, width, height);
      holds(texture, textureBytes(width, height, 1, mixed ? POINT.rgba16f : POINT.rgba32f));
      flatTexture(gl.TEXTURE_2D, mixed);
      return keep({ texture, kind: gl.TEXTURE_2D, width });
    },
    gl_fill_map(map, rows, at, n) {
      const { texture, width } = things[map];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, rows, gl.RGBA, gl.FLOAT, numbers(at, n));
    },
    gl_fill_rows(map, first, rows, at, n) {
      const { texture, width } = things[map];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first, width, rows, gl.RGBA, gl.FLOAT, numbers(at, n));
    },
    gl_drop_texture(texture) {
      if (!texture) return;
      forgetTexture(things[texture].texture);
      drop(texture);
    },
    /** Depth alone, compared when it is read: a sheet for shadows. */
    gl_shadow_target(side) {
      const texture = gl.createTexture();
      const frame = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, side, side, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null,
      );
      holds(texture, textureBytes(side, side, 1, POINT.depth));
      flatTexture(gl.TEXTURE_2D, true);
      setting(gl.TEXTURE_2D, [
        [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
      ]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
      gl.drawBuffers([gl.NONE]);
      return keep({ texture, frame, kind: gl.TEXTURE_2D });
    },
    gl_target(width, height) {
      const texture = gl.createTexture();
      const depth = gl.createTexture();
      const frame = gl.createFramebuffer();
      const colour = gl.createFramebuffer();
      const sharp = [
        [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      holds(texture, textureBytes(width, height, 1, POINT.rgba8));
      setting(gl.TEXTURE_2D, sharp);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, deep ? gl.DEPTH_COMPONENT32F : gl.DEPTH_COMPONENT24, width, height, 0, gl.DEPTH_COMPONENT,
        deep ? gl.FLOAT : gl.UNSIGNED_INT, null,
      );
      holds(depth, textureBytes(width, height, 1, POINT.depth));
      setting(gl.TEXTURE_2D, sharp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, colour);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return keep({ texture, depth: keep({ texture: depth, kind: gl.TEXTURE_2D }), frame, colour, kind: gl.TEXTURE_2D });
    },
    gl_drop_target(target) {
      if (!target) return;
      const { texture, depth, frame, colour } = things[target];
      forgetTexture(texture);
      forgetTexture(things[depth].texture);
      gl.deleteFramebuffer(frame);
      gl.deleteFramebuffer(colour);
      drop(depth);
      drop(target);
    },
    /** The depth of a target as a texture. */
    gl_depth_of: (target) => things[target].depth,
    /** Draws only the colour of a target, so that its depth can be read meanwhile. */
    gl_use_colour: (target) => gl.bindFramebuffer(gl.FRAMEBUFFER, things[target].colour),
    gl_free_slot(slot) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, null);
      usedTextures[slot] = null;
      gl.activeTexture(gl.TEXTURE0 + BENCH);
    },
    gl_use_target: (target) => gl.bindFramebuffer(gl.FRAMEBUFFER, target ? things[target].frame : null),
    gl_bind_texture(slot, texture) {
      useTexture(slot, texture ? things[texture] : (nothing ??= makeNothing()));
    },

    gl_viewport: (width, height) => useView(0, 0, width, height),
    gl_clear() {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    gl_clear_depth: () => gl.clear(gl.DEPTH_BUFFER_BIT),
    gl_viewport_at: useView,
    /** Draws only inside a rectangle; an empty one lets draw everywhere. */
    gl_scissor(x, y, width, height) {
      turn(gl.SCISSOR_TEST, width > 0);
      if (width) gl.scissor(x, y, width, height);
    },
    gl_depth_range: (near, far) => gl.depthRange(near, far),
    /** Every point gets darker once at most: `power` is written into the transparency and the first one takes it. */
    gl_dim_once(power) {
      gl.colorMask(false, false, false, true);
      gl.clearColor(0, 0, 0, power);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.colorMask(true, true, true, true);
      turn(gl.BLEND, true);
      usedBlend = null;
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA, gl.ZERO, gl.ZERO);
    },
    gl_blend(mode) {
      turn(gl.BLEND, mode > 0);
      if (!mode || mode === usedBlend) return;
      usedBlend = mode;
      gl.blendFunc(mode === 2 ? gl.ONE : gl.SRC_ALPHA, mode === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    },
    gl_depth(test, write) {
      turn(gl.DEPTH_TEST, !!test);
      if (usedDepth !== !!write) gl.depthMask(!!write);
      usedDepth = !!write;
    },
    gl_deep: () => (deep ? 1 : 0),
    gl_depth_equal(on) {
      if (deep) gl.depthFunc(on ? gl.GEQUAL : gl.GREATER);
      else gl.depthFunc(on ? gl.LEQUAL : gl.LESS);
    },
    /** The colour of one point of the picture: red, green and blue in one number. */
    gl_colour(x, y) {
      const point = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
      return point[0] | (point[1] << 8) | (point[2] << 16);
    },
    gl_color_write: (on) => gl.colorMask(!!on, !!on, !!on, !!on),
  };
}

/** Where the engine of this machine draws; the canvas comes later, with `openDrawing` of the page. */
glForEngine.parts = (machine) => (machine.drawing = glForEngine(null, machine, machine.things));

/** Gives the canvas to the machine; false when the browser cannot draw in three dimensions. */
glForEngine.openDrawing = (machine) => (canvas) => {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (gl) machine.drawing.open(gl);
  return !!gl;
};

if (typeof module !== 'undefined') module.exports = { glForEngine };
