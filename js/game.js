/* Chantier 7 — Opération évacuation : jeu complet, sans bibliothèque externe. */
(function () {
  'use strict';
  var C = window.Chantier, W = C.WORLD, T = C.TOOLS, P = C.PALETTE;
  var TAU = Math.PI * 2, PI = Math.PI, SQRT2 = Math.SQRT2;

  /* ---------- Petits utilitaires ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function fmtTime(sec) {
    if (sec === null || sec === undefined || !isFinite(sec)) return '—';
    sec = Math.max(0, sec);
    var m = Math.floor(sec / 60), s = sec - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  function formatCd(v) {
    if (v >= 10) return Math.ceil(v) + ' s';
    return (Math.ceil(v * 10) / 10).toFixed(1).replace('.', ',') + ' s';
  }
  function storeGet(key, fallback) {
    try { var v = window.localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function storeSet(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* stockage indisponible */ }
  }
  /* Meilleur temps : un record par niveau et par mode. */
  function bestKey() {
    var lv = G.level, m = G.mode || 'normal';
    var k = 'chantier7.best.v1';
    if (m !== 'normal') k += '.m.' + m;
    if (lv && lv.key !== 'classique') k += '.' + lv.key;
    return k;
  }
  function loadBest() {
    var v = parseFloat(storeGet(bestKey(), ''));
    return isFinite(v) && v > 0 ? v : null;
  }

  /* ---------- Modes de jeu ---------- */
  function usesPoint(id) {
    return G.mode === 'curseur' || T[id].target === 'point';
  }
  function toolRadius(id) {
    return (G.mode === 'nuit' && id === 'megaphone') ? C.NIGHT_MEGAPHONE_RADIUS : T[id].radius;
  }
  function stockLeft(id) {
    return (C.STOCK[id] || 0) - G.uses[id];
  }
  function isBanned(id) {
    return G.mode === 'sansbruit' && (id === 'megaphone' || id === 'whistle');
  }
  function planWaves(n) {
    if (n <= 2) return [n];
    if (n <= 5) { var a = Math.ceil(n / 2); return [a, n - a]; }
    var base = Math.floor(n / 3), rem = n % 3, w = [base, base, base];
    for (var i = 0; i < rem; i++) w[i]++;
    return w;
  }

  var canvas, renderer, nav, dom = {};
  var G = {
    state: 'intro', time: 0, visualTime: 0, finalTime: 0, endTimer: 0, winConfetti: 0,
    selected: 'megaphone',
    cooldown: { megaphone: 0, beacon: 0, coffee: 0, whistle: 0 },
    uses: { megaphone: 0, beacon: 0, coffee: 0, whistle: 0 },
    beacons: [], cafes: [], pulses: [], particles: [],
    npcs: [], player: { x: 7.8, y: 9.75, aim: 0, walk: 0, moving: false },
    keys: Object.create(null),
    mouse: { x: 0, y: 0, inside: false, overUI: false },
    cam: { z: 30, ox: 0, oy: 0, dpr: 1 },
    evac: 0, best: null, newRecord: false, nextId: 1, coffeeSweep: 0,
    mode: 'normal', wave: 0, wavePlan: [],
    level: null,
    labelEls: [], labelById: {}
  };

  /* ============================================================
     DESSIN DU PLAN
     ============================================================ */
  function hatch(r, x1, y1, x2, y2, spacing, width, opts) {
    for (var c = x1 - y2 + spacing * 0.5; c < x2 - y1; c += spacing) {
      var xa = Math.max(x1, c + y1), xb = Math.min(x2, c + y2);
      if (xb - xa > 0.04) r.line(xa, xa - c, xb, xb - c, width, opts);
    }
  }

  function propGeom(p) {
    if (p.cx !== undefined) return { cx: p.cx, cy: p.cy, w: p.r * 2, h: p.r * 2 };
    return { cx: (p.x1 + p.x2) / 2, cy: (p.y1 + p.y2) / 2, w: p.x2 - p.x1, h: p.y2 - p.y1 };
  }

  function drawProp(r, p) {
    var g = propGeom(p), cx = g.cx, cy = g.cy, w = g.w, h = g.h;
    var solid = p.solid;
    var shadowOpts = { color: '#00101c', alpha: 0.4, radius: 0.08 };

    if (p.type === 'cone') {
      r.circle(cx + 0.04, cy + 0.08, p.r * 1.08, { color: '#00101c', alpha: 0.32 });
      r.circle(cx, cy, p.r, { color: '#ff8c42', alpha: 0.95, outline: 0.035, outlineColor: '#06151f' });
      // contour sombre via un anneau, puis bande claire
      r.ring(cx, cy, p.r, 0.055, { color: '#ffd9b3', alpha: 0.9 });
      r.circle(cx, cy, p.r * 0.42, { color: '#ffe3c2', alpha: 0.95 });
      return;
    }
    if (p.type === 'plant') {
      r.circle(cx + 0.05, cy + 0.08, p.r * 1.05, { color: '#00101c', alpha: 0.35 });
      r.circle(cx, cy, p.r, { color: '#155a48', alpha: 0.95, outline: 0.045, outlineColor: '#8ce4bd' });
      r.line(cx - p.r * 0.55, cy, cx + p.r * 0.55, cy, 0.05, { color: '#8ce4bd', alpha: 0.5 });
      r.line(cx, cy - p.r * 0.55, cx, cy + p.r * 0.55, 0.05, { color: '#8ce4bd', alpha: 0.5 });
      r.circle(cx, cy, p.r * 0.22, { color: '#d4f6e7', alpha: 0.7 });
      return;
    }
    if (p.type === 'drum') {
      r.circle(cx + 0.05, cy + 0.08, p.r * 1.05, { color: '#00101c', alpha: 0.38 });
      r.circle(cx, cy, p.r, { color: '#1c4057', alpha: 0.95, outline: 0.04, outlineColor: '#ffcf88' });
      r.ring(cx, cy, p.r * 0.6, 0.04, { color: '#ffcf88', alpha: 0.55 });
      r.circle(cx, cy, p.r * 0.16, { color: '#ffcf88', alpha: 0.7 });
      return;
    }

    // Ombre commune des meubles rectangulaires
    if (solid) {
      if (p.type === 'tableRound') r.circle(cx + 0.06, cy + 0.09, p.r * 1.04, { color: '#00101c', alpha: 0.4 });
      else r.box(cx + 0.07, cy + 0.1, w, h, shadowOpts);
    }

    switch (p.type) {
      case 'table':
      case 'desk':
      case 'bench': {
        r.box(cx, cy, w, h, { color: '#14374d', alpha: 0.94, radius: 0.09, outline: 0.045, outlineColor: '#cfe6ec', outlineAlpha: 0.78 });
        if (w > 0.9 && h > 0.55) r.box(cx, cy, w - 0.2, h - 0.18, { color: '#8ab8cb', alpha: 0.2, radius: 0.05, stroke: 0.028 });
        var i, px, py, rr;
        if (p.decor === 'work') {
          r.circle(cx - w * 0.25, cy - h * 0.06, Math.min(0.085, h * 0.16), { color: '#ffd06a', alpha: 0.9 });
          r.line(cx - w * 0.08, cy + h * 0.15, cx + w * 0.07, cy - h * 0.17, 0.055, { color: '#b9deeb', alpha: 0.7 });
          r.box(cx + w * 0.25, cy - h * 0.02, 0.24, 0.17, { color: '#ff9b6a', alpha: 0.7, radius: 0.035, rotation: 0.18 });
          r.box(cx + w * 0.2, cy + h * 0.18, 0.17, 0.12, { color: '#d8edf2', alpha: 0.5, radius: 0.03, rotation: -0.2 });
        } else if (p.decor === 'meals') {
          var n = Math.max(2, Math.floor(w / 0.85));
          for (i = 0; i < n; i++) {
            px = cx - w * 0.5 + (i + 0.5) * (w / n);
            py = cy - h * 0.06;
            rr = Math.min(0.14, h * 0.27);
            r.circle(px, py, rr, { color: '#e6f3f3', alpha: 0.68 });
            r.ring(px, py, rr, 0.032, { color: '#ffcf7d', alpha: 0.8 });
            r.circle(px, py, rr * 0.28, { color: '#ffcf7d', alpha: 0.6 });
          }
        } else if (p.decor === 'papers') {
          r.box(cx - w * 0.22, cy + 0.01, w * 0.25, h * 0.42, { color: '#f2ead8', alpha: 0.62, radius: 0.025, rotation: -0.14 });
          r.box(cx - w * 0.16, cy - 0.03, w * 0.23, h * 0.38, { color: '#fff6e6', alpha: 0.55, radius: 0.025, rotation: 0.1 });
          r.line(cx + w * 0.12, cy + h * 0.12, cx + w * 0.34, cy + h * 0.12, 0.04, { color: '#9ec7d8', alpha: 0.55 });
          r.line(cx + w * 0.12, cy - h * 0.12, cx + w * 0.3, cy - h * 0.12, 0.04, { color: '#9ec7d8', alpha: 0.55 });
        } else if (p.decor === 'plain') {
          r.line(cx - w * 0.3, cy, cx + w * 0.3, cy, 0.035, { color: '#9cc5d6', alpha: 0.3 });
        }
        break;
      }
      case 'crate': {
        r.box(cx, cy, w, h, { color: '#8d582d', alpha: 0.94, radius: 0.07, outline: 0.05, outlineColor: '#ffd18b', outlineAlpha: 0.88 });
        r.box(cx, cy, w - 0.24, h - 0.24, { color: '#ffd18b', alpha: 0.3, radius: 0.025, stroke: 0.028 });
        r.line(cx - w * 0.5 + 0.15, cy - h * 0.5 + 0.15, cx + w * 0.5 - 0.15, cy + h * 0.5 - 0.15, 0.045, { color: '#ffe2ad', alpha: 0.45 });
        r.line(cx + w * 0.5 - 0.15, cy - h * 0.5 + 0.15, cx - w * 0.5 + 0.15, cy + h * 0.5 - 0.15, 0.045, { color: '#ffe2ad', alpha: 0.45 });
        break;
      }
      case 'pallet': {
        r.box(cx, cy, w, h, { color: '#1a3f56', alpha: 0.82, radius: 0.05, outline: 0.04, outlineColor: '#b8d9e6', outlineAlpha: 0.62 });
        if (w >= h) {
          r.line(cx - w * 0.5 + 0.1, cy - h * 0.2, cx + w * 0.5 - 0.1, cy - h * 0.2, 0.04, { color: '#cde6ee', alpha: 0.36 });
          r.line(cx - w * 0.5 + 0.1, cy + h * 0.2, cx + w * 0.5 - 0.1, cy + h * 0.2, 0.04, { color: '#cde6ee', alpha: 0.36 });
        } else {
          r.line(cx - w * 0.2, cy - h * 0.5 + 0.1, cx - w * 0.2, cy + h * 0.5 - 0.1, 0.04, { color: '#cde6ee', alpha: 0.36 });
        }
        r.box(cx, cy, 0.2, 0.15, { color: '#ff9b6a', alpha: 0.55, radius: 0.03 });
        break;
      }
      case 'shelf':
      case 'lockers':
      case 'cabinet': {
        var tall = h >= w, accent = p.type === 'shelf' ? '#ffd18b' : '#cfe6ec';
        r.box(cx, cy, w, h, { color: '#123348', alpha: 0.95, radius: 0.06, outline: 0.045, outlineColor: accent, outlineAlpha: 0.72 });
        var step = 0.46, len = tall ? h : w, pos;
        for (pos = -len / 2 + step; pos < len / 2 - 0.12; pos += step) {
          if (tall) r.line(cx - w * 0.5 + 0.08, cy + pos, cx + w * 0.5 - 0.08, cy + pos, 0.035, { color: accent, alpha: 0.36 });
          else r.line(cx + pos, cy - h * 0.5 + 0.08, cx + pos, cy + h * 0.5 - 0.08, 0.035, { color: accent, alpha: 0.36 });
        }
        if (p.type === 'lockers') {
          for (pos = -len / 2 + 0.23; pos < len / 2 - 0.1; pos += step) r.circle(cx + w * 0.26, cy + pos, 0.032, { color: '#cfe6ec', alpha: 0.75 });
        }
        break;
      }
      case 'counter': {
        r.box(cx, cy, w, h, { color: '#14374d', alpha: 0.95, radius: 0.08, outline: 0.045, outlineColor: '#cfe6ec', outlineAlpha: 0.75 });
        r.box(cx, cy, w - 0.2, h - 0.2, { color: '#8ab8cb', alpha: 0.2, radius: 0.045, stroke: 0.026 });
        r.circle(cx, cy - h * 0.24, 0.16, { color: '#0e293b', alpha: 0.9 });
        r.ring(cx, cy - h * 0.24, 0.16, 0.035, { color: '#a9d2e2', alpha: 0.65 });
        r.line(cx - w * 0.28, cy + h * 0.12, cx + w * 0.28, cy + h * 0.12, 0.035, { color: '#a9d2e2', alpha: 0.38 });
        r.line(cx - w * 0.28, cy + h * 0.28, cx + w * 0.28, cy + h * 0.28, 0.035, { color: '#a9d2e2', alpha: 0.38 });
        break;
      }
      case 'sofa': {
        r.box(cx, cy, w, h, { color: '#1d4860', alpha: 0.96, radius: 0.16, outline: 0.045, outlineColor: '#dcc8a9', outlineAlpha: 0.72 });
        r.box(cx - w * 0.235, cy + 0.02, w * 0.42, h - 0.26, { color: '#2b5f7a', alpha: 0.92, radius: 0.1, stroke: 0.03 });
        r.box(cx + w * 0.235, cy + 0.02, w * 0.42, h - 0.26, { color: '#2b5f7a', alpha: 0.92, radius: 0.1, stroke: 0.03 });
        break;
      }
      case 'tableRound': {
        r.circle(cx, cy, p.r, { color: '#15384d', alpha: 0.95, outline: 0.05, outlineColor: '#cfe6ec', outlineAlpha: 0.8 });
        r.ring(cx, cy, p.r * 0.68, 0.035, { color: '#8ab8cb', alpha: 0.42 });
        r.circle(cx, cy, p.r * 0.2, { color: '#ffcf7d', alpha: 0.7 });
        break;
      }
      case 'coffeeCorner': {
        r.box(cx, cy, w, h, { color: '#14374d', alpha: 0.95, radius: 0.09, outline: 0.045, outlineColor: '#ffd1ad', outlineAlpha: 0.78 });
        r.box(cx - w * 0.2, cy, w * 0.34, h * 0.5, { color: '#f5e8d6', alpha: 0.78, radius: 0.05 });
        r.ring(cx - w * 0.02, cy + 0.02, 0.085, 0.04, { color: '#f5e8d6', alpha: 0.78 });
        r.line(cx - w * 0.27, cy - h * 0.2, cx - w * 0.27, cy - h * 0.34, 0.032, { color: '#ffb38b', alpha: 0.65 });
        r.line(cx - w * 0.12, cy - h * 0.2, cx - w * 0.12, cy - h * 0.34, 0.032, { color: '#ffb38b', alpha: 0.65 });
        r.circle(cx + w * 0.27, cy, 0.08, { color: '#ffcf7d', alpha: 0.65 });
        break;
      }
      case 'barrier': {
        r.box(cx, cy, w, h, { color: '#0b2335', alpha: 0.95, radius: 0.06, outline: 0.04, outlineColor: '#ffd166', outlineAlpha: 0.85 });
        var count = Math.max(2, Math.floor(w / 0.27)), j, bx;
        for (j = 0; j < count; j++) {
          bx = cx - w * 0.5 + (j + 0.5) * (w / count);
          r.box(bx, cy, Math.min(0.15, w / count * 0.55), Math.max(0.1, h - 0.11), { color: '#ffd166', alpha: 0.86, radius: 0.03, rotation: 0.62 });
        }
        break;
      }
      case 'crane': {
        r.box(cx, cy, w, h, { color: '#0d2b3f', alpha: 0.96, radius: 0.12, outline: 0.055, outlineColor: '#ffd166', outlineAlpha: 0.85 });
        r.box(cx, cy, w - 0.34, h - 0.34, { color: '#ffd166', alpha: 0.3, radius: 0.04, stroke: 0.03 });
        r.line(cx - w * 0.32, cy - h * 0.32, cx + w * 0.32, cy + h * 0.32, 0.05, { color: '#ffd166', alpha: 0.55 });
        r.line(cx + w * 0.32, cy - h * 0.32, cx - w * 0.32, cy + h * 0.32, 0.05, { color: '#ffd166', alpha: 0.55 });
        break;
      }
      case 'office': {
        r.box(cx, cy, w, h, { color: '#10324a', alpha: 0.95, radius: 0.14, outline: 0.06, outlineColor: '#c5e6f0', outlineAlpha: 0.82 });
        r.box(cx, cy, w - 0.36, h - 0.36, { color: '#8ab8cb', alpha: 0.2, radius: 0.08, stroke: 0.03 });
        for (var k = 0; k < 3; k++) {
          r.box(cx - w * 0.24 + k * w * 0.24, cy - h * 0.28, w * 0.18, 0.34, { color: '#7fd6ff', alpha: 0.3, radius: 0.04, outline: 0.04, outlineColor: '#a9dcf0', outlineAlpha: 0.6 });
        }
        r.line(cx - w * 0.4, cy + h * 0.08, cx + w * 0.4, cy + h * 0.08, 0.035, { color: '#a9d2e2', alpha: 0.3 });
        r.line(cx + w * 0.26, cy + h * 0.1, cx + w * 0.26, cy + h * 0.42, 0.045, { color: '#ffd166', alpha: 0.62 });
        r.box(cx - w * 0.05, cy + h * 0.26, w * 0.52, h * 0.2, { color: '#0d2b3f', alpha: 0.75, radius: 0.05, stroke: 0.03 });
        break;
      }
    }
  }

  function drawCrane(r) {
    var cr = C.CRANE, bx = cr.baseX, by = cr.baseY;
    var dx = cr.tipX - bx, dy = cr.tipY - by, len = Math.sqrt(dx * dx + dy * dy);
    var ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    var side, i, t, px, py, tx, ty, last = null;
    // ombre de la flèche
    r.line(bx + 0.1, by + 0.16, cr.tipX + 0.1, cr.tipY + 0.16, 0.14, { color: '#00101c', alpha: 0.24 });
    // poutres parallèles
    for (side = -1; side <= 1; side += 2) {
      r.line(bx + nx * 0.11 * side, by + ny * 0.11 * side, cr.tipX + nx * 0.11 * side, cr.tipY + ny * 0.11 * side, 0.048, { color: '#b8dfee', alpha: 0.5 });
    }
    // treillis
    var steps = Math.floor(len / 0.58);
    for (i = 1; i <= steps; i++) {
      t = i / steps;
      side = (i % 2) ? -1 : 1;
      px = bx + dx * t + nx * 0.11 * side; py = by + dy * t + ny * 0.11 * side;
      if (last) r.line(last[0], last[1], px, py, 0.032, { color: '#b8dfee', alpha: 0.34 });
      last = [px, py];
    }
    // contre-flèche et contrepoids
    var cdx = cr.counterX - bx, cdy = cr.counterY - by, clen = Math.sqrt(cdx * cdx + cdy * cdy);
    var cux = cdx / clen, cuy = cdy / clen;
    r.line(bx, by, cr.counterX, cr.counterY, 0.1, { color: '#b8dfee', alpha: 0.5 });
    r.box(bx + cdx * 0.84, by + cdy * 0.84, 0.55, 0.4, { color: '#0d2b3f', alpha: 0.9, radius: 0.06, rotation: Math.atan2(cdy, cdx), outline: 0.045, outlineColor: '#ffd166', outlineAlpha: 0.7 });
    // chariot et crochet
    tx = bx + dx * cr.trolleyT; ty = by + dy * cr.trolleyT;
    r.line(tx, ty, tx + 0.34, ty + 0.62, 0.03, { color: '#d4ebf3', alpha: 0.55 });
    r.ring(tx + 0.34, ty + 0.65, 0.1, 0.045, { color: '#ffd166', alpha: 0.8 });
    r.box(tx, ty, 0.46, 0.32, { color: '#ffd166', alpha: 0.88, radius: 0.07, rotation: Math.atan2(dy, dx), outline: 0.04, outlineColor: '#10293a', outlineAlpha: 0.6 });
    r.circle(tx, ty, 0.09, { color: '#10293a', alpha: 0.85 });
    // mât
    r.circle(bx, by, 0.4, { color: '#ffd166', alpha: 0.92, outline: 0.055, outlineColor: '#081b2a' });
    r.ring(bx, by, 0.27, 0.04, { color: '#10293a', alpha: 0.55 });
    r.circle(bx, by, 0.12, { color: '#10293a', alpha: 0.9 });
  }

  function drawStatic(r) {
    var i, s = C.SAFE, cr = C.CRANE;

    // 1. Point de rassemblement : fond + hachures
    r.boxR(s.x1, s.y1, s.x2, s.y2, { color: '#3be394', alpha: 0.065, radius: 0.16 });
    hatch(r, s.x1 + 0.2, s.y1 + 0.2, s.x2 - 0.2, s.y2 - 0.2, 0.46, 0.05, { color: '#69e3aa', alpha: 0.11 });

    // 2. Sols du bâtiment
    for (i = 0; i < C.FLOORS.length; i++) {
      var f = C.FLOORS[i];
      r.boxR(f.x1, f.y1, f.x2, f.y2, { color: f.color, alpha: f.alpha, radius: 0 });
    }

    // 3. Murs : ombre portée puis trait clair
    for (i = 0; i < C.WALLS.length; i++) {
      var wl = C.WALLS[i];
      r.boxR(wl.x1 + 0.07, wl.y1 + 0.1, wl.x2 + 0.07, wl.y2 + 0.1, { color: '#00101c', alpha: 0.45, radius: 0.06 });
    }
    for (i = 0; i < C.WALLS.length; i++) {
      var wm = C.WALLS[i];
      r.boxR(wm.x1, wm.y1, wm.x2, wm.y2, { color: '#d8eaee', alpha: 0.96, radius: 0.055 });
    }
    // liseré lumineux sur les grands murs
    var B = C.BUILDING;
    r.line(B.x1, B.y1 - 0.14, B.x2, B.y1 - 0.14, 0.035, { color: '#ffffff', alpha: 0.4 });
    r.line(B.x1 - 0.14, B.y1, B.x1 - 0.14, B.y2, 0.035, { color: '#ffffff', alpha: 0.25 });

    // 4. Portes intérieures : passage, vantail ouvert, arc de débattement
    for (i = 0; i < C.DOORS.length; i++) {
      var d = C.DOORS[i], R = d.x2 - d.x1;
      r.line(d.x1, d.wallY, d.x2, d.wallY, 0.075, { color: '#ffd166', alpha: 0.55 });
      r.circle(d.x1, d.hingeY, 0.075, { color: '#ffd166', alpha: 0.85 });
      r.circle(d.x2, d.hingeY, 0.06, { color: '#ffd166', alpha: 0.7 });
      if (d.dir === 'north') {
        r.line(d.x1, d.hingeY, d.x1, d.hingeY - R, 0.065, { color: '#ffd166', alpha: 0.5 });
        r.arc(d.x1, d.hingeY, R, -PI / 2, 0, 0.036, { color: '#ffd166', alpha: 0.3 });
      } else {
        r.line(d.x1, d.hingeY, d.x1, d.hingeY + R, 0.065, { color: '#ffd166', alpha: 0.5 });
        r.arc(d.x1, d.hingeY, R, 0, PI / 2, 0.036, { color: '#ffd166', alpha: 0.3 });
      }
    }

    // 5. Sorties : seuils, battants ouverts et chevrons
    for (i = 0; i < C.EXITS.length; i++) {
      var ex = C.EXITS[i], ecx, ecy;
      if (ex.side === 'east') {
        ecy = (ex.y1 + ex.y2) / 2;
        r.boxR(ex.x1 - 0.07, ex.y1, ex.x2 + 0.1, ex.y2, { color: '#ffd166', alpha: 0.28, radius: 0.03 });
        r.line(ex.x2, ex.y1, ex.x2 + 1.4, ex.y1, 0.07, { color: '#ffd166', alpha: 0.5 });
        r.arc(ex.x2, ex.y1, 1.4, 0, PI / 2, 0.038, { color: '#ffd166', alpha: 0.3 });
        r.line(ex.x2, ex.y2, ex.x2 + 1.4, ex.y2, 0.07, { color: '#ffd166', alpha: 0.5 });
        r.arc(ex.x2, ex.y2, 1.4, -PI / 2, 0, 0.038, { color: '#ffd166', alpha: 0.3 });
        r.circle(ex.x2, ex.y1, 0.075, { color: '#ffd166', alpha: 0.85 });
        r.circle(ex.x2, ex.y2, 0.075, { color: '#ffd166', alpha: 0.85 });
        [ex.x2 + 0.55, ex.x2 + 0.92].forEach(function (ax) {
          r.line(ax - 0.15, ecy - 0.23, ax + 0.09, ecy, 0.075, { color: '#ffcf70', alpha: 0.86 });
          r.line(ax + 0.09, ecy, ax - 0.15, ecy + 0.23, 0.075, { color: '#ffcf70', alpha: 0.86 });
        });
      } else {
        ecx = (ex.x1 + ex.x2) / 2;
        r.boxR(ex.x1, ex.y1 - 0.07, ex.x2, ex.y2 + 0.1, { color: '#ffd166', alpha: 0.28, radius: 0.03 });
        r.line(ex.x1, ex.y2, ex.x1, ex.y2 + 1.7, 0.07, { color: '#ffd166', alpha: 0.5 });
        r.arc(ex.x1, ex.y2, 1.7, 0, PI / 2, 0.038, { color: '#ffd166', alpha: 0.3 });
        r.line(ex.x2, ex.y2, ex.x2, ex.y2 + 1.7, 0.07, { color: '#ffd166', alpha: 0.5 });
        r.arc(ex.x2, ex.y2, 1.7, PI / 2, PI, 0.038, { color: '#ffd166', alpha: 0.3 });
        r.circle(ex.x1, ex.y2, 0.075, { color: '#ffd166', alpha: 0.85 });
        r.circle(ex.x2, ex.y2, 0.075, { color: '#ffd166', alpha: 0.85 });
        [ex.y2 + 0.46, ex.y2 + 0.8].forEach(function (ay) {
          r.line(ecx - 0.24, ay - 0.13, ecx, ay + 0.1, 0.075, { color: '#ffcf70', alpha: 0.86 });
          r.line(ecx, ay + 0.1, ecx + 0.24, ay - 0.13, 0.075, { color: '#ffcf70', alpha: 0.86 });
        });
      }
    }

    // 6. Mobilier et installations
    for (i = 0; i < C.PROPS.length; i++) drawProp(r, C.PROPS[i]);

    // 7. Grue au-dessus du chantier
    drawCrane(r);

    // 8. Cadre du point de rassemblement et coins
    r.frame(s.x1, s.y1, s.x2, s.y2, 0.055, { color: '#7df0b0', alpha: 0.72, radius: 0.16 });
    var L = 0.75, cc = '#a8f7cb', cw = 0.12, ca = 0.95;
    r.line(s.x1, s.y1 + L, s.x1, s.y1, cw, { color: cc, alpha: ca, cap: false }); r.line(s.x1, s.y1, s.x1 + L, s.y1, cw, { color: cc, alpha: ca, cap: false });
    r.line(s.x2 - L, s.y1, s.x2, s.y1, cw, { color: cc, alpha: ca, cap: false }); r.line(s.x2, s.y1, s.x2, s.y1 + L, cw, { color: cc, alpha: ca, cap: false });
    r.line(s.x1, s.y2 - L, s.x1, s.y2, cw, { color: cc, alpha: ca, cap: false }); r.line(s.x1, s.y2, s.x1 + L, s.y2, cw, { color: cc, alpha: ca, cap: false });
    r.line(s.x2 - L, s.y2, s.x2, s.y2, cw, { color: cc, alpha: ca, cap: false }); r.line(s.x2, s.y2, s.x2, s.y2 - L, cw, { color: cc, alpha: ca, cap: false });
    r.boxR(s.x1 + 0.18, s.y1 + 0.18, s.x2 - 0.18, s.y2 - 0.18, { color: '#8ef0b8', alpha: 0.22, radius: 0.1, stroke: 0.03 });

    // 9. Cotation du bâtiment
    var dim = { color: '#9ec9dd', alpha: 0.36 };
    var dx1 = B.x1 - 0.28, dx2 = B.x2 + 0.28, dy1 = B.y1 - 0.28, dy2 = B.y2 + 0.28;
    var dyTop = B.y1 - 0.72, dxLeft = B.x1 - 0.96;
    r.line(dx1, dyTop, dx2, dyTop, 0.026, dim);
    r.line(dx1, dyTop - 0.16, dx1, dyTop + 0.18, 0.045, { color: '#9ec9dd', alpha: 0.6 });
    r.line(dx2, dyTop - 0.16, dx2, dyTop + 0.18, 0.045, { color: '#9ec9dd', alpha: 0.6 });
    [0.25, 0.5, 0.75].forEach(function (k) { var tx = dx1 + (dx2 - dx1) * k; r.line(tx, dyTop - 0.06, tx, dyTop + 0.07, 0.035, { color: '#9ec9dd', alpha: 0.42 }); });
    r.line(dxLeft, dy1, dxLeft, dy2, 0.026, dim);
    r.line(dxLeft - 0.14, dy1, dxLeft + 0.18, dy1, 0.045, { color: '#9ec9dd', alpha: 0.6 });
    r.line(dxLeft - 0.14, dy2, dxLeft + 0.18, dy2, 0.045, { color: '#9ec9dd', alpha: 0.6 });
    var cf = C.FLOORS[2];
    [cf.y1 - 0.14, cf.y2 + 0.14].forEach(function (ty) { r.line(dxLeft - 0.05, ty, dxLeft + 0.08, ty, 0.035, { color: '#9ec9dd', alpha: 0.42 }); });

    // 10. Rose des vents
    r.ring(1.55, 1.55, 0.33, 0.035, { color: '#a9d3e5', alpha: 0.5 });
    r.line(1.55, 1.82, 1.55, 1.3, 0.05, { color: '#d6edf5', alpha: 0.72 });
    r.line(1.55, 1.3, 1.42, 1.5, 0.05, { color: '#d6edf5', alpha: 0.72 });
    r.line(1.55, 1.3, 1.68, 1.5, 0.05, { color: '#d6edf5', alpha: 0.72 });
    r.line(1.25, 1.55, 1.85, 1.55, 0.03, { color: '#a9d3e5', alpha: 0.4 });

    // 11. Limite de chantier
    r.frame(0.55, 0.55, 34.45, 21.45, 0.035, { color: '#8fc7e8', alpha: 0.26, radius: 0.18 });
    [[0.55, 0.55], [34.45, 0.55], [0.55, 21.45], [34.45, 21.45]].forEach(function (c) {
      r.circle(c[0], c[1], 0.09, { color: '#b9dcec', alpha: 0.45 });
    });
  }

  /* ============================================================
     ÉTAT, OUVRIERS ET TECHNIQUES
     ============================================================ */
  function rand(a, b) { return a + Math.random() * (b - a); }

  function makeNpc(def, idx, plan) {
    var wave = 0, cum = 0, i;
    if (plan) for (i = 0; i < plan.length; i++) { cum += plan[i]; if (idx < cum) { wave = i; break; } }
    var npc = {
      id: def.id, name: def.name, idx: idx, room: def.room, hat: def.hat,
      x: def.x, y: def.y, homeX: def.homeX, homeY: def.homeY,
      speed: def.speed, lureSpeed: def.lureSpeed, evacSpeed: C.EVAC_SPEED + (idx % 4) * 0.06,
      state: 'working', path: [], lure: null, lureKind: null, bubble: null,
      idleTimer: 0, waitTimer: rand(0.3, 1.8), walkPhase: rand(0, TAU), faceIdle: rand(0, TAU),
      moving: false, caffeinated: false, slot: C.SLOTS[idx % C.SLOTS.length], retry: 0,
      reaction: 0, wave: wave, followTimer: 0
    };
    if (G.mode === 'vagues' && wave > 0) npc.state = 'waiting';
    if (G.mode === 'escorte') {
      npc.state = 'escort';
      npc.speed = C.ESCORT_SPEED;
      npc.bubble = { type: 'question', age: 0, ttl: 1.35, persistent: true };
    }
    return npc;
  }

  function isLureable(npc) {
    return npc.state === 'working' || npc.state === 'lured' || npc.state === 'idle' || npc.state === 'returning';
  }

  function setBubble(npc, type, persistent, ttl) {
    npc.bubble = { type: type, age: 0, ttl: ttl || 1.35, persistent: !!persistent };
  }

  function activeBeacons() {
    var n = 0;
    for (var i = 0; i < G.beacons.length; i++) if (!G.beacons[i].dead) n++;
    return n;
  }

  /* Cibles du mégaphone : portée + ligne de vue sonore depuis le point visé. */
  function megaphoneTargets(tx, ty) {
    var out = [], rad = toolRadius('megaphone'), i, n;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (!isLureable(n)) continue;
      if (dist(tx, ty, n.x, n.y) > rad) continue;
      if (!nav.hasLOS(tx, ty, n.x, n.y)) continue;
      out.push(n);
    }
    return out;
  }

  function whistleTargets(tx, ty) {
    var out = [], rad = toolRadius('whistle'), i, n;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (!isLureable(n)) continue;
      if (dist(tx, ty, n.x, n.y) > rad) continue;
      if (!nav.hasLOS(tx, ty, n.x, n.y)) continue;
      out.push(n);
    }
    return out;
  }

  /* Installe un leurre (point, balise ou café) sur un ouvrier. */
  function applyLure(npc, kind, x, y, entity, bubbleType, persistent, expireAt) {
    if (!isLureable(npc)) return false;
    var path = nav.findPath(npc.x, npc.y, x, y);
    if (!path || !path.length) return false;
    npc.state = 'lured';
    npc.lure = { kind: kind, x: x, y: y, entity: entity || null, expireAt: expireAt || 0 };
    npc.lureKind = kind;
    npc.path = path;
    npc.idleTimer = 0;
    setBubble(npc, bubbleType, persistent, 1.35);
    return true;
  }

  function resetToIdle(npc) {
    if (npc.state === 'evacuating' || npc.state === 'safe') return;
    if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); return; }
    npc.state = 'idle';
    npc.idleTimer = 2.15;
    npc.path = [];
    npc.lure = null;
    npc.lureKind = null;
    setBubble(npc, 'question', true);
  }

  function dropLure(npc) {
    npc.lure = null;
    npc.lureKind = null;
    npc.path = [];
    resetToIdle(npc);
  }

  function arriveLure(npc) {
    var lure = npc.lure;
    npc.lure = null;
    npc.lureKind = null;
    npc.path = [];
    if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); return; }
    if (lure && lure.kind === 'coffee') { caffeinate(npc); return; }
    resetToIdle(npc);
  }

  function startEvacuating(npc) {
    if (npc.state === 'evacuating' || npc.state === 'safe') return;
    npc.state = 'evacuating';
    npc.lure = null;
    npc.lureKind = null;
    npc.bubble = null;
    npc.path = nav.findPath(npc.x, npc.y, npc.slot.x, npc.slot.y) || [];
    npc.retry = 0.4;
    spawnBurst(npc.x, npc.y, { count: 5, colors: ['#c3f7dc', '#78e3ad'], speed: 0.7, life: 0.5, size: 0.05 });
  }

  function caffeinate(npc) {
    if (npc.state === 'evacuating' || npc.state === 'safe') return;
    npc.caffeinated = true;
    npc.lure = null;
    npc.lureKind = null;
    npc.state = 'evacuating';
    npc.path = nav.findPath(npc.x, npc.y, npc.slot.x, npc.slot.y) || [];
    npc.retry = 0.4;
    setBubble(npc, 'coffee', false, 1.6);
    spawnBurst(npc.x, npc.y, { count: 12, colors: ['#ff9b6a', '#ffd166', '#fff3dd'], speed: 1.2, life: 0.7, size: 0.07 });
    C.Sound.coffeePickup();
    toast(npc.name + ' a pris son café et file vers la sortie.', 'coffee');
  }

  function reachSafe(npc) {
    if (npc.state === 'safe') return;
    npc.state = 'safe';
    npc.x = npc.slot.x; npc.y = npc.slot.y;
    npc.path = []; npc.lure = null; npc.lureKind = null; npc.moving = false;
    setBubble(npc, 'check', true);
    G.evac++;
    updateEvacUI();
    C.Sound.evacuated(G.evac);
    spawnBurst(npc.x, npc.y, { count: 16, colors: ['#78e3ad', '#ffd166', '#f4fbff'], speed: 2.1, life: 0.9, size: 0.075, gravity: 1.4 });
    toast(npc.name + ' est en sécurité · ' + G.evac + ' / ' + G.npcs.length, 'success');
    if (G.evac >= G.npcs.length) endGame();
  }

  /* Mode vagues : active la vague suivante quand la vague en cours est évacuée. */
  function checkWaveAdvance() {
    var waiting = 0, allSafe = true, i, n;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (n.state === 'waiting') waiting++;
      else if (n.state !== 'safe') allSafe = false;
    }
    if (!waiting || !allSafe) return;
    G.wave++;
    var activated = 0;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (n.state === 'waiting' && n.wave === G.wave) {
        n.state = 'working';
        n.waitTimer = rand(0.4, 1.6);
        n.path = [];
        activated++;
        spawnBurst(n.x, n.y, { count: 10, colors: ['#ffd166', '#fff3dd', '#62d9ff'], speed: 1.1, life: 0.6, size: 0.06 });
        setBubble(n, 'question', false, 1.2);
      }
    }
    if (activated) {
      C.Sound.select();
      toast('Vague ' + (G.wave + 1) + ' / ' + G.wavePlan.length + ' : ' + activated +
        (activated > 1 ? ' ouvriers entrent' : ' ouvrier entre') + ' dans le bâtiment.', 'warn');
      updateEvacUI();
    }
  }

  function walkPath(npc, dt, speed) {
    var remaining = speed * dt, guard = 0;
    while (remaining > 0 && npc.path.length && guard++ < 24) {
      var p = npc.path[0];
      var dx = p.x - npc.x, dy = p.y - npc.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-4) { npc.path.shift(); continue; }
      npc.faceIdle = Math.atan2(dy, dx);
      if (d <= remaining) {
        npc.x = p.x; npc.y = p.y;
        remaining -= d;
        npc.path.shift();
      } else {
        npc.x += (dx / d) * remaining;
        npc.y += (dy / d) * remaining;
        remaining = 0;
      }
    }
  }

  function chooseWorkTarget(npc) {
    var room = C.ROOMS[npc.room], tx = npc.homeX, ty = npc.homeY, tries, nw;
    for (tries = 0; tries < 12; tries++) {
      var rx, ry;
      if (Math.random() < 0.4) { rx = npc.homeX + rand(-0.55, 0.55); ry = npc.homeY + rand(-0.55, 0.55); }
      else { rx = rand(room.x1 + 0.5, room.x2 - 0.5); ry = rand(room.y1 + 0.5, room.y2 - 0.5); }
      nw = nav.nearestWalkable(rx, ry, 10);
      if (!nw) continue;
      if (!C.insideBuilding(nw.x, nw.y)) continue;
      if (dist(nw.x, nw.y, npc.homeX, npc.homeY) > 2.9) continue;
      if (dist(nw.x, nw.y, npc.x, npc.y) < 0.45) continue;
      tx = nw.x; ty = nw.y;
      break;
    }
    var path = nav.findPath(npc.x, npc.y, tx, ty);
    if (path && path.length) npc.path = path;
    else npc.waitTimer = 0.35;
  }

  function updateNpc(npc, dt) {
    if (npc.bubble) {
      npc.bubble.age += dt;
      if (!npc.bubble.persistent && npc.bubble.age >= npc.bubble.ttl) npc.bubble = null;
    }
    npc.moving = false;
    var lure, path, fp;

    switch (npc.state) {
      case 'waiting':
        break;

      case 'escort': {
        if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); break; }
        var ed = dist(npc.x, npc.y, G.player.x, G.player.y);
        if (ed > 1.15) {
          npc.followTimer = (npc.followTimer || 0) - dt;
          if (!npc.path.length || npc.followTimer <= 0) {
            var ep = nav.findPath(npc.x, npc.y, G.player.x, G.player.y);
            if (ep && ep.length) npc.path = ep;
            npc.followTimer = 0.25;
          }
          if (npc.path.length) {
            walkPath(npc, dt, npc.speed);
            npc.walkPhase += dt * npc.speed * 6.4;
            npc.moving = true;
          }
        } else {
          npc.path = [];
          npc.faceIdle = Math.atan2(G.player.y - npc.y, G.player.x - npc.x);
        }
        if (!C.insideBuilding(npc.x, npc.y)) startEvacuating(npc);
        break;
      }

      case 'working':
        if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); break; }
        if (npc.path.length) {
          walkPath(npc, dt, npc.speed);
          npc.walkPhase += dt * npc.speed * 6.4;
          npc.moving = true;
          if (!npc.path.length) npc.waitTimer = rand(1.2, 3.0);
        } else {
          npc.waitTimer -= dt;
          npc.faceIdle += dt * 0.15;
          if (npc.waitTimer <= 0) {
            chooseWorkTarget(npc);
            npc.waitTimer = rand(1.8, 3.8);
          }
        }
        break;

      case 'lured':
        lure = npc.lure;
        if (!lure) { resetToIdle(npc); break; }
        if (lure.entity && lure.entity.dead) { dropLure(npc); break; }
        if (lure.expireAt && G.time >= lure.expireAt) { dropLure(npc); break; }
        if (!npc.path.length) { arriveLure(npc); break; }
        walkPath(npc, dt, lure.kind === 'whistle' ? C.FLEE_SPEED : npc.lureSpeed);
        npc.walkPhase += dt * (lure.kind === 'whistle' ? C.FLEE_SPEED : npc.lureSpeed) * 6.6;
        npc.moving = true;
        if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); break; }
        if (lure.kind === 'coffee' && dist(npc.x, npc.y, lure.x, lure.y) <= C.COFFEE_ARRIVE) { caffeinate(npc); break; }
        if (!npc.path.length) arriveLure(npc);
        break;

      case 'idle':
        if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); break; }
        npc.idleTimer -= dt;
        if (npc.idleTimer <= 0) {
          npc.bubble = null;
          path = nav.findPath(npc.x, npc.y, npc.homeX, npc.homeY);
          if (path && path.length) {
            npc.state = 'returning';
            npc.path = path;
          } else {
            npc.state = 'working';
            npc.waitTimer = 0.4;
          }
        }
        break;

      case 'returning':
        if (!C.insideBuilding(npc.x, npc.y)) { startEvacuating(npc); break; }
        if (npc.path.length) {
          walkPath(npc, dt, npc.speed);
          npc.walkPhase += dt * npc.speed * 6.4;
          npc.moving = true;
          if (!npc.path.length) { npc.state = 'working'; npc.waitTimer = rand(0.8, 1.8); }
        } else {
          npc.state = 'working';
          npc.waitTimer = rand(0.6, 1.4);
        }
        break;

      case 'evacuating':
        if (npc.path.length) {
          walkPath(npc, dt, npc.evacSpeed);
          npc.walkPhase += dt * npc.evacSpeed * 6.6;
          npc.moving = true;
        } else {
          npc.retry = (npc.retry || 0) - dt;
          if (npc.retry <= 0) {
            fp = nav.findPath(npc.x, npc.y, npc.slot.x, npc.slot.y);
            npc.path = fp || [];
            npc.retry = 0.5;
          }
        }
        if (dist(npc.x, npc.y, npc.slot.x, npc.slot.y) <= 0.3) reachSafe(npc);
        else if (!npc.path.length && dist(npc.x, npc.y, npc.slot.x, npc.slot.y) < 0.8) reachSafe(npc);
        break;

      case 'safe':
        break;
    }
  }

  /* ============================================================
     DÉCLENCHEMENT DES TECHNIQUES
     ============================================================ */
  function updateEntities(dt) {
    var i, e;
    for (i = 0; i < G.beacons.length; i++) {
      e = G.beacons[i];
      if (!e.dead) { e.life -= dt; if (e.life <= 0) { e.life = 0; e.dead = true; } }
      else e.life -= dt;
    }
    for (i = 0; i < G.cafes.length; i++) {
      e = G.cafes[i];
      if (!e.dead) { e.life -= dt; if (e.life <= 0) { e.life = 0; e.dead = true; } }
      else e.life -= dt;
    }
    G.beacons = G.beacons.filter(function (b) { return !b.dead || b.life > -0.6; });
    G.cafes = G.cafes.filter(function (c) { return !c.dead || c.life > -0.6; });

    G.coffeeSweep -= dt;
    if (G.coffeeSweep <= 0) {
      G.coffeeSweep = 0.32;
      for (i = 0; i < G.cafes.length; i++) {
        if (!G.cafes[i].dead) sweepCoffee(G.cafes[i], false);
      }
    }
  }

  /* Le café attire les ouvriers sans leurre actif ; il ne vole pas une cible
     déjà en route vers un mégaphone, une balise ou un sifflet. */
  function sweepCoffee(cafe, force) {
    var tool = T.coffee, hit = 0, i, n;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (!isLureable(n)) continue;
      if (!force && n.state === 'lured') continue;
      if (dist(n.x, n.y, cafe.x, cafe.y) > tool.radius) continue;
      if (n.lure && n.lure.entity === cafe) continue;
      if (applyLure(n, 'coffee', cafe.x, cafe.y, cafe, 'coffee', true, 0)) hit++;
    }
    return hit;
  }

  function fireMegaphone(p) {
    var rad = toolRadius('megaphone'), targets = megaphoneTargets(p.x, p.y), hit = 0, i;
    G.pulses.push({ kind: 'megaphone', x: p.x, y: p.y, age: 0, dur: 0.62, radius: rad });
    for (i = 0; i < targets.length; i++) {
      if (applyLure(targets[i], 'megaphone', p.x, p.y, null, 'call', false, G.time + 6.5)) {
        hit++;
        spawnBurst(targets[i].x, targets[i].y, { count: 3, colors: ['#9fe8ff', '#ffffff'], speed: 0.6, life: 0.4, size: 0.05 });
      }
    }
    C.Sound.megaphone();
    toast(hit === 1 ? "1 ouvrier répond à l'appel." : hit + ' ouvriers répondent à l\'appel.', 'info');
  }

  function fireBeacon(p) {
    var tool = T.beacon;
    var b = { id: G.nextId++, x: p.x, y: p.y, life: tool.duration, maxLife: tool.duration, dead: false, phase: Math.random() * TAU };
    G.beacons.push(b);
    var hit = 0, i, n;
    for (i = 0; i < G.npcs.length; i++) {
      n = G.npcs[i];
      if (!isLureable(n)) continue;
      if (dist(n.x, n.y, b.x, b.y) > tool.radius) continue;
      if (applyLure(n, 'beacon', b.x, b.y, b, 'beacon', true, 0)) hit++;
    }
    G.pulses.push({ kind: 'place', x: b.x, y: b.y, age: 0, dur: 0.5, radius: 1.4, color: tool.color });
    spawnBurst(b.x, b.y, { count: 14, colors: ['#ffe08a', '#ffd166', '#fff7dd'], speed: 1.5, life: 0.75, size: 0.065 });
    C.Sound.beacon();
    toast('Balise posée : ' + (hit === 1 ? '1 ouvrier attiré.' : hit > 1 ? hit + ' ouvriers attirés.' : "personne à portée pour l'instant."), 'beacon');
  }

  function fireCoffee(p) {
    var tool = T.coffee;
    var c = { id: G.nextId++, x: p.x, y: p.y, life: tool.duration, maxLife: tool.duration, dead: false, phase: Math.random() * TAU };
    G.cafes.push(c);
    var hit = sweepCoffee(c, true);
    G.pulses.push({ kind: 'place', x: c.x, y: c.y, age: 0, dur: 0.5, radius: 1.5, color: tool.color });
    spawnBurst(c.x, c.y, { count: 14, colors: ['#ffb38b', '#ffd166', '#fff3dd'], speed: 1.5, life: 0.75, size: 0.065 });
    C.Sound.coffee();
    toast('Café installé : ' + (hit === 1 ? '1 ouvrier accourt.' : hit > 1 ? hit + ' ouvriers accourent.' : "personne à portée pour l'instant."), 'coffee');
  }

  function fireWhistle(p, targets) {
    var tool = T.whistle, rad = toolRadius('whistle'), cx = p.tx, cy = p.ty, hit = 0, i, n, dx, dy, d, fp;
    G.pulses.push({ kind: 'whistle', x: cx, y: cy, age: 0, dur: 0.42, radius: rad });
    for (i = 0; i < targets.length; i++) {
      n = targets[i];
      dx = n.x - cx; dy = n.y - cy; d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.001) { dx = Math.cos(n.faceIdle); dy = Math.sin(n.faceIdle); d = 1; }
      fp = nav.nearestWalkable(n.x + (dx / d) * 2.5, n.y + (dy / d) * 2.5, 22);
      if (fp && applyLure(n, 'whistle', fp.x, fp.y, null, 'whistle', false, G.time + 2.3)) {
        hit++;
        spawnBurst(n.x, n.y, { count: 4, colors: ['#ff8c8c', '#ffd0c4'], speed: 1.3, life: 0.35, size: 0.05 });
      }
    }
    C.Sound.whistle();
    toast(hit === 1 ? '1 ouvrier détale !' : hit + ' ouvriers détalent !', 'bad');
  }

  /* Aperçu de l'outil sélectionné.
     target 'self' : l'action se fait sur le joueur.
     target 'point' (ou mode au curseur) : l'action vise un lieu choisi au curseur. */
  function getPreview() {
    var id = G.selected, tool = T[id], mw = mouseWorld(), px = G.player.x, py = G.player.y;
    var self = !usesPoint(id);
    var rad = toolRadius(id);
    var tx = self ? px : mw.x, ty = self ? py : mw.y;
    var p = {
      id: id, tool: tool, self: self, x: tx, y: ty, tx: tx, ty: ty, mx: mw.x, my: mw.y, px: px, py: py,
      cd: G.cooldown[id], cooling: G.cooldown[id] > 0, valid: true, geomOk: true, placeOk: false,
      reason: '', note: '', targets: [], blockNoTargets: false, nearCount: 0, distance: 0
    };
    var i, n, escortMode = G.mode === 'escorte';

    if (G.mode === 'stock' && stockLeft(id) <= 0) {
      p.geomOk = false; p.reason = 'Stock épuisé';
    } else if (isBanned(id)) {
      p.geomOk = false; p.reason = 'Interdit en mode sans bruit';
    } else if (self) {
      p.placeOk = nav.walkable(px, py);
      if (!p.placeOk) {
        p.geomOk = false; p.reason = 'Place invalide';
      } else if (id === 'beacon' && activeBeacons() >= tool.maxActive) {
        p.geomOk = false; p.reason = '2 balises déjà actives';
      } else if (id === 'megaphone') {
        p.targets = megaphoneTargets(px, py);
        if (!p.targets.length) {
          if (escortMode) p.note = 'Il ne réagit pas aux techniques';
          else { p.blockNoTargets = true; p.reason = 'Aucun ouvrier ne vous entend'; }
        }
      } else if (id === 'whistle') {
        p.targets = whistleTargets(px, py);
        if (!p.targets.length) {
          if (escortMode) p.note = 'Il ne réagit pas aux techniques';
          else { p.blockNoTargets = true; p.reason = 'Aucun ouvrier à portée'; }
        }
      } else if (id === 'coffee') {
        for (i = 0; i < G.npcs.length; i++) {
          n = G.npcs[i];
          if (isLureable(n) && dist(px, py, n.x, n.y) <= rad) p.nearCount++;
        }
        if (!p.nearCount && !escortMode) p.note = 'Personne à proximité pour le moment';
      }
    } else {
      var onMap = isFinite(mw.x) && mw.x > 0.6 && mw.x < W.w - 0.6 && mw.y > 0.6 && mw.y < W.h - 0.6;
      p.placeOk = onMap && nav.walkable(mw.x, mw.y);
      if (!p.placeOk) {
        p.geomOk = false; p.reason = 'Placez le curseur sur le sol';
      } else {
        p.distance = dist(px, py, mw.x, mw.y);
        if (p.distance > tool.range) {
          p.geomOk = false; p.reason = 'Hors de portée';
        } else if (id === 'beacon' && activeBeacons() >= tool.maxActive) {
          p.geomOk = false; p.reason = '2 balises déjà actives';
        } else if (id === 'megaphone') {
          p.targets = megaphoneTargets(mw.x, mw.y);
          if (!p.targets.length) {
            if (escortMode) p.note = 'Il ne réagit pas aux techniques';
            else { p.blockNoTargets = true; p.reason = 'Aucun ouvrier ne vous entend'; }
          }
        } else if (id === 'whistle') {
          p.targets = whistleTargets(mw.x, mw.y);
          if (!p.targets.length) {
            if (escortMode) p.note = 'Il ne réagit pas aux techniques';
            else { p.blockNoTargets = true; p.reason = 'Aucun ouvrier à portée'; }
          }
        } else if (id === 'coffee') {
          for (i = 0; i < G.npcs.length; i++) {
            n = G.npcs[i];
            if (isLureable(n) && dist(mw.x, mw.y, n.x, n.y) <= rad) p.nearCount++;
          }
          if (!p.nearCount && !escortMode) p.note = 'Personne à proximité pour le moment';
        }
      }
    }
    if (p.cooling) { p.valid = false; p.reason = 'Recharge ' + formatCd(p.cd); }
    else if (!p.geomOk || p.blockNoTargets) p.valid = false;
    return p;
  }

  function useTool() {
    if (G.state !== 'playing') return;
    var p = getPreview();
    if (!p.valid) { C.Sound.error(); shakeHint(); return; }
    var id = p.id;
    if (G.mode !== 'stock') G.cooldown[id] = T[id].cooldown;
    G.uses[id]++;
    if (id === 'megaphone') fireMegaphone(p);
    else if (id === 'beacon') fireBeacon(p);
    else if (id === 'coffee') fireCoffee(p);
    else if (id === 'whistle') fireWhistle(p, p.targets);
    updateToolCards(true);
  }

  /* ============================================================
     PARTICULES, BOUCLE ET ENCHAÎNEMENT DE PARTIE
     ============================================================ */
  function spawnBurst(x, y, o) {
    var n = o.count || 8, colors = o.colors || [o.color || '#ffffff'];
    var speed = o.speed || 1, life = o.life || 0.6, size = o.size || 0.06;
    var gravity = o.gravity || 0, drag = o.drag === undefined ? 2.2 : o.drag;
    for (var i = 0; i < n; i++) {
      if (G.particles.length >= 420) break;
      var a = Math.random() * TAU, v = speed * rand(0.35, 1.0);
      G.particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: life * rand(0.65, 1.0), maxLife: life, gravity: gravity, drag: drag,
        size: size * rand(0.65, 1.15), color: colors[i % colors.length],
        rot: rand(0, TAU), vrot: rand(-5, 5), kind: o.kind || 'circle'
      });
    }
  }

  function updateParticles(dt) {
    var i, p, out = [];
    for (i = 0; i < G.particles.length; i++) {
      p = G.particles[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      p.vx *= Math.max(0, 1 - p.drag * dt);
      p.vy *= Math.max(0, 1 - p.drag * 0.35 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y > W.h + 1 || p.x < -1 || p.x > W.w + 1) continue;
      out.push(p);
    }
    G.particles = out;
  }

  function updatePulses(dt) {
    var out = [], i, p;
    for (i = 0; i < G.pulses.length; i++) {
      p = G.pulses[i]; p.age += dt;
      if (p.age < p.dur) out.push(p);
    }
    G.pulses = out;
  }

  var CONFETTI = ['#ffd166', '#62d9ff', '#ff8c42', '#78e3ad', '#fff3dd', '#ff9b6a'];
  function celebrate(dt) {
    var count = Math.max(1, Math.ceil(dt * 120)), i, x, y, vx, vy;
    for (i = 0; i < count; i++) {
      if (G.particles.length >= 420) break;
      if (Math.random() < 0.45) {
        x = rand(4, 32); y = rand(0.7, 2.2); vx = rand(-0.7, 0.7); vy = rand(1.1, 2.6);
      } else {
        x = rand(27.7, 33.1); y = rand(7.7, 13.2); vx = rand(-1.8, 1.8); vy = rand(-3.2, -1.1);
      }
      G.particles.push({
        x: x, y: y, vx: vx, vy: vy, life: rand(1.5, 2.7), maxLife: 2.7, gravity: 1.5, drag: 0.8,
        size: rand(0.065, 0.11), color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
        rot: rand(0, TAU), vrot: rand(-9, 9), kind: 'rect'
      });
    }
  }

  function updatePlayer(dt) {
    var k = G.keys, dx = 0, dy = 0, def = C.PLAYER_DEF, pl = G.player;
    if (k.KeyW || k.ArrowUp) dy -= 1;
    if (k.KeyS || k.ArrowDown) dy += 1;
    if (k.KeyA || k.ArrowLeft) dx -= 1;
    if (k.KeyD || k.ArrowRight) dx += 1;
    var len = Math.sqrt(dx * dx + dy * dy);
    pl.moving = len > 0;
    if (len > 0) {
      dx /= len; dy /= len;
      var stepLen = def.speed * dt;
      var res = nav.resolveCircle(pl.x + dx * stepLen, pl.y, def.radius);
      res = nav.resolveCircle(res.x, res.y + dy * stepLen, def.radius);
      pl.x = res.x; pl.y = res.y;
      pl.walk += dt * def.speed * 2.2;
    }
    var mw = mouseWorld();
    if (G.mouse.inside && isFinite(mw.x)) {
      var ax = mw.x - pl.x, ay = mw.y - pl.y;
      if (ax * ax + ay * ay > 0.0004) pl.aim = Math.atan2(ay, ax);
    }
  }

  function step(dt) {
    G.visualTime += dt;
    var i;
    if (G.state === 'playing') {
      G.time += dt;
      updatePlayer(dt);
      for (var id in G.cooldown) {
        if (G.cooldown[id] > 0) G.cooldown[id] = Math.max(0, G.cooldown[id] - dt);
      }
      updateEntities(dt);
      for (i = 0; i < G.npcs.length; i++) updateNpc(G.npcs[i], dt);
      if (G.mode === 'vagues') checkWaveAdvance();
      updatePulses(dt);
      updateParticles(dt);
    } else if (G.state === 'ending') {
      G.endTimer -= dt;
      celebrate(dt);
      updatePulses(dt); updateParticles(dt);
      if (G.endTimer <= 0) showWin();
    } else if (G.state === 'won') {
      if (G.winConfetti > 0) { G.winConfetti -= dt; celebrate(dt); }
      updatePulses(dt); updateParticles(dt);
    } else if (G.state === 'intro') {
      for (i = 0; i < G.npcs.length; i++) updateNpc(G.npcs[i], dt);
    }
  }

  function clearToasts() { dom.toasts.innerHTML = ''; }

  function toast(text, tone) {
    var el = document.createElement('div');
    el.className = 'toast ' + (tone || 'info');
    el.textContent = text;
    dom.toasts.appendChild(el);
    while (dom.toasts.children.length > 3) dom.toasts.removeChild(dom.toasts.firstChild);
    window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2700);
  }

  function updateEvacUI() {
    if (!dom.evacCount) return;
    var total = G.npcs.length || C.WORKERS.length;
    dom.evacCount.textContent = G.evac + ' / ' + total;
    for (var i = 0; i < dom.pips.length; i++) {
      dom.pips[i].classList.toggle('done', i < G.evac);
      var np = G.npcs[i];
      dom.pips[i].classList.toggle('pending', !!(np && np.state === 'waiting'));
    }
    if (G.labelById.safeSub) G.labelById.safeSub.textContent = G.evac + ' / ' + total + ' ÉVACUÉS';
  }

  function updateIntroBest() {
    if (dom.introBest) dom.introBest.textContent = G.best ? fmtTime(G.best) : '—';
  }

  function resetSimulation() {
    var list = C.WORKERS;
    if (G.mode === 'escorte' && list.length > 1) list = list.slice(0, 1);
    G.wavePlan = G.mode === 'vagues' ? planWaves(list.length) : [list.length];
    G.wave = 0;
    G.npcs = list.map(function (def, idx) { return makeNpc(def, idx, G.wavePlan); });
    G.evac = 0;
    G.player = { x: C.PLAYER_DEF.x, y: C.PLAYER_DEF.y, aim: 0, walk: 0, moving: false };
    for (var id in G.cooldown) { G.cooldown[id] = 0; G.uses[id] = 0; }
    G.beacons = []; G.cafes = []; G.pulses = []; G.particles = [];
    G.nextId = 1; G.coffeeSweep = 0; G.selected = 'megaphone';
    G.time = 0; G.finalTime = 0; G.endTimer = 0; G.winConfetti = 0; G.newRecord = false;
    G.keys = Object.create(null);
    updateEvacUI();
    updateToolCards();
  }

  function hideOverlays() {
    dom.intro.classList.add('hidden');
    dom.pause.classList.add('hidden');
    dom.win.classList.add('hidden');
  }

  function startGame() {
    C.Sound.init();
    resetSimulation();
    hideOverlays();
    clearToasts();
    G.state = 'playing';
    G.mouse.overUI = false; G.mouse.inside = false;
    resize();
    C.Sound.select();
    var count = C.WORKERS.length;
    if (G.mode === 'escorte') toast("L'alerte est lancée : approchez-vous de l'ouvrier blessé, il vous suit.", 'info');
    else if (G.mode === 'vagues') toast("L'alerte est lancée : vague 1 sur " + G.wavePlan.length + ', ' + G.wavePlan[0] + (G.wavePlan[0] > 1 ? ' ouvriers.' : ' ouvrier.'), 'info');
    else toast("L'alerte est lancée : faites sortir les " + count + ' ouvriers.', 'info');
  }

  function goHome() {
    resetSimulation();
    G.state = 'intro';
    hideOverlays();
    dom.intro.classList.remove('hidden');
    clearToasts();
    updateIntroBest();
    G.mouse.overUI = true;
    resize();
  }

  function togglePause(force) {
    if (G.state === 'playing') {
      G.state = 'paused';
      G.keys = Object.create(null);
      dom.pause.classList.remove('hidden');
      C.Sound.click();
    } else if (G.state === 'paused' && force !== false) {
      G.state = 'playing';
      G.keys = Object.create(null);
      dom.pause.classList.add('hidden');
      C.Sound.select();
    }
  }

  function toggleMute() {
    C.Sound.setMuted(!C.Sound.muted);
    dom.btnMute.classList.toggle('muted', C.Sound.muted);
    dom.btnMute.title = C.Sound.muted ? 'Activer le son (M)' : 'Couper le son (M)';
    dom.btnMute.setAttribute('aria-label', C.Sound.muted ? 'Activer le son' : 'Couper le son');
    storeSet('chantier7.muted', C.Sound.muted ? '1' : '0');
    if (!C.Sound.muted) C.Sound.click();
  }

  function endGame() {
    if (G.state !== 'playing') return;
    G.state = 'ending';
    G.endTimer = 1.05;
    G.finalTime = G.time;
    G.newRecord = !G.best || G.finalTime < G.best - 0.005;
    if (G.newRecord) {
      G.best = G.finalTime;
      storeSet(bestKey(), G.best.toFixed(2));
    }
    G.keys = Object.create(null);
    updateIntroBest();
    sfxBurstSafe();
  }

  function sfxBurstSafe() {
    spawnBurst(30.4, 10.3, { count: 46, colors: CONFETTI, speed: 3.6, life: 1.6, size: 0.085, gravity: 1.8, drag: 1.2 });
    updateIntroBest();
  }

  function showWin() {
    if (G.state !== 'ending') return;
    G.state = 'won';
    G.winConfetti = 4.2;
    var t = G.finalTime, rank, note;
    var escorte = G.mode === 'escorte';
    if (escorte) {
      if (t < 38) { rank = 'SAUVETEUR ÉCLAIR'; note = "Vous ne l'avez pas perdu une seconde."; }
      else if (t < 60) { rank = 'BON SAMARITAIN'; note = "L'ouvrier est en sécurité."; }
      else { rank = 'ESCORTE RÉUSSIE'; note = "L'ouvrier est en sécurité. Refaites un essai pour gagner du temps."; }
    } else if (t < 70) { rank = 'CHEF DE CHANTIER'; note = 'Impeccable : le chantier peut rouvrir.'; }
    else if (t < 105) { rank = "CHEF D'ÉQUIPE"; note = 'Bien joué : il reste peu de marge de progression.'; }
    else { rank = 'ÉQUIPE AU COMPLET'; note = 'Tout le monde est dehors. Refaites un essai pour gagner du temps.'; }
    dom.winRankLabel.textContent = rank;
    if (dom.winTitle) dom.winTitle.textContent = escorte ? 'OUVRIER EN SÉCURITÉ' : 'ÉVACUATION RÉUSSIE';
    dom.winTime.textContent = fmtTime(t);
    dom.winBest.textContent = G.best ? fmtTime(G.best) : '—';
    var totalUses = G.uses.megaphone + G.uses.beacon + G.uses.coffee + G.uses.whistle;
    dom.winUses.textContent = String(totalUses);
    if (dom.winEvac) dom.winEvac.textContent = G.npcs.length + ' / ' + G.npcs.length;
    var prefix = '';
    if (G.mode === 'stock') prefix = 'Stock limité : ' + totalUses + (totalUses > 1 ? ' actions' : ' action') + '. ';
    else if (G.mode === 'vagues') prefix = G.wavePlan.length + ' vagues évacuées. ';
    dom.winNote.textContent = (G.newRecord ? 'Nouveau record personnel ! ' : '') + prefix + note;
    dom.winNote.classList.toggle('record', G.newRecord);
    dom.win.classList.remove('hidden');
    C.Sound.win();
  }

  /* ============================================================
     RENDU ANIMÉ
     ============================================================ */
  function easeOutBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    t = clamp(t, 0, 1);
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function drawLifeRing(r, x, y, radius, frac, color, alpha) {
    r.ring(x, y, radius, 0.055, { color: '#05141f', alpha: 0.5 * alpha });
    if (frac > 0.004) r.arc(x, y, radius, -PI / 2, -PI / 2 + TAU * clamp(frac, 0, 1), 0.085, { color: color, alpha: alpha });
  }

  function drawBeacons(r, t) {
    var tool = T.beacon;
    for (var i = 0; i < G.beacons.length; i++) {
      var b = G.beacons[i];
      var a = b.dead ? 0 : clamp(b.life / 0.9, 0, 1);
      if (a <= 0.01) continue;
      var breathe = 0.85 + 0.15 * Math.sin(t * 4 + b.phase);
      r.glow(b.x, b.y, 1.9, { color: '#ffd166', alpha: 0.22 * a * breathe, falloff: 2.2 });
      r.circle(b.x, b.y, 0.55, { color: '#ffd166', alpha: 0.12 * a });
      for (var k = 0; k < 2; k++) {
        var p = (t * 0.52 + b.phase / TAU + k * 0.5) % 1;
        var rr = 0.6 + p * (tool.radius - 0.6);
        r.ring(b.x, b.y, rr, 0.052, { color: '#ffd166', alpha: Math.pow(1 - p, 2) * 0.25 * a });
      }
      r.ring(b.x, b.y, tool.radius, 0.032, { color: '#ffd166', alpha: 0.13 * a });
      r.ring(b.x, b.y, 0.46, 0.055, { color: '#ffe08a', alpha: 0.9 * a });
      r.box(b.x, b.y, 0.13, 0.56, { color: '#ffe08a', alpha: 0.95 * a, radius: 0.065 });
      r.box(b.x, b.y, 0.56, 0.13, { color: '#ffe08a', alpha: 0.95 * a, radius: 0.065 });
      r.circle(b.x, b.y, 0.095, { color: '#fffbe8', alpha: a });
      drawLifeRing(r, b.x, b.y, 0.68, b.life / b.maxLife, '#ffd166', 0.9 * a);
    }
  }

  function drawCafes(r, t) {
    var tool = T.coffee;
    for (var i = 0; i < G.cafes.length; i++) {
      var c = G.cafes[i];
      var a = c.dead ? 0 : clamp(c.life / 0.9, 0, 1);
      if (a <= 0.01) continue;
      var breath = 0.85 + 0.15 * Math.sin(t * 3.4 + c.phase);
      r.glow(c.x, c.y, 2.0, { color: '#ff9b6a', alpha: 0.19 * a * breath, falloff: 2.2 });
      r.circle(c.x, c.y, 0.8, { color: '#ff9b6a', alpha: 0.1 * a });
      for (var k = 0; k < 2; k++) {
        var p = (t * 0.4 + c.phase / TAU + k * 0.5) % 1;
        var rr = 0.9 + p * (tool.radius - 0.9);
        r.ring(c.x, c.y, rr, 0.05, { color: '#ffb38b', alpha: Math.pow(1 - p, 2) * 0.2 * a });
      }
      r.ring(c.x, c.y, tool.radius, 0.032, { color: '#ff9b6a', alpha: 0.11 * a });
      r.box(c.x + 0.07, c.y + 0.11, 0.96, 0.82, { color: '#00101c', alpha: 0.4 * a, radius: 0.2 });
      r.box(c.x, c.y, 0.88, 0.72, { color: '#17384d', alpha: 0.97 * a, radius: 0.16, outline: 0.055, outlineColor: '#ffd1ad', outlineAlpha: 0.9 * a });
      // machine à café (à gauche)
      r.box(c.x - 0.2, c.y - 0.01, 0.34, 0.48, { color: '#f2e4d2', alpha: 0.92 * a, radius: 0.07 });
      r.box(c.x - 0.2, c.y - 0.14, 0.24, 0.14, { color: '#2b1c16', alpha: 0.85 * a, radius: 0.035 });
      r.circle(c.x - 0.2, c.y + 0.04, 0.06, { color: '#ff9b6a', alpha: 0.9 * a });
      r.circle(c.x - 0.2, c.y + 0.17, 0.045, { color: '#2b1c16', alpha: 0.75 * a });
      // tasse (à droite)
      r.line(c.x - 0.02, c.y + 0.19, c.x + 0.28, c.y + 0.19, 0.04, { color: '#f2e4d2', alpha: 0.7 * a });
      r.box(c.x + 0.12, c.y + 0.045, 0.25, 0.2, { color: '#f7ecdc', alpha: 0.96 * a, radius: 0.06 });
      r.ring(c.x + 0.255, c.y + 0.04, 0.065, 0.036, { color: '#f7ecdc', alpha: 0.9 * a });
      r.circle(c.x + 0.12, c.y + 0.0, 0.085, { color: '#8a4d26', alpha: 0.85 * a });
      // vapeur animée
      var sx = c.x + 0.1, sy = c.y - 0.17;
      for (var v = 0; v < 2; v++) {
        var off = Math.sin(t * 3.2 + c.phase + v * 1.7) * 0.035;
        r.line(sx + (v ? 0.1 : 0) + off, sy, sx + (v ? 0.1 : 0) - off, sy - 0.17, 0.035, { color: '#ffd1ad', alpha: 0.6 * a });
      }
      drawLifeRing(r, c.x, c.y, 0.72, c.life / c.maxLife, '#ffb38b', 0.9 * a);
    }
  }

  function drawPulses(r) {
    for (var i = 0; i < G.pulses.length; i++) {
      var p = G.pulses[i];
      if (p.kind === 'megaphone') {
        if (p.age < 0.32) r.glow(p.x, p.y, 1.3, { color: '#62d9ff', alpha: 0.3 * (1 - p.age / 0.32), falloff: 2 });
        for (var k = 0; k < 3; k++) {
          var local = p.age - k * 0.07;
          if (local <= 0) continue;
          var kk = local / 0.44;
          if (kk >= 1) continue;
          var rad = 0.25 + (p.radius - 0.25) * easeOut(kk);
          r.ring(p.x, p.y, rad, 0.075 - k * 0.012, { color: '#7fe3ff', alpha: Math.pow(1 - kk, 1.3) * (k === 0 ? 0.9 : 0.55) });
          if (k === 0) r.circle(p.x, p.y, rad, { color: '#62d9ff', alpha: 0.05 * (1 - kk) });
        }
      } else if (p.kind === 'whistle') {
        if (p.age < 0.32) r.glow(p.x, p.y, 1.5, { color: '#ff6b6b', alpha: 0.28 * (1 - p.age / 0.32), falloff: 2 });
        for (var k = 0; k < 2; k++) {
          var lk = p.age - k * 0.06;
          if (lk <= 0) continue;
          var kk = lk / (p.dur - 0.06);
          if (kk >= 1) continue;
          var rr = 0.3 + (p.radius - 0.3) * easeOut(kk);
          r.ring(p.x, p.y, rr, 0.085, { color: '#ff7b7b', alpha: Math.pow(1 - kk, 1.2) * 0.85 });
          r.circle(p.x, p.y, rr, { color: '#ff6b6b', alpha: 0.04 * (1 - kk) });
        }
        var jk = clamp(p.age / p.dur, 0, 1), ai = 0;
        while (ai < 10) {
          var an = ai * (TAU / 10) + 0.22, r0 = 0.32 + 0.28 * easeOut(jk), r1 = r0 + 0.34 * (1 - jk * 0.4);
          r.line(p.x + Math.cos(an) * r0, p.y + Math.sin(an) * r0, p.x + Math.cos(an) * r1, p.y + Math.sin(an) * r1, 0.06, { color: '#ffd0c4', alpha: (1 - jk) * 0.7 });
          ai++;
        }
      } else if (p.kind === 'place') {
        var kp = clamp(p.age / p.dur, 0, 1), rp = 0.2 + (p.radius - 0.2) * easeOut(kp);
        r.ring(p.x, p.y, rp, 0.07, { color: p.color || '#ffd166', alpha: (1 - kp) * 0.9 });
        r.glow(p.x, p.y, 1.5, { color: p.color || '#ffd166', alpha: 0.25 * (1 - kp), falloff: 2 });
      }
    }
  }

  function drawParticles(r) {
    for (var i = 0; i < G.particles.length; i++) {
      var p = G.particles[i];
      var a = clamp(p.life / 0.3, 0, 1);
      if (p.kind === 'rect') r.box(p.x, p.y, p.size * 1.7, p.size, { color: p.color, alpha: a, radius: p.size * 0.22, rotation: p.rot });
      else r.circle(p.x, p.y, p.size, { color: p.color, alpha: a });
    }
  }

  function drawWorker(r, n, t) {
    var bob;
    if (n.moving) bob = Math.sin(n.walkPhase) * 0.03;
    else if (n.state === 'safe') bob = Math.abs(Math.sin(t * 3 + n.idx * 0.9)) * 0.035;
    else bob = Math.sin(t * 1.6 + n.idx * 1.3) * 0.012;
    var x = n.x, y = n.y, by = y - 0.04 + bob;
    var fx = Math.cos(n.faceIdle), fy = Math.sin(n.faceIdle);
    var sc = 0.8;
    r.circle(x + 0.05, y + 0.13, 0.34, { color: '#00101c', alpha: 0.42 });
    // corps : gilet orange vif et bandes réfléchissantes
    r.circle(x, by, 0.33 * sc, { color: '#ff8c42', alpha: 1, outline: 0.05, outlineColor: '#06151f' });
    r.box(x, by - 0.065 * sc, 0.43 * sc, 0.06 * sc, { color: '#fff0c2', alpha: 0.9, radius: 0.03 * sc });
    r.box(x, by + 0.055 * sc, 0.5 * sc, 0.06 * sc, { color: '#fff0c2', alpha: 0.9, radius: 0.03 * sc });
    // casque décalé vers l'avant pour laisser voir le gilet
    var hx = x + fx * 0.07 * sc, hy = by - 0.075 * sc + fy * 0.055 * sc;
    r.circle(hx, hy, 0.175 * sc + 0.012, { color: n.hat, alpha: 1, outline: 0.045, outlineColor: '#06151f' });
    r.line(hx, hy, hx + fx * 0.12 * sc, hy + fy * 0.12 * sc, 0.07 * sc, { color: '#142a3b', alpha: 0.5 });
    r.circle(hx - fx * 0.035 * sc, hy - 0.045 * sc, 0.055 * sc + 0.01, { color: '#ffffff', alpha: 0.3 });
  }

  function drawPlayerChar(r, pl, t) {
    var tool = T[G.selected];
    var tc = tool.color;
    var x = pl.x, y = pl.y, bob = pl.moving ? Math.sin(pl.walk) * 0.025 : Math.sin(t * 1.8) * 0.01;
    var by = y - 0.04 + bob, ax = Math.cos(pl.aim), ay = Math.sin(pl.aim);
    r.circle(x + 0.05, y + 0.14, 0.38, { color: '#00101c', alpha: 0.45 });
    if (G.state === 'playing' || G.state === 'paused') {
      r.ring(x, y, 0.54, 0.045, { color: tc, alpha: 0.35 + 0.1 * Math.sin(t * 3.2) });
    }
    // outil tenu vers le curseur
    r.line(x + ax * 0.26, by + ay * 0.26, x + ax * 0.62, by + ay * 0.62, 0.15, { color: tc, alpha: 1 });
    r.circle(x + ax * 0.68, by + ay * 0.68, 0.095, { color: '#f4fbff', alpha: 0.96, outline: 0.035, outlineColor: '#051622' });
    r.circle(x, by, 0.35, { color: '#23c9bb', alpha: 1, outline: 0.045, outlineColor: '#04131f' });
    r.box(x, by - 0.06, 0.46, 0.06, { color: '#f0fbfa', alpha: 0.92, radius: 0.03 });
    r.box(x, by + 0.065, 0.52, 0.06, { color: '#f0fbfa', alpha: 0.92, radius: 0.03 });
    var hx = x + ax * 0.07, hy = by - 0.06 + ay * 0.04;
    r.circle(hx, hy, 0.215, { color: '#f4fbff', alpha: 1, outline: 0.045, outlineColor: '#051622' });
    r.line(hx, hy, hx + ax * 0.14, hy + ay * 0.14, 0.085, { color: tc, alpha: 0.95 });
    r.circle(hx - ax * 0.045, hy - 0.055, 0.075, { color: '#ffffff', alpha: 0.5 });
  }

  function drawActors(r, t) {
    var list = [], i;
    for (i = 0; i < G.npcs.length; i++) if (G.npcs[i].state !== 'waiting') list.push({ y: G.npcs[i].y, npc: G.npcs[i] });
    list.push({ y: G.player.y, player: G.player });
    list.sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < list.length; i++) {
      if (list[i].npc) drawWorker(r, list[i].npc, t);
      else drawPlayerChar(r, list[i].player, t);
    }
  }

  function drawBubble(r, n, t) {
    var b = n.bubble;
    if (!b) return;
    var pop = easeOutBack(clamp(b.age / 0.18, 0, 1));
    if (b.persistent) pop *= 1 + 0.035 * Math.sin(t * 5 + n.idx * 1.1);
    if (pop <= 0.01) return;
    var x = n.x, y = n.y - 0.86 + (n.state === 'safe' ? -Math.abs(Math.sin(t * 3 + n.idx * 0.9)) * 0.02 : 0);
    var s = pop;
    // queue de la bulle
    r.box(x, y + 0.255 * s, 0.17 * s, 0.17 * s, { color: '#fff4e2', alpha: 0.97, radius: 0.035 * s, rotation: PI / 4, outline: 0.045, outlineColor: '#051622' });
    // corps
    r.box(x, y, 0.64 * s, 0.52 * s, { color: '#fff4e2', alpha: 0.97, radius: 0.18 * s, outline: 0.048, outlineColor: '#051622' });
    var blue = '#1c8fb8', red = '#d8463f', gold = '#c58a16', brown = '#8a4d26', grey = '#5d7382', green = '#1b9a6c';
    if (b.type === 'call') {
      r.box(x, y - 0.075 * s, 0.08 * s, 0.23 * s, { color: blue, alpha: 1, radius: 0.04 * s });
      r.circle(x, y + 0.12 * s, 0.055 * s, { color: blue, alpha: 1 });
    } else if (b.type === 'whistle') {
      r.box(x - 0.115 * s, y - 0.075 * s, 0.08 * s, 0.23 * s, { color: red, alpha: 1, radius: 0.04 * s });
      r.circle(x - 0.115 * s, y + 0.12 * s, 0.055 * s, { color: red, alpha: 1 });
      r.box(x + 0.115 * s, y - 0.075 * s, 0.08 * s, 0.23 * s, { color: red, alpha: 1, radius: 0.04 * s });
      r.circle(x + 0.115 * s, y + 0.12 * s, 0.055 * s, { color: red, alpha: 1 });
    } else if (b.type === 'beacon') {
      r.box(x, y, 0.11 * s, 0.36 * s, { color: gold, alpha: 1, radius: 0.055 * s });
      r.box(x, y, 0.36 * s, 0.11 * s, { color: gold, alpha: 1, radius: 0.055 * s });
      r.circle(x, y, 0.07 * s, { color: '#ffe08a', alpha: 1 });
    } else if (b.type === 'coffee') {
      r.box(x - 0.04 * s, y + 0.035 * s, 0.23 * s, 0.19 * s, { color: brown, alpha: 1, radius: 0.055 * s });
      r.ring(x + 0.085 * s, y + 0.025 * s, 0.065 * s, 0.038 * s, { color: brown, alpha: 1 });
      r.line(x - 0.04 * s, y + 0.165 * s, x + 0.22 * s, y + 0.165 * s, 0.04 * s, { color: brown, alpha: 0.9 });
      r.line(x - 0.08 * s, y - 0.11 * s, x - 0.06 * s, y - 0.21 * s, 0.035 * s, { color: '#c37a45', alpha: 0.9 });
      r.line(x + 0.025 * s, y - 0.11 * s, x + 0.045 * s, y - 0.21 * s, 0.035 * s, { color: '#c37a45', alpha: 0.9 });
    } else if (b.type === 'question') {
      r.arc(x, y - 0.07 * s, 0.09 * s, PI * 0.95, PI * 2.25, 0.062 * s, { color: grey, alpha: 1 });
      r.line(x + 0.075 * s, y - 0.015 * s, x + 0.04 * s, y + 0.045 * s, 0.062 * s, { color: grey, alpha: 1 });
      r.circle(x + 0.035 * s, y + 0.125 * s, 0.045 * s, { color: grey, alpha: 1 });
    } else if (b.type === 'check') {
      r.line(x - 0.135 * s, y + 0.005 * s, x - 0.035 * s, y + 0.1 * s, 0.075 * s, { color: green, alpha: 1 });
      r.line(x - 0.035 * s, y + 0.1 * s, x + 0.15 * s, y - 0.095 * s, 0.075 * s, { color: green, alpha: 1 });
    }
  }

  function drawBubbles(r, t) {
    for (var i = 0; i < G.npcs.length; i++) drawBubble(r, G.npcs[i], t);
  }

  function previewColor(p) {
    if (p.cooling) return '#7f99a9';
    if (!p.geomOk) return '#ff6b6b';
    if (p.blockNoTargets) return '#ffc65c';
    return p.tool.color;
  }

  function drawPreviewGround(r, t, p) {
    var id = p.id, tool = p.tool, pl = G.player, col = previewColor(p), i, n, rad = toolRadius(id);
    var active = !p.cooling;
    if (id === 'whistle') {
      r.circle(p.tx, p.ty, rad, { color: '#ff6b6b', alpha: active ? 0.045 : 0.02 });
      r.ring(p.tx, p.ty, rad, 0.05, { color: '#ff7b7b', alpha: active ? 0.55 : 0.22 });
      for (i = 0; i < G.npcs.length; i++) {
        n = G.npcs[i];
        if (p.targets.indexOf(n) >= 0) {
          r.ring(n.x, n.y, 0.48, 0.055, { color: col, alpha: 0.68 });
          r.ring(n.x, n.y, 0.92 + 0.06 * Math.sin(t * 5 + i), 0.035, { color: col, alpha: 0.25 });
        }
      }
      return;
    }

    // Outil « self » : zone d'effet centrée sur le joueur.
    if (p.self) {
      r.circle(pl.x, pl.y, rad, { color: tool.color, alpha: active ? 0.05 : 0.02 });
      r.ring(pl.x, pl.y, rad, 0.055, { color: col, alpha: active ? 0.6 : 0.25 });
      if (id === 'megaphone') {
        if (active && p.geomOk) r.ring(pl.x, pl.y, 0.62 + 0.08 * Math.sin(t * 4), 0.05, { color: col, alpha: 0.6 });
      } else if (id === 'beacon') {
        r.ring(pl.x, pl.y, 0.46, 0.05, { color: col, alpha: active && p.geomOk ? 0.6 : 0.25 });
      } else if (id === 'coffee') {
        r.box(pl.x, pl.y, 0.88, 0.72, { color: '#17384d', alpha: active && p.geomOk ? 0.55 : 0.22, radius: 0.16, outline: 0.055, outlineColor: col, outlineAlpha: active && p.geomOk ? 0.8 : 0.35 });
      }
      if (!p.cooling) {
        for (i = 0; i < G.npcs.length; i++) {
          n = G.npcs[i];
          var inRange = false;
          if (id === 'megaphone') inRange = p.targets.indexOf(n) >= 0;
          else if (p.geomOk && isLureable(n) && dist(pl.x, pl.y, n.x, n.y) <= rad) inRange = true;
          if (inRange) r.ring(n.x, n.y, 0.49, 0.05, { color: col, alpha: 0.55 });
        }
      }
      return;
    }

    // Cercle de portée maximal autour du joueur
    r.ring(pl.x, pl.y, tool.range, 0.038, { color: tool.color, alpha: active ? 0.2 : 0.09 });

    if (p.placeOk) {
      var tc = id === 'megaphone' ? '#62d9ff' : tool.color;
      // lien joueur → point visé
      r.line(pl.x, pl.y, p.tx, p.ty, 0.035, { color: col, alpha: active ? 0.28 : 0.12 });
      if (id === 'megaphone') {
        r.circle(p.tx, p.ty, rad, { color: col, alpha: active && p.geomOk ? 0.05 : 0.02 });
        r.ring(p.tx, p.ty, rad, 0.06, { color: col, alpha: active ? 0.6 : 0.25 });
        if (active && p.geomOk) r.ring(p.tx, p.ty, 0.34 + 0.08 * Math.sin(t * 4), 0.05, { color: col, alpha: 0.75 });
        // arcs de voix vers le centre visé
        for (i = 0; i < 2; i++) { var ar = 0.62 + i * 0.26 + 0.06 * Math.sin(t * 5 + i); r.arc(p.tx, p.ty, ar, -1.05, 1.05, 0.065, { color: col, alpha: active && p.geomOk ? 0.5 - i * 0.16 : 0.16 }); }
      } else if (id === 'beacon') {
        r.circle(p.tx, p.ty, rad, { color: col, alpha: active && p.geomOk ? 0.045 : 0.02 });
        r.ring(p.tx, p.ty, rad, 0.06, { color: col, alpha: active ? 0.55 : 0.25 });
        // fantôme de balise
        r.ring(p.tx, p.ty, 0.46, 0.05, { color: col, alpha: active && p.geomOk ? 0.6 : 0.25 });
        r.box(p.tx, p.ty, 0.13, 0.5, { color: col, alpha: active && p.geomOk ? 0.55 : 0.2, radius: 0.06 });
        r.box(p.tx, p.ty, 0.5, 0.13, { color: col, alpha: active && p.geomOk ? 0.55 : 0.2, radius: 0.06 });
      } else if (id === 'coffee') {
        r.circle(p.tx, p.ty, rad, { color: col, alpha: active && p.geomOk ? 0.045 : 0.02 });
        r.ring(p.tx, p.ty, rad, 0.06, { color: col, alpha: active ? 0.55 : 0.25 });
        r.box(p.tx, p.ty, 0.88, 0.72, { color: '#17384d', alpha: active && p.geomOk ? 0.7 : 0.28, radius: 0.16, outline: 0.055, outlineColor: col, outlineAlpha: active && p.geomOk ? 0.85 : 0.35 });
        r.box(p.tx - 0.2, p.ty - 0.01, 0.34, 0.46, { color: '#f2e4d2', alpha: active && p.geomOk ? 0.65 : 0.25, radius: 0.07 });
        r.box(p.tx + 0.13, p.ty + 0.045, 0.25, 0.2, { color: '#f7ecdc', alpha: active && p.geomOk ? 0.65 : 0.25, radius: 0.06 });
      }
      // Surligner les ouvriers qui seraient touchés
      if (!p.cooling && (p.geomOk || id === 'coffee')) {
        for (i = 0; i < G.npcs.length; i++) {
          n = G.npcs[i];
          var touched = false;
          if (id === 'megaphone') touched = p.targets.indexOf(n) >= 0;
          else if (p.geomOk && isLureable(n) && dist(p.tx, p.ty, n.x, n.y) <= rad) touched = true;
          if (touched) r.ring(n.x, n.y, 0.49, 0.05, { color: id === 'megaphone' ? tc : col, alpha: 0.55 });
        }
      }
    }
  }

  function drawReticle(r, t, p) {
    var col = previewColor(p), x = p.mx, y = p.my;
    var pulse = 1 + 0.05 * Math.sin(t * 5);
    r.ring(x, y, 0.2 * pulse, 0.05, { color: col, alpha: 0.95 });
    r.circle(x, y, 0.038, { color: col, alpha: 0.95 });
    for (var i = 0; i < 4; i++) {
      var a = i * PI / 2;
      r.line(x + Math.cos(a) * 0.28, y + Math.sin(a) * 0.28, x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42, 0.045, { color: col, alpha: 0.82 });
    }
    if (p.cooling) {
      var frac = 1 - p.cd / p.tool.cooldown;
      r.arc(x, y, 0.52, -PI / 2, -PI / 2 + TAU * clamp(frac, 0, 1), 0.055, { color: '#c7dce6', alpha: 0.55 });
    }
  }

  /* Mode nuit : voile sombre percé autour du joueur, des balises, des cafés et de la zone sûre. */
  function drawNight(r, t) {
    var lights = [], i, e;
    lights.push([G.player.x, G.player.y, 5.5 + 0.16 * Math.sin(t * 2.7)]);
    lights.push([(C.SAFE.x1 + C.SAFE.x2) / 2, (C.SAFE.y1 + C.SAFE.y2) / 2, 6.2]);
    for (i = 0; i < G.beacons.length; i++) {
      e = G.beacons[i];
      if (!e.dead) lights.push([e.x, e.y, 6.6 * (0.9 + 0.1 * Math.sin(t * 4 + e.phase))]);
    }
    for (i = 0; i < G.cafes.length; i++) {
      e = G.cafes[i];
      if (!e.dead) lights.push([e.x, e.y, 4.6]);
    }
    r.drawDark(lights.slice(0, 6), 0.9);
  }

  function render(t) {
    if (!renderer) return;
    renderer._drawBackground(t);
    renderer.begin();
    drawStatic(renderer);
    var p = null;
    if (G.state === 'playing') {
      if (usesPoint(G.selected)) {
        if (G.mouse.inside && !G.mouse.overUI) p = getPreview();
      } else {
        p = getPreview();
      }
    }
    drawBeacons(renderer, t);
    drawCafes(renderer, t);
    if (p) drawPreviewGround(renderer, t, p);
    drawActors(renderer, t);
    drawBubbles(renderer, t);
    drawPulses(renderer);
    drawParticles(renderer);
    if (p && !p.self) drawReticle(renderer, t, p);
    renderer.flush();
    if (G.mode === 'nuit') drawNight(renderer, t);
  }

  /* ============================================================
     INTERFACE, CAMÉRA ET ENTRÉES
     ============================================================ */
  var ICONS = {
    megaphone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h3l7 4V6l-7 4H3z"/><path d="M9 14l1.5 4"/><path d="M17 9c1.2 1.8 1.2 4.2 0 6M20 6c3 3.5 3 8.5 0 12"/></svg>',
    beacon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3v3M12 2v4"/></svg>',
    whistle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 10H10L9 4z"/><circle cx="12" cy="18.5" r="1.5"/><path d="M4 7l2 2M20 7l-2 2M2 13h3M22 13h-3"/></svg>'
  };

  function $(id) { return document.getElementById(id); }

  function buildLabels() {
    dom.labelLayer.innerHTML = '';
    G.labelEls = [];
    G.labelById = {};
    for (var i = 0; i < C.LABELS.length; i++) {
      var def = C.LABELS[i], el = document.createElement('div');
      el.className = 'map-label ' + def.cls;
      el.textContent = def.text;
      dom.labelLayer.appendChild(el);
      G.labelEls.push({ def: def, el: el });
      if (def.id) G.labelById[def.id] = el;
    }
  }

  function positionLabels() {
    if (!dom.labelLayer) return;
    var cam = G.cam;
    dom.labelLayer.style.setProperty('--z', cam.z.toFixed(2) + 'px');
    for (var i = 0; i < G.labelEls.length; i++) {
      var rec = G.labelEls[i], d = rec.def;
      var px = cam.ox + d.x * cam.z, py = cam.oy + d.y * cam.z;
      var rot = d.rot ? ' rotate(' + d.rot + 'deg)' : '';
      rec.el.style.transform = 'translate(-50%, -50%) translate(' + px.toFixed(2) + 'px, ' + py.toFixed(2) + 'px)' + rot;
    }
  }

  function buildToolCards() {
    dom.toolCards.innerHTML = '';
    dom.cards = {};
    for (var i = 0; i < C.TOOL_ORDER.length; i++) {
      var id = C.TOOL_ORDER[i], tool = T[id];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-card';
      btn.setAttribute('data-tool', id);
      btn.style.setProperty('--c', tool.color);
      btn.title = tool.name + ' — ' + tool.desc;
      btn.setAttribute('aria-label', tool.name + ', touche ' + tool.key + '. ' + tool.desc);
      btn.innerHTML =
        '<span class="tool-icon">' + ICONS[id] + '</span>' +
        '<span class="tool-body">' +
          '<span class="tool-top"><span class="tool-name">' + tool.name + '</span><span class="tool-key">' + tool.key + '</span></span>' +
          '<span class="tool-desc">' + tool.short + '</span>' +
          '<span class="tool-bottom"><span class="tool-state">PRÊT</span><span class="tool-bar"><i></i></span></span>' +
        '</span>';
      dom.toolCards.appendChild(btn);
      dom.cards[id] = { el: btn, state: btn.querySelector('.tool-state'), bar: btn.querySelector('.tool-bar i') };
    }
  }

  function buildPips() {
    dom.pipsWrap.innerHTML = '';
    dom.pips = [];
    var count = G.mode === 'escorte' ? 1 : C.WORKERS.length;
    for (var i = 0; i < count; i++) {
      var w = C.WORKERS[i], el = document.createElement('span');
      el.className = 'pip';
      el.style.setProperty('--pip', w.hat);
      el.title = w.name;
      el.setAttribute('aria-label', w.name);
      dom.pipsWrap.appendChild(el);
      dom.pips.push(el);
    }
  }

  function updateToolCards() {
    if (!dom.cards) return;
    for (var i = 0; i < C.TOOL_ORDER.length; i++) {
      var id = C.TOOL_ORDER[i], tool = T[id], c = dom.cards[id];
      var cd = G.cooldown[id], ready = cd <= 0, text, frac, isStock = false;
      var banned = isBanned(id);
      if (banned) {
        text = 'INTERDIT'; frac = 0;
      } else if (G.mode === 'stock') {
        var left = stockLeft(id); isStock = true; ready = left > 0;
        text = left > 0 ? 'RESTE ' + left : 'ÉPUISÉ';
        frac = clamp(left / Math.max(1, C.STOCK[id] || 1), 0, 1);
      } else if (id === 'beacon') {
        text = ready ? 'ACTIVES ' + activeBeacons() + '/' + tool.maxActive : formatCd(cd);
        frac = ready ? 1 : clamp(1 - cd / tool.cooldown, 0, 1);
      } else {
        text = ready ? 'PRÊT' : formatCd(cd);
        frac = ready ? 1 : clamp(1 - cd / tool.cooldown, 0, 1);
      }
      c.el.classList.toggle('is-active', G.selected === id);
      c.el.classList.toggle('is-cooling', !ready && !banned);
      c.el.classList.toggle('is-banned', banned);
      c.el.classList.toggle('is-stock', isStock);
      if (c.state.textContent !== text) c.state.textContent = text;
      c.bar.style.transform = 'scaleX(' + frac.toFixed(3) + ')';
    }
  }

  function mouseWorld() {
    var cam = G.cam;
    return { x: (G.mouse.x - cam.ox) / cam.z, y: (G.mouse.y - cam.oy) / cam.z };
  }

  function resize() {
    if (!renderer || !dom.topbar) return;
    var w = window.innerWidth, h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.resize(w, h, dpr);
    var top = dom.topbar.getBoundingClientRect().bottom + 4;
    var dockTop = dom.dock.getBoundingClientRect().top - 6;
    var availW = Math.max(120, w - 36);
    var availH = Math.max(140, dockTop - top);
    var z = Math.min(availW / W.w, availH / W.h);
    if (!isFinite(z) || z <= 0) z = 24;
    var ox = (w - W.w * z) / 2;
    var oy = top + (availH - W.h * z) / 2;
    G.cam = { z: z, ox: ox, oy: oy, dpr: dpr };
    renderer.setCamera(ox * dpr, oy * dpr, z * dpr);
    positionLabels();
    if (!G.mouse.moved) {
      G.mouse.x = ox + W.w * z * 0.58;
      G.mouse.y = oy + W.h * z * 0.44;
      if (G.state === 'intro') G.mouse.inside = false; else G.mouse.inside = true;
    }
  }

  function selectTool(id, withSound) {
    if (!T[id] || G.selected === id) return;
    G.selected = id;
    updateToolCards();
    if (withSound) { C.Sound.init(); C.Sound.select(); }
  }

  function cycleTool(dir) {
    var order = C.TOOL_ORDER, idx = order.indexOf(G.selected);
    idx = (idx + dir + order.length) % order.length;
    selectTool(order[idx], true);
  }

  function shakeHint() {
    var el = dom.cursorHint;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function updateHud() {
    var timerText = fmtTime(G.state === 'intro' ? 0 : G.time);
    if (dom.timer.textContent !== timerText) dom.timer.textContent = timerText;
    updateToolCards();
    var hint = dom.cursorHint, show = false, text = '', tone = '';
    var selfTool = !usesPoint(G.selected);
    if (G.state === 'playing' && (selfTool || (G.mouse.inside && !G.mouse.overUI))) {
      var p = getPreview();
      if (!p.valid && p.reason) { text = p.reason; tone = 'bad'; show = true; }
      else if (p.note) { text = p.note; tone = 'note'; show = true; }
    }
    if (show) {
      if (hint.textContent !== text) hint.textContent = text;
      if (hint.getAttribute('data-tone') !== tone) hint.setAttribute('data-tone', tone);
      hint.classList.add('show');
      var hx, hy;
      if (selfTool) {
        hx = G.cam.ox + G.player.x * G.cam.z + 26;
        hy = G.cam.oy + G.player.y * G.cam.z - 38;
      } else {
        hx = G.mouse.x + 20;
        hy = G.mouse.y + 22;
      }
      hx = Math.max(6, Math.min(hx, window.innerWidth - 200));
      hy = Math.max(6, Math.min(hy, window.innerHeight - 36));
      hint.style.transform = 'translate(' + hx.toFixed(1) + 'px, ' + hy.toFixed(1) + 'px)';
    } else {
      hint.classList.remove('show');
    }
  }

  var DIGIT_TOOL = { Digit1: 'megaphone', Digit2: 'beacon', Digit3: 'coffee', Digit4: 'whistle', Numpad1: 'megaphone', Numpad2: 'beacon', Numpad3: 'coffee', Numpad4: 'whistle' };
  var MOVE_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };

  function onKeyDown(e) {
    var tgt = e.target;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'SELECT' || tgt.tagName === 'TEXTAREA')) return;
    var c = e.code || e.key;
    if (c === 'Space' || c.indexOf('Arrow') === 0) e.preventDefault();
    if (e.repeat) return;

    if (c === 'KeyM') { toggleMute(); return; }

    if (G.state === 'intro') {
      if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space') { e.preventDefault(); startGame(); }
      return;
    }
    if (G.state === 'won') {
      if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'KeyR') { e.preventDefault(); startGame(); }
      return;
    }
    if (G.state === 'paused') {
      if (c === 'KeyP' || c === 'Escape' || c === 'Enter' || c === 'Space') { e.preventDefault(); togglePause(); }
      else if (c === 'KeyR') startGame();
      return;
    }
    if (G.state === 'ending') return;

    if (c === 'KeyP' || c === 'Escape') { togglePause(); return; }
    if (c === 'KeyR') { startGame(); return; }
    if (DIGIT_TOOL[c]) {
      e.preventDefault();
      selectTool(DIGIT_TOOL[c], true);
      useTool();
      return;
    }
    if (c === 'Space') { e.preventDefault(); useTool(); return; }
    if (MOVE_KEYS[c]) { G.keys[c] = true; }
  }

  function onKeyUp(e) {
    var c = e.code || e.key;
    if (G.keys[c]) delete G.keys[c];
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);
    window.addEventListener('load', resize);
    window.addEventListener('blur', function () { G.keys = Object.create(null); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && G.state === 'playing') togglePause();
      if (document.hidden) G.keys = Object.create(null);
    });

    window.addEventListener('pointermove', function (e) {
      G.mouse.x = e.clientX; G.mouse.y = e.clientY;
      G.mouse.inside = true; G.mouse.moved = true;
      var el = e.target;
      G.mouse.overUI = !!(el && el.closest && el.closest('button, .overlay'));
    }, { passive: true });

    document.addEventListener('pointerleave', function () {
      G.mouse.inside = false; G.mouse.overUI = false;
    });

    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      G.mouse.x = e.clientX; G.mouse.y = e.clientY;
      G.mouse.inside = true; G.mouse.moved = true; G.mouse.overUI = false;
      if (G.state === 'playing') { e.preventDefault(); useTool(); }
    });

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('wheel', function (e) {
      if (G.state !== 'playing' || G.mouse.overUI) return;
      e.preventDefault();
      cycleTool(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });

    dom.toolCards.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-tool]') : null;
      if (!btn) return;
      C.Sound.init();
      if (G.state === 'playing') selectTool(btn.getAttribute('data-tool'), true);
    });

    document.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      C.Sound.init();
      if (action === 'start' || action === 'restart') startGame();
      else if (action === 'pause') togglePause();
      else if (action === 'resume') togglePause();
      else if (action === 'mute') toggleMute();
      else if (action === 'home') goHome();
      else if (action === 'generate') applyGeneratorForm();
      else if (action === 'classic') useClassicLevel();
      else if (action === 'copy') copyLevelLink();
      else if (action === 'mode') setMode(btn.getAttribute('data-mode'));
    });

    if (dom.genSeed) {
      dom.genSeed.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applyGeneratorForm(); }
      });
    }
  }

  /* ============================================================
     GÉNÉRATEUR DE NIVEAU (interface)
     ============================================================ */
  function fillGenControls() {
    if (!dom.genRooms || !dom.genWorkers) return;
    var i, o;
    for (i = C.LevelGen.LIMITS.rooms[0]; i <= C.LevelGen.LIMITS.rooms[1]; i++) {
      o = document.createElement('option');
      o.value = String(i); o.textContent = String(i);
      dom.genRooms.appendChild(o);
    }
    for (i = C.LevelGen.LIMITS.workers[0]; i <= C.LevelGen.LIMITS.workers[1]; i++) {
      o = document.createElement('option');
      o.value = String(i); o.textContent = String(i);
      dom.genWorkers.appendChild(o);
    }
  }

  function updateLevelUI() {
    if (!C.LevelGen) return;
    var lv = G.level || C.LevelGen.CLASSIC;
    var gen = lv.key !== 'classique';
    var d = C.LevelGen.DEFAULTS;
    if (dom.genCurrent) {
      dom.genCurrent.textContent = gen
        ? 'Plan généré · graine ' + lv.params.seed + ' · ' + lv.params.rooms + ' pièces · ' + lv.params.workers + ' ouvriers'
        : 'Plan classique (le plan du jeu)';
    }
    if (dom.genSeed) dom.genSeed.value = gen ? lv.params.seed : '';
    if (dom.genRooms) dom.genRooms.value = String(gen ? lv.params.rooms : d.rooms);
    if (dom.genWorkers) dom.genWorkers.value = String(gen ? lv.params.workers : d.workers);
    if (dom.genFurniture) dom.genFurniture.value = String(gen ? lv.params.furniture : d.furniture);
    updateIntroText();
    if (dom.btnClassic) dom.btnClassic.classList.toggle('is-current', !gen);
    if (dom.btnGenerate) dom.btnGenerate.classList.toggle('is-current', gen);
  }

  function syncLevelUrl(level) {
    try {
      var q = C.LevelGen.toQuery(level);
      if (G.mode && G.mode !== 'normal') q += (q ? '&' : '?') + 'mode=' + G.mode;
      window.history.replaceState(null, '', window.location.pathname + q + window.location.hash);
    } catch (e) { /* file:// ou historique bloqué : le plan reste quand même affiché */ }
  }

  /* ---------- Modes de jeu (interface et URL) ---------- */
  function queryParam(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(window.location.search);
    if (!m) return null;
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }

  function buildModeUI() {
    if (!dom.modeList || !C.MODES) return;
    dom.modeList.innerHTML = '';
    for (var i = 0; i < C.MODES.length; i++) {
      var m = C.MODES[i], btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn';
      btn.setAttribute('data-action', 'mode');
      btn.setAttribute('data-mode', m.id);
      btn.textContent = m.name;
      dom.modeList.appendChild(btn);
    }
  }

  function updateIntroText() {
    if (!dom.introLead) return;
    var n = C.WORKERS.length;
    if (G.mode === 'escorte') {
      dom.introLead.innerHTML = 'Un ouvrier blessé est resté dans le bâtiment. Il ne réagit pas aux techniques : approchez-vous, il vous suit. Conduisez-le au <strong>point de rassemblement</strong>.';
    } else if (G.mode === 'vagues') {
      dom.introLead.innerHTML = n + (n > 1 ? ' ouvriers entrent' : ' ouvrier entre') + ' dans le bâtiment par vagues de ' + planWaves(n).join(', ') + '. La vague suivante arrive quand la précédente est évacuée.';
    } else {
      dom.introLead.innerHTML = n + " ouvriers travaillent encore dans le bâtiment. Ils n'ont pas entendu l'alerte. Faites-les sortir avec vos techniques, puis conduisez-les au <strong>point de rassemblement</strong>.";
    }
  }

  function updateModeUI() {
    var def = (C.MODE_BY_ID && C.MODE_BY_ID[G.mode]) || { name: 'Normal', desc: '' };
    if (dom.modeCurrent) dom.modeCurrent.textContent = def.name;
    if (dom.modeDesc) dom.modeDesc.textContent = def.desc;
    if (dom.modeList) {
      var btns = dom.modeList.querySelectorAll('.mode-btn');
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('is-current', btns[i].getAttribute('data-mode') === G.mode);
    }
    document.body.classList.toggle('night', G.mode === 'nuit');
    updateIntroText();
  }

  function setMode(id) {
    if (!C.MODE_BY_ID || !C.MODE_BY_ID[id] || G.mode === id) return;
    if (G.state !== 'intro') return;
    G.mode = id;
    G.best = loadBest();
    updateModeUI();
    buildPips();
    resetSimulation();
    updateIntroBest();
    syncLevelUrl(G.level);
    C.Sound.click();
  }

  function loadLevel(level) {
    if (!C.LevelGen || !level) return;
    C.LevelGen.apply(level);
    G.level = level;
    nav = new C.Nav(W, C.WALLS, C.PROPS, C.NAV_CLEARANCE);
    G.best = loadBest();
    buildLabels();
    buildPips();
    resetSimulation();
    updateLevelUI();
    updateIntroBest();
    resize();
  }

  function applyGeneratorForm() {
    if (!C.LevelGen || !dom.genSeed) return;
    var seed = dom.genSeed.value.trim();
    if (!seed) {
      seed = C.LevelGen.randomSeed();
      dom.genSeed.value = seed;
    }
    var level = C.LevelGen.generate({
      seed: seed,
      rooms: dom.genRooms ? dom.genRooms.value : undefined,
      workers: dom.genWorkers ? dom.genWorkers.value : undefined,
      furniture: dom.genFurniture ? dom.genFurniture.value : undefined
    });
    loadLevel(level);
    syncLevelUrl(level);
    if (dom.genHint) dom.genHint.textContent = 'Plan généré. Même graine et mêmes réglages donnent le même plan.';
    C.Sound.click();
  }

  function useClassicLevel() {
    if (!C.LevelGen) return;
    loadLevel(C.LevelGen.CLASSIC);
    syncLevelUrl(C.LevelGen.CLASSIC);
    if (dom.genHint) dom.genHint.textContent = 'Plan classique restauré : le plan d’origine du jeu.';
    C.Sound.click();
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyLevelLink() {
    var url = window.location.href;
    function done(ok) {
      if (dom.genHint) dom.genHint.textContent = ok
        ? 'Lien copié : envoyez-le pour rejouer exactement ce plan.'
        : 'Copie impossible : copiez la barre d’adresse du navigateur.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(legacyCopy(url)); });
    } else {
      done(legacyCopy(url));
    }
    C.Sound.click();
  }

  function showFatal(message) {
    var card = dom.intro ? dom.intro.querySelector('.intro-card') : null;
    if (card) {
      card.innerHTML = '<span class="eyebrow">ERREUR DE RENDU</span><h1 style="font-size:44px">WEBGL INDISPONIBLE</h1>' +
        '<p class="intro-lead">Ce jeu a besoin de WebGL pour dessiner le plan de chantier. Activez l\'accélération matérielle ou utilisez un navigateur récent, puis rechargez la page.</p>' +
        '<p class="intro-tip"><span>DÉTAIL</span> ' + String(message || '').replace(/</g, '&lt;') + '</p>';
    } else {
      document.body.insertAdjacentHTML('beforeend', '<div class="noscript">WebGL est indisponible : ' + String(message || '').replace(/</g, '&lt;') + '</div>');
    }
  }

  function init() {
    canvas = $('game');
    dom = {
      labels: $('labels'), labelLayer: $('labels'), cursorHint: $('cursorHint'), hud: $('hud'),
      topbar: document.querySelector('.topbar'), toasts: $('toasts'), dock: $('dock'), toolCards: $('toolCards'),
      evacCount: $('evacCount'), pipsWrap: $('pips'), timer: $('timer'), btnPause: $('btnPause'), btnMute: $('btnMute'),
      btnRestart: $('btnRestart'), intro: $('intro'), pause: $('pause'), win: $('win'), introBest: $('introBest'),
      winRankLabel: $('winRankLabel'), winTime: $('winTime'), winBest: $('winBest'), winUses: $('winUses'), winNote: $('winNote'),
      winEvac: $('winEvac'), winTitle: $('winTitle'), introLead: $('introLead'),
      modeList: $('modeList'), modeCurrent: $('modeCurrent'), modeDesc: $('modeDesc'),
      genSeed: $('genSeed'), genRooms: $('genRooms'), genWorkers: $('genWorkers'), genFurniture: $('genFurniture'),
      genCurrent: $('genCurrent'), genHint: $('genHint'), btnGenerate: $('btnGenerate'), btnClassic: $('btnClassic')
    };
    try {
      renderer = new C.Renderer(canvas);
    } catch (err) {
      showFatal(err && err.message ? err.message : err);
      return;
    }
    var level = C.LevelGen.fromQuery(window.location.search);
    C.LevelGen.apply(level);
    G.level = level;
    var mq = queryParam('mode');
    G.mode = (mq && C.MODE_BY_ID && C.MODE_BY_ID[mq]) ? mq : 'normal';
    nav = new C.Nav(W, C.WALLS, C.PROPS, C.NAV_CLEARANCE);
    G.best = loadBest();
    C.Sound.setMuted(storeGet('chantier7.muted', '0') === '1');
    dom.btnMute.classList.toggle('muted', C.Sound.muted);
    dom.btnMute.title = C.Sound.muted ? 'Activer le son (M)' : 'Couper le son (M)';

    buildLabels();
    buildModeUI();
    buildToolCards();
    buildPips();
    fillGenControls();
    updateLevelUI();
    updateModeUI();
    resetSimulation();
    updateIntroBest();
    bindEvents();
    resize();
    window.setTimeout(resize, 60);

    window.requestAnimationFrame(frame);

    C.debug = {
      state: G, nav: function () { return nav; }, start: startGame, select: selectTool, use: useTool,
      preview: getPreview, resize: resize, startEvac: startEvacuating, caffeinate: caffeinate,
      teleport: function (x, y) { G.player.x = x; G.player.y = y; },
      level: loadLevel, generate: function (opts) { return C.LevelGen.generate(opts); }, applyForm: applyGeneratorForm,
      setMode: setMode
    };
  }

  var lastTs = 0;
  function frame(now) {
    if (!lastTs) lastTs = now;
    var dt = (now - lastTs) / 1000;
    lastTs = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    step(dt);
    updateHud();
    render(G.visualTime);
    window.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
