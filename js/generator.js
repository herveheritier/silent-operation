/* Chantier 7 — générateur de niveau reproductible (graine + paramètres). */
(function () {
  'use strict';
  var C = window.Chantier = window.Chantier || {};

  /* Géométrie fixe du chantier : mêmes limites que le plan classique. */
  var BX1 = 4.78, BX2 = 25.22, BY1 = 2.78, BY2 = 16.22; // intérieur du bâtiment
  var WT = 0.28;                                        // murs extérieurs
  var PART = 0.24;                                      // cloisons
  var CN1 = 8.46, CN2 = 8.74;                           // mur nord du couloir
  var CS1 = 10.66, CS2 = 10.94;                         // mur sud du couloir
  var DOOR_HALF = 0.7;                                  // portes intérieures : 1,40 m
  var MIN_ROOM_W = 3.05;
  var CLEAR = 0.8;                                      // marge libre autour des meubles
  var DEFAULTS = { seed: 'CHANTIER-7', rooms: 8, workers: 8, furniture: 70 };
  var LIMITS = { rooms: [6, 12], workers: [2, 16], furniture: [0, 100] };

  /* ---------- PRNG reproductible (xmur3 + mulberry32) ---------- */
  function xmur3(str) {
    var h = 1779033703 ^ str.length, i;
    for (i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function makeRng(key) {
    var a = xmur3(key)();
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Petits utilitaires ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function r2(v) { return Math.round(v * 1000) / 1000; }
  function rr(rng, a, b) { return a + rng() * (b - a); }
  function ri(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }
  function shuffle(rng, arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)), t = arr[i];
      arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function overlaps(a, b) { return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1; }
  function inflate(a, d) { return { x1: a.x1 - d, y1: a.y1 - d, x2: a.x2 + d, y2: a.y2 + d }; }
  function propBox(pr) {
    if (pr.cx !== undefined) return { x1: pr.cx - pr.r, y1: pr.cy - pr.r, x2: pr.cx + pr.r, y2: pr.cy + pr.r };
    return pr;
  }
  function hasKeys(o) { for (var k in o) return true; return false; }
  function normInt(v, min, max, def) {
    v = parseInt(v, 10);
    if (!isFinite(v)) return def;
    return Math.max(min, Math.min(max, v));
  }
  function normalize(opts) {
    opts = opts || {};
    var seed = String(opts.seed === undefined || opts.seed === null ? '' : opts.seed).trim().slice(0, 24);
    if (!seed) seed = DEFAULTS.seed;
    return {
      seed: seed,
      rooms: normInt(opts.rooms, LIMITS.rooms[0], LIMITS.rooms[1], DEFAULTS.rooms),
      workers: normInt(opts.workers, LIMITS.workers[0], LIMITS.workers[1], DEFAULTS.workers),
      furniture: normInt(opts.furniture, LIMITS.furniture[0], LIMITS.furniture[1], DEFAULTS.furniture)
    };
  }

  /* ---------- Noms de pièces, ouvriers et mobilier ---------- */
  var ROOM_DEFS = [
    { type: 'atelier', name: 'ATELIER A' },
    { type: 'atelier', name: 'ATELIER B' },
    { type: 'atelier', name: 'ATELIER C' },
    { type: 'atelier', name: 'ATELIER D' },
    { type: 'bureau', name: 'BUREAU' },
    { type: 'stock', name: 'STOCK' },
    { type: 'vestiaire', name: 'VESTIAIRE' },
    { type: 'refectoire', name: 'RÉFECTOIRE' },
    { type: 'pause', name: 'PAUSE' },
    { type: 'archives', name: 'ARCHIVES' },
    { type: 'infirmerie', name: 'INFIRMERIE' },
    { type: 'cantine', name: 'CANTINE' }
  ];

  var NAMES = ['Léo', 'Nadia', 'Marco', 'Chloé', 'Sam', 'Inès', 'Bruno', 'Yuki',
    'Alice', 'Théo', 'Karim', 'Lina', 'Hugo', 'Zoé', 'Rémi', 'Fatou'];
  var HATS = ['#ffd166', '#ffbe55', '#f6f1e3', '#ffcf5c', '#ffb84d', '#ffe08a', '#f2c14e', '#ffd166',
    '#ffc46b', '#ffdf9e', '#ffd166', '#ffe9b0', '#ffcf5c', '#ffb84d', '#ffd98a', '#ffe08a'];

  var T_ATELIER = [
    { type: 'table', w: 1.5, h: 0.85, decor: 'work' },
    { type: 'table', w: 1.25, h: 0.8, decor: 'work' },
    { type: 'crate', w: 0.8, h: 0.8 },
    { type: 'pallet', w: 1.05, h: 0.8 },
    { type: 'shelf', w: 0.6, h: 1.4 },
    { type: 'drum', r: 0.3 }
  ];
  var T_BUREAU = [
    { type: 'desk', w: 1.5, h: 0.85, decor: 'papers' },
    { type: 'table', w: 1.15, h: 0.7, decor: 'papers' },
    { type: 'cabinet', w: 0.55, h: 1.3 },
    { type: 'plant', r: 0.24 }
  ];
  var T_STOCK = [
    { type: 'shelf', w: 0.6, h: 1.4 },
    { type: 'crate', w: 0.8, h: 0.8 },
    { type: 'crate', w: 0.95, h: 0.9 },
    { type: 'pallet', w: 1.05, h: 0.8 },
    { type: 'drum', r: 0.3 }
  ];
  var T_VESTIAIRE = [
    { type: 'lockers', w: 0.55, h: 1.8 },
    { type: 'lockers', w: 0.55, h: 1.4 },
    { type: 'bench', w: 1.4, h: 0.6 },
    { type: 'plant', r: 0.24 }
  ];
  var T_REFECTOIRE = [
    { type: 'table', w: 1.7, h: 0.85, decor: 'meals' },
    { type: 'table', w: 1.3, h: 0.8, decor: 'meals' },
    { type: 'counter', w: 0.65, h: 1.7 },
    { type: 'plant', r: 0.24 }
  ];
  var T_PAUSE = [
    { type: 'sofa', w: 1.4, h: 0.8 },
    { type: 'tableRound', r: 0.55 },
    { type: 'coffeeCorner', w: 1.2, h: 0.75 },
    { type: 'plant', r: 0.24 }
  ];
  var T_ARCHIVES = [
    { type: 'shelf', w: 0.6, h: 1.4 },
    { type: 'cabinet', w: 0.55, h: 1.3 },
    { type: 'crate', w: 0.8, h: 0.8 },
    { type: 'table', w: 1.15, h: 0.7, decor: 'papers' }
  ];
  var T_INFIRMERIE = [
    { type: 'table', w: 1.5, h: 0.8, decor: 'plain' },
    { type: 'cabinet', w: 0.55, h: 1.2 },
    { type: 'bench', w: 1.2, h: 0.6 },
    { type: 'plant', r: 0.24 }
  ];
  var PROP_SETS = {
    atelier: T_ATELIER, bureau: T_BUREAU, stock: T_STOCK, vestiaire: T_VESTIAIRE,
    refectoire: T_REFECTOIRE, cantine: T_REFECTOIRE, pause: T_PAUSE,
    archives: T_ARCHIVES, infirmerie: T_INFIRMERIE
  };

  /* Mobilier extérieur décoratif : emplacements fixes, tirés au sort par la graine. */
  var EXT_SPOTS = [
    { type: 'crate', x1: 1.3, y1: 3.3, x2: 2.2, y2: 4.2 },
    { type: 'pallet', x1: 2.3, y1: 3.4, x2: 3.2, y2: 4.2 },
    { type: 'barrier', x1: 1.15, y1: 5.0, x2: 2.9, y2: 5.2 },
    { type: 'drum', cx: 1.7, cy: 6.6, r: 0.32 },
    { type: 'crate', x1: 3.4, y1: 6.9, x2: 4.2, y2: 7.7 },
    { type: 'pallet', x1: 1.3, y1: 8.4, x2: 2.3, y2: 9.2 },
    { type: 'barrier', x1: 1.2, y1: 10.9, x2: 2.8, y2: 11.1 },
    { type: 'crate', x1: 3.3, y1: 12.0, x2: 4.1, y2: 12.8 },
    { type: 'pallet', x1: 1.4, y1: 13.4, x2: 2.4, y2: 14.2 },
    { type: 'drum', cx: 3.4, cy: 14.9, r: 0.32 },
    { type: 'crate', x1: 1.6, y1: 15.5, x2: 2.4, y2: 16.3 },
    { type: 'pallet', x1: 5.4, y1: 20.1, x2: 6.4, y2: 20.9 },
    { type: 'crate', x1: 7.0, y1: 20.1, x2: 7.8, y2: 20.9 },
    { type: 'barrier', x1: 12.5, y1: 19.9, x2: 14.1, y2: 20.1 },
    { type: 'pallet', x1: 15.4, y1: 20.0, x2: 16.4, y2: 20.8 },
    { type: 'crate', x1: 17.0, y1: 20.1, x2: 17.8, y2: 20.9 },
    { type: 'drum', cx: 19.2, cy: 20.4, r: 0.32 },
    { type: 'barrier', x1: 27.6, y1: 16.2, x2: 29.2, y2: 16.4 }
  ];

  /* ---------- Construction d'un niveau ---------- */
  function generate(options) {
    var p = normalize(options);
    var rng = makeRng(p.seed + '|' + p.rooms + '|' + p.workers + '|' + p.furniture);
    var walls = [], doors = [], labels = [], roomsMap = {}, roomList = [], doorByRoom = {};
    var fixedProps = [], extProps = [], roomProps = [], props, nav, bad, guard, i, j, k;

    /* 1. Découpage : rangée nord et rangée sud reliées par le couloir central. */
    var rowW = BX2 - BX1;
    var minN = Math.max(1, p.rooms - 6), maxN = Math.min(6, p.rooms - 1);
    var nNorth = clamp(Math.floor(p.rooms / 2) + ri(rng, -1, 1), minN, maxN);
    var nSouth = p.rooms - nNorth;

    function splitRow(n) {
      var avail = rowW - PART * (n - 1);
      var steps = Math.max(0, Math.floor((avail - n * MIN_ROOM_W) / 0.25));
      var ws = [], s;
      for (s = 0; s < n; s++) ws.push(MIN_ROOM_W);
      for (s = 0; s < steps; s++) ws[Math.floor(rng() * n)] += 0.25;
      var used = 0;
      for (s = 0; s < n - 1; s++) used += ws[s];
      ws[n - 1] = avail - used;
      return ws;
    }

    function buildRow(n, y1, y2, rowName) {
      var ws = splitRow(n), cursor = BX1, out = [], idx, b, x2, wx2;
      for (idx = 0; idx < n; idx++) {
        x2 = (idx === n - 1) ? BX2 : r2(cursor + ws[idx]);
        b = { x1: r2(cursor), x2: x2, y1: y1, y2: y2, row: rowName };
        b.cx = r2((b.x1 + b.x2) / 2); b.cy = r2((b.y1 + b.y2) / 2);
        out.push(b);
        if (idx < n - 1) {
          wx2 = r2(x2 + PART);
          walls.push({ x1: x2, y1: y1, x2: wx2, y2: y2 });   // cloison
          cursor = wx2;
        }
      }
      return out;
    }
    var north = buildRow(nNorth, BY1, CN1, 'north');
    var south = buildRow(nSouth, CS2, BY2, 'south');
    roomList = north.concat(south);

    var defs = shuffle(rng, ROOM_DEFS.slice());
    for (i = 0; i < roomList.length; i++) {
      var rm = roomList[i];
      rm.id = 'room' + i;
      rm.name = defs[i % defs.length].name;
      rm.type = defs[i % defs.length].type;
      roomsMap[rm.id] = { name: rm.name, x1: rm.x1, y1: rm.y1, x2: rm.x2, y2: rm.y2 };
    }

    /* 2. Une porte par pièce, ouverte sur le couloir. */
    function makeDoor(room) {
      var lo = room.x1 + DOOR_HALF + 0.24, hi = room.x2 - DOOR_HALF - 0.24;
      if (lo > hi) { lo = hi = (room.x1 + room.x2) / 2; }
      var c = clamp(room.cx + rr(rng, -0.45, 0.45), lo, hi);
      var d;
      if (room.row === 'north') d = { x1: r2(c - DOOR_HALF), x2: r2(c + DOOR_HALF), hingeY: 8.6, wallY: 8.6, dir: 'north' };
      else d = { x1: r2(c - DOOR_HALF), x2: r2(c + DOOR_HALF), hingeY: 10.94, wallY: 10.8, dir: 'south' };
      d.cx = r2((d.x1 + d.x2) / 2);
      d.roomId = room.id;
      doors.push(d);
      doorByRoom[room.id] = d;
    }
    for (i = 0; i < roomList.length; i++) makeDoor(roomList[i]);

    /* Murs du couloir : segments entre les portes. */
    function corridorWall(rowRooms, y1, y2) {
      var cursor = BX1;
      for (var idx = 0; idx < rowRooms.length; idx++) {
        var d = doorByRoom[rowRooms[idx].id];
        if (d.x1 > cursor + 0.005) walls.push({ x1: r2(cursor), y1: y1, x2: d.x1, y2: y2 });
        cursor = d.x2;
      }
      if (cursor < BX2 - 0.005) walls.push({ x1: r2(cursor), y1: y1, x2: BX2, y2: y2 });
    }
    corridorWall(north, CN1, CN2);
    corridorWall(south, CS1, CS2);

    /* 3. Sorties : Est (couloir) et Sud (une pièce du bas au hasard). */
    var exitRoom = south[ri(rng, 0, south.length - 1)];
    var exC = clamp(exitRoom.cx + rr(rng, -0.3, 0.3), exitRoom.x1 + 1.1, exitRoom.x2 - 1.1);
    var exX1 = r2(exC - 0.85), exX2 = r2(exC + 0.85);
    var exits = [
      { id: 'east', side: 'east', x: r2((BX2 + BX2 + WT) / 2), y: 10.02, x1: BX2, x2: r2(BX2 + WT), y1: 9.15, y2: 10.9, label: 'SORTIE EST' },
      { id: 'south', side: 'south', x: r2(exC), y: 16.36, x1: exX1, x2: exX2, y1: BY2, y2: r2(BY2 + WT), label: 'SORTIE SUD' }
    ];

    /* Murs extérieurs (avec les deux ouvertures). */
    walls.push({ x1: BX1 - WT, y1: BY1 - WT, x2: BX2 + WT, y2: BY1 });   // haut
    walls.push({ x1: BX1 - WT, y1: BY1 - WT, x2: BX1, y2: BY2 + WT });   // gauche
    walls.push({ x1: BX1 - WT, y1: BY2, x2: exX1, y2: BY2 + WT });       // bas, gauche de la sortie
    walls.push({ x1: exX2, y1: BY2, x2: BX2 + WT, y2: BY2 + WT });       // bas, droite de la sortie
    walls.push({ x1: BX2, y1: BY1 - WT, x2: BX2 + WT, y2: 9.15 });       // droite, haut
    walls.push({ x1: BX2, y1: 10.9, x2: BX2 + WT, y2: BY2 + WT });       // droite, bas

    var floors = [
      { x1: BX1, y1: BY1, x2: BX2, y2: CN1, color: '#8fd6ff', alpha: 0.052 },
      { x1: BX1, y1: CS2, x2: BX2, y2: BY2, color: '#8fd6ff', alpha: 0.052 },
      { x1: BX1, y1: CN2, x2: BX2, y2: CS1, color: '#a6e1ff', alpha: 0.075 }
    ];

    /* 4. Zones à laisser libres : devant chaque porte et devant la sortie Sud. */
    var zones = [];
    for (i = 0; i < roomList.length; i++) {
      var room0 = roomList[i], d0 = doorByRoom[room0.id];
      if (room0.row === 'north') zones.push({ x1: d0.cx - 1.05, x2: d0.cx + 1.05, y1: room0.y2 - 1.15, y2: room0.y2 });
      else zones.push({ x1: d0.cx - 1.05, x2: d0.cx + 1.05, y1: room0.y1, y2: room0.y1 + 1.15 });
    }
    zones.push({ x1: exX1 - 0.35, x2: exX2 + 0.35, y1: exitRoom.y2 - 1.2, y2: exitRoom.y2 });

    /* 5. Mobilier des pièces, selon leur type et le paramètre "mobilier". */
    function placeProps(room) {
      if (p.furniture <= 0) return;
      var set = PROP_SETS[room.type] || PROP_SETS.atelier;
      var wanted = Math.floor((p.furniture / 100) * 3 + rng());
      if (wanted > 3) wanted = 3;
      for (var n = 0; n < wanted; n++) {
        var tpl = set[Math.floor(rng() * set.length)];
        var sc = rr(rng, 0.93, 1.05), w, h, rad;
        if (tpl.r !== undefined) { rad = r2(tpl.r * sc); w = rad * 2; h = rad * 2; }
        else { w = r2(tpl.w * sc); h = r2(tpl.h * sc); }
        if (w > room.x2 - room.x1 - 2 * CLEAR || h > room.y2 - room.y1 - 2 * CLEAR) continue;
        var minX = room.x1 + CLEAR + w / 2, maxX = room.x2 - CLEAR - w / 2;
        var minY = room.y1 + CLEAR + h / 2, maxY = room.y2 - CLEAR - h / 2;
        if (minX > maxX || minY > maxY) continue;
        for (var t = 0; t < 26; t++) {
          var px = rr(rng, minX, maxX), py = rr(rng, minY, maxY);
          var box = { x1: px - w / 2, y1: py - h / 2, x2: px + w / 2, y2: py + h / 2 };
          var isBad = false, z, q;
          for (z = 0; z < zones.length && !isBad; z++) if (overlaps(box, zones[z])) isBad = true;
          for (q = 0; q < roomProps.length && !isBad; q++) if (overlaps(box, inflate(propBox(roomProps[q]), CLEAR))) isBad = true;
          if (isBad) continue;
          var pr;
          if (tpl.r !== undefined) pr = { type: tpl.type, cx: r2(px), cy: r2(py), r: rad, solid: true };
          else pr = { type: tpl.type, x1: r2(box.x1), y1: r2(box.y1), x2: r2(box.x2), y2: r2(box.y2), solid: true, decor: tpl.decor };
          pr._room = room.id;
          roomProps.push(pr);
          break;
        }
      }
    }
    for (i = 0; i < roomList.length; i++) placeProps(roomList[i]);

    /* Décors fixes : cônes du couloir, base vie, grue, stockage, cônes de la zone sûre. */
    var nCones = ri(rng, 0, 3);
    for (i = 0; i < nCones; i++) {
      fixedProps.push({ type: 'cone', cx: r2(rr(rng, 6.2, 23.8)), cy: rng() < 0.5 ? 9.0 : 10.4, r: 0.18, solid: false });
    }
    fixedProps.push(
      { type: 'office', x1: 1.3, y1: 17.6, x2: 4.5, y2: 20.5, solid: true, label: 'BASE VIE' },
      { type: 'crane', x1: 29.0, y1: 2.75, x2: 30.3, y2: 4.05, solid: true },
      { type: 'barrier', x1: 22.6, y1: 19.25, x2: 25.2, y2: 19.47, solid: true },
      { type: 'crate', x1: 23.2, y1: 19.7, x2: 24.0, y2: 20.5, solid: true },
      { type: 'pallet', x1: 24.3, y1: 19.8, x2: 25.1, y2: 20.6, solid: true },
      { type: 'cone', cx: 27.75, cy: 7.75, r: 0.18, solid: false },
      { type: 'cone', cx: 33.05, cy: 7.75, r: 0.18, solid: false },
      { type: 'cone', cx: 27.75, cy: 13.25, r: 0.18, solid: false },
      { type: 'cone', cx: 33.05, cy: 13.25, r: 0.18, solid: false }
    );

    /* Mobilier extérieur tiré au sort. */
    var extOrder = shuffle(rng, EXT_SPOTS.slice());
    var extCount = ri(rng, 4, 7);
    for (i = 0; i < extCount && i < extOrder.length; i++) {
      var sp = extOrder[i], ep;
      if (sp.r !== undefined) ep = { type: sp.type, cx: sp.cx, cy: sp.cy, r: sp.r, solid: true };
      else ep = { type: sp.type, x1: sp.x1, y1: sp.y1, x2: sp.x2, y2: sp.y2, solid: true };
      ep._ext = true;
      extProps.push(ep);
    }

    /* 6. Places dans le point de rassemblement. */
    var slots = [];
    if (p.workers <= 8) {
      [28.5, 29.8, 31.1, 32.4].forEach(function (sx) {
        [10.25, 12.25].forEach(function (sy) { slots.push({ x: sx, y: sy }); });
      });
    } else {
      [28.5, 29.8, 31.1, 32.4].forEach(function (sx) {
        [9.55, 10.65, 11.75, 12.85].forEach(function (sy) { slots.push({ x: sx, y: sy }); });
      });
    }

    /* 7. Ouvriers répartis dans les pièces (au moins un par pièce quand il y en a assez). */
    var counts = [];
    for (i = 0; i < roomList.length; i++) counts.push(0);
    if (p.workers <= roomList.length) {
      var order = [];
      for (i = 0; i < roomList.length; i++) order.push(i);
      shuffle(rng, order);
      for (i = 0; i < p.workers; i++) counts[order[i]] = 1;
    } else {
      for (i = 0; i < p.workers; i++) {
        var minC = Infinity;
        for (k = 0; k < counts.length; k++) if (counts[k] < minC) minC = counts[k];
        var cand = [];
        for (k = 0; k < counts.length; k++) if (counts[k] === minC) cand.push(k);
        counts[cand[Math.floor(rng() * cand.length)]]++;
      }
    }
    var assign = [];
    for (i = 0; i < counts.length; i++) for (k = 0; k < counts[i]; k++) assign.push(i);
    shuffle(rng, assign);

    function pointInZones(x, y, m) {
      for (var z = 0; z < zones.length; z++) {
        var zo = zones[z];
        if (x > zo.x1 - m && x < zo.x2 + m && y > zo.y1 - m && y < zo.y2 + m) return true;
      }
      return false;
    }
    function pointHitsProp(x, y, margin) {
      for (var q = 0; q < roomProps.length; q++) {
        var b = inflate(propBox(roomProps[q]), margin);
        if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true;
      }
      return false;
    }
    function freeSpot(room, placed) {
      var minX = room.x1 + 0.55, maxX = room.x2 - 0.55, minY = room.y1 + 0.55, maxY = room.y2 - 0.55;
      for (var t = 0; t < 48; t++) {
        var x = r2(rr(rng, minX, maxX)), y = r2(rr(rng, minY, maxY));
        if (pointHitsProp(x, y, 0.45)) continue;
        if (pointInZones(x, y, 0.35)) continue;
        var close = false;
        for (var q = 0; q < placed.length; q++) {
          var dx = placed[q].x - x, dy = placed[q].y - y;
          if (dx * dx + dy * dy < 0.4225) { close = true; break; }
        }
        if (close) continue;
        return { x: x, y: y };
      }
      return { x: r2(room.cx), y: r2(room.row === 'north' ? room.y2 - 0.9 : room.y1 + 0.9) };
    }

    var workers = [];
    for (i = 0; i < p.workers; i++) {
      var wrm = roomList[assign[i]];
      var spot = freeSpot(wrm, workers);
      workers.push({
        id: 'w' + i, name: NAMES[i % NAMES.length], room: wrm.id, hat: HATS[i % HATS.length],
        x: spot.x, y: spot.y, homeX: spot.x, homeY: spot.y,
        speed: r2(rr(rng, 0.92, 1.18)), lureSpeed: r2(rr(rng, 1.85, 2.12))
      });
    }

    /* 8. Vérification : chaque ouvrier doit pouvoir rejoindre sa place. */
    function makeNav() {
      return new C.Nav(C.WORLD, walls, fixedProps.concat(extProps, roomProps), C.NAV_CLEARANCE);
    }
    function roomById(id) {
      for (var idx = 0; idx < roomList.length; idx++) if (roomList[idx].id === id) return roomList[idx];
      return null;
    }
    function fixWorkers() {
      for (var wi = 0; wi < workers.length; wi++) {
        var wk = workers[wi];
        if (nav.walkable(wk.x, wk.y)) continue;
        var room = roomById(wk.room);
        var nw = nav.nearestWalkable(wk.x, wk.y, 10);
        if (nw && room && nw.x > room.x1 && nw.x < room.x2 && nw.y > room.y1 && nw.y < room.y2) {
          wk.x = wk.homeX = nw.x; wk.y = wk.homeY = nw.y;
        } else if (room) {
          var dr = doorByRoom[wk.room];
          var fy = room.row === 'north' ? room.y2 - 1.0 : room.y1 + 1.0;
          var nc = nav.nearestWalkable(dr.cx, fy, 14);
          if (nc) { wk.x = wk.homeX = nc.x; wk.y = wk.homeY = nc.y; }
        }
      }
    }
    function failingRooms() {
      var out = {};
      for (var wi = 0; wi < workers.length; wi++) {
        var wk = workers[wi];
        if (!nav.walkable(wk.x, wk.y) || !nav.findPath(wk.x, wk.y, slots[wi].x, slots[wi].y)) out[wk.room] = true;
      }
      return out;
    }
    for (guard = 0; guard < 6; guard++) {
      nav = makeNav();
      fixWorkers();
      bad = failingRooms();
      if (!hasKeys(bad)) break;
      var removed = false;
      for (k = 0; k < roomProps.length; k++) {
        if (bad[roomProps[k]._room]) { roomProps.splice(k, 1); k--; removed = true; }
      }
      if (!removed && extProps.length) { extProps = []; removed = true; }
      if (!removed && roomProps.length) { roomProps = []; removed = true; }
      if (!removed) break;
    }
    props = fixedProps.concat(extProps, roomProps);

    /* 9. Étiquettes du plan. */
    function labelFree(x, y, room) {
      if (x < room.x1 + 0.35 || x > room.x2 - 0.35 || y < room.y1 + 0.3 || y > room.y2 - 0.3) return false;
      for (var q = 0; q < roomProps.length; q++) {
        var b = inflate(propBox(roomProps[q]), 0.3);
        if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return false;
      }
      return true;
    }
    for (i = 0; i < roomList.length; i++) {
      var rl = roomList[i], hgt = rl.y2 - rl.y1;
      var cands = [
        [rl.cx, rl.y1 + hgt * 0.5], [rl.cx, rl.y1 + hgt * 0.32], [rl.cx, rl.y1 + hgt * 0.68],
        [rl.cx, rl.y2 - 0.62], [rl.cx, rl.y1 + 0.62]
      ];
      var lx = rl.cx, ly = rl.y1 + hgt * 0.5;
      for (j = 0; j < cands.length; j++) {
        if (labelFree(cands[j][0], cands[j][1], rl)) { lx = cands[j][0]; ly = cands[j][1]; break; }
      }
      labels.push({ x: r2(lx), y: r2(ly), text: rl.name, cls: 'room' });
    }
    labels.push({ x: 26.32, y: 8.7, text: 'SORTIE EST →', cls: 'exit' });
    labels.push({ x: r2(exX1 - 0.9), y: 17.05, text: 'SORTIE SUD ↓', cls: 'exit' });
    labels.push({ x: 30.4, y: 7.93, text: 'POINT DE', cls: 'safe-kicker' });
    labels.push({ x: 30.4, y: 8.32, text: 'RASSEMBLEMENT', cls: 'safe-title' });
    labels.push({ x: 30.4, y: 8.8, text: '0 / ' + p.workers + ' ÉVACUÉS', cls: 'safe-sub', id: 'safeSub' });
    labels.push({ x: 30.4, y: 14.25, text: 'ZONE SÉCURISÉE · ACCÈS LIBRE', cls: 'zone' });
    labels.push({ x: 2.9, y: 17.95, text: 'BASE VIE', cls: 'zone' });
    labels.push({ x: 2.2, y: 5.95, text: 'AIRE DE STOCKAGE', cls: 'zone' });
    labels.push({ x: 23.9, y: 18.99, text: 'STOCKAGE', cls: 'zone' });
    labels.push({ x: 29.65, y: 4.52, text: 'GRUE', cls: 'zone' });
    labels.push({ x: 15.0, y: 1.76, text: '21,00 m', cls: 'dim' });
    labels.push({ x: 3.62, y: 9.6, text: '14,00 m', cls: 'dim', rot: -90 });
    labels.push({ x: 1.55, y: 0.93, text: 'N', cls: 'north' });
    labels.push({ x: 9.0, y: 21.15, text: 'CHANTIER 7 · PLAN DE MASSE · NIVEAU 0 · ÉCHELLE 1:100 · INDICE C', cls: 'micro' });

    var classic = CLASSIC;
    return {
      key: 'gen:' + p.seed + ':' + p.rooms + ':' + p.workers + ':' + p.furniture,
      name: 'Plan généré',
      params: p,
      walls: walls, floors: floors, rooms: roomsMap, doors: doors, exits: exits, props: props,
      workers: workers, slots: slots, labels: labels,
      safe: classic.safe, building: classic.building, crane: classic.crane,
      playerDef: { x: 7.8, y: 9.75, radius: 0.28, speed: 4.35 }
    };
  }

  /* ---------- Plan classique (d'origine) et application au jeu ---------- */
  var CLASSIC = {
    key: 'classique', name: 'Plan classique', params: null,
    walls: C.WALLS, floors: C.FLOORS, rooms: C.ROOMS, doors: C.DOORS, exits: C.EXITS,
    props: C.PROPS, workers: C.WORKERS, slots: C.SLOTS, labels: C.LABELS,
    safe: C.SAFE, building: C.BUILDING, crane: C.CRANE, playerDef: C.PLAYER_DEF
  };

  function apply(level) {
    level = level || CLASSIC;
    C.WALLS = level.walls;
    C.FLOORS = level.floors;
    C.ROOMS = level.rooms;
    C.DOORS = level.doors;
    C.EXITS = level.exits;
    C.PROPS = level.props;
    C.WORKERS = level.workers;
    C.SLOTS = level.slots;
    C.LABELS = level.labels;
    C.SAFE = level.safe;
    C.BUILDING = level.building;
    C.CRANE = level.crane;
    C.PLAYER_DEF = level.playerDef;
    C.CURRENT = level;
    return level;
  }

  /* ---------- URL : même graine + mêmes réglages = même plan ---------- */
  function parseQuery(search) {
    var out = {}, q = String(search || '').replace(/^[?&]/, ''), parts, i, eq, key, val;
    if (!q) return out;
    parts = q.split('&');
    for (i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      eq = parts[i].indexOf('=');
      key = eq < 0 ? parts[i] : parts[i].slice(0, eq);
      val = eq < 0 ? '' : parts[i].slice(eq + 1);
      try { key = decodeURIComponent(key.replace(/\+/g, ' ')); val = decodeURIComponent(val.replace(/\+/g, ' ')); } catch (e) { /* ignoré */ }
      out[key] = val;
    }
    return out;
  }
  function fromQuery(search) {
    var q = parseQuery(search);
    var seed = q.seed !== undefined ? q.seed : q.graine;
    if (!seed || !String(seed).trim()) return CLASSIC;
    return generate({
      seed: seed,
      rooms: q.pieces !== undefined ? q.pieces : q.rooms,
      workers: q.ouvriers !== undefined ? q.ouvriers : q.workers,
      furniture: q.mobilier !== undefined ? q.mobilier : q.furniture
    });
  }
  function toQuery(level) {
    if (!level || level.key === 'classique' || !level.params) return '';
    var p = level.params;
    return '?seed=' + encodeURIComponent(p.seed) + '&pieces=' + p.rooms +
      '&ouvriers=' + p.workers + '&mobilier=' + p.furniture;
  }
  function randomSeed() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }

  C.LevelGen = {
    DEFAULTS: DEFAULTS,
    LIMITS: LIMITS,
    CLASSIC: CLASSIC,
    normalize: normalize,
    generate: generate,
    apply: apply,
    fromQuery: fromQuery,
    toQuery: toQuery,
    randomSeed: randomSeed
  };
  C.CURRENT = CLASSIC;
})();
