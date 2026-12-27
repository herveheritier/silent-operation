/* Chantier 7 — grille de navigation, recherche de chemin et collisions. */
(function () {
  'use strict';
  var C = window.Chantier = window.Chantier || {};

  function Nav(world, walls, props, clearance) {
    this.w = world.w;
    this.h = world.h;
    this.cell = 0.25;
    this.cols = Math.round(this.w / this.cell);
    this.rows = Math.round(this.h / this.cell);
    this.clearance = clearance;
    this.rects = [];
    this.circles = [];
    this.wallRects = walls.map(function (r) { return { x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2, wall: true }; });

    for (var i = 0; i < walls.length; i++) this.rects.push(this.wallRects[i]);
    for (var j = 0; j < props.length; j++) {
      var p = props[j];
      if (!p.solid) continue;
      if (p.r !== undefined) this.circles.push({ cx: p.cx, cy: p.cy, r: p.r });
      else this.rects.push({ x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 });
    }

    var n = this.cols * this.rows;
    this.blocked = new Uint8Array(n);
    this.g = new Float64Array(n);
    this.came = new Int32Array(n);
    this.closed = new Uint8Array(n);
    this.hN = [];
    this.hF = [];
    this._build();
  }

  Nav.prototype._build = function () {
    var cell = this.cell, cols = this.cols, rows = this.rows, c = this.clearance;
    var b = C.WORLD.bounds, k, i, j, x, y;
    for (j = 0; j < rows; j++) {
      for (i = 0; i < cols; i++) {
        x = (i + 0.5) * cell;
        y = (j + 0.5) * cell;
        var bad = x < b.x1 || x > b.x2 || y < b.y1 || y > b.y2;
        if (!bad) {
          for (k = 0; k < this.rects.length; k++) {
            var r = this.rects[k];
            if (x > r.x1 - c && x < r.x2 + c && y > r.y1 - c && y < r.y2 + c) { bad = true; break; }
          }
        }
        if (!bad) {
          for (k = 0; k < this.circles.length; k++) {
            var o = this.circles[k], dx = x - o.cx, dy = y - o.cy, rr = o.r + c;
            if (dx * dx + dy * dy < rr * rr) { bad = true; break; }
          }
        }
        this.blocked[j * cols + i] = bad ? 1 : 0;
      }
    }
  };

  Nav.prototype.cellIndex = function (x, y) {
    var i = Math.floor(x / this.cell), j = Math.floor(y / this.cell);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  };

  Nav.prototype.walkable = function (x, y) {
    var idx = this.cellIndex(x, y);
    return idx >= 0 && this.blocked[idx] === 0;
  };

  Nav.prototype.nearestWalkable = function (x, y, maxRing) {
    maxRing = maxRing || 48;
    var ci = Math.floor(x / this.cell), cj = Math.floor(y / this.cell);
    for (var ring = 0; ring <= maxRing; ring++) {
      var best = null, bestD = Infinity;
      for (var dj = -ring; dj <= ring; dj++) {
        for (var di = -ring; di <= ring; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
          var i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) continue;
          if (this.blocked[j * this.cols + i]) continue;
          var wx = (i + 0.5) * this.cell, wy = (j + 0.5) * this.cell;
          var d = (wx - x) * (wx - x) + (wy - y) * (wy - y);
          if (d < bestD) { bestD = d; best = { x: wx, y: wy }; }
        }
      }
      if (best) return best;
    }
    return null;
  };

  /* Ligne droite sans obstacle pour lisser un chemin. */
  Nav.prototype.lineClear = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.ceil(dist / 0.07));
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      if (!this.walkable(ax + dx * t, ay + dy * t)) return false;
    }
    return true;
  };

  Nav.prototype._push = function (node, f) {
    var n = this.hN, s = this.hF, i = n.length;
    n.push(node); s.push(f);
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (s[p] <= f) break;
      n[i] = n[p]; s[i] = s[p];
      i = p;
    }
    n[i] = node; s[i] = f;
  };

  Nav.prototype._pop = function () {
    var n = this.hN, s = this.hF;
    var top = n[0];
    var lastN = n.pop(), lastF = s.pop();
    if (n.length) {
      var i = 0, len = n.length;
      while (true) {
        var l = i * 2 + 1, r = l + 1, m = i;
        var mf = lastF, lf, rf;
        if (l < len && s[l] < mf) { m = l; mf = s[l]; }
        if (r < len) { rf = s[r]; if (rf < mf) { m = r; mf = rf; } }
        if (m === i) break;
        n[i] = n[m]; s[i] = s[m];
        i = m;
      }
      n[i] = lastN; s[i] = lastF;
    }
    return top;
  };

  /* Chemin lissé de (sx,sy) vers (tx,ty). Renvoie un tableau de points ou null. */
  Nav.prototype.findPath = function (sx, sy, tx, ty) {
    var cell = this.cell, cols = this.cols, rows = this.rows;
    var start = this.nearestWalkable(sx, sy, 24);
    var goal = this.nearestWalkable(tx, ty, 24);
    if (!start || !goal) return null;

    var si = Math.floor(start.x / cell), sj = Math.floor(start.y / cell);
    var gi = Math.floor(goal.x / cell), gj = Math.floor(goal.y / cell);
    var startIdx = sj * cols + si, goalIdx = gj * cols + gi;
    var cellsPath = [];

    if (startIdx === goalIdx) {
      cellsPath.push({ x: (gi + 0.5) * cell, y: (gj + 0.5) * cell });
    } else {
      var g = this.g, came = this.came, closed = this.closed, blocked = this.blocked;
      g.fill(Infinity); came.fill(-1); closed.fill(0);
      this.hN.length = 0; this.hF.length = 0;
      g[startIdx] = 0;
      this._push(startIdx, 0);
      var found = false, guard = 0;
      while (this.hN.length && guard++ < 40000) {
        var cur = this._pop();
        if (closed[cur]) continue;
        if (cur === goalIdx) { found = true; break; }
        closed[cur] = 1;
        var cx = cur % cols, cy = (cur - cx) / cols;
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            var nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            var ni = ny * cols + nx;
            if (blocked[ni] || closed[ni]) continue;
            if (dx && dy) {
              // pas de passage en diagonale entre deux coins
              if (blocked[cy * cols + nx] || blocked[ny * cols + cx]) continue;
            }
            var step = (dx && dy) ? 1.41421356 : 1;
            var ng = g[cur] + step;
            if (ng < g[ni]) {
              g[ni] = ng;
              came[ni] = cur;
              var hx = nx - gi, hy = ny - gj;
              var h = Math.max(hx, -hx) + Math.max(hy, -hy) + (Math.SQRT2 - 2) * Math.min(Math.abs(hx), Math.abs(hy));
              this._push(ni, ng + h * 1.001);
            }
          }
        }
      }
      if (!found) return null;
      var c = goalIdx;
      while (c !== -1) {
        var px = c % cols, py = (c - px) / cols;
        cellsPath.push({ x: (px + 0.5) * cell, y: (py + 0.5) * cell });
        c = came[c];
      }
      cellsPath.reverse();
    }

    var pts = cellsPath;
    if (this.walkable(tx, ty)) pts.push({ x: tx, y: ty });

    // Lissage : depuis la position réelle, viser le point le plus lointain visible.
    var out = [];
    var ax = sx, ay = sy, idx = 0;
    while (idx < pts.length) {
      var far = pts.length - 1;
      while (far > idx && !this.lineClear(ax, ay, pts[far].x, pts[far].y)) far--;
      var p = pts[far];
      out.push({ x: p.x, y: p.y });
      ax = p.x; ay = p.y;
      idx = far + 1;
    }
    return out;
  };

  /* Le son et le sifflet sont bloqués par les murs (pas par le mobilier). */
  Nav.prototype.hasLOS = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.ceil(dist / 0.06));
    var walls = this.wallRects;
    for (var s = 1; s < steps; s++) {
      var t = s / steps, x = ax + dx * t, y = ay + dy * t;
      for (var k = 0; k < walls.length; k++) {
        var r = walls[k];
        if (x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2) return false;
      }
    }
    return true;
  };

  /* Collision cercle / obstacles pour le joueur. */
  Nav.prototype.resolveCircle = function (x, y, radius) {
    var iter, k, b = C.WORLD.bounds;
    for (iter = 0; iter < 3; iter++) {
      for (k = 0; k < this.rects.length; k++) {
        var r = this.rects[k];
        var nx = Math.max(r.x1, Math.min(x, r.x2));
        var ny = Math.max(r.y1, Math.min(y, r.y2));
        var dx = x - nx, dy = y - ny, d2 = dx * dx + dy * dy;
        if (d2 < radius * radius) {
          if (d2 > 1e-10) {
            var d = Math.sqrt(d2), push = (radius - d) / d;
            x += dx * push; y += dy * push;
          } else {
            var left = x - r.x1, right = r.x2 - x, top = y - r.y1, bottom = r.y2 - y;
            var m = Math.min(left, right, top, bottom);
            if (m === left) x = r.x1 - radius;
            else if (m === right) x = r.x2 + radius;
            else if (m === top) y = r.y1 - radius;
            else y = r.y2 + radius;
          }
        }
      }
      for (k = 0; k < this.circles.length; k++) {
        var o = this.circles[k];
        var ox = x - o.cx, oy = y - o.cy, rr = radius + o.r, od = Math.sqrt(ox * ox + oy * oy);
        if (od < rr) {
          if (od > 1e-6) { x = o.cx + (ox / od) * rr; y = o.cy + (oy / od) * rr; }
          else { x = o.cx + rr; }
        }
      }
    }
    x = Math.max(b.x1, Math.min(b.x2, x));
    y = Math.max(b.y1, Math.min(b.y2, y));
    return { x: x, y: y };
  };

  C.Nav = Nav;
})();
