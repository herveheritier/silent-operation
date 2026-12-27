/* Chantier 7 — moteur de rendu WebGL maison (aucune bibliothèque).
   Un shader de fond dessine le papier quadrillé, un shader de formes dessine
   des rectangles arrondis, disques, anneaux, traits et halos en une seule passe. */
(function () {
  'use strict';
  var C = window.Chantier = window.Chantier || {};
  var FPV = 14; // floats par sommet
  var CORNERS = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];

  var BG_VS = [
    'attribute vec2 a_pos;',
    'void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }'
  ].join('\n');

  var BG_FS = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 u_res; uniform vec2 u_offset; uniform float u_zoom; uniform float u_time;',
    'float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash(i); float b = hash(i + vec2(1.0, 0.0)); float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'void main() {',
    '  vec2 frag = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);',
    '  vec2 w = (frag - u_offset) / u_zoom;',
    '  vec2 uv = frag / u_res;',
    '  vec3 col = mix(vec3(0.018, 0.074, 0.120), vec3(0.034, 0.132, 0.200), clamp(uv.y * 0.8 + 0.1, 0.0, 1.0));',
    '  col = mix(col, vec3(0.050, 0.170, 0.246), smoothstep(0.62, 0.0, distance(uv, vec2(0.5, 0.42))) * 0.5);',
    '  float fib = noise(vec2(frag.x * 0.33, frag.y * 0.022) + 3.0) * 0.6 + noise(frag * 0.5 + 17.0) * 0.4;',
    '  col += (fib - 0.5) * 0.022;',
    '  float blot = noise(w * 0.32 + vec2(4.0, 7.0));',
    '  col += vec3(0.018, 0.040, 0.055) * smoothstep(0.55, 0.95, blot) * 0.55;',
    '  float px = 1.0 / u_zoom;',
    '  vec2 g1 = abs(fract(w / 0.5 - 0.5) - 0.5) * 0.5;',
    '  float l1 = max(1.0 - smoothstep(0.0, px * 1.05, g1.x), 1.0 - smoothstep(0.0, px * 1.05, g1.y));',
    '  vec2 g2 = abs(fract(w / 2.0 - 0.5) - 0.5) * 2.0;',
    '  float l2 = max(1.0 - smoothstep(0.0, px * 1.25, g2.x), 1.0 - smoothstep(0.0, px * 1.25, g2.y));',
    '  vec2 g3 = abs(fract(w / 10.0 - 0.5) - 0.5) * 10.0;',
    '  float l3 = max(1.0 - smoothstep(0.0, px * 1.5, g3.x), 1.0 - smoothstep(0.0, px * 1.5, g3.y));',
    '  float dotM = (1.0 - smoothstep(0.0, px * 2.3, length(g2))) * 0.22;',
    '  col += vec3(0.35, 0.64, 0.82) * (l1 * 0.030 + l2 * 0.065 + l3 * 0.095 + dotM);',
    '  vec2 vv = uv - 0.5; col *= 1.0 - dot(vv, vv) * 0.55;',
    '  col += (hash(frag + floor(u_time * 0.5)) - 0.5) * 0.012;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var SHAPE_VS = [
    'attribute vec2 a_pos; attribute vec2 a_local; attribute vec4 a_color; attribute vec4 a_meta; attribute vec2 a_extra;',
    'uniform vec2 u_res;',
    'varying vec2 v_local; varying vec4 v_color; varying vec4 v_meta; varying vec2 v_extra;',
    'void main() {',
    '  vec2 clip = vec2(a_pos.x / u_res.x * 2.0 - 1.0, 1.0 - a_pos.y / u_res.y * 2.0);',
    '  gl_Position = vec4(clip, 0.0, 1.0);',
    '  v_local = a_local; v_color = a_color; v_meta = a_meta; v_extra = a_extra;',
    '}'
  ].join('\n');

  var SHAPE_FS = [
    'precision mediump float;',
    'varying vec2 v_local; varying vec4 v_color; varying vec4 v_meta; varying vec2 v_extra;',
    'float sdRoundBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }',
    'void main() {',
    '  float kind = v_meta.x; float alpha = 1.0; float aa = max(v_extra.y, 0.35);',
    '  if (kind < 0.5) {',
    '    float r = min(v_extra.x, min(v_meta.y, v_meta.z));',
    '    float d = sdRoundBox(v_local, vec2(v_meta.y, v_meta.z), r);',
    '    float s = abs(v_meta.w);',
    '    if (v_meta.w < 0.0) { alpha = 1.0 - smoothstep(s - aa, s + aa, abs(d)); }',
    '    else if (v_meta.w > 0.0) { alpha = (1.0 - smoothstep(-aa, aa, d)) * (1.0 - smoothstep(s - aa, s + aa, max(-d, 0.0))); }',
    '    else { alpha = 1.0 - smoothstep(-aa, aa, d); }',
    '  } else if (kind < 1.5) {',
    '    float d = length(v_local) - v_meta.y;',
    '    float s = abs(v_meta.w);',
    '    if (v_meta.w < 0.0) { alpha = 1.0 - smoothstep(s - aa, s + aa, abs(d)); }',
    '    else if (v_meta.w > 0.0) { alpha = (1.0 - smoothstep(-aa, aa, d)) * (1.0 - smoothstep(s - aa, s + aa, max(-d, 0.0))); }',
    '    else { alpha = 1.0 - smoothstep(-aa, aa, d); }',
    '  } else {',
    '    float t = clamp(1.0 - length(v_local) / max(v_meta.y, 0.001), 0.0, 1.0);',
    '    alpha = pow(t, max(v_extra.x, 0.1));',
    '  }',
    '  alpha *= v_color.a;',
    '  if (alpha < 0.003) discard;',
    '  gl_FragColor = vec4(v_color.rgb, alpha);',
    '}'
  ].join('\n');

  var DARK_VS = [
    'attribute vec2 a_pos;',
    'void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }'
  ].join('\n');

  var DARK_FS = [
    'precision mediump float;',
    'uniform vec2 u_res; uniform vec2 u_offset; uniform float u_zoom; uniform float u_dark;',
    'uniform vec3 u_lights[6];',
    'void main() {',
    '  vec2 frag = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);',
    '  vec2 w = (frag - u_offset) / u_zoom;',
    '  float a = u_dark;',
    '  for (int i = 0; i < 6; i++) {',
    '    vec3 L = u_lights[i];',
    '    if (L.z > 0.01) {',
    '      float d = length(w - L.xy) / L.z;',
    '      float lit = 1.0 - smoothstep(0.35, 1.0, d);',
    '      a *= 1.0 - lit;',
    '    }',
    '  }',
    '  gl_FragColor = vec4(0.004, 0.016, 0.03, a);',
    '}'
  ].join('\n');

  function Renderer(canvas) {
    this.canvas = canvas;
    var opts = { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false };
    this.gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts) || canvas.getContext('webgl2', opts);
    if (!this.gl) throw new Error('WebGL est indisponible dans ce navigateur.');
    var gl = this.gl;
    this.bg = this._makeProgram(BG_VS, BG_FS);
    this.shape = this._makeProgram(SHAPE_VS, SHAPE_FS);
    this.dark = this._makeProgram(DARK_VS, DARK_FS);
    this.dk = {
      aPos: gl.getAttribLocation(this.dark.program, 'a_pos'),
      uRes: gl.getUniformLocation(this.dark.program, 'u_res'),
      uOffset: gl.getUniformLocation(this.dark.program, 'u_offset'),
      uZoom: gl.getUniformLocation(this.dark.program, 'u_zoom'),
      uDark: gl.getUniformLocation(this.dark.program, 'u_dark'),
      uLights: gl.getUniformLocation(this.dark.program, 'u_lights')
    };
    this.bg.aPos = gl.getAttribLocation(this.bg.program, 'a_pos');
    this.bg.uRes = gl.getUniformLocation(this.bg.program, 'u_res');
    this.bg.uOffset = gl.getUniformLocation(this.bg.program, 'u_offset');
    this.bg.uZoom = gl.getUniformLocation(this.bg.program, 'u_zoom');
    this.bg.uTime = gl.getUniformLocation(this.bg.program, 'u_time');
    var sp = this.shape.program;
    this.sh = {
      aPos: gl.getAttribLocation(sp, 'a_pos'), aLocal: gl.getAttribLocation(sp, 'a_local'),
      aColor: gl.getAttribLocation(sp, 'a_color'), aMeta: gl.getAttribLocation(sp, 'a_meta'),
      aExtra: gl.getAttribLocation(sp, 'a_extra'), uRes: gl.getUniformLocation(sp, 'u_res')
    };
    this.bgBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.buf = gl.createBuffer();
    this.cap = 5000;
    this.f32 = new Float32Array(this.cap * FPV);
    this.count = 0;
    this.offX = 0; this.offY = 0; this.zoom = 30;
    this.bufW = 1; this.bufH = 1; this.dpr = 1;
    this._rgbCache = {};
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  Renderer.prototype._makeProgram = function (vsSrc, fsSrc) {
    var gl = this.gl;
    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader : ' + gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Programme WebGL : ' + gl.getProgramInfoLog(p));
    return { program: p };
  };

  Renderer.prototype.resize = function (cssW, cssH, dpr) {
    var w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.bufW = w; this.bufH = h; this.dpr = dpr;
    this.gl.viewport(0, 0, w, h);
  };

  /* Caméra en pixels physiques : (offX,offY) = position monde (0,0), zoom = px par unité. */
  Renderer.prototype.setCamera = function (offX, offY, zoom) {
    this.offX = offX; this.offY = offY; this.zoom = zoom;
  };

  Renderer.prototype.begin = function () { this.count = 0; };
  Renderer.prototype._ensure = function (n) {
    if (this.count + n <= this.cap) return;
    var next = new Float32Array(Math.max(this.cap * 2, this.count + n + 512) * FPV);
    next.set(this.f32); this.f32 = next; this.cap = next.length / FPV;
  };

  Renderer.prototype._rgba = function (hex, alpha) {
    var rgb = this._rgbCache[hex];
    if (!rgb) {
      var h = String(hex || '#ffffff').replace('#', '');
      if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
      var n = parseInt(h, 16);
      if (isNaN(n)) n = 0xff00ff;
      rgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      if (h.length > 6) rgb.push(((n >> 24) & 255) / 255); // #rrggbbaa
      this._rgbCache[hex] = rgb;
    }
    var a = alpha === undefined ? 1 : alpha;
    if (rgb.length > 3) a *= rgb[3];
    return [rgb[0], rgb[1], rgb[2], a];
  };

  Renderer.prototype._vert = function (X, Y, lx, ly, c, kind, sx, sy, stroke, param, aa) {
    var o = this.count * FPV, f = this.f32;
    f[o] = X; f[o + 1] = Y; f[o + 2] = lx; f[o + 3] = ly;
    f[o + 4] = c[0]; f[o + 5] = c[1]; f[o + 6] = c[2]; f[o + 7] = c[3];
    f[o + 8] = kind; f[o + 9] = sx; f[o + 10] = sy; f[o + 11] = stroke;
    f[o + 12] = param; f[o + 13] = aa;
    this.count++;
  };

  /* Boîte arrondie centrée. opts : color, alpha, radius, rotation, stroke, outline, soft. */
  Renderer.prototype.box = function (cx, cy, w, h, opts) {
    opts = opts || {};
    if (opts.outline && opts.outlineColor) {
      this.box(cx, cy, w, h, { color: opts.color, alpha: opts.alpha, radius: opts.radius, rotation: opts.rotation });
      this.box(cx, cy, w, h, { color: opts.outlineColor, alpha: opts.outlineAlpha === undefined ? 1 : opts.outlineAlpha, radius: opts.radius, rotation: opts.rotation, outline: opts.outline });
      return;
    }
    var z = this.zoom;
    var hx = w * z / 2, hy = h * z / 2;
    if (hx <= 0 || hy <= 0) return;
    var c = this._rgba(opts.color, opts.alpha === undefined ? 1 : opts.alpha);
    var px = this.offX + cx * z, py = this.offY + cy * z;
    var rot = opts.rotation || 0, cs = Math.cos(rot), sn = Math.sin(rot);
    var rad = Math.min((opts.radius || 0) * z, Math.min(hx, hy));
    var stroke = 0, ex = hx, ey = hy;
    if (opts.outline) {
      var band = opts.outline * z;
      stroke = -band;
      ex = hx + band / 2 + 0.75; ey = hy + band / 2 + 0.75;
    } else if (opts.stroke) {
      stroke = opts.stroke * z;
    }
    var aa = opts.soft !== undefined ? opts.soft : 1.0;
    this._ensure(6);
    for (var i = 0; i < 12; i += 2) {
      var lx = CORNERS[i] * ex, ly = CORNERS[i + 1] * ey;
      this._vert(px + lx * cs - ly * sn, py + lx * sn + ly * cs, lx, ly, c, 0, hx, hy, stroke, rad, aa);
    }
  };

  Renderer.prototype.boxR = function (x1, y1, x2, y2, opts) {
    this.box((x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1, opts);
  };

  Renderer.prototype.frame = function (x1, y1, x2, y2, thick, opts) {
    opts = opts || {};
    var o = { color: opts.color, alpha: opts.alpha, radius: opts.radius || 0, outline: thick, rotation: opts.rotation || 0 };
    this.boxR(x1, y1, x2, y2, o);
  };

  /* Disque plein ; opts.stroke = liseré intérieur ; opts.outline = contour centré. */
  Renderer.prototype.circle = function (cx, cy, r, opts) {
    opts = opts || {};
    if (opts.outline && opts.outlineColor) {
      this.circle(cx, cy, r, { color: opts.color, alpha: opts.alpha });
      this.circle(cx, cy, r, { color: opts.outlineColor, alpha: opts.outlineAlpha === undefined ? 1 : opts.outlineAlpha, outline: opts.outline });
      return;
    }
    var z = this.zoom, R = r * z;
    if (R <= 0) return;
    var c = this._rgba(opts.color, opts.alpha === undefined ? 1 : opts.alpha);
    var px = this.offX + cx * z, py = this.offY + cy * z;
    var stroke = 0, ex = R;
    if (opts.outline) { var band = opts.outline * z; stroke = -band; ex = R + band / 2 + 0.75; }
    else if (opts.stroke) stroke = opts.stroke * z;
    var aa = opts.soft !== undefined ? opts.soft : 1.0;
    this._ensure(6);
    for (var i = 0; i < 12; i += 2) {
      var lx = CORNERS[i] * ex, ly = CORNERS[i + 1] * ex;
      this._vert(px + lx, py + ly, lx, ly, c, 1, R, 0, stroke, 0, aa);
    }
  };

  Renderer.prototype.ring = function (cx, cy, r, thick, opts) {
    opts = opts || {};
    var z = this.zoom, R = r * z, t = thick * z;
    if (R <= 0 || t <= 0) return;
    var c = this._rgba(opts.color, opts.alpha === undefined ? 1 : opts.alpha);
    var px = this.offX + cx * z, py = this.offY + cy * z;
    var ex = R + t / 2 + 0.75, aa = opts.soft !== undefined ? opts.soft : 1.0;
    this._ensure(6);
    for (var i = 0; i < 12; i += 2) {
      var lx = CORNERS[i] * ex, ly = CORNERS[i + 1] * ex;
      this._vert(px + lx, py + ly, lx, ly, c, 1, R, 0, -t, 0, aa);
    }
  };

  Renderer.prototype.glow = function (cx, cy, r, opts) {
    opts = opts || {};
    var z = this.zoom, R = r * z;
    if (R <= 0) return;
    var c = this._rgba(opts.color, opts.alpha === undefined ? 1 : opts.alpha);
    var px = this.offX + cx * z, py = this.offY + cy * z;
    var falloff = opts.falloff || 2.0;
    this._ensure(6);
    for (var i = 0; i < 12; i += 2) {
      var lx = CORNERS[i] * R, ly = CORNERS[i + 1] * R;
      this._vert(px + lx, py + ly, lx, ly, c, 2, R, 0, 0, falloff, 0);
    }
  };

  Renderer.prototype.line = function (x1, y1, x2, y2, width, opts) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-5) return;
    opts = opts || {};
    var o = {}, k;
    for (k in opts) o[k] = opts[k];
    o.rotation = Math.atan2(dy, dx);
    if (o.radius === undefined) o.radius = o.cap === false ? 0 : width / 2;
    this.box((x1 + x2) / 2, (y1 + y2) / 2, len, width, o);
  };

  Renderer.prototype.polyline = function (pts, width, opts) {
    for (var i = 0; i < pts.length - 1; i++) {
      this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, opts);
    }
  };

  Renderer.prototype.arc = function (cx, cy, r, a0, a1, width, opts) {
    var segs = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 24)));
    var pts = [];
    for (var i = 0; i <= segs; i++) {
      var a = a0 + (a1 - a0) * (i / segs);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    this.polyline(pts, width, opts);
  };

  Renderer.prototype._drawBackground = function (time) {
    var gl = this.gl, b = this.bg;
    gl.disable(gl.BLEND);
    gl.useProgram(b.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.enableVertexAttribArray(b.aPos);
    gl.vertexAttribPointer(b.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(b.uRes, this.bufW, this.bufH);
    gl.uniform2f(b.uOffset, this.offX, this.offY);
    gl.uniform1f(b.uZoom, this.zoom);
    gl.uniform1f(b.uTime, time || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  };

  Renderer.prototype.flush = function () {
    if (!this.count) return;
    var gl = this.gl, sh = this.sh, s = FPV * 4;
    gl.useProgram(this.shape.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.f32.subarray(0, this.count * FPV), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(sh.aPos); gl.vertexAttribPointer(sh.aPos, 2, gl.FLOAT, false, s, 0);
    gl.enableVertexAttribArray(sh.aLocal); gl.vertexAttribPointer(sh.aLocal, 2, gl.FLOAT, false, s, 8);
    gl.enableVertexAttribArray(sh.aColor); gl.vertexAttribPointer(sh.aColor, 4, gl.FLOAT, false, s, 16);
    gl.enableVertexAttribArray(sh.aMeta); gl.vertexAttribPointer(sh.aMeta, 4, gl.FLOAT, false, s, 32);
    gl.enableVertexAttribArray(sh.aExtra); gl.vertexAttribPointer(sh.aExtra, 2, gl.FLOAT, false, s, 48);
    gl.uniform2f(sh.uRes, this.bufW, this.bufH);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
  };

  /* Voile sombre percé de lumières (mode nuit). lights = [[x, y, rayon], ...] en unités monde. */
  Renderer.prototype.drawDark = function (lights, darkness) {
    var gl = this.gl, d = this.dk;
    var arr = new Float32Array(18), i, L;
    for (i = 0; i < 6; i++) {
      L = lights[i];
      if (L) { arr[i * 3] = L[0]; arr[i * 3 + 1] = L[1]; arr[i * 3 + 2] = L[2]; }
    }
    gl.useProgram(this.dark.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bgBuf);
    gl.enableVertexAttribArray(d.aPos);
    gl.vertexAttribPointer(d.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(d.uRes, this.bufW, this.bufH);
    gl.uniform2f(d.uOffset, this.offX, this.offY);
    gl.uniform1f(d.uZoom, this.zoom);
    gl.uniform1f(d.uDark, darkness);
    gl.uniform3fv(d.uLights, arr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enableVertexAttribArray(this.bg.aPos);
  };

  C.Renderer = Renderer;
})();
