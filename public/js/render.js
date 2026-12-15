/* =========================================================
   Rendu de la carte (canvas) : cases, routes, véhicules,
   bâtiments, villes, noms, fronts d'attaque, avions
   ========================================================= */
'use strict';
(function () {
  const Wd = CQ.W, { W, H, N, country, terrain, cities } = Wd, G = CQ.G;
  const playable = Wd.playable;

  CQ.ICONS = {
    usine: 'M2 21V11l5 3v-3l5 3v-3l5 3V4h4v17z',
    banque: 'M12 2 2 7v2h20V7zM4 10h3v7H4zm6.5 0h3v7h-3zM17 10h3v7h-3zM2 18.5h20V22H2z',
    base: 'M5 22V2h2v1.5h12l-3 4.25 3 4.25H7V22z',
    aeroport: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
    port: 'M12 2a3 3 0 0 0-1 5.83V9H8v2h3v8.9A7 7 0 0 1 5.1 14H7l-3-3-3 3h2a9 9 0 0 0 18 0h2l-3-3-3 3h1.9A7 7 0 0 1 13 19.9V11h3V9h-3V7.83A3 3 0 0 0 12 2zm0 2a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
    fort: 'M12 2 4 5v6c0 5 3.5 9.5 8 11 4.5-1.5 8-6 8-11V5z',
    ville: 'M12 3 2 12h3v8h5v-6h4v6h5v-8h3z',
    missile: 'M12 1c2 2 3 5 3 8v6l2.5 3.5V21L15 19.5h-6L6.5 21v-2.5L9 15V9c0-3 1-6 3-8zm0 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    antimissile: 'M12 2 4 5v6c0 5 3.5 9.5 8 11 4.5-1.5 8-6 8-11V5zm0 4 1.4 3.6L17 11l-3.6 1.4L12 16l-1.4-3.6L7 11l3.6-1.4z',
    navire: 'M3 15h18l-2.5 5h-13zM6 14V9h5V5h2v4h3l2 5zM8 11h2v1.5H8zm4 0h2v1.5h-2z',
    avion: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z'
  };
  const PATHS = {}; for (const k in CQ.ICONS) PATHS[k] = new Path2D(CQ.ICONS[k]);
  const OS = 3;
  const lum = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  const R = CQ.R = {
    cam: { x: W / 2, y: H / 2, z: 1 }, fitZ: 1, mouse: null, ghost: null, fx: [], cars: {}, mode: 'game',
    pad: { b: 120 },

    init(cv) {
      CQ.on('start', () => { this.cars = {}; this.fx = []; this.smoke = []; this.sprites = {}; });
      this.cv = cv; this.ctx = cv.getContext('2d');
      this.tc = document.createElement('canvas'); this.tc.width = W * OS; this.tc.height = H * OS;
      this.tctx = this.tc.getContext('2d');
      this.img = this.tctx.createImageData(W * OS, H * OS);
      this.resize(); window.addEventListener('resize', () => this.resize());
      this.bind();
    },
    resize() {
      const d = Math.min(2, window.devicePixelRatio || 1), r = this.cv.getBoundingClientRect();
      this.dpr = d; this.vw = r.width; this.vh = r.height;
      this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
      const old = this.fitZ;
      this.fitZ = Math.min(this.vw / W, (this.vh - this.pad.b) / H) * 0.97;
      if (this.cam.z === old || this.cam.z < this.fitZ * 0.8) this.fit();
    },
    fit() { this.cam.z = this.fitZ; this.cam.x = W / 2; this.cam.y = H / 2 + this.pad.b / 2 / this.fitZ; },
    focus(x, y, z) { this.cam.x = x; this.cam.y = y; if (z) this.cam.z = z; this.clampCam(); },
    clampCam() {
      const c = this.cam; c.z = Math.max(this.fitZ * 0.8, Math.min(18, c.z));
      c.x = Math.max(0, Math.min(W, c.x)); c.y = Math.max(0, Math.min(H + this.pad.b / c.z, c.y));
    },
    toScreen(x, y) { const c = this.cam; return [(x - c.x) * c.z + this.vw / 2, (y - c.y) * c.z + this.vh / 2]; },
    toWorld(sx, sy) { const c = this.cam; return [(sx - this.vw / 2) / c.z + c.x, (sy - this.vh / 2) / c.z + c.y]; },
    tileAt(sx, sy) { const [x, y] = this.toWorld(sx, sy), tx = Math.floor(x), ty = Math.floor(y); return tx < 0 || ty < 0 || tx >= W || ty >= H ? -1 : ty * W + tx; },

    /* ---------- Couleur des cases ---------- */
    // chaque case = 3×3 pixels : frontières fines et nettes
    paint(t) {
      const d = this.img.data, c = country[t], x = t % W, y = (t / W) | 0, OW = W * OS;
      const base = (y * OS * OW + x * OS) * 4;
      const put = (sx, sy, r, g, b, a) => { const i = base + (sy * OW + sx) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; };
      if (c === 0 || c === 9) { for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) d[base + (sy * OW + sx) * 4 + 3] = 0; return; }
      const owner = G.S ? G.owner() : null, o = owner ? owner[t] : 0, L = OS - 1;
      if (!o) {
        const other = n => n >= 0 && n < N && playable(n) && country[n] !== c && (!owner || !owner[n]);
        const bl = x > 0 && other(t - 1), br = x < W - 1 && other(t + 1), bu = other(t - W), bd = other(t + W);
        for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) {
          const on = (sx === 0 && bl) || (sx === L && br) || (sy === 0 && bu) || (sy === L && bd);
          put(sx, sy, 40, 34, 28, on ? 150 : 0);
        }
        return;
      }
      const p = G.S.players[o];
      const diff = n => n < 0 || n >= N || owner[n] !== o;
      const dl = x === 0 || diff(t - 1), dr = x === W - 1 || diff(t + 1), du = diff(t - W), dd = diff(t + W);
      const ul = x === 0 || diff(t - W - 1), ur = x === W - 1 || diff(t - W + 1), bl = x === 0 || diff(t + W - 1), br = x === W - 1 || diff(t + W + 1);
      const a = p.human ? 88 : 72, [r0, g0, b0] = p.rgb, [r1, g1, b1] = p.border;
      for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) {
        const on = (sx === 0 && dl) || (sx === L && dr) || (sy === 0 && du) || (sy === L && dd) ||
          (sx === 0 && sy === 0 && ul) || (sx === L && sy === 0 && ur) || (sx === 0 && sy === L && bl) || (sx === L && sy === L && br);
        if (on) put(sx, sy, r1, g1, b1, 235); else put(sx, sy, r0, g0, b0, a);
      }
    },
    paintAll() { for (let t = 0; t < N; t++) this.paint(t); this.tctx.putImageData(this.img, 0, 0); },
    updateTiles() {
      if (!G.S) return;
      const l = G.takeDirty(); if (!l.length) return;
      if (l.length > N / 3) { this.paintAll(); return; }
      let x0 = W, y0 = H, x1 = 0, y1 = 0;
      for (const t of l) { this.paint(t); const x = t % W, y = (t / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      this.tctx.putImageData(this.img, 0, 0, x0 * OS, y0 * OS, (x1 - x0 + 1) * OS, (y1 - y0 + 1) * OS);
    },

    /* ---------- Boucle de dessin ---------- */
    draw(dtGame, now) {
      const ctx = this.ctx, c = this.cam, z = c.z;
      this.updateTiles();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = '#0c2242'; ctx.fillRect(0, 0, this.vw, this.vh);
      const [ox, oy] = this.toScreen(0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      if (CQ.TERRAIN) ctx.drawImage(CQ.TERRAIN.canvas, ox, oy, W * z, H * z);
      ctx.drawImage(this.tc, ox, oy, W * z, H * z);
      ctx.imageSmoothingEnabled = true;
      // grands noms des pays
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const l of Wd.labels) {
        const [x, y] = this.toScreen(l.x, l.y), fs = Math.min(90, 26 * z);
        ctx.font = `800 ${fs}px Rajdhani, sans-serif`; ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 0.16 - z * 0.025)})`;
        ctx.fillText(CQ.COUNTRIES[l.k].label.split('').join(' '), x, y);
      }
      if (!G.S || this.mode !== 'game') { if (this.mode === 'pick') this.drawCities(); this.drawFX(now); return; }
      if (this.mode === 'game') {
        this.drawRoads(dtGame);
        this.drawTrucks();
        this.drawBoats(now);
        this.drawBuildings();
      }
      this.drawCities();
      if (this.mode === 'game') {
        this.drawSmoke(dtGame);
        this.drawClouds(now);
        this.drawLabels();
        this.drawAttacks(now);
        this.drawPlanes();
        this.drawMissiles();
        this.drawAim();
        this.drawGhost();
      }
      this.drawFX(now);
    },

    drawRoads(dt) {
      const ctx = this.ctx, z = this.cam.z, S = G.S;
      const w = Math.max(1, Math.min(6, 0.5 * z));
      ctx.lineCap = 'round';
      for (let i = 1; i < S.players.length; i++) {
        const p = S.players[i]; if (!p.alive) continue;
        const g = G.graph(p); if (!g.edges.length) continue;
        let cache = this.cars[i];
        if (!cache || cache.v !== g.v) {
          cache = this.cars[i] = { v: g.v, list: [] };
          for (const e of g.edges) {
            const n = Math.min(4, 1 + Math.floor(e.len / 18));
            for (let k = 0; k < n; k++) cache.list.push({ e, s: Math.random() * e.len, dir: Math.random() < 0.5 ? 1 : -1, v: 4 + Math.random() * 4, col: ['#e8e8e8', '#ff5d5d', '#5db4ff', '#ffd45d', '#7cf08a', '#c48bff'][(Math.random() * 6) | 0] });
          }
        }
        ctx.strokeStyle = 'rgba(28,30,36,0.92)'; ctx.lineWidth = w;
        ctx.beginPath();
        for (const e of g.edges) { const a = g.nodes[e.a], b = g.nodes[e.b], [x1, y1] = this.toScreen(a.x, a.y), [x2, y2] = this.toScreen(b.x, b.y); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
        ctx.stroke();
        if (z > 3.5) {
          ctx.strokeStyle = 'rgba(255,214,120,0.55)'; ctx.lineWidth = Math.max(0.6, z * 0.06); ctx.setLineDash([z * 0.5, z * 0.5]);
          ctx.stroke(); ctx.setLineDash([]);
        }
        // petites voitures
        if (z < 1.2) continue;
        const cl = Math.max(2.4, z * 1.1), cw = Math.max(1.4, z * 0.5);
        for (const car of cache.list) {
          const e = car.e; car.s += car.v * car.dir * dt;
          if (car.s > e.len) { car.s = e.len; car.dir = -1; } else if (car.s < 0) { car.s = 0; car.dir = 1; }
          const a = g.nodes[e.a], b = g.nodes[e.b], k = car.s / e.len, ux = (b.x - a.x) / e.len, uy = (b.y - a.y) / e.len;
          const off = 0.18 * car.dir;
          const [x, y] = this.toScreen(a.x + (b.x - a.x) * k - uy * off, a.y + (b.y - a.y) * k + ux * off);
          if (x < -10 || y < -10 || x > this.vw + 10 || y > this.vh + 10) continue;
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(uy, ux));
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-cl / 2 + 1, -cw / 2 + 1, cl, cw);
          ctx.fillStyle = car.col; ctx.fillRect(-cl / 2, -cw / 2, cl, cw);
          if (z > 4) {
            ctx.fillStyle = 'rgba(25,35,55,0.85)'; const f = car.dir > 0 ? 1 : -1;
            ctx.fillRect(f > 0 ? cl * 0.08 : -cl * 0.33, -cw / 2 + cw * 0.15, cl * 0.25, cw * 0.7);
            ctx.fillStyle = 'rgba(255,240,190,0.9)'; ctx.fillRect(f > 0 ? cl / 2 - 1 : -cl / 2, -cw / 2, 1, cw);
          }
          ctx.restore();
        }
      }
    },
    drawTrucks() {
      const ctx = this.ctx, z = this.cam.z;
      const L = Math.max(3, z * 1.5), Wt = Math.max(2, z * 0.75);
      for (const k of G.S.trucks) {
        if (k.seg >= k.pts.length - 1) continue;
        const a = k.pts[k.seg], b = k.pts[k.seg + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.min(1, k.s / len);
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const [x, y] = this.toScreen(a[0] + (b[0] - a[0]) * f - uy * 0.2, a[1] + (b[1] - a[1]) * f + ux * 0.2);
        if (x < -20 || y < -20 || x > this.vw + 20 || y > this.vh + 20) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(uy, ux));
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-L / 2 + 1, -Wt / 2 + 1.5, L + 1, Wt + 1);
        ctx.fillStyle = '#2a2a2a'; ctx.fillRect(-L / 2 - 1, -Wt / 2 - 1, L + 2, Wt + 2);
        ctx.fillStyle = k.kind === 'port' ? '#4fd1c5' : '#ffc23d'; ctx.fillRect(-L / 2, -Wt / 2, L * 0.72, Wt);
        ctx.fillStyle = G.S.players[k.owner].color; ctx.fillRect(L * 0.24, -Wt / 2, L * 0.26, Wt);
        if (z > 4.5) { ctx.rotate(-Math.atan2(uy, ux)); ctx.fillStyle = '#3a2500'; ctx.font = `800 ${Math.round(Wt * 0.95)}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('€', -ux * L * 0.12, -uy * L * 0.12 + 0.5); }
        ctx.restore();
      }
    },
    drawBoats(now) {
      const ctx = this.ctx, z = this.cam.z, s = Math.max(12, Math.min(34, 3 * z));
      for (const b of G.S.boats) {
        let d = b.s, i = 1;
        while (i < b.pts.length - 1 && d > Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1])) { d -= Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1]); i++; }
        const a = b.pts[i - 1], c = b.pts[i], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, f = Math.min(1, d / L);
        const wx = a[0] + (c[0] - a[0]) * f, wy = a[1] + (c[1] - a[1]) * f, ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
        const [x, y] = this.toScreen(wx, wy), p = G.S.players[b.owner];
        if (b.owner === G.me) {
          ctx.setLineDash([3, 5]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.moveTo(x, y);
          for (let k = i; k < b.pts.length; k++) { const [px, py] = this.toScreen(b.pts[k][0], b.pts[k][1]); ctx.lineTo(px, py); }
          ctx.stroke(); ctx.setLineDash([]);
        }
        if (x < -40 || y < -40 || x > this.vw + 40 || y > this.vh + 40) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        // sillage
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2;
        for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-s * 0.45, sg * s * 0.12); ctx.lineTo(-s * 1.3, sg * s * 0.45); ctx.stroke(); }
        // coque
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(1.5, 2, s * 0.5, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6b4a2b'; ctx.beginPath(); ctx.moveTo(s * 0.55, 0); ctx.quadraticCurveTo(s * 0.2, s * 0.24, -s * 0.45, s * 0.18); ctx.lineTo(-s * 0.45, -s * 0.18); ctx.quadraticCurveTo(s * 0.2, -s * 0.24, s * 0.55, 0); ctx.fill();
        ctx.fillStyle = '#c9b48a'; ctx.fillRect(-s * 0.3, -s * 0.09, s * 0.55, s * 0.18);
        ctx.fillStyle = p.color; ctx.fillRect(-s * 0.18, -s * 0.07, s * 0.22, s * 0.14);
        ctx.restore();
        const txt = '⛵ ' + CQ.fmt(b.troops);
        ctx.font = '800 11px "Exo 2", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const w = ctx.measureText(txt).width + 12;
        rr(ctx, x - w / 2, y - s * 0.55 - 16, w, 16, 8); ctx.fillStyle = 'rgba(8,12,20,0.88)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = p.color; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(txt, x, y - s * 0.55 - 8 + 0.5);
      }
    },
    icon(type, x, y, s, rgb, level, alpha) {
      const ctx = this.ctx;
      ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      rr(ctx, x - s / 2, y - s / 2, s, s, s * 0.22); ctx.fill();
      ctx.lineWidth = Math.max(1, s * 0.07); ctx.strokeStyle = 'rgba(10,14,22,0.9)'; ctx.stroke();
      ctx.translate(x - s * 0.36, y - s * 0.36); ctx.scale(s * 0.72 / 24, s * 0.72 / 24);
      ctx.fillStyle = lum(rgb) > 0.62 ? '#14161c' : '#fff'; ctx.fill(PATHS[type]);
      ctx.restore();
      if (level > 1 && s >= 15) {
        const r = Math.max(5, s * 0.24);
        ctx.beginPath(); ctx.arc(x + s / 2, y - s / 2, r, 0, Math.PI * 2); ctx.fillStyle = '#ffb347'; ctx.fill();
        ctx.fillStyle = '#2a1600'; ctx.font = `800 ${Math.round(r * 1.35)}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(level, x + s / 2, y - s / 2 + 0.5);
      }
    },
    bSize() { return Math.max(10, Math.min(40, 2.7 * this.cam.z)); },
    drawBuildings() {
      const s = this.bSize(), sel = CQ.UI && CQ.UI.popB;
      for (const b of G.S.buildings) {
        const [x, y] = this.toScreen(b.x + 0.5, b.y + 0.5);
        if (x < -30 || y < -30 || x > this.vw + 30 || y > this.vh + 30) continue;
        const p = G.S.players[b.owner];
        if (b === sel) { this.ctx.beginPath(); this.ctx.arc(x, y, s * 0.95, 0, Math.PI * 2); this.ctx.fillStyle = 'rgba(255,179,71,0.35)'; this.ctx.fill(); }
        const bob = b.type === 'navire' ? Math.sin(performance.now() / 600 + b.id) * 1.2 : 0;
        if (this.cam.z >= 3.4) this.sprite(b, x, y + bob, s * 1.7 * (b === this.hoverB ? 1.12 : 1), p);
        else this.icon(b.type, x, y, s * (b === this.hoverB ? 1.15 : 1), p.rgb, b.level);
        if (b.type === 'navire' && b.hp < 100 * b.level) {
          const w = s * 1.2, f = Math.max(0, b.hp / (100 * b.level));
          this.ctx.fillStyle = 'rgba(0,0,0,0.6)'; this.ctx.fillRect(x - w / 2, y + s * 0.7, w, 4);
          this.ctx.fillStyle = f > 0.5 ? '#5fe3a1' : f > 0.25 ? '#ffc23d' : '#ff5a4f'; this.ctx.fillRect(x - w / 2, y + s * 0.7, w * f, 4);
        }
      }
    },
    sprite(b, x, y, s, p) {
      const ctx = this.ctx, k = b.type + '|' + p.color + '|' + b.level;
      s *= 1 + 0.08 * (CQ.tierOf(b.level) - 1);
      let cv = this.sprites[k];
      if (!cv) cv = this.sprites[k] = CQ.drawSprite(b.type, p.color, b.level);
      ctx.drawImage(cv, x - s / 2, y - s / 2 - s * 0.08, s, s);
      if (b.level > 1) {
        const r = Math.max(6, s * 0.13);
        ctx.beginPath(); ctx.arc(x + s * 0.36, y - s * 0.36, r, 0, Math.PI * 2); ctx.fillStyle = b.level >= 10 ? '#ffd84a' : '#ffb347'; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(40,20,0,0.8)'; ctx.stroke();
        ctx.fillStyle = '#2a1600'; ctx.font = `800 ${Math.round(r * 1.3)}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(b.level, x + s * 0.36, y - s * 0.36 + 0.5);
      }
    },
    sprites: {}, smoke: [],
    drawSmoke(dt) {
      const ctx = this.ctx, z = this.cam.z;
      if (z >= 3.4 && dt > 0) {
        const s = this.bSize() * 1.7;
        for (const b of G.S.buildings) {
          if (b.type !== 'usine' && b.type !== 'port') continue;
          if (Math.random() > dt * (b.type === 'usine' ? 2.5 + b.level : 1)) continue;
          const [x, y] = this.toScreen(b.x + 0.5, b.y + 0.5);
          if (x < -40 || y < -40 || x > this.vw + 40 || y > this.vh + 40) continue;
          const ox = b.type === 'usine' ? 0.27 : -0.05, oy = b.type === 'usine' ? -0.46 : -0.2;
          this.smoke.push({ wx: (x + ox * s - this.vw / 2) / z + this.cam.x, wy: (y + oy * s - this.vh / 2) / z + this.cam.y, age: 0, life: 2.2 + Math.random(), r: 0.35 + Math.random() * 0.2 });
        }
        if (this.smoke.length > 400) this.smoke.splice(0, this.smoke.length - 400);
      }
      if (z < 3.4) { this.smoke.length = 0; return; }
      this.smoke = this.smoke.filter(p => {
        p.age += dt; if (p.age > p.life) return false;
        p.wy -= dt * 0.9; p.wx -= dt * 0.35;
        const k = p.age / p.life, [x, y] = this.toScreen(p.wx, p.wy);
        ctx.beginPath(); ctx.arc(x, y, (p.r + k * 0.9) * z, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200,200,205,${0.45 * (1 - k)})`; ctx.fill();
        return true;
      });
    },
    drawClouds(now) {
      if (!CQ.CLOUDS || this.clouds === false) return;
      const z = this.cam.z, a = Math.max(0, Math.min(0.26, 0.45 - z * 0.12));
      if (a <= 0.01) return;
      const ctx = this.ctx, sc = 1.6 * z, drift = now / 1000 * 0.6;
      if (!this.cloudPat) this.cloudPat = ctx.createPattern(CQ.CLOUDS, 'repeat');
      const [ox, oy] = this.toScreen(-drift, -drift * 0.3);
      this.cloudPat.setTransform(new DOMMatrix().translate(ox, oy).scale(sc));
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = this.cloudPat; ctx.fillRect(0, 0, this.vw, this.vh);
      ctx.restore();
    },
    drawCities() {
      const ctx = this.ctx, z = this.cam.z, S = G.S, s = Math.max(9, Math.min(26, 2.3 * z));
      const showNames = this.mode !== 'game' || z >= 2.4;
      for (const c of cities) {
        const [x, y] = this.toScreen(c.x, c.y);
        if (x < -60 || y < -30 || x > this.vw + 60 || y > this.vh + 30) continue;
        const o = S && this.mode === 'game' ? S.cityOwner[c.idx] : 0, p = o ? S.players[o] : null;
        const picked = this.mode === 'pick' && this.picked === c.idx, hov = this.mode === 'pick' && this.hoverCity === c.idx;
        const ss = s * (picked ? 1.5 : hov ? 1.25 : 1);
        ctx.beginPath(); ctx.arc(x, y, ss * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(12,16,26,0.75)'; ctx.fill();
        ctx.lineWidth = Math.max(1.5, ss * 0.13); ctx.strokeStyle = picked ? '#ffb347' : p ? p.color : '#f2f2f2'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, ss * 0.2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        if (showNames || picked || hov) {
          const fs = this.mode === 'pick' ? 12 : Math.round(Math.max(10, Math.min(14, z * 2.4)));
          const up = CQ.LABEL_UP.includes(c.id), ly = up ? y - ss * 0.7 : y + ss * 0.7;
          ctx.font = `700 ${fs}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = up ? 'bottom' : 'top';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(6,10,18,0.85)'; ctx.strokeText(c.name, x, ly);
          ctx.fillStyle = picked ? '#ffb347' : '#fff'; ctx.fillText(c.name, x, ly);
        }
      }
    },
    drawLabels() {
      const ctx = this.ctx, z = this.cam.z, S = G.S;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 1; i < S.players.length; i++) {
        const p = S.players[i]; if (!p.alive || p.tiles < 8) continue;
        const fs = Math.min(22, Math.sqrt(p.tiles) * 0.13 * Math.min(z, 4));
        if (fs < 8) continue;
        const [x, y] = this.toScreen(p.lab.x, p.lab.y);
        if (x < -100 || y < -40 || x > this.vw + 100 || y > this.vh + 40) continue;
        ctx.font = `700 ${fs}px "Exo 2", sans-serif`;
        ctx.lineWidth = Math.max(2, fs * 0.18); ctx.strokeStyle = 'rgba(8,12,20,0.75)'; ctx.lineJoin = 'round';
        const name = p.id === G.me ? 'Vous' : p.name;
        ctx.strokeText(name, x, y - fs * 0.45); ctx.fillStyle = '#fff'; ctx.fillText(name, x, y - fs * 0.45);
        ctx.font = `800 ${fs * 0.95}px Rajdhani, sans-serif`;
        const tt = CQ.fmt(p.troops);
        ctx.strokeText(tt, x, y + fs * 0.55); ctx.fillStyle = p.id === G.me ? '#bfe0ff' : '#f2f2f2'; ctx.fillText(tt, x, y + fs * 0.55);
      }
    },
    drawAttacks(now) {
      const ctx = this.ctx, z = this.cam.z, S = G.S;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const A of S.attacks) {
        const mine = A.att === G.me, onMe = A.def === G.me;
        if (!mine && !onMe && z < 2) continue;
        const [x, y] = this.toScreen(A.lx + 0.5, A.ly + 0.5);
        if (x < -60 || y < -30 || x > this.vw + 60 || y > this.vh + 30) continue;
        const p = S.players[A.att], txt = '⚔ ' + CQ.fmt(A.troops), fs = mine || onMe ? 13 : 11;
        ctx.font = `800 ${fs}px "Exo 2", sans-serif`;
        const w = ctx.measureText(txt).width + 14, h = fs + 9;
        rr(ctx, x - w / 2, y - h / 2, w, h, h / 2);
        ctx.fillStyle = onMe ? 'rgba(150,20,20,0.92)' : 'rgba(8,12,20,0.88)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = p.color; ctx.stroke();
        if (onMe) { ctx.lineWidth = 1; ctx.strokeStyle = `rgba(255,120,110,${0.5 + 0.5 * Math.sin(now / 150)})`; rr(ctx, x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6, h / 2 + 3); ctx.stroke(); }
        ctx.fillStyle = '#fff'; ctx.fillText(txt, x, y + 0.5);
      }
    },
    drawPlanes() {
      const ctx = this.ctx, z = this.cam.z, s = Math.max(14, Math.min(34, 2.6 * z));
      const jet = new Path2D('M0 -12 C1.3 -12 1.6 -9 1.6 -6 L1.6 -2 L11 3 L11 5 L1.6 3 L1.2 9 L4.5 11.5 L4.5 13 L0 12 L-4.5 13 L-4.5 11.5 L-1.2 9 L-1.6 3 L-11 5 L-11 3 L-1.6 -2 L-1.6 -6 C-1.6 -9 -1.3 -12 0 -12 Z');
      const tail = new Path2D('M1.2 9 L4.5 11.5 L4.5 13 L0 12 L-4.5 13 L-4.5 11.5 L-1.2 9 Z');
      for (const pl of G.S.planes) {
        const f = Math.min(1, pl.t / pl.d), fx = pl.back ? pl.tx : pl.ax, fy = pl.back ? pl.ty : pl.ay, tx = pl.back ? pl.ax : pl.tx, ty = pl.back ? pl.ay : pl.ty;
        const [x, y] = this.toScreen(fx + (tx - fx) * f, fy + (ty - fy) * f), ang = Math.atan2(ty - fy, tx - fx) + Math.PI / 2;
        const alt = Math.sin(f * Math.PI) * 0.6 + 0.4;
        ctx.save(); ctx.translate(x + 6 * alt, y + 10 * alt); ctx.rotate(ang); ctx.scale(s / 24, s / 24);
        ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill(jet); ctx.restore();
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s / 24, s / 24);
        ctx.fillStyle = '#e4e8ee'; ctx.fill(jet); ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(40,50,60,0.8)'; ctx.stroke(jet);
        ctx.fillStyle = G.S.players[pl.owner].color; ctx.fill(tail);
        ctx.fillStyle = 'rgba(40,60,90,0.9)'; ctx.fillRect(-0.8, -10, 1.6, 2.2);
        ctx.restore();
      }
    },
    drawMissiles() {
      const ctx = this.ctx, z = this.cam.z;
      for (const m of G.S.missiles) {
        if (m.t < 0) continue;
        const f = Math.min(1, m.t / m.d), h = Math.sin(f * Math.PI) * Math.min(25, m.d * 0.22);
        const wx = m.sx + (m.tx - m.sx) * f, wy = m.sy + (m.ty - m.sy) * f - h;
        const f2 = Math.max(0, f - 0.04), h2 = Math.sin(f2 * Math.PI) * Math.min(25, m.d * 0.22);
        const [x, y] = this.toScreen(wx, wy), [px, py] = this.toScreen(m.sx + (m.tx - m.sx) * f2, m.sy + (m.ty - m.sy) * f2 - h2);
        // traînée
        const [ox, oy] = this.toScreen(m.sx, m.sy);
        ctx.strokeStyle = 'rgba(230,230,230,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ox, oy);
        for (let k = 1; k <= 12; k++) { const ff = f * k / 12, hh = Math.sin(ff * Math.PI) * Math.min(25, m.d * 0.22); const [qx, qy] = this.toScreen(m.sx + (m.tx - m.sx) * ff, m.sy + (m.ty - m.sy) * ff - hh); ctx.lineTo(qx, qy); }
        ctx.stroke();
        const s = Math.max(9, Math.min(22, z * 2));
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y - py, x - px) + Math.PI / 2);
        ctx.fillStyle = '#ff7b2e'; ctx.beginPath(); ctx.ellipse(0, s * 0.55, s * 0.18, s * 0.35, 0, 0, Math.PI * 2); ctx.fill();
        ctx.translate(-s / 2, -s / 2); ctx.scale(s / 24, s / 24); ctx.fillStyle = '#e9ecef'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5; ctx.stroke(PATHS.missile); ctx.fill(PATHS.missile);
        ctx.restore();
        // ombre au sol
        const [gx, gy] = this.toScreen(m.sx + (m.tx - m.sx) * f, m.sy + (m.ty - m.sy) * f);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(gx, gy, s * 0.3, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
        if (m.owner === G.me || m.victim === G.me) { ctx.strokeStyle = 'rgba(255,80,60,0.6)'; ctx.setLineDash([3, 4]); const [tx, ty] = this.toScreen(m.tx, m.ty); ctx.beginPath(); ctx.arc(tx, ty, Math.max(8, 2.5 * z), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      }
    },
    drawAim() {
      const b = this.aim; if (!b) return;
      const ctx = this.ctx, z = this.cam.z, [cx, cy] = this.toScreen(b.x + 0.5, b.y + 0.5), R2 = G.missileRange(b) * z;
      ctx.fillStyle = 'rgba(255,80,60,0.06)'; ctx.beginPath(); ctx.arc(cx, cy, R2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,110,80,0.8)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
      if (!this.mouse) return;
      const t = this.tileAt(this.mouse.x, this.mouse.y), err = t < 0 ? 'Hors de la carte' : G.fireError(G.me, b, t);
      const { x, y } = this.mouse, ok = !err, r = Math.max(10, 2.5 * z);
      ctx.strokeStyle = ok ? '#ff5a4f' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.moveTo(x - r * 1.6, y); ctx.lineTo(x - r * 0.5, y); ctx.moveTo(x + r * 0.5, y); ctx.lineTo(x + r * 1.6, y); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x, y - r * 0.5); ctx.moveTo(x, y + r * 0.5); ctx.lineTo(x, y + r * 1.6); ctx.stroke();
      const label = ok ? `Tirer ${b.level} missile${b.level > 1 ? 's' : ''} ici` : err;
      ctx.font = '700 12px "Exo 2", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(label).width + 16, ty = y + r * 1.6 + 14;
      rr(ctx, x - w / 2, ty - 10, w, 20, 10); ctx.fillStyle = 'rgba(6,10,18,0.9)'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = ok ? '#ff5a4f' : '#888'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(label, x, ty + 0.5);
    },
    drawGhost() {
      const gh = this.ghost; if (!gh || !this.mouse) return;
      const ctx = this.ctx, z = this.cam.z, t = this.tileAt(this.mouse.x, this.mouse.y);
      const err = t < 0 ? 'Hors de la carte' : G.placeError(G.me, gh, t);
      const x = this.mouse.x, y = this.mouse.y, s = this.bSize() * 1.2, ok = !err;
      ctx.beginPath(); ctx.arc(x, y, 6 * z, 0, Math.PI * 2);
      ctx.fillStyle = ok ? 'rgba(95,227,161,0.14)' : 'rgba(255,90,79,0.14)'; ctx.fill();
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = ok ? '#5fe3a1' : '#ff5a4f'; ctx.stroke(); ctx.setLineDash([]);
      this.icon(gh, x, y, s, G.human().rgb, 1, ok ? 0.95 : 0.5);
      const label = ok ? `${CQ.BUILD[gh].name} · clic pour poser` : err;
      ctx.font = '700 12px "Exo 2", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(label).width + 16, ty = y + s / 2 + 16;
      rr(ctx, x - w / 2, ty - 10, w, 20, 10); ctx.fillStyle = 'rgba(6,10,18,0.9)'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = ok ? '#5fe3a1' : '#ff5a4f'; ctx.stroke();
      ctx.fillStyle = ok ? '#d9ffe9' : '#ffd0cc'; ctx.fillText(label, x, ty + 0.5);
    },
    addFX(f) { f.t0 = performance.now(); this.fx.push(f); if (this.fx.length > 80) this.fx.shift(); },
    drawFX(now) {
      const ctx = this.ctx, z = this.cam.z;
      this.fx = this.fx.filter(f => {
        const k = Math.max(0, (now - f.t0) / f.dur); if (k >= 1) return false;
        const [x, y] = this.toScreen(f.x, f.y);
        if (f.type === 'boom') {
          ctx.beginPath(); ctx.arc(x, y, (0.5 + k * 3) * Math.max(3, z * 1.2), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,${140 + 80 * (1 - k)},60,${0.8 * (1 - k)})`; ctx.fill();
        } else if (f.type === 'text') {
          ctx.globalAlpha = 1 - k * k; ctx.font = `800 ${f.size || 13}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(6,10,18,0.85)'; ctx.strokeText(f.text, x, y - k * 26); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y - k * 26);
          ctx.globalAlpha = 1;
        } else if (f.type === 'shot' || f.type === 'beam') {
          const [x2, y2] = this.toScreen(f.x2, f.y2);
          ctx.strokeStyle = f.type === 'beam' ? `rgba(120,255,180,${1 - k})` : `rgba(255,230,140,${1 - k})`; ctx.lineWidth = f.type === 'beam' ? 2.5 : 1.8;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (x2 - x) * Math.min(1, k * 3), y + (y2 - y) * Math.min(1, k * 3)); ctx.stroke();
        } else if (f.type === 'nuke') {
          const R = Math.max(10, z * 3.2) * (0.4 + k * 1.2);
          const g = ctx.createRadialGradient(x, y, 0, x, y, R);
          g.addColorStop(0, `rgba(255,250,210,${0.95 * (1 - k)})`); g.addColorStop(0.4, `rgba(255,150,50,${0.8 * (1 - k)})`); g.addColorStop(1, 'rgba(120,40,10,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, R * 1.3, 0, Math.PI * 2); ctx.stroke();
        } else if (f.type === 'spark') {
          for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, d = 6 + k * 22; ctx.fillStyle = `rgba(255,200,90,${1 - k})`; ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2.2 * (1 - k) + 0.5, 0, Math.PI * 2); ctx.fill(); }
        }
        return true;
      });
    },

    /* ---------- Souris / tactile ---------- */
    bind() {
      const cv = this.cv, pts = new Map();
      let down = null, moved = false, pinch = null;
      cv.addEventListener('contextmenu', e => { e.preventDefault(); this.onRight && this.onRight(); });
      cv.addEventListener('pointerdown', e => {
        cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.cam.z }; moved = true; return; }
        down = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y, btn: e.button }; moved = false;
      });
      cv.addEventListener('pointermove', e => {
        const r = cv.getBoundingClientRect();
        this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
        if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; this.cam.z = pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d; this.clampCam(); return; }
        if (down) {
          const dx = e.clientX - down.x, dy = e.clientY - down.y;
          if (!moved && Math.hypot(dx, dy) > 5) moved = true;
          if (moved) { this.cam.x = down.cx - dx / this.cam.z; this.cam.y = down.cy - dy / this.cam.z; this.clampCam(); cv.style.cursor = 'grabbing'; }
        } else this.onHover && this.onHover(this.mouse.x, this.mouse.y);
      });
      const up = e => {
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = null;
        if (down && !moved && down.btn === 0) this.onClick && this.onClick(this.mouse.x, this.mouse.y, e);
        if (!pts.size) down = null;
        cv.style.cursor = '';
      };
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); down = null; pinch = null; });
      cv.addEventListener('pointerleave', () => { if (!down) this.mouse = null; });
      cv.addEventListener('wheel', e => {
        e.preventDefault();
        const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
        const [wx, wy] = this.toWorld(sx, sy);
        this.cam.z *= Math.exp(-e.deltaY * 0.0015); this.clampCam();
        const [nx, ny] = this.toWorld(sx, sy); this.cam.x += wx - nx; this.cam.y += wy - ny; this.clampCam();
      }, { passive: false });
    },
    pickBuilding(sx, sy) {
      if (!G.S) return null;
      const s = this.bSize() / 2 + 3; let best = null, bd = s * s;
      for (const b of G.S.buildings) { const [x, y] = this.toScreen(b.x + 0.5, b.y + 0.5), d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = b; } }
      return best;
    },
    pickCity(sx, sy) {
      let best = -1, bd = 22 * 22;
      for (const c of cities) { const [x, y] = this.toScreen(c.x, c.y), d = (x - sx) ** 2 + (y - sy) ** 2; if (d < bd) { bd = d; best = c.idx; } }
      return best;
    }
  };
})();
