/* =========================================================
   Relief réaliste : altitude, ombrage, végétation, neige,
   fleuves, villes, mer avec profondeur (image haute définition)
   ========================================================= */
'use strict';
(function () {
  const Wd = CQ.W, { W, H, N, country } = Wd;
  const S = 3, HW = W * S, HH = H * S, T = CQ.MAP.T;
  const P = (lon, lat) => Wd.proj(lon, lat);
  const sm = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const blob = (lon, lat, z) => sm(1.35, 0.55, ((lon - z[0]) / z[2]) ** 2 + ((lat - z[1]) / z[3]) ** 2);

  /* ---------- bruit ---------- */
  function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }
  function ridged(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(2 * vnoise(x * f + 17.3 * i, y * f) - 1)); n += a; a *= 0.5; f *= 2.1; } return s / n; }

  const hmask = new Uint8Array(HW * HH);
  const RANGES = CQ.RANGES.map(([pts, h, w]) => ({ pts: pts.map(p => P(p[0], p[1])), h, w: w * T }));
  const RIVERS = CQ.RIVERS;
  const GREEN_ID = CQ.WORLD_NAMES.indexOf('Greenland') + 1;

  function segDist(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L2));
    return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t);
  }

  CQ.buildTerrain = function () {
    const t0 = performance.now();
    CQ.POLYS.forEach((rings, i) => CQ.rasterize(hmask, HW, HH, S, rings, i + 1));

    // distance à la côte (cases), terre et mer
    const dist = new Float32Array(N).fill(1e9), q = new Int32Array(N); let qh = 0, qt = 0;
    const land = t => country[t] !== 0;
    for (let t = 0; t < N; t++) {
      const x = t % W, y = (t / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (land(ny * W + nx) !== land(t)) { dist[t] = 0.5; q[qt++] = t; break; }
      }
    }
    while (qh < qt) {
      const t = q[qh++], x = t % W, y = (t / W) | 0, d = dist[t] + 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const u = ny * W + nx; if (dist[u] > d && land(u) === land(t)) { dist[u] = d; q[qt++] = u; }
      }
    }
    for (let t = 0; t < N; t++) if (dist[t] > 1e8) dist[t] = 60;

    // crêtes (basse définition)
    const ridge = new Float32Array(N);
    for (const r of RANGES) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of r.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      const m = r.w * 2.6;
      for (let y = Math.max(0, Math.floor(y0 - m)); y < Math.min(H, Math.ceil(y1 + m)); y++) for (let x = Math.max(0, Math.floor(x0 - m)); x < Math.min(W, Math.ceil(x1 + m)); x++) {
        let d = Infinity;
        for (let i = 0; i + 1 < r.pts.length; i++) d = Math.min(d, segDist(x + 0.5, y + 0.5, r.pts[i], r.pts[i + 1]));
        const v = r.h * Math.exp(-((d / r.w) ** 2) * 1.4);
        const t = y * W + x; if (v > ridge[t]) ridge[t] = v;
      }
    }
    const samp = (arr, x, y) => {
      x = Math.max(0, Math.min(W - 1.001, x - 0.5)); y = Math.max(0, Math.min(H - 1.001, y - 0.5));
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * W + xi;
      const a = arr[i], b = arr[i + 1], c = arr[i + W], d = arr[i + W + 1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };

    // altitude haute définition
    const elev = new Float32Array(HW * HH);
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const i = y * HW + x; if (!hmask[i]) continue;
      const tx = x / S, ty = y / S;
      const r = samp(ridge, tx, ty), inl = samp(dist, tx, ty);
      let e = 0.05 + 0.1 * fbm(tx * 0.05, ty * 0.05, 3) + 0.08 * Math.min(1, inl / 25) + r * (0.35 + 0.75 * ridged(tx * 0.09, ty * 0.09, 5));
      if (hmask[i] === GREEN_ID) e += 0.55 * Math.min(1, inl / 18);
      elev[i] = e;
    }

    const cv = document.createElement('canvas'); cv.width = HW; cv.height = HH;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(HW, HH), D = img.data;
    const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const GREEN = [76, 106, 50], TAIGA = [40, 66, 44], TUNDRA = [116, 114, 90], RAIN = [24, 72, 30], SAV = [150, 144, 80], DES = [204, 176, 122], OUTBACK = [184, 118, 70];
    const FOREST = [36, 66, 34], ROCK = [128, 118, 104], ROCK2 = [150, 146, 140], SNOW = [240, 244, 250], ICE = [226, 234, 244], SAND = [214, 198, 156];
    const DEEP = [12, 34, 66], MID = [22, 66, 110], SHALLOW = [52, 128, 150];
    const lx = -0.7, ly = -0.7;
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const i = y * HW + x, o = i * 4, m = hmask[i];
      const tx = x / S, ty = y / S;
      if (!m) {
        const d = samp(dist, tx, ty), n = fbm(tx * 0.08, ty * 0.08, 3);
        const k1 = Math.min(1, d / 4), k2 = Math.min(1, Math.max(0, (d - 3) / 20));
        let c = mix(SHALLOW, MID, k1); c = mix(c, DEEP, k2);
        const [lo, la] = Wd.unproj(tx, ty), pol = sm(66, 78, Math.abs(la));
        c = mix(c, [150, 175, 195], pol * 0.35);
        const v = (n - 0.5) * 16;
        D[o] = c[0] + v; D[o + 1] = c[1] + v; D[o + 2] = c[2] + v * 1.2; D[o + 3] = 255;
        continue;
      }
      const e = elev[i], [lon, lat] = Wd.unproj(tx, ty), al = Math.abs(lat), inl = samp(dist, tx, ty);
      let c = GREEN;
      c = mix(c, SAV, sm(6, 11, al) * sm(24, 16, al) * 0.75);
      c = mix(c, RAIN, sm(12, 4, al) * 0.7);
      let jung = 0; for (const z of CQ.JUNGLES) jung = Math.max(jung, blob(lon, lat, z));
      c = mix(c, RAIN, jung * 0.85);
      if (lat > 0) { c = mix(c, TAIGA, sm(47, 55, lat)); c = mix(c, TUNDRA, sm(61, 69, lat)); }
      else c = mix(c, TUNDRA, sm(46, 54, al) * 0.6);
      let arid = 0; for (const z of CQ.DESERTS) arid = Math.max(arid, blob(lon, lat, z));
      arid = Math.min(1, arid * (0.85 + 0.3 * fbm(tx * 0.06 + 50, ty * 0.06, 3)));
      c = mix(c, lon > 110 && lat < -10 ? OUTBACK : DES, arid);
      // forêts
      const f = fbm(tx * 0.11 + 100, ty * 0.11, 4);
      const fk = Math.max(0, Math.min(1, (f - 0.55 + e * 0.2) * 6)) * (1 - arid) * (1 - sm(62, 70, al)) * (1 - jung * 0.5);
      c = mix(c, FOREST, fk * 0.75);
      // champs / dunes
      const fld = vnoise(tx * 0.9, ty * 0.9), fv = (fld - 0.5) * 20 * (1 - fk) * (1 - Math.min(1, e * 2));
      c = [c[0] + fv, c[1] + fv * 0.8, c[2] + fv * 0.5];
      // montagnes, neige (plus basse vers les pôles)
      const snowLine = 0.82 - 0.38 * sm(38, 66, al);
      if (e > 0.32) c = mix(c, ROCK, Math.min(1, (e - 0.32) / 0.25) * (1 - arid * 0.4));
      if (e > 0.62) c = mix(c, ROCK2, Math.min(1, (e - 0.62) / 0.15));
      if (e > snowLine) c = mix(c, SNOW, Math.min(1, (e - snowLine) / 0.12));
      if (m === GREEN_ID || al > 74) c = mix(c, ICE, Math.max(sm(0.5, 3, inl), sm(74, 79, al)));
      // plages
      if (al < 42 && inl < 0.9 && arid < 0.8) c = mix(c, SAND, 0.5 * (1 - inl / 0.9));
      // ombrage
      const ex = (elev[i + 1] || e) - (elev[i - 1] || e), ey = (elev[i + HW] || e) - (elev[i - HW] || e);
      const sh = Math.max(0.5, Math.min(1.45, 1 + (ex * lx + ey * ly) * 11));
      D[o] = c[0] * sh; D[o + 1] = c[1] * sh; D[o + 2] = c[2] * sh; D[o + 3] = 255;
    }
    // brume sur les bords de la carte
    const EF = 45;
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const e = Math.min(x, y, HW - 1 - x, HH - 1 - y); if (e >= EF) { x = Math.max(x, HW - EF - 1); continue; }
      const k = (1 - e / EF) ** 2, o = (y * HW + x) * 4;
      D[o] += (12 - D[o]) * k; D[o + 1] += (34 - D[o + 1]) * k; D[o + 2] += (66 - D[o + 2]) * k;
    }
    ctx.putImageData(img, 0, 0);

    // côtes : léger liseré d'écume
    ctx.save(); ctx.globalCompositeOperation = 'source-over';

    // fleuves
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const meander = (pts, depth, seedv) => {
      if (!depth) return pts;
      const out = [pts[0]];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1], L = Math.hypot(bx - ax, by - ay) || 1;
        const off = (hash(i * 31 + depth, seedv) - 0.5) * L * 0.38;
        out.push([(ax + bx) / 2 - (by - ay) / L * off, (ay + by) / 2 + (bx - ax) / L * off], pts[i + 1]);
      }
      return meander(out, depth - 1, seedv + 7);
    };
    CQ.RIVERS.forEach((r, ri) => {
      const pts = meander(r.map(p => P(p[0], p[1]).map(v => v * S)), 4, ri * 13 + 5);
      for (const [w, col] of [[2.6, 'rgba(25,60,90,0.45)'], [1.2, 'rgba(78,150,195,0.95)']]) {
        ctx.beginPath(); ctx.lineWidth = w; ctx.strokeStyle = col;
        pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.stroke();
      }
    });
    // zones urbaines autour des villes
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const c of Wd.cities) {
      const cx = c.x * S, cy = c.y * S, big = ['paris', 'londres', 'newyork', 'tokyo', 'shanghai', 'pekin', 'mumbai', 'saopaulo', 'mexico', 'caire', 'moscou', 'losangeles'].includes(c.id) ? 1.6 : 1;
      const R = 4 * big;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.3);
      g.addColorStop(0, 'rgba(170,160,150,0.9)'); g.addColorStop(0.6, 'rgba(150,140,128,0.55)'); g.addColorStop(1, 'rgba(150,140,128,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.3, 0, Math.PI * 2); ctx.fill();
      for (let k = 0; k < 50 * big; k++) {
        const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 1.6) * R * 1.4;
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (!hmask[(y | 0) * HW + (x | 0)]) continue;
        const v = 120 + rnd() * 90;
        ctx.fillStyle = `rgba(${v + 10},${v},${v - 8},0.85)`;
        ctx.fillRect(x, y, 0.8 + rnd() * 1.6, 0.8 + rnd() * 1.6);
      }
    }
    ctx.restore();
    CQ.TERRAIN = { canvas: cv, S, ms: Math.round(performance.now() - t0) };
    return CQ.TERRAIN;
  };

  /* ---------- nuages (texture répétable) ---------- */
  CQ.buildClouds = function () {
    const n = 256, cv = document.createElement('canvas'); cv.width = n; cv.height = n;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(n, n), D = img.data;
    const tn = (x, y, per) => { // bruit répétable de période per
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const h = (a, b) => hash(((a % per) + per) % per + per * 31, ((b % per) + per) % per);
      const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0, a = 0.5, tot = 0;
      for (let o = 0, per = 5; o < 5; o++, per *= 2) { s += a * tn(x * per / n, y * per / n, per); tot += a; a *= 0.5; }
      const v = Math.max(0, (s / tot - 0.5) * 3);
      const i = (y * n + x) * 4; D[i] = D[i + 1] = D[i + 2] = 255; D[i + 3] = Math.min(255, v * 255);
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  };
})();
