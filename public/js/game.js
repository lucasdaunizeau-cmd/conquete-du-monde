/* =========================================================
   Moteur du jeu : territoire en cases, attaques progressives,
   économie, banques, bâtiments, camions, avions, IA, sauvegarde
   ========================================================= */
'use strict';
(function () {
  const Wd = CQ.W, { W, H, N, country, cities, cityAt } = Wd;
  const playable = Wd.playable;
  const listeners = {};
  CQ.on = (ev, fn) => (listeners[ev] = listeners[ev] || []).push(fn);
  CQ.emit = (ev, d) => (listeners[ev] || []).forEach(f => f(d));
  const rand = Math.random, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = n => { n = Math.round(n); const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(2).replace('.', ',') + 'M' : a >= 1e4 ? (n / 1e3).toFixed(1).replace('.', ',') + 'K' : a >= 1e3 ? (n / 1e3).toFixed(2).replace('.', ',') + 'K' : String(n); };
  CQ.fmt = fmt;

  /* ---------- Bâtiments ---------- */
  const BANK_CAP = [0, 25000, 55000, 110000, 200000, 350000, 550000, 850000, 1300000, 2000000, 3000000];
  const B = CQ.BUILD = {
    usine: { name: 'Usine', cost: 5000, info: l => `Envoie un camion de ${fmt(220 * l)} € toutes les 5 s vers vos banques` },
    banque: { name: 'Banque', cost: 8000, info: l => `Stocke jusqu'à ${fmt(BANK_CAP[l])} €. Si l'ennemi la prend, il vole l'argent qu'elle contient` },
    base: { name: 'Base militaire', cost: 7000, info: l => `+${6 * l} soldats/s, +${fmt(900 * l)} soldats max, troupes +${4 * l} % en attaque et +${3 * l} % en défense` },
    aeroport: { name: 'Aéroport', cost: 14000, info: l => `${l} avion${l > 1 ? 's' : ''} : chaque passage tue ${20 + 12 * l} soldats ennemis (portée ${50 + 10 * l} cases)` },
    port: { name: 'Port', cost: 6000, coastal: true, info: l => `Cargaison de ${fmt(396 * l)} € toutes les 7 s` },
    missile: { name: 'Lance-missiles', cost: 12000, info: l => `Salve de ${l} missile${l > 1 ? 's' : ''} d'affilée (portée ${100 + 20 * l} cases, ${fmt(MISSILE_COST)} € par missile, recharge 20 s). Chaque missile tue ${MISSILE_KILL} soldats et détruit le territoire touché` },
    antimissile: { name: 'Défense antimissile', cost: 10000, info: l => `Intercepte jusqu'à ${l} missile${l > 1 ? 's' : ''} par salve dans un rayon de ${25 + 3 * l} cases (recharge 15 s)` },
    navire: { name: 'Navire de guerre', cost: 9000, naval: true, info: l => `Se pose sur l'eau près d'un de vos ports. Coule les bateaux ennemis à ${6 + l} cases et combat les navires ennemis (${100 * l} points de vie)` },
    fort: { name: 'Fort', cost: 5000, info: l => `Dans un rayon de ${9 + 2 * l} cases, l'ennemi perd ×${(1.5 + 0.18 * l).toFixed(1).replace('.', ',')} soldats pour avancer` }
  };
  CQ.ORDER = ['usine', 'banque', 'base', 'aeroport', 'port', 'fort', 'missile', 'antimissile', 'navire'];
  const MISSILE_COST = 1500, MISSILE_KILL = 150;
  CQ.MISSILE_COST = MISSILE_COST;
  CQ.BANK_CAP = BANK_CAP;
  const MAX_LV = 10, BASE_CAP = 10000;
  CQ.MAX_LV = MAX_LV;

  /* ---------- Couleurs ---------- */
  function hsl(h, s, l) {
    s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  function palette(n) {
    const out = []; let h = 12;
    while (out.length < n) {
      h = (h + 137.508) % 360;
      if (h > 195 && h < 245) continue; // bleu réservé au joueur
      const i = out.length;
      out.push(hsl(h, 55 + (i % 3) * 12, 50 + (i % 4) * 6));
    }
    return out;
  }

  /* ---------- Tas binaire (front d'attaque) ---------- */
  class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.v.length; }
    push(v, k) {
      const K = this.k, V = this.v; let i = V.length; K.push(k); V.push(v);
      while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
      K[i] = k; V[i] = v;
    }
    pop() {
      const K = this.k, V = this.v, top = V[0], lk = K.pop(), lv = V.pop(), n = V.length;
      if (!n) return top;
      let i = 0;
      while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= lk) break; K[i] = K[c]; V[i] = V[c]; i = c; }
      K[i] = lk; V[i] = lv; return top;
    }
  }

  /* ---------- État ---------- */
  const G = CQ.G = { S: null };
  let owner, pidx, plist, bAt, dirty, dirtyList;
  const DIFF = { facile: { bot: 0.75, peace: 150 }, normal: { bot: 1, peace: 90 }, difficile: { bot: 1.25, peace: 45 } };

  function makePlayer(id, name, rgb, human, city) {
    return {
      id, name, human, rgb, color: hex(rgb), border: rgb.map(v => Math.round(v * 0.62)),
      alive: true, troops: 900, money: 5000, tiles: 0, cities: 0, sx: 0, sy: 0, capital: city, startCity: city,
      lab: { x: cities[city].x, y: cities[city].y }, rate: 0, income: 0,
      banks: [], forts: [], nb: {}, baseLv: 0, graphDirty: true, graph: null,
      ai: { next: 1 + rand() * 2, aggr: 0.7 + rand() * 0.7, ratio: 0.3 + rand() * 0.25 },
      stats: { maxTiles: 0, citiesTaken: 0 }
    };
  }

  function initArrays() {
    owner = new Uint16Array(N); pidx = new Int32Array(N).fill(-1);
    dirty = new Uint8Array(N); dirtyList = [];
    bAt = new Map();
  }
  function markDirty(t) { if (t >= 0 && t < N && !dirty[t]) { dirty[t] = 1; dirtyList.push(t); } }
  G.takeDirty = () => { const l = dirtyList; dirtyList = []; for (const t of l) dirty[t] = 0; return l; };
  G.owner = () => owner;
  G.ownerAt = t => owner[t];
  G.buildingAt = t => bAt.get(t);
  G.P = id => G.S.players[id];
  G.me = 1;
  G.human = () => G.S.players[G.me];
  G.plist = id => plist[id];

  const HUMAN_COLORS = [[47, 139, 255], [255, 77, 109], [46, 204, 113], [255, 196, 0], [176, 96, 255], [0, 210, 211], [255, 140, 40], [240, 240, 240]];
  // opts : { humans: [{ city, name, peer }], diff, mp }  (ou ancienne forme : ville, difficulté)
  G.newGame = function (opts, diff) {
    if (typeof opts === 'number') opts = { humans: [{ city: opts, name: 'Vous' }], diff };
    initArrays();
    const S = G.S = { v: 4, time: 0, speed: 1, diff: opts.diff, mp: opts.mp || null, humans: [], over: null, players: [null], cityOwner: new Array(cities.length).fill(0), buildings: [], attacks: [], trucks: [], planes: [], boats: [], missiles: [], nextId: 1 };
    const names = CQ.BOT_NAMES.slice().sort(() => rand() - 0.5);
    const used = new Set();
    opts.humans.forEach((h, i) => {
      const p = makePlayer(S.players.length, h.name || 'Vous', HUMAN_COLORS[i % HUMAN_COLORS.length], true, h.city);
      S.players.push(p); used.add(h.city);
      S.humans.push({ pid: p.id, peer: h.peer || null, name: p.name });
    });
    G.me = 1;
    const pal = palette(cities.length - used.size);
    let k = 0;
    cities.forEach((c, i) => { if (!used.has(i)) { S.players.push(makePlayer(S.players.length, names[k % names.length], pal[k], false, i)); k++; } });
    plist = S.players.map(() => []);
    // territoire de départ : un disque autour de la ville
    for (const p of S.players) {
      if (!p) continue;
      const c = cities[p.startCity], R = 4;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue;
        const x = Math.floor(c.x) + dx, y = Math.floor(c.y) + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const t = y * W + x;
        if (playable(t) && !owner[t]) setOwner(t, p.id);
      }
      if (owner[c.tile] !== p.id) setOwner(c.tile, p.id);
    }
    for (let t = 0; t < N; t++) markDirty(t);
    CQ.emit('start');
  };

  /* ---------- Propriété des cases ---------- */
  function setOwner(t, np) {
    const op = owner[t];
    if (op === np) return;
    const x = t % W, y = (t / W) | 0, S = G.S;
    if (op) {
      const L = plist[op], i = pidx[t], last = L.pop();
      if (last !== t) { L[i] = last; pidx[last] = i; }
      const p = S.players[op]; p.tiles--; p.sx -= x; p.sy -= y;
    }
    owner[t] = np;
    if (G.track) G.track.push(t);
    if (np) {
      pidx[t] = plist[np].length; plist[np].push(t);
      const p = S.players[np]; p.tiles++; p.sx += x; p.sy += y;
      if (p.tiles > p.stats.maxTiles) p.stats.maxTiles = p.tiles;
    } else pidx[t] = -1;
    markDirty(t); markDirty(t - 1); markDirty(t + 1); markDirty(t - W); markDirty(t + W); markDirty(t - W - 1); markDirty(t - W + 1); markDirty(t + W - 1); markDirty(t + W + 1);
    const ci = cityAt[t];
    if (ci >= 0) captureCity(ci, op, np);
    const b = bAt.get(t);
    if (b) captureBuilding(b, op, np);
    if (op && S.players[op].tiles === 0) eliminate(op, np);
  }
  G.setOwner = setOwner;

  function captureCity(ci, op, np) {
    const S = G.S;
    S.cityOwner[ci] = np;
    if (op) { const p = S.players[op]; p.cities--; p.graphDirty = true; if (p.capital === ci) p.capital = S.cityOwner.findIndex(o => o === op); }
    if (np) { const p = S.players[np]; p.cities++; p.graphDirty = true; if (p.capital < 0) p.capital = ci; if (op) p.stats.citiesTaken++; }
    if (op && G.S.time > 0) CQ.emit('city', { ci, op, np });
  }
  function captureBuilding(b, op, np) {
    const S = G.S;
    // case rendue neutre (missile) : le bâtiment est détruit, personne ne le récupère
    if (!np || !S.players[np]) { removeBuilding(b); return; }
    if (b.type === 'banque' && op) {
      const vp = S.players[op], share = vp.money / Math.max(1, vp.banks.length);
      vp.money -= share; S.players[np].money += share;
      if (share >= 1) CQ.emit('steal', { b, op, np, amount: share });
    }
    b.owner = np;
    refresh(S.players[op]); refresh(S.players[np]);
  }
  function eliminate(id, by) {
    const p = G.S.players[id];
    p.alive = false; p.troops = 0;
    G.S.attacks = G.S.attacks.filter(a => a.att !== id);
    CQ.emit('elim', { id, by });
  }

  /* ---------- Bâtiments ---------- */
  function refresh(p) {
    if (!p) return;
    const mine = G.S.buildings.filter(b => b.owner === p.id);
    p.banks = mine.filter(b => b.type === 'banque');
    p.forts = mine.filter(b => b.type === 'fort');
    p.baseLv = mine.filter(b => b.type === 'base').reduce((s, b) => s + b.level, 0);
    p.nb = {}; for (const b of mine) p.nb[b.type] = (p.nb[b.type] || 0) + 1;
    p.graphDirty = true;
  }
  G.cap = p => BASE_CAP + p.banks.reduce((s, b) => s + BANK_CAP[b.level], 0);
  G.maxTroops = p => 1500 + p.tiles * 2.6 + p.cities * 1000 + p.baseLv * 900;
  G.atkMult = p => 1 + Math.min(0.8, 0.04 * p.baseLv);
  G.defMult = p => 1 + Math.min(0.7, 0.03 * p.baseLv);
  G.buildCost = (p, type) => Math.round(B[type].cost * (1 + 0.4 * (p.nb[type] || 0)) / 100) * 100;
  G.upCost = b => Math.round(B[b.type].cost * b.level * 0.9 / 100) * 100;
  function addMoney(p, amt) { const cap = G.cap(p); if (p.money < cap) p.money = Math.min(cap, p.money + amt); }
  G.addMoney = addMoney;

  G.placeError = function (pid, type, t) {
    if (!B[type]) return 'Bâtiment inconnu.';
    if (B[type].naval) return navalError(pid, t);
    if (t < 0 || t >= N || !playable(t)) return 'Posez-le sur la terre ferme.';
    if (owner[t] !== pid) return 'Ce n\'est pas votre territoire.';
    const x = t % W, y = (t / W) | 0;
    for (const b of G.S.buildings) if ((b.x - x) ** 2 + (b.y - y) ** 2 < 36) return 'Trop près d\'un autre bâtiment.';
    for (const c of cities) if ((c.x - 0.5 - x) ** 2 + (c.y - 0.5 - y) ** 2 < 12) return 'Trop près d\'une ville.';
    if (B[type].coastal && !Wd.nearSea(t, 2)) return 'Le port doit être au bord de la mer.';
    const p = G.S.players[pid];
    if (p.money < G.buildCost(p, type)) return 'Pas assez d\'argent.';
    return null;
  };
  function navalError(pid, t) {
    if (!Number.isInteger(t) || t < 0 || t >= N) return 'Hors de la carte.';
    if (country[t]) return 'Le navire se pose sur l\'eau.';
    const x = t % W, y = (t / W) | 0, p = G.S.players[pid];
    const ports = p.nb.port ? G.S.buildings.filter(b => b.owner === pid && b.type === 'port') : [];
    if (!ports.length) return 'Il faut d\'abord un port.';
    if (!ports.some(b => (b.x - x) ** 2 + (b.y - y) ** 2 <= 144)) return 'Posez-le sur l\'eau, près d\'un de vos ports.';
    for (const b of G.S.buildings) if ((b.x - x) ** 2 + (b.y - y) ** 2 < 9) return 'Trop près d\'un autre navire ou bâtiment.';
    if (p.money < G.buildCost(p, 'navire')) return 'Pas assez d\'argent.';
    return null;
  }
  G.build = function (pid, type, t) {
    const err = G.placeError(pid, type, t);
    if (err) return err;
    const p = G.S.players[pid], cost = G.buildCost(p, type);
    p.money -= cost;
    const b = { id: G.S.nextId++, type, tile: t, x: t % W, y: (t / W) | 0, owner: pid, level: 1, t: rand() * 3 };
    initUnit(b);
    G.S.buildings.push(b); bAt.set(t, b);
    refresh(p);
    CQ.emit('built', b);
    return null;
  };
  G.upgrade = function (pid, b) {
    const p = G.S.players[pid];
    if (b.owner !== pid) return 'Ce bâtiment ne vous appartient pas.';
    if (b.level >= MAX_LV) return 'Niveau maximum atteint.';
    const c = G.upCost(b);
    if (p.money < c) return 'Pas assez d\'argent.';
    p.money -= c; b.level++; initUnit(b, true); refresh(p);
    CQ.emit('upgraded', b);
    return null;
  };

  function initUnit(b, up) {
    if (b.type === 'navire') b.hp = 100 * b.level;
    if (b.type === 'antimissile') { b.charges = b.level; b.rt = 0; }
    if (b.type === 'missile' && !up) b.cd = 0;
  }
  function removeBuilding(b) {
    const S = G.S, i = S.buildings.indexOf(b); if (i < 0) return;
    S.buildings.splice(i, 1); bAt.delete(b.tile);
    refresh(S.players[b.owner]);
    CQ.emit('removed', b);
  }
  G.removeBuilding = removeBuilding;

  /* ---------- Missiles et défense antimissile ---------- */
  G.missileRange = b => 100 + 20 * b.level;
  G.fireError = function (pid, b, t) {
    const S = G.S, p = S.players[pid];
    if (!b || b.type !== 'missile' || b.owner !== pid) return 'Ce lance-missiles ne vous appartient pas.';
    if (b.cd > 0) return `Rechargement : encore ${Math.ceil(b.cd)} s.`;
    if (!Number.isInteger(t) || t < 0 || t >= N || !playable(t)) return 'Visez la terre ferme.';
    const o = owner[t];
    if (o === pid) return 'C\'est votre propre territoire !';
    if (!o) return 'Visez un territoire ennemi.';
    if (S.players[o].human && !p.human && S.time < DIFF[S.diff].peace) return 'Trêve';
    if ((t % W - b.x) ** 2 + (((t / W) | 0) - b.y) ** 2 > G.missileRange(b) ** 2) return 'Hors de portée.';
    if (p.money < MISSILE_COST * b.level) return `Il faut ${fmt(MISSILE_COST * b.level)} € pour la salve.`;
    return null;
  };
  G.fire = function (pid, b, t) {
    const err = G.fireError(pid, b, t); if (err) return err;
    const S = G.S, p = S.players[pid], victim = owner[t], n = b.level;
    p.money -= MISSILE_COST * n; b.cd = 20;
    const tx0 = t % W + 0.5, ty0 = ((t / W) | 0) + 0.5;
    // défenses antimissile du joueur visé qui couvrent la cible
    const sites = S.buildings.filter(d => d.type === 'antimissile' && d.owner === victim && (d.x - tx0) ** 2 + (d.y - ty0) ** 2 <= (25 + 3 * d.level) ** 2);
    for (let i = 0; i < n; i++) {
      const tx = tx0 + (rand() - 0.5) * 3, ty = ty0 + (rand() - 0.5) * 3;
      const m = { id: S.nextId++, owner: pid, victim, sx: b.x + 0.5, sy: b.y + 0.5, tx, ty, t: -i * 0.35, d: Math.hypot(tx - b.x, ty - b.y), icp: null };
      const site = sites.find(d => d.charges > 0);
      if (site) { site.charges--; site.rt = 0; m.icp = [site.x + 0.5, site.y + 0.5]; }
      S.missiles.push(m); CQ.emit('missile', m);
    }
    return null;
  };
  function impact(m) {
    const S = G.S, x0 = Math.floor(m.tx), y0 = Math.floor(m.ty);
    if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
    const v = owner[y0 * W + x0] || m.victim, vp = v ? S.players[v] : null;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > 5) continue;
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const t = y * W + x;
      if (v && owner[t] === v && playable(t) && cityAt[t] < 0) setOwner(t, 0);
    }
    if (vp && vp.alive) vp.troops = Math.max(0, vp.troops - MISSILE_KILL);
    for (const b of S.buildings.slice()) {
      if (b.type === 'navire' || b.owner !== v || (b.x + 0.5 - m.tx) ** 2 + (b.y + 0.5 - m.ty) ** 2 > 6.5) continue;
      b.level--; if (b.level <= 0) removeBuilding(b); else { initUnit(b, true); CQ.emit('upgraded', b); refresh(S.players[b.owner]); }
    }
    CQ.emit('impact', { x: m.tx, y: m.ty, owner: m.owner, victim: v });
  }

  /* ---------- Routes (arbre couvrant entre villes et bâtiments) ---------- */
  G.graph = function (p) {
    if (!p.graphDirty && p.graph) return p.graph;
    const nodes = [];
    cities.forEach((c, i) => { if (G.S.cityOwner[i] === p.id) nodes.push({ x: c.x, y: c.y, city: i }); });
    for (const b of G.S.buildings) if (b.owner === p.id && b.type !== 'navire') nodes.push({ x: b.x + 0.5, y: b.y + 0.5, b });
    const n = nodes.length, edges = [], adj = nodes.map(() => []);
    if (n > 1) {
      const inT = new Uint8Array(n), best = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1);
      best[0] = 0;
      for (let k = 0; k < n; k++) {
        let u = -1;
        for (let i = 0; i < n; i++) if (!inT[i] && (u < 0 || best[i] < best[u])) u = i;
        inT[u] = 1;
        if (from[u] >= 0 && best[u] <= 130) {
          const e = { a: from[u], b: u, len: best[u] };
          edges.push(e); adj[u].push([from[u], e.len]); adj[from[u]].push([u, e.len]);
        }
        for (let i = 0; i < n; i++) if (!inT[i]) {
          const d = Math.hypot(nodes[i].x - nodes[u].x, nodes[i].y - nodes[u].y);
          if (d < best[i]) { best[i] = d; from[i] = u; }
        }
      }
    }
    p.graph = { nodes, edges, adj, v: (p.graph ? p.graph.v : 0) + 1 };
    p.graphDirty = false;
    return p.graph;
  };
  function route(p, srcB, wantBank) {
    const g = G.graph(p), s = g.nodes.findIndex(nd => nd.b === srcB);
    if (s < 0) return null;
    const dist = new Float64Array(g.nodes.length).fill(Infinity), prev = new Int32Array(g.nodes.length).fill(-1), done = new Uint8Array(g.nodes.length);
    dist[s] = 0;
    for (;;) {
      let u = -1; for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) break; done[u] = 1;
      const nd = g.nodes[u];
      if (u !== s && (wantBank ? nd.b && nd.b.type === 'banque' : nd.city != null)) {
        const pts = []; for (let v = u; v >= 0; v = prev[v]) pts.push([g.nodes[v].x, g.nodes[v].y]);
        return { pts: pts.reverse(), dest: nd };
      }
      for (const [v, w] of g.adj[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
    return null;
  }
  function spawnTruck(b, amount) {
    const p = G.S.players[b.owner];
    let r = (p.banks.length ? route(p, b, true) : null) || route(p, b, false);
    if (!r) {
      // pas de route : livraison directe à la banque ou ville la plus proche
      const targets = p.banks.length ? p.banks.map(k => ({ x: k.x + 0.5, y: k.y + 0.5, b: k })) : cities.filter((c, i) => G.S.cityOwner[i] === p.id).map(c => ({ x: c.x, y: c.y, city: c.idx }));
      if (!targets.length) { addMoney(p, amount); return; }
      targets.sort((u, v) => Math.hypot(u.x - b.x, u.y - b.y) - Math.hypot(v.x - b.x, v.y - b.y));
      r = { pts: [[b.x + 0.5, b.y + 0.5], [targets[0].x, targets[0].y]], dest: targets[0] };
    }
    if (G.S.trucks.filter(k => k.owner === p.id).length > 40) { addMoney(p, amount); return; }
    G.S.trucks.push({ owner: p.id, pts: r.pts, seg: 0, s: 0, amount, destTile: r.dest.b ? r.dest.b.tile : cities[r.dest.city].tile, kind: b.type });
  }

  /* ---------- Attaques ---------- */
  const NB = [-1, 1, -W, W];
  function adjCount(t, pid) {
    const x = t % W; let c = 0;
    if (x > 0 && owner[t - 1] === pid) c++;
    if (x < W - 1 && owner[t + 1] === pid) c++;
    if (t >= W && owner[t - W] === pid) c++;
    if (t < N - W && owner[t + W] === pid) c++;
    return c;
  }
  function isTarget(t, def) { return t >= 0 && t < N && owner[t] === def && playable(t); }
  function seed(A) {
    let n = 0;
    for (const t of plist[A.att]) {
      const x = t % W;
      for (let k = 0; k < 4; k++) {
        if ((k === 0 && x === 0) || (k === 1 && x === W - 1)) continue;
        const nb = t + NB[k];
        if (isTarget(nb, A.def)) { A.heap.push(nb, rand() * 2.2 - adjCount(nb, A.att)); n++; if (n === 1) { A.lx = nb % W; A.ly = (nb / W) | 0; } }
      }
    }
    return n;
  }
  G.borders = function (a, b) {
    for (const t of plist[a]) {
      const x = t % W;
      if (x > 0 && isTarget(t - 1, b)) return true;
      if (x < W - 1 && isTarget(t + 1, b)) return true;
      if (isTarget(t - W, b) || isTarget(t + W, b)) return true;
    }
    return false;
  };
  // lance (ou renforce) une attaque terrestre ; deduct = retirer les soldats de la réserve
  function launch(pid, def, troops, deduct) {
    const S = G.S, p = S.players[pid];
    let A = S.attacks.find(a => a.att === pid && a.def === def);
    const fresh = !A;
    if (!A) A = { id: S.nextId++, att: pid, def, troops: 0, heap: new Heap(), lx: 0, ly: 0, born: S.time, taken: 0 };
    const n = seed(A);
    if (!n && fresh) return 'NOBORDER';
    if (deduct) p.troops -= troops;
    const opp = def ? S.attacks.find(a => a.att === def && a.def === pid) : null;
    if (opp) { const c = Math.min(opp.troops, troops); opp.troops -= c; troops -= c; if (opp.troops < 1) S.attacks = S.attacks.filter(a => a !== opp); }
    if (troops <= 0) return null;
    A.troops += troops;
    if (fresh) S.attacks.push(A);
    CQ.emit('attack', A);
    return null;
  }
  G.attack = function (pid, def, troops) {
    const S = G.S, p = S.players[pid];
    troops = Math.floor(Math.min(troops, p.troops));
    if (def === pid) return 'C\'est déjà votre territoire.';
    if (def && !S.players[def].alive) return 'Ce joueur est éliminé.';
    if (troops < 1) return 'Pas assez de soldats.';
    if (def && S.players[def].human && !p.human && S.time < DIFF[S.diff].peace) return 'Trêve';
    return launch(pid, def, troops, true);
  };

  /* ---------- Bateaux de débarquement ---------- */
  const seen = new Uint32Array(N), prev = new Int32Array(N), bq = new Int32Array(N); let gen = 1;
  const D8 = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
  function nearestCoastOf(def, t0) {
    const x0 = t0 % W, y0 = (t0 / W) | 0;
    for (let r = 0; r <= 30; r++) {
      let best = -1, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const t = y * W + x;
        if (Wd.coast[t] && owner[t] === def) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = t; } }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  function seaPath(src, dst) {
    gen++; if (gen > 4e9) { seen.fill(0); gen = 1; }
    const goal = new Set(); for (const d of D8) { const u = dst + d; if (u >= 0 && u < N && !country[u]) goal.add(u); }
    let h = 0, tl = 0;
    for (const d of D8) { const u = src + d; if (u >= 0 && u < N && !country[u] && seen[u] !== gen) { seen[u] = gen; prev[u] = -1; bq[tl++] = u; } }
    let end = -1;
    while (h < tl) {
      const t = bq[h++];
      if (goal.has(t)) { end = t; break; }
      const x = t % W;
      for (const d of D8) {
        if ((x === 0 && (d === -1 || d === -W - 1 || d === W - 1)) || (x === W - 1 && (d === 1 || d === -W + 1 || d === W + 1))) continue;
        const u = t + d; if (u < 0 || u >= N || country[u] || seen[u] === gen) continue;
        seen[u] = gen; prev[u] = t; bq[tl++] = u;
      }
    }
    if (end < 0) return null;
    const tiles = []; for (let t = end; t >= 0; t = prev[t]) tiles.push(t);
    tiles.reverse();
    const pts = [[src % W + 0.5, ((src / W) | 0) + 0.5]];
    tiles.forEach((t, i) => { if (i % 3 === 0 || i === tiles.length - 1) pts.push([t % W + 0.5, ((t / W) | 0) + 0.5]); });
    pts.push([dst % W + 0.5, ((dst / W) | 0) + 0.5]);
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { pts, len };
  }
  G.boat = function (pid, tile, troops) {
    const S = G.S, p = S.players[pid], def = owner[tile];
    troops = Math.floor(Math.min(troops, p.troops));
    if (troops < 1) return 'Pas assez de soldats.';
    if (def === pid) return 'C\'est déjà votre territoire.';
    if (def && S.players[def].human && !p.human && S.time < DIFF[S.diff].peace) return 'Trêve';
    if (S.boats.filter(b => b.owner === pid).length >= 3) return 'Déjà 3 bateaux en mer : attendez qu\'ils débarquent.';
    const dest = nearestCoastOf(def, tile);
    if (dest < 0) return 'Trop loin de la côte pour débarquer : cliquez près du rivage.';
    let src = -1, bd = Infinity;
    for (const t of plist[pid]) if (Wd.coast[t]) { const d = (t % W - dest % W) ** 2 + (((t / W) | 0) - ((dest / W) | 0)) ** 2; if (d < bd) { bd = d; src = t; } }
    if (src < 0) return 'Vous n\'avez pas de côte pour lancer un bateau.';
    const path = seaPath(src, dest);
    if (!path) return 'Impossible d\'atteindre cette côte par la mer.';
    p.troops -= troops;
    S.boats.push({ id: S.nextId++, owner: pid, troops, pts: path.pts, len: path.len, s: 0, dest });
    CQ.emit('boat', S.boats[S.boats.length - 1]);
    return null;
  };
  function boatPos(b) {
    let d = b.s, i = 1;
    while (i < b.pts.length - 1) { const L = Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1]); if (d <= L) break; d -= L; i++; }
    const a = b.pts[i - 1], c = b.pts[i] || a, L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, f = Math.min(1, d / L);
    return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
  }
  G.boatPos = boatPos;
  function landBoat(b) {
    const S = G.S, p = S.players[b.owner];
    if (!p.alive) return;
    const o = owner[b.dest];
    if (o === b.owner) { p.troops += b.troops; return; }
    if (o && !S.players[o].alive) { p.troops += b.troops; return; }
    setOwner(b.dest, b.owner);
    const err = launch(b.owner, o, b.troops, false);
    if (err) p.troops += b.troops;
  }

  function fortMult(t, def) {
    const p = G.S.players[def]; if (!p.forts.length) return 1;
    const x = t % W, y = (t / W) | 0; let m = 1;
    for (const f of p.forts) { const r = 9 + 2 * f.level; if ((f.x - x) ** 2 + (f.y - y) ** 2 <= r * r) m = Math.max(m, 1.5 + 0.18 * f.level); }
    return m;
  }
  function runAttack(A, dt) {
    const S = G.S, att = S.players[A.att], def = A.def ? S.players[A.def] : null;
    if (!att.alive) return false;
    if (def && !def.alive) { att.troops += A.troops; return false; }
    const dens = def ? def.troops / Math.max(1, def.tiles) : 0;
    const base = def ? (0.6 + dens * 0.9) * G.defMult(def) / G.atkMult(att) : 0.35 / G.atkMult(att);
    let n = Math.min(60, Math.max(1, Math.round((2 + Math.sqrt(A.troops) * 0.32) * dt * 10)));
    let tries = n * 8;
    while (n > 0 && tries-- > 0 && A.heap.size) {
      const t = A.heap.pop();
      if (!isTarget(t, A.def) || !adjCount(t, A.att)) continue;
      const cost = def ? base * fortMult(t, A.def) : base;
      if (A.troops < cost) { A.troops = 0; break; }
      A.troops -= cost;
      if (def) def.troops = Math.max(0, def.troops - dens * 0.85);
      setOwner(t, A.att);
      A.taken++;
      const x = t % W, y = (t / W) | 0;
      A.lx += (x - A.lx) * 0.08; A.ly += (y - A.ly) * 0.08;
      for (let k = 0; k < 4; k++) {
        if ((k === 0 && x === 0) || (k === 1 && x === W - 1)) continue;
        const nb = t + NB[k];
        if (isTarget(nb, A.def)) A.heap.push(nb, rand() * 2.2 - adjCount(nb, A.att));
      }
      n--;
      if (def && !def.alive) break;
    }
    if (!A.heap.size || A.troops < 0.5 || (def && !def.alive)) { att.troops += Math.max(0, A.troops); return false; }
    return true;
  }
  G.attacksOn = pid => G.S.attacks.filter(a => a.def === pid);

  /* ---------- Avions ---------- */
  function findPlaneTarget(b) {
    const range = 50 + 10 * b.level; let best = -1, bd = Infinity;
    for (let k = 0; k < 70; k++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * range;
      const x = Math.round(b.x + Math.cos(a) * r), y = Math.round(b.y + Math.sin(a) * r);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const t = y * W + x, o = owner[t];
      if (!o || o === b.owner || !playable(t) || !G.S.players[o].alive) continue;
      if (G.S.players[o].human && G.S.time < DIFF[G.S.diff].peace) continue;
      const d = r; if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  /* ---------- Tick ---------- */
  G.tick = function (dt) {
    const S = G.S; if (!S || S.over) return;
    S.time += dt;
    const bonus = p => p.human ? 1 : DIFF[S.diff].bot;
    for (let i = 1; i < S.players.length; i++) {
      const p = S.players[i]; if (!p.alive) continue;
      const mx = G.maxTroops(p), k = bonus(p);
      p.rate = (5 + p.tiles * 0.011 + p.cities * 4 + p.baseLv * 6) * k;
      if (p.troops < mx) p.troops = Math.min(mx, p.troops + p.rate * dt * (1 - 0.55 * p.troops / mx));
      else p.troops -= (p.troops - mx) * 0.03 * dt;
      p.income = (9 + p.tiles * 0.018 + p.cities * 14) * 1.1 * k;
      addMoney(p, p.income * dt);
    }
    // bâtiments
    for (const b of S.buildings) {
      const p = S.players[b.owner];
      if (b.type === 'usine' || b.type === 'port') {
        const per = b.type === 'usine' ? 5 : 7;
        b.t += dt;
        if (b.t >= per) { b.t -= per; spawnTruck(b, (b.type === 'usine' ? 220 : 396) * b.level * bonus(p)); }
      } else if (b.type === 'aeroport') {
        b.t += dt;
        const per = 10 / b.level;
        if (b.t >= per) {
          b.t -= per;
          const tgt = findPlaneTarget(b);
          if (tgt >= 0) {
            const tx = tgt % W + 0.5, ty = ((tgt / W) | 0) + 0.5;
            const pl = { owner: b.owner, ax: b.x + 0.5, ay: b.y + 0.5, tx, ty, tile: tgt, t: 0, d: Math.hypot(tx - b.x, ty - b.y), back: false, kill: 20 + 12 * b.level };
            S.planes.push(pl); CQ.emit('plane', pl);
          }
        }
      }
    }
    // camions
    S.trucks = S.trucks.filter(k => {
      k.s += 16 * dt;
      while (k.seg < k.pts.length - 1) {
        const a = k.pts[k.seg], c = k.pts[k.seg + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 0.01;
        if (k.s < L) return true;
        k.s -= L; k.seg++;
      }
      if (owner[k.destTile] === k.owner) { addMoney(S.players[k.owner], k.amount); CQ.emit('delivered', k); }
      return false;
    });
    // avions
    S.planes = S.planes.filter(pl => {
      pl.t += 35 * dt;
      if (!pl.back && pl.t >= pl.d) {
        const o = owner[pl.tile];
        if (o && o !== pl.owner) { const v = S.players[o]; const k = Math.min(v.troops, pl.kill); v.troops -= k; CQ.emit('bomb', { x: pl.tx, y: pl.ty, victim: o, owner: pl.owner, n: Math.round(k) }); }
        pl.back = true; pl.t = 0;
      }
      return !(pl.back && pl.t >= pl.d);
    });
    // lance-missiles et défenses
    for (const b of S.buildings) {
      if (b.type === 'missile' && b.cd > 0) b.cd = Math.max(0, b.cd - dt);
      if (b.type === 'antimissile' && b.charges < b.level) { b.rt += dt; if (b.rt >= 15) { b.charges = b.level; b.rt = 0; } }
    }
    // navires de guerre : coulent les bateaux et se battent entre eux
    const ships = S.buildings.filter(b => b.type === 'navire');
    for (const sh of ships) {
      if (sh.hp <= 0) continue;
      const r = 6 + sh.level, cx = sh.x + 0.5, cy = sh.y + 0.5;
      let fired = false;
      for (const bo of S.boats) {
        if (bo.owner === sh.owner || bo.troops <= 0) continue;
        const [bx, by] = boatPos(bo);
        if ((bx - cx) ** 2 + (by - cy) ** 2 > r * r) continue;
        bo.troops -= (50 + 30 * sh.level + bo.troops * (0.1 + 0.04 * sh.level)) * dt; bo.slow = 1; fired = [bx, by];
        if (bo.troops <= 0) CQ.emit('sunk', { x: bx, y: by, owner: bo.owner, by: sh.owner });
        break;
      }
      if (!fired) for (const en of ships) {
        if (en.owner === sh.owner || en.hp <= 0) continue;
        if ((en.x - sh.x) ** 2 + (en.y - sh.y) ** 2 > (r + 2) ** 2) continue;
        en.hp -= 12 * sh.level * dt; fired = [en.x + 0.5, en.y + 0.5];
        break;
      }
      sh.st = (sh.st || 0) - dt;
      if (fired && sh.st <= 0) { sh.st = 0.7; CQ.emit('shot', { x1: cx, y1: cy, x2: fired[0], y2: fired[1], owner: sh.owner }); }
    }
    for (const sh of ships) if (sh.hp <= 0) { CQ.emit('sunk', { x: sh.x + 0.5, y: sh.y + 0.5, owner: sh.owner }); removeBuilding(sh); }
    S.boats = S.boats.filter(b => b.troops > 0);
    // missiles en vol
    S.missiles = S.missiles.filter(m => {
      m.t += dt * 30;
      if (m.t < 0) return true;
      if (m.icp && m.t >= m.d * 0.7) { CQ.emit('intercept', { x: m.sx + (m.tx - m.sx) * 0.7, y: m.sy + (m.ty - m.sy) * 0.7, from: m.icp }); return false; }
      if (m.t >= m.d) { impact(m); return false; }
      return true;
    });
    // bateaux
    S.boats = S.boats.filter(b => { b.s += (b.slow ? 3.5 : 9) * dt; b.slow = 0; if (b.s >= b.len) { landBoat(b); return false; } return true; });
    // attaques
    S.attacks = S.attacks.filter(A => runAttack(A, dt));
    // IA
    for (let i = 1; i < S.players.length; i++) {
      const p = S.players[i]; if (!p.alive || p.human) continue;
      p.ai.next -= dt;
      if (p.ai.next <= 0) { p.ai.next = 1.2 + rand() * 1.6; think(p); }
    }
    // étiquettes
    S._lab = (S._lab || 0) + dt;
    if (S._lab > 0.5) { S._lab = 0; for (let i = 1; i < S.players.length; i++) label(S.players[i]); }
    // fin de partie
    if (!S.mp) {
      const h = G.human();
      if (!h.alive) S.over = 'lose';
      else if (h.tiles >= Wd.landCount * 0.8 || S.players.every(p => !p || p.human || !p.alive)) S.over = 'win';
      if (S.over) CQ.emit('over', S.over);
    } else {
      // multijoueur : la partie s'arrête quand un joueur domine ou qu'il ne reste qu'un humain sans bots
      const alive = S.players.filter(p => p && p.alive), hum = alive.filter(p => p.human);
      const big = alive.find(p => p.tiles >= Wd.landCount * 0.8);
      let winner = big ? big.id : (alive.length === 1 ? alive[0].id : 0);
      if (!hum.length && !winner) winner = alive.sort((a, b) => b.tiles - a.tiles)[0].id;
      if (winner) { S.over = 'end'; S.winner = winner; CQ.emit('over', 'end'); }
    }
  };

  function label(p) {
    if (!p.alive || !p.tiles) return;
    const cx = Math.round(p.sx / p.tiles), cy = Math.round(p.sy / p.tiles), L = plist[p.id];
    let t = cy * W + cx;
    if (owner[t] !== p.id) {
      let bd = Infinity;
      for (let k = 0; k < Math.min(160, L.length); k++) {
        const u = L[(rand() * L.length) | 0], d = (u % W - cx) ** 2 + (((u / W) | 0) - cy) ** 2;
        if (d < bd) { bd = d; t = u; }
      }
    }
    p.lab = { x: t % W + 0.5, y: ((t / W) | 0) + 0.5 };
  }

  /* ---------- IA ---------- */
  function aiFire(p) {
    const S = G.S;
    for (const b of S.buildings) {
      if (b.owner !== p.id || b.type !== 'missile' || b.cd > 0 || p.money < MISSILE_COST * b.level + 4000) continue;
      const R = G.missileRange(b) ** 2;
      const tg = S.buildings.filter(e => e.owner !== p.id && e.type !== 'navire' && S.players[e.owner].alive && (e.x - b.x) ** 2 + (e.y - b.y) ** 2 <= R && !(S.players[e.owner].human && S.time < DIFF[S.diff].peace))
        .sort((u, v) => (v.type === 'banque') - (u.type === 'banque') || v.level - u.level)[0];
      if (tg) G.fire(p.id, b, tg.tile);
    }
  }
  function think(p) {
    const S = G.S, mx = G.maxTroops(p);
    tryBuild(p);
    if (rand() < 0.25) aiFire(p);
    if (S.attacks.filter(a => a.att === p.id).length >= 2) return;
    // voisins (échantillon)
    const L = plist[p.id], seen = new Map();
    const n = Math.min(L.length, 600);
    for (let k = 0; k < n; k++) {
      const t = L[(rand() * L.length) | 0], x = t % W;
      for (let d = 0; d < 4; d++) {
        if ((d === 0 && x === 0) || (d === 1 && x === W - 1)) continue;
        const nb = t + NB[d]; if (nb < 0 || nb >= N || !playable(nb)) continue;
        const o = owner[nb]; if (o === p.id) continue;
        seen.set(o, (seen.get(o) || 0) + 1);
      }
    }
    const enemies = [...seen.keys()].filter(o => o > 0);
    if (!seen.has(0) && S.time > 15 && p.troops > mx * 0.3 && S.boats.filter(b => b.owner === p.id).length < 2 && (!enemies.length || rand() < 0.1)) {
      // débarquement par la mer
      const CL = Wd.coastList; let bt = -1, bs2 = 0;
      for (let k = 0; k < 40; k++) {
        const t = CL[(rand() * CL.length) | 0], o = owner[t];
        if (o === p.id || (o && S.players[o].human && S.time < DIFF[S.diff].peace)) continue;
        const d = Math.hypot(t % W - p.lab.x, ((t / W) | 0) - p.lab.y); if (d > 160) continue;
        const sc = (o ? Math.min(3, p.troops / (S.players[o].troops + 1)) : 2.5) / (1 + d / 50);
        if (sc > bs2) { bs2 = sc; bt = t; }
      }
      if (bt >= 0 && !G.boat(p.id, bt, p.troops * 0.5)) return;
    }
    if (seen.has(0) && p.troops > mx * 0.16 && (rand() < 0.75 || seen.size === 1)) {
      G.attack(p.id, 0, p.troops * (S.time < 60 ? 0.55 : p.ai.ratio));
      return;
    }
    if (S.time < 25 || p.troops < mx * 0.35) return;
    let best = null, bs = 0;
    for (const [o] of seen) {
      if (!o) continue;
      const v = S.players[o];
      if (v.human && S.time < DIFF[S.diff].peace) continue;
      const sc = p.troops / (v.troops + 1) * p.ai.aggr * (v.human ? 1.05 : 1) * (0.85 + rand() * 0.3);
      if (sc > bs) { bs = sc; best = o; }
    }
    if (best && bs > 1.15) G.attack(p.id, best, p.troops * p.ai.ratio);
  }
  function randomSpot(p, type) {
    const L = plist[p.id]; if (!L.length) return -1;
    for (let k = 0; k < (type === 'port' ? 80 : 30); k++) {
      const t = L[(rand() * L.length) | 0];
      if (type === 'port' && !Wd.coast[t] && !Wd.nearSea(t, 1)) continue;
      if (!G.placeError(p.id, type, t)) return t;
    }
    return -1;
  }
  function tryBuild(p) {
    const cap = G.cap(p), nb = t => p.nb[t] || 0;
    const can = t => p.money >= G.buildCost(p, t);
    const put = t => { const s = randomSpot(p, t); if (s >= 0) G.build(p.id, t, s); };
    if (!nb('banque') && can('banque') && p.money > 9000) return put('banque');
    if (p.money > cap * 0.8 && nb('banque')) {
      const weak = p.banks.filter(b => b.level < MAX_LV).sort((a, b) => a.level - b.level)[0];
      if (weak && p.money >= G.upCost(weak)) return G.upgrade(p.id, weak);
      if (can('banque')) return put('banque');
    }
    if (nb('usine') < 1 + p.tiles / 1400 && can('usine')) return put('usine');
    if (nb('base') < 1 + p.tiles / 2600 && can('base')) return put('base');
    if (p.tiles > 2500 && nb('aeroport') < 1 + p.tiles / 9000 && can('aeroport')) return put('aeroport');
    if (!nb('port') && can('port') && rand() < 0.3) return put('port');
    if (nb('port') && nb('navire') < Math.min(3, nb('port')) && can('navire') && rand() < 0.3) {
      const ports = G.S.buildings.filter(b => b.owner === p.id && b.type === 'port');
      for (let k = 0; k < 30; k++) {
        const pt = ports[(rand() * ports.length) | 0], x = pt.x + Math.round((rand() - 0.5) * 16), y = pt.y + Math.round((rand() - 0.5) * 16);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (!G.placeError(p.id, 'navire', y * W + x)) return G.build(p.id, 'navire', y * W + x);
      }
    }
    if (p.tiles > 2000 && !nb('antimissile') && can('antimissile') && rand() < 0.25) return put('antimissile');
    if (p.tiles > 2500 && !nb('missile') && can('missile') && rand() < 0.2) return put('missile');
    if (rand() < 0.08 && can('fort')) return put('fort');
    if (rand() < 0.25) {
      const ups = G.S.buildings.filter(b => b.owner === p.id && b.level < MAX_LV && b.type !== 'fort');
      const b = ups[(rand() * ups.length) | 0];
      if (b && p.money >= G.upCost(b) + 3000) G.upgrade(p.id, b);
    }
  }

  /* ---------- Sauvegarde / instantané ---------- */
  const KEY = 'cq-save-v4';
  G.hasSave = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } };
  G.clearSave = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  G.serialize = function () {
    const S = G.S;
    const players = S.players.map(p => p && Object.assign({}, p, { graph: null, graphDirty: true, banks: [], forts: [], troops: p.troops + S.attacks.filter(a => a.att === p.id).reduce((s, a) => s + (a.troops || 0), 0) + S.boats.filter(b => b.owner === p.id).reduce((s, b) => s + b.troops, 0) }));
    const rle = []; let cur = owner[0], cnt = 0;
    for (let t = 0; t < N; t++) { if (owner[t] === cur) cnt++; else { rle.push(cur, cnt); cur = owner[t]; cnt = 1; } }
    rle.push(cur, cnt);
    return { v: 4, time: S.time, speed: S.speed, diff: S.diff, nextId: S.nextId, players, cityOwner: S.cityOwner, buildings: S.buildings.map(b => ({ id: b.id, type: b.type, tile: b.tile, x: b.x, y: b.y, owner: b.owner, level: b.level, t: b.t, hp: b.hp, charges: b.charges, rt: b.rt, cd: b.cd })), rle, humans: S.humans || [] };
  };
  G.save = function () {
    const S = G.S; if (!S || S.over || S.mp) return;
    try { localStorage.setItem(KEY, JSON.stringify(G.serialize())); } catch (e) {}
  };
  G.loadData = function (d, mp) {
    if (!d || d.v !== 4 || !Array.isArray(d.players) || d.players.length > 200 || !Array.isArray(d.rle) || !Array.isArray(d.buildings) || !Array.isArray(d.cityOwner)) return false;
    { let tot = 0; for (let i = 0; i < d.rle.length; i += 2) { if (!int(d.rle[i], 0, d.players.length - 1) || !int(d.rle[i + 1], 1, N)) return false; tot += d.rle[i + 1]; } if (tot !== N) return false; }
    for (const p of d.players) if (p && (!Array.isArray(p.rgb) || !Array.isArray(p.border) || typeof p.name !== 'string')) return false;
    d.players.forEach(p => { if (p) { p.name = String(p.name).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 24); p.color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#888888'; } });
    d.buildings = d.buildings.filter(b => b && B[b.type] && int(b.tile, 0, N - 1) && int(b.owner, 1, d.players.length - 1) && int(b.level, 1, MAX_LV)).map(b => Object.assign(b, { x: b.tile % W, y: (b.tile / W) | 0 }));
    initArrays();
    const S = G.S = { v: 4, boats: [], missiles: [], time: d.time, speed: d.speed || 1, diff: d.diff, mp: mp || null, humans: d.humans || [], over: null, players: d.players, cityOwner: d.cityOwner, buildings: d.buildings, attacks: [], trucks: [], planes: [], nextId: d.nextId };
    plist = S.players.map(() => []);
    for (const p of S.players) if (p) { p.tiles = 0; p.sx = 0; p.sy = 0; }
    let t = 0;
    for (let i = 0; i < d.rle.length; i += 2) for (let k = 0; k < d.rle[i + 1]; k++, t++) {
      const o = d.rle[i]; owner[t] = o;
      if (o) { const p = S.players[o]; pidx[t] = plist[o].length; plist[o].push(t); p.tiles++; p.sx += t % W; p.sy += (t / W) | 0; }
    }
    for (const b of S.buildings) bAt.set(b.tile, b);
    for (const p of S.players) if (p) refresh(p);
    for (let t2 = 0; t2 < N; t2++) markDirty(t2);
    CQ.emit('start');
    return true;
  };
  G.load = function () {
    let d; try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { return false; }
    G.me = 1;
    return G.loadData(d, null);
  };

  /* ---------- Multijoueur : l'hôte calcule, les autres affichent ---------- */
  const enc = (n, w) => Math.max(0, Math.round(n)).toString(36).padStart(w, '0');
  let changedB = new Map(), newPlanes = [], newBoats = [], removedB = [], newMissiles = [], fxs = [];
  CQ.on('removed', b => { if (G.S && G.S.mp === 'host') { removedB.push(b.id); changedB.delete(b.id); } });
  CQ.on('missile', m => { if (G.S && G.S.mp === 'host') newMissiles.push(m); });
  CQ.on('shot', f => { if (G.S && G.S.mp === 'host' && fxs.length < 40) fxs.push(['s', f.x1, f.y1, f.x2, f.y2, f.owner]); });
  CQ.on('sunk', f => { if (G.S && G.S.mp === 'host' && fxs.length < 40) fxs.push(['k', f.x, f.y]); });
  CQ.on('built', b => { if (G.S && G.S.mp === 'host') changedB.set(b.id, b); });
  CQ.on('upgraded', b => { if (G.S && G.S.mp === 'host') changedB.set(b.id, b); });
  CQ.on('plane', pl => { if (G.S && G.S.mp === 'host') newPlanes.push(pl); });
  CQ.on('boat', bo => { if (G.S && G.S.mp === 'host') newBoats.push(bo); });
  G.makeUpdate = function () {
    const S = G.S, fin = new Map();
    for (const t of G.track) fin.set(t, owner[t]);
    G.track = [];
    let d = ''; for (const [t, o] of fin) d += enc(t, 4) + enc(o, 2);
    const h = {};
    for (const hu of S.humans) { const p = S.players[hu.pid]; h[hu.pid] = [Math.round(p.money), Math.round(p.income * 100) / 100, Math.round(p.rate * 10) / 10]; }
    const u = {
      tm: Math.round(S.time * 10) / 10, sp: S.speed, ps: S.paused ? 1 : 0, d,
      p: S.players.map(p => p ? Math.round(p.troops) : 0),
      al: S.players.map(p => p && p.alive ? 1 : 0).join(''),
      hu: S.players.map(p => p && p.human ? 1 : 0).join(''),
      h,
      a: S.attacks.map(A => [A.att, A.def, Math.round(A.troops), Math.round(A.lx), Math.round(A.ly)]),
      bo: S.boats.map(b => [b.id, Math.round(b.s * 10) / 10, Math.round(b.troops)]),
      bn: newBoats.map(b => [b.id, b.owner, Math.round(b.troops), b.len, b.dest, b.pts.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10])]),
      bl: [...changedB.values()].map(b => [b.id, b.type, b.tile, b.owner, b.level]),
      pl: newPlanes.map(p => [p.owner, p.ax, p.ay, p.tx, p.ty, Math.round(p.d * 10) / 10]),
      br: removedB,
      st: S.buildings.filter(b => b.type === 'navire' || b.type === 'antimissile' || b.type === 'missile').map(b => [b.id, Math.round(b.type === 'navire' ? b.hp : b.type === 'antimissile' ? b.charges : b.cd)]),
      mi: newMissiles.map(m => [m.id, m.owner, m.sx, m.sy, Math.round(m.tx * 10) / 10, Math.round(m.ty * 10) / 10, Math.round(m.t * 10) / 10, Math.round(m.d * 10) / 10, m.icp ? m.icp[0] : -1, m.icp ? m.icp[1] : -1]),
      fx: fxs.map(f => f.map(v => typeof v === 'number' ? Math.round(v * 10) / 10 : v)),
      ov: S.over ? S.winner : 0
    };
    changedB = new Map(); newPlanes = []; newBoats = []; removedB = []; newMissiles = []; fxs = [];
    return u;
  };
  // Validation : un message mal formé (ou malveillant) est ignoré au lieu de casser la partie
  const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const arr = (v, max) => Array.isArray(v) && v.length <= max;
  G.applyUpdate = function (u) {
    const S = G.S; if (!S || !u || typeof u !== 'object') return;
    const NP = S.players.length - 1;
    if (num(u.tm, 0, 1e7)) S.time = u.tm;
    if (u.sp === 1 || u.sp === 2) S.speed = u.sp;
    S.paused = !!u.ps;
    const d = typeof u.d === 'string' && u.d.length < 4e6 ? u.d : '';
    for (let i = 0; i + 6 <= d.length; i += 6) {
      const t = parseInt(d.slice(i, i + 4), 36), o = parseInt(d.slice(i + 4, i + 6), 36);
      if (int(t, 0, N - 1) && int(o, 0, NP) && playable(t)) setOwner(t, o);
    }
    if (arr(u.p, NP + 1)) u.p.forEach((tr, i) => { const p = S.players[i]; if (!p || !num(tr, 0, 1e9)) return; p.troops = tr; if (typeof u.al === 'string') p.alive = u.al[i] === '1'; if (typeof u.hu === 'string') p.human = u.hu[i] === '1'; });
    if (u.h && typeof u.h === 'object') for (const id of Object.keys(u.h)) { const p = S.players[+id], v = u.h[id]; if (p && arr(v, 3) && v.every(x => num(x, -1e12, 1e12))) { p.money = v[0]; p.income = v[1]; p.rate = v[2]; } }
    if (arr(u.a, 5000)) S.attacks = u.a.filter(x => arr(x, 5) && x.every(v => num(v, -1e9, 1e9)) && int(x[0], 1, NP) && int(x[1], 0, NP)).map(([att, def, troops, lx, ly]) => ({ att, def, troops, lx, ly, taken: 1 }));
    if (arr(u.bn, 200)) for (const x of u.bn) {
      if (!arr(x, 6) || !int(x[0], 0, 1e9) || !int(x[1], 1, NP) || !arr(x[5], 2000) || S.boats.find(b => b.id === x[0])) continue;
      const pts = x[5].filter(q => arr(q, 2) && num(q[0], 0, W) && num(q[1], 0, H)); if (pts.length < 2) continue;
      S.boats.push({ id: x[0], owner: x[1], troops: +x[2] || 0, len: +x[3] || 1, dest: x[4] | 0, pts, s: 0 });
    }
    if (arr(u.bo, 2000)) { const live = new Map(u.bo.filter(b => arr(b, 3)).map(b => [b[0], b])); S.boats = S.boats.filter(b => { const v = live.get(b.id); if (!v) return false; b.s = +v[1] || 0; b.troops = +v[2] || 0; return true; }); }
    if (arr(u.br, 5000)) for (const id of u.br) { const b = S.buildings.find(k => k.id === id); if (b) removeBuilding(b); }
    if (arr(u.bl, 5000)) for (const x of u.bl) {
      if (!arr(x, 5)) continue;
      const [id, type, tile, ow, level] = x;
      if (!int(id, 0, 1e9) || !B[type] || !int(tile, 0, N - 1) || !int(ow, 1, NP) || !int(level, 1, MAX_LV)) continue;
      let b = S.buildings.find(k => k.id === id);
      if (!b) { b = { id, type, tile, x: tile % W, y: (tile / W) | 0, owner: ow, level, t: rand() * 3 }; initUnit(b); S.buildings.push(b); bAt.set(tile, b); CQ.emit('built', b); }
      else { if (b.level !== level) CQ.emit('upgraded', b); const old = b.owner; b.level = level; b.owner = ow; if (old !== ow) refresh(S.players[old]); }
      refresh(S.players[ow]);
    }
    if (arr(u.st, 5000)) { const m = new Map(S.buildings.map(b => [b.id, b])); for (const x of u.st) { const b = arr(x, 2) && m.get(x[0]); if (!b || !num(x[1], -1e6, 1e6)) continue; if (b.type === 'navire') b.hp = x[1]; else if (b.type === 'antimissile') b.charges = x[1]; else b.cd = x[1]; } }
    if (arr(u.pl, 500)) for (const x of u.pl) if (arr(x, 6) && x.every(v => num(v, -1e4, 1e4))) S.planes.push({ owner: x[0], ax: x[1], ay: x[2], tx: x[3], ty: x[4], t: 0, d: x[5], back: false, kill: 0, tile: -1 });
    if (arr(u.mi, 500)) for (const x of u.mi) if (arr(x, 10) && x.every(v => num(v, -1e4, 1e9)) && int(x[1], 1, NP)) S.missiles.push({ id: x[0], owner: x[1], sx: x[2], sy: x[3], tx: x[4], ty: x[5], t: x[6], d: x[7], icp: x[8] >= 0 ? [x[8], x[9]] : null });
    if (arr(u.fx, 100)) for (const f of u.fx) { if (!arr(f, 6)) continue; if (f[0] === 's') CQ.emit('shot', { x1: f[1], y1: f[2], x2: f[3], y2: f[4], owner: f[5] }); else if (f[0] === 'k') CQ.emit('sunk', { x: f[1], y: f[2] }); }
    if (u.ov && int(u.ov, 1, NP) && !S.over) { S.over = 'end'; S.winner = u.ov; CQ.emit('over', 'end'); }
  };
  // côté invité : seulement l'animation (camions, avions, bateaux, noms)
  G.clientTick = function (dt) {
    const S = G.S; if (!S) return;
    for (const b of S.buildings) {
      if (b.type !== 'usine' && b.type !== 'port') continue;
      const per = b.type === 'usine' ? 5 : 7; b.t += dt;
      if (b.t >= per) { b.t -= per; spawnTruck(b, 0); }
    }
    S.trucks = S.trucks.filter(k => {
      k.s += 16 * dt;
      while (k.seg < k.pts.length - 1) {
        const a = k.pts[k.seg], c = k.pts[k.seg + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 0.01;
        if (k.s < L) return true;
        k.s -= L; k.seg++;
      }
      return false;
    });
    S.planes = S.planes.filter(pl => {
      pl.t += 35 * dt;
      if (!pl.back && pl.t >= pl.d) { CQ.emit('bomb', { x: pl.tx, y: pl.ty, victim: owner[Math.floor(pl.ty) * W + Math.floor(pl.tx)], owner: pl.owner, n: 0 }); pl.back = true; pl.t = 0; }
      return !(pl.back && pl.t >= pl.d);
    });
    for (const b of S.boats) b.s = Math.min(b.len, b.s + 9 * dt);
    S.missiles = S.missiles.filter(m => {
      m.t += dt * 30;
      if (m.t < 0) return true;
      if (m.icp && m.t >= m.d * 0.7) { CQ.emit('intercept', { x: m.sx + (m.tx - m.sx) * 0.7, y: m.sy + (m.ty - m.sy) * 0.7, from: m.icp }); return false; }
      if (m.t >= m.d) { CQ.emit('impact', { x: m.tx, y: m.ty, owner: m.owner }); return false; }
      return true;
    });
    S._lab = (S._lab || 0) + dt;
    if (S._lab > 0.5) { S._lab = 0; for (let i = 1; i < S.players.length; i++) label(S.players[i]); }
  };
  G.addPlayerActionHandlers = null;
})();
