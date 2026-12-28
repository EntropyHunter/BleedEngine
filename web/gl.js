/* The page's side of engine/gl/gl.blood: WebGL2 for the engine. */
'use strict';

/** Functions for the engine; `machine` gives its memory, `pictures` are images waiting for textures. */
function glForEngine(gl, machine, pictures) {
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
  const empty = gl.createVertexArray();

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

  return {
    gl_program(vertexAt, vertexSize, fragmentAt, fragmentSize, namesAt, namesSize) {
      try {
        const program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, text(vertexAt, vertexSize)));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, text(fragmentAt, fragmentSize)));
        const names = text(namesAt, namesSize);
        if (names) names.split(' ').forEach((name, i) => gl.bindAttribLocation(program, i, name));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        return keep(program);
      } catch (error) {
        console.error(error);
        return 0;
      }
    },
    gl_use_program: (program) => gl.useProgram(things[program]),
    gl_uniform(program, at, n) {
      const place = gl.getUniformLocation(things[program], text(at, n));
      return place ? keep(place) : 0;
    },
    gl_uniform_int: (place, x) => gl.uniform1i(things[place], x),
    gl_uniform_1: (place, x) => gl.uniform1f(things[place], x),
    gl_uniform_2: (place, x, y) => gl.uniform2f(things[place], x, y),
    gl_uniform_3: (place, x, y, z) => gl.uniform3f(things[place], x, y, z),
    gl_uniform_4: (place, x, y, z, w) => gl.uniform4f(things[place], x, y, z, w),
    gl_uniform_list: (place, size, at, n) => gl[`uniform${size}fv`](things[place], numbers(at, n)),
    gl_uniform_matrix: (place, at, n) => gl.uniformMatrix4fv(things[place], false, numbers(at, n)),

    gl_mesh(at, n) {
      const array = gl.createVertexArray();
      const buffer = gl.createBuffer();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(machine.wasm.memory.buffer, at, n), gl.STATIC_DRAW);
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
    },
    gl_simple_mesh(size) {
      const array = gl.createVertexArray();
      const buffer = gl.createBuffer();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
      return keep({ array, buffer });
    },
    gl_fill_simple_mesh(mesh, at, n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, things[mesh].buffer);
      gl.bufferData(gl.ARRAY_BUFFER, numbers(at, n), gl.DYNAMIC_DRAW);
    },
    gl_drop_mesh(mesh) {
      if (!mesh) return;
      gl.deleteVertexArray(things[mesh].array);
      gl.deleteBuffer(things[mesh].buffer);
      drop(mesh);
    },
    gl_bind_mesh: (mesh) => gl.bindVertexArray(mesh ? things[mesh].array : empty),
    gl_draw: (mode, first, count) => gl.drawArrays(mode, first, count),

    gl_texture_stack(side, layers) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 6, gl.RGBA8, side, side, Math.max(1, layers));
      setting(gl.TEXTURE_2D_ARRAY, [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT],
      ]);
      return keep({ texture, kind: gl.TEXTURE_2D_ARRAY, side });
    },
    gl_put_picture(stack, layer, picture) {
      const { texture, side } = things[stack];
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, pictures[picture]);
    },
    gl_make_smaller(stack) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, things[stack].texture);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    },
    gl_target(width, height) {
      const texture = gl.createTexture();
      const depth = gl.createTexture();
      const frame = gl.createFramebuffer();
      const sharp = [
        [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      setting(gl.TEXTURE_2D, sharp);
      gl.bindTexture(gl.TEXTURE_2D, depth);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, width, height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null,
      );
      setting(gl.TEXTURE_2D, sharp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      return keep({ texture, depth, frame, kind: gl.TEXTURE_2D });
    },
    gl_drop_target(target) {
      if (!target) return;
      const { texture, depth, frame } = things[target];
      gl.deleteTexture(texture);
      gl.deleteTexture(depth);
      gl.deleteFramebuffer(frame);
      drop(target);
    },
    gl_use_target: (target) => gl.bindFramebuffer(gl.FRAMEBUFFER, target ? things[target].frame : null),
    gl_bind_texture(slot, texture) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(things[texture].kind, things[texture].texture);
    },

    gl_viewport: (width, height) => gl.viewport(0, 0, width, height),
    gl_clear() {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    gl_blend(mode) {
      if (!mode) return gl.disable(gl.BLEND);
      gl.enable(gl.BLEND);
      gl.blendFunc(mode === 2 ? gl.ONE : gl.SRC_ALPHA, mode === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    },
    gl_depth(test, write) {
      if (test) gl.enable(gl.DEPTH_TEST);
      else gl.disable(gl.DEPTH_TEST);
      gl.depthMask(!!write);
    },
    gl_depth_equal: (on) => gl.depthFunc(on ? gl.LEQUAL : gl.LESS),
    gl_color_write: (on) => gl.colorMask(!!on, !!on, !!on, !!on),
  };
}

if (typeof module !== 'undefined') module.exports = { glForEngine };
