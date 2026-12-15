/* =========================================================
   Monde : grille de cases (rasterisation des pays du monde)
   ========================================================= */
'use strict';
(function () {
  const { LON0, LON1, LAT0, LAT1, T } = CQ.MAP;
  const W = Math.round((LON1 - LON0) * T), H = Math.round((LAT1 - LAT0) * T), N = W * H;
  const proj = (lon, lat) => [(lon - LON0) * T, (LAT1 - lat) * T];
  const unproj = (x, y) => [x / T + LON0, LAT1 - y / T];

  // décodage des contours : pays → anneaux (lon, lat)
  CQ.POLYS = CQ.WORLD_RAW.split('|').map(c => c.split(';').map(r => {
    const v = r.split(',').map(Number), out = []; let x = 0, y = 0;
    for (let i = 0; i < v.length; i += 2) { x += v[i]; y += v[i + 1]; out.push([x / 20, y / 20]); }
    return out;
  }));

  CQ.rasterize = function (grid, w, h, scale, rings, code) {
    for (const ring of rings) {
      const pts = ring.map(p => { const [x, y] = proj(p[0], p[1]); return [x * scale, y * scale]; });
      let y0 = Infinity, y1 = -Infinity;
      for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(h - 1, Math.ceil(y1)); y++) {
        const cy = y + 0.5, xs = [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if ((yi > cy) !== (yj > cy)) xs.push(xi + (cy - yi) / (yj - yi) * (xj - xi));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
          for (let x = a; x <= b; x++) grid[y * w + x] = code;
        }
      }
    }
  };
  // 0 = mer, 1..n = pays
  const country = new Uint8Array(N);
  CQ.POLYS.forEach((rings, i) => CQ.rasterize(country, W, H, 1, rings, i + 1));
  // détroits d'une case : on relie les terres (Gibraltar, Bosphore…)
  const playable = t => country[t] > 0;
  {
    const add = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const t = y * W + x; if (country[t]) continue;
      if ((country[t - 1] && country[t + 1]) || (country[t - W] && country[t + W])) add.push([t, country[t - 1] || country[t - W]]);
    }
    for (const [t, c] of add) country[t] = c;
  }

  let landCount = 0;
  for (let t = 0; t < N; t++) if (country[t]) landCount++;
  // côtes (pour ports et bateaux)
  const coast = new Uint8Array(N), coastList = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const t = y * W + x; if (!country[t]) continue;
    for (const d of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) if (!country[t + d]) { coast[t] = 1; coastList.push(t); break; }
  }
  const nearSea = (t, r) => {
    const x0 = t % W, y0 = (t / W) | 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (coast[y * W + x]) return true;
    }
    return false;
  };

  // villes accrochées à la terre la plus proche
  const cities = CQ.CITIES.map((c, i) => {
    let [x, y] = proj(c.lon, c.lat); x = Math.floor(x); y = Math.floor(y);
    let best = -1, bd = 1e9;
    for (let r = 0; r < 10 && best < 0; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const t = yy * W + xx;
      if (country[t]) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = t; } }
    }
    return Object.assign({}, c, { idx: i, tile: best, x: best % W + 0.5, y: ((best / W) | 0) + 0.5 });
  });
  const cityAt = new Int16Array(N).fill(-1);
  cities.forEach(c => { cityAt[c.tile] = c.idx; });

  CQ.W = { W, H, N, proj, unproj, country, coast, coastList, nearSea, playable, cities, cityAt, landCount, labels: [] };
})();
