/* Chantier 7 — données du plan, des ouvriers et des techniques. */
(function () {
  'use strict';
  var C = window.Chantier = window.Chantier || {};

  C.WORLD = { w: 35, h: 22, bounds: { x1: 0.85, y1: 0.85, x2: 34.15, y2: 21.15 } };
  C.BUILDING = { x1: 4.78, y1: 2.78, x2: 25.22, y2: 16.22 };
  C.SAFE = { x1: 27.4, y1: 7.4, x2: 33.4, y2: 13.6, headerY: 8.32, subY: 8.8 };
  C.PLAYER_DEF = { x: 7.8, y: 9.75, radius: 0.28, speed: 4.35 };
  C.NPC_RADIUS = 0.24;           // rayon visuel / navigation des ouvriers
  C.NAV_CLEARANCE = 0.25;        // marge autour des murs et du mobilier
  C.LURE_SPEED = 2.05;
  C.FLEE_SPEED = 2.85;
  C.EVAC_SPEED = 2.45;
  C.COFFEE_ARRIVE = 0.58;
  C.SAFE_ARRIVE = 0.24;

  C.PALETTE = {
    wall: '#dcecef', wallTop: '#f5fcfc', ink: '#9fc9dd', cyan: '#62d9ff',
    amber: '#ffc65c', orange: '#ff8c42', coral: '#ff6b6b', green: '#66e3a4',
    cream: '#fff3dd', dark: '#04131f', slate: '#143247', skin: '#f3c9a2'
  };

  /* ---------- Murs (rectangles solides) ---------- */
  var T = 0.28; // épaisseur
  C.WALLS = [
    // enveloppe extérieure
    { x1: 4.5, y1: 2.5, x2: 25.5, y2: 2.78 },                         // haut
    { x1: 4.5, y1: 2.5, x2: 4.78, y2: 16.5 },                         // gauche
    { x1: 4.5, y1: 16.22, x2: 10.3, y2: 16.5 },                       // bas, gauche
    { x1: 12.0, y1: 16.22, x2: 25.5, y2: 16.5 },                      // bas, droite
    { x1: 25.22, y1: 2.5, x2: 25.5, y2: 9.15 },                       // droite, haut
    { x1: 25.22, y1: 10.9, x2: 25.5, y2: 16.5 },                      // droite, bas
    // mur nord du couloir (y = 8,6) avec 4 portes
    { x1: 4.78, y1: 8.46, x2: 6.4, y2: 8.74 },
    { x1: 7.8, y1: 8.46, x2: 11.2, y2: 8.74 },
    { x1: 12.6, y1: 8.46, x2: 16.4, y2: 8.74 },
    { x1: 17.8, y1: 8.46, x2: 22.2, y2: 8.74 },
    { x1: 23.6, y1: 8.46, x2: 25.22, y2: 8.74 },
    // mur sud du couloir (y = 10,8) avec 4 portes
    { x1: 4.78, y1: 10.66, x2: 6.4, y2: 10.94 },
    { x1: 7.8, y1: 10.66, x2: 12.2, y2: 10.94 },
    { x1: 13.6, y1: 10.66, x2: 17.0, y2: 10.94 },
    { x1: 18.4, y1: 10.66, x2: 22.2, y2: 10.94 },
    { x1: 23.6, y1: 10.66, x2: 25.22, y2: 10.94 },
    // cloisons nord
    { x1: 8.88, y1: 2.78, x2: 9.12, y2: 8.46 },
    { x1: 14.38, y1: 2.78, x2: 14.62, y2: 8.46 },
    { x1: 19.88, y1: 2.78, x2: 20.12, y2: 8.46 },
    // cloisons sud
    { x1: 9.88, y1: 10.94, x2: 10.12, y2: 16.22 },
    { x1: 15.08, y1: 10.94, x2: 15.32, y2: 16.22 },
    { x1: 19.88, y1: 10.94, x2: 20.12, y2: 16.22 }
  ];

  C.FLOORS = [
    { x1: 4.78, y1: 2.78, x2: 25.22, y2: 8.46, color: '#8fd6ff', alpha: 0.052 },
    { x1: 4.78, y1: 10.94, x2: 25.22, y2: 16.22, color: '#8fd6ff', alpha: 0.052 },
    { x1: 4.78, y1: 8.74, x2: 25.22, y2: 10.66, color: '#a6e1ff', alpha: 0.075 }
  ];

  C.ROOMS = {
    atelierA: { name: 'ATELIER A', x1: 4.78, y1: 2.78, x2: 8.88, y2: 8.46 },
    atelierB: { name: 'ATELIER B', x1: 9.12, y1: 2.78, x2: 14.38, y2: 8.46 },
    refectoire: { name: 'RÉFECTOIRE', x1: 14.62, y1: 2.78, x2: 19.88, y2: 8.46 },
    bureau: { name: 'BUREAU', x1: 20.12, y1: 2.78, x2: 25.22, y2: 8.46 },
    vestiaire: { name: 'VESTIAIRE', x1: 4.78, y1: 10.94, x2: 9.88, y2: 16.22 },
    atelierC: { name: 'ATELIER C', x1: 10.12, y1: 10.94, x2: 15.08, y2: 16.22 },
    stock: { name: 'STOCK', x1: 15.32, y1: 10.94, x2: 19.88, y2: 16.22 },
    pause: { name: 'SALLE DE PAUSE', x1: 20.12, y1: 10.94, x2: 25.22, y2: 16.22 }
  };

  /* Portes intérieures : x1..x2 = passage, hinge = axe de rotation. */
  C.DOORS = [
    { x1: 6.4, x2: 7.8, hingeY: 8.6, wallY: 8.6, dir: 'north' },
    { x1: 11.2, x2: 12.6, hingeY: 8.6, wallY: 8.6, dir: 'north' },
    { x1: 16.4, x2: 17.8, hingeY: 8.6, wallY: 8.6, dir: 'north' },
    { x1: 22.2, x2: 23.6, hingeY: 8.6, wallY: 8.6, dir: 'north' },
    { x1: 6.4, x2: 7.8, hingeY: 10.94, wallY: 10.8, dir: 'south' },
    { x1: 12.2, x2: 13.6, hingeY: 10.94, wallY: 10.8, dir: 'south' },
    { x1: 17.0, x2: 18.4, hingeY: 10.94, wallY: 10.8, dir: 'south' },
    { x1: 22.2, x2: 23.6, hingeY: 10.94, wallY: 10.8, dir: 'south' }
  ];

  C.EXITS = [
    { id: 'east', side: 'east', x: 25.36, y: 10.02, x1: 25.22, x2: 25.5, y1: 9.15, y2: 10.9, label: 'SORTIE EST' },
    { id: 'south', side: 'south', x: 11.15, y: 16.36, x1: 10.3, x2: 12.0, y1: 16.22, y2: 16.5, label: 'SORTIE SUD' }
  ];

  /* ---------- Mobilier et installations ---------- */
  function rectProp(type, x1, y1, x2, y2, extra) {
    var p = { type: type, x1: x1, y1: y1, x2: x2, y2: y2, solid: true };
    if (extra) for (var k in extra) p[k] = extra[k];
    return p;
  }
  function roundProp(type, cx, cy, r, solid, extra) {
    var p = { type: type, cx: cx, cy: cy, r: r, solid: solid !== false };
    if (extra) for (var k in extra) p[k] = extra[k];
    return p;
  }

  C.PROPS = [
    // Atelier A
    rectProp('table', 5.3, 3.3, 7.0, 4.15, { decor: 'work' }),
    rectProp('crate', 7.55, 3.15, 8.45, 4.05),
    rectProp('pallet', 5.15, 7.25, 6.25, 8.05),
    // Atelier B
    rectProp('table', 10.1, 3.3, 12.1, 4.15, { decor: 'work' }),
    rectProp('crate', 13.5, 3.25, 14.3, 4.05),
    rectProp('table', 9.55, 6.85, 10.75, 7.3, { decor: 'plain' }),
    rectProp('pallet', 12.95, 7.05, 14.25, 7.85),
    // Réfectoire
    rectProp('table', 15.4, 4.0, 18.9, 4.95, { decor: 'meals' }),
    rectProp('table', 15.4, 6.15, 17.6, 6.95, { decor: 'meals' }),
    rectProp('counter', 18.95, 5.2, 19.6, 7.6),
    // Bureau
    rectProp('desk', 20.9, 3.25, 23.1, 4.15, { decor: 'papers' }),
    rectProp('cabinet', 24.35, 5.9, 24.95, 7.5),
    rectProp('table', 20.45, 6.8, 21.75, 7.55, { decor: 'papers' }),
    // Couloir
    rectProp('barrier', 14.3, 9.0, 15.9, 9.22),
    rectProp('pallet', 20.9, 9.0, 22.1, 9.45),
    roundProp('cone', 10.4, 9.2, 0.18, false),
    roundProp('cone', 18.7, 10.27, 0.18, false),
    // Vestiaire
    rectProp('lockers', 4.9, 11.4, 5.45, 15.4),
    rectProp('bench', 7.1, 12.9, 9.1, 13.55),
    rectProp('pallet', 8.8, 15.25, 9.7, 15.95),
    // Atelier C
    rectProp('table', 13.5, 11.35, 14.8, 12.3, { decor: 'work' }),
    rectProp('crate', 10.4, 13.0, 11.25, 13.85),
    rectProp('pallet', 13.75, 15.2, 14.8, 16.05),
    // Stock
    rectProp('shelf', 15.55, 11.35, 16.2, 13.95),
    rectProp('crate', 18.55, 11.35, 19.55, 12.3),
    rectProp('crate', 18.75, 14.85, 19.6, 15.8),
    rectProp('pallet', 16.4, 15.1, 17.6, 15.9),
    // Salle de pause
    rectProp('sofa', 23.55, 11.25, 25.1, 12.1),
    roundProp('tableRound', 21.55, 13.7, 0.6, true),
    rectProp('coffeeCorner', 20.5, 15.1, 21.8, 15.9),
    roundProp('plant', 24.55, 15.45, 0.25, true),
    // Extérieur : grue, base vie, stockages
    rectProp('crane', 29.0, 2.75, 30.3, 4.05),
    rectProp('office', 1.3, 17.6, 4.5, 20.5, { label: 'BASE VIE' }),
    rectProp('barrier', 1.15, 3.0, 2.9, 3.2),
    rectProp('crate', 1.3, 3.35, 2.2, 4.25),
    rectProp('pallet', 2.35, 3.45, 3.2, 4.2),
    roundProp('drum', 1.7, 5.1, 0.32, true),
    roundProp('drum', 26.2, 14.5, 0.32, true),
    rectProp('barrier', 22.6, 19.25, 25.2, 19.47),
    rectProp('crate', 23.2, 19.7, 24.0, 20.5),
    rectProp('pallet', 24.3, 19.8, 25.1, 20.6),
    // Cônes décoratifs autour du point de rassemblement
    roundProp('cone', 27.75, 7.75, 0.18, false),
    roundProp('cone', 33.05, 7.75, 0.18, false),
    roundProp('cone', 27.75, 13.25, 0.18, false),
    roundProp('cone', 33.05, 13.25, 0.18, false)
  ];

  /* ---------- Ouvriers ---------- */
  C.WORKERS = [
    { id: 'leo',   name: 'Léo',   room: 'atelierA',  x: 6.2,  y: 5.35, homeX: 6.2,  homeY: 5.25, speed: 1.05, lureSpeed: 1.95, hat: '#ffd166' },
    { id: 'nadia', name: 'Nadia', room: 'atelierB',  x: 11.1, y: 5.35, homeX: 11.3, homeY: 5.25, speed: 1.18, lureSpeed: 2.05, hat: '#ffbe55' },
    { id: 'marco', name: 'Marco', room: 'refectoire', x: 16.7, y: 5.55, homeX: 17.1, homeY: 5.55, speed: 0.95, lureSpeed: 1.90, hat: '#f6f1e3' },
    { id: 'chloe', name: 'Chloé', room: 'bureau',    x: 22.4, y: 5.55, homeX: 22.3, homeY: 5.55, speed: 1.08, lureSpeed: 2.00, hat: '#ffcf5c' },
    { id: 'sam',   name: 'Sam',   room: 'vestiaire', x: 7.6,  y: 14.55, homeX: 7.7, homeY: 14.4, speed: 1.12, lureSpeed: 2.00, hat: '#ffb84d' },
    { id: 'ines',  name: 'Inès',  room: 'atelierC',  x: 12.15, y: 14.35, homeX: 12.1, homeY: 14.2, speed: 1.00, lureSpeed: 2.00, hat: '#ffe08a' },
    { id: 'bruno', name: 'Bruno', room: 'stock',     x: 17.75, y: 13.55, homeX: 17.7, homeY: 13.5, speed: 0.92, lureSpeed: 1.90, hat: '#f2c14e' },
    { id: 'yuki',  name: 'Yuki',  room: 'pause',     x: 22.75, y: 12.75, homeX: 22.6, homeY: 12.8, speed: 1.16, lureSpeed: 2.05, hat: '#ffd166' }
  ];

  /* Places dans le point de rassemblement (4 colonnes x 2 rangées). */
  C.SLOTS = [];
  [28.55, 29.85, 31.15, 32.45].forEach(function (x) {
    [10.25, 12.25].forEach(function (y) { C.SLOTS.push({ x: x, y: y }); });
  });

  /* ---------- Techniques ---------- */
  /* target : 'self' = l'action se fait autour du joueur ;
     'point' = l'action vise un lieu choisi au curseur (réservé aux évolutions futures). */
  C.TOOLS = {
    megaphone: {
      id: 'megaphone', name: 'Mégaphone', short: 'Appel autour de vous', key: '1', order: 1, target: 'self',
      color: '#62d9ff', cooldown: 3.2, range: 6.2, radius: 4.7, duration: 0,
      desc: "Appel autour de vous. Les murs bloquent le son."
    },
    beacon: {
      id: 'beacon', name: 'Balise', short: 'Aimant lumineux', key: '2', order: 2, target: 'self',
      color: '#ffd166', cooldown: 4.5, range: 8.0, radius: 5.7, duration: 9.0, maxActive: 2,
      desc: "Pose une balise à vos pieds : attire les ouvriers proches pendant 9 secondes."
    },
    coffee: {
      id: 'coffee', name: 'Café', short: 'Lure puis sortie', key: '3', order: 3, target: 'self',
      color: '#ff9b6a', cooldown: 19.0, range: 5.0, radius: 5.5, duration: 12.0,
      desc: "Installe un café à vos pieds : ceux qui l'atteignent filent au point de rassemblement."
    },
    whistle: {
      id: 'whistle', name: 'Sifflet', short: 'Fuite paniquée', key: '4', order: 4, target: 'self',
      color: '#ff6b6b', cooldown: 5.0, range: 6.5, radius: 3.4, duration: 0,
      desc: "Fait fuir les ouvriers autour de vous."
    }
  };
  C.TOOL_ORDER = ['megaphone', 'beacon', 'coffee', 'whistle'];

  /* ---------- Modes de jeu ---------- */
  C.MODES = [
    { id: 'normal', name: 'Normal', desc: "Le jeu d'origine : quatre techniques à recharges, tous les ouvriers à évacuer." },
    { id: 'stock', name: 'Stock limité', desc: "Plus de recharges : chaque technique a un nombre fixe d'usages (mégaphone 4, balise 3, café 2, sifflet 3). Il faut choisir ses actions." },
    { id: 'sansbruit', name: 'Sans bruit', desc: "Le mégaphone et le sifflet sont interdits. Seuls la balise et le café sont autorisés." },
    { id: 'curseur', name: 'Au curseur', desc: "Chaque technique vise le point indiqué par le curseur, à portée du joueur." },
    { id: 'vagues', name: 'Vagues', desc: "Les ouvriers entrent dans le bâtiment par vagues. La vague suivante arrive quand la précédente est évacuée." },
    { id: 'nuit', name: 'Nuit', desc: "Coupure de courant : on ne voit qu'autour du joueur, des balises et des cafés. Le mégaphone porte moins loin." },
    { id: 'escorte', name: 'Escorte', desc: "Un ouvrier blessé ne réagit pas aux techniques : approchez-vous, il vous suit. Menez-le au point de rassemblement." }
  ];
  C.MODE_BY_ID = {};
  for (var mi = 0; mi < C.MODES.length; mi++) C.MODE_BY_ID[C.MODES[mi].id] = C.MODES[mi];
  C.MODE_DEFAULT = 'normal';
  C.STOCK = { megaphone: 4, beacon: 3, coffee: 2, whistle: 3 };
  C.ESCORT_SPEED = 1.45;
  C.NIGHT_MEGAPHONE_RADIUS = 3.7;

  /* ---------- Étiquettes du plan (position en unités monde) ---------- */
  C.LABELS = [
    { x: 6.9, y: 6.15, text: 'ATELIER A', cls: 'room' },
    { x: 11.8, y: 5.6, text: 'ATELIER B', cls: 'room' },
    { x: 17.25, y: 5.55, text: 'RÉFECTOIRE', cls: 'room' },
    { x: 22.4, y: 5.5, text: 'BUREAU', cls: 'room' },
    { x: 7.25, y: 12.0, text: 'VESTIAIRE', cls: 'room' },
    { x: 11.95, y: 12.85, text: 'ATELIER C', cls: 'room' },
    { x: 17.85, y: 13.45, text: 'STOCK', cls: 'room' },
    { x: 22.8, y: 14.35, text: 'SALLE DE PAUSE', cls: 'room' },
    { x: 10.9, y: 10.28, text: 'COULOIR CENTRAL', cls: 'micro' },
    { x: 26.32, y: 8.7, text: 'SORTIE EST →', cls: 'exit' },
    { x: 8.05, y: 17.05, text: 'SORTIE SUD ↓', cls: 'exit' },
    { x: 30.4, y: 7.93, text: 'POINT DE', cls: 'safe-kicker' },
    { x: 30.4, y: 8.32, text: 'RASSEMBLEMENT', cls: 'safe-title' },
    { x: 30.4, y: 8.8, text: '0 / 8 ÉVACUÉS', cls: 'safe-sub', id: 'safeSub' },
    { x: 30.4, y: 14.25, text: 'ZONE SÉCURISÉE · ACCÈS LIBRE', cls: 'zone' },
    { x: 2.9, y: 17.95, text: 'BASE VIE', cls: 'zone' },
    { x: 2.2, y: 5.95, text: 'AIRE DE STOCKAGE', cls: 'zone' },
    { x: 23.9, y: 18.99, text: 'STOCKAGE', cls: 'zone' },
    { x: 29.65, y: 4.52, text: 'GRUE', cls: 'zone' },
    { x: 15.0, y: 1.76, text: '21,00 m', cls: 'dim' },
    { x: 3.62, y: 9.6, text: '14,00 m', cls: 'dim', rot: -90 },
    { x: 1.55, y: 0.93, text: 'N', cls: 'north' },
    { x: 9.0, y: 21.15, text: 'CHANTIER 7 · PLAN DE MASSE · NIVEAU 0 · ÉCHELLE 1:100 · INDICE C', cls: 'micro' }
  ];

  C.CRANE = {
    baseX: 29.65, baseY: 3.4,
    tipX: 13.5, tipY: 0.35,
    counterX: 32.9, counterY: 4.1,
    trolleyT: 0.64
  };

  C.insideBuilding = function (x, y) {
    var b = C.BUILDING;
    return x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2;
  };
})();
