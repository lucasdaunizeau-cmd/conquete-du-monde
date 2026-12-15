/* =========================================================
   Mini-modèles des bâtiments (vue de dessus 3/4, ombrés)
   ========================================================= */
'use strict';
(function () {
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  };
  function box(c, x, y, w, h, d, top, side, front) {
    // pavé : dessus, côté droit, façade
    c.fillStyle = front; c.fillRect(x, y + d, w, h);
    c.fillStyle = side; c.beginPath(); c.moveTo(x + w, y + d); c.lineTo(x + w + d * 0.6, y); c.lineTo(x + w + d * 0.6, y + h); c.lineTo(x + w, y + h + d); c.closePath(); c.fill();
    c.fillStyle = top; c.beginPath(); c.moveTo(x, y + d); c.lineTo(x + d * 0.6, y); c.lineTo(x + w + d * 0.6, y); c.lineTo(x + w, y + d); c.closePath(); c.fill();
  }
  function flag(c, x, y, col, h) {
    c.strokeStyle = '#3a3a3a'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); c.stroke();
    c.fillStyle = col; c.beginPath(); c.moveTo(x, y - h); c.quadraticCurveTo(x + 4, y - h - 1, x + 8, y - h + 1); c.lineTo(x + 8, y - h + 5); c.quadraticCurveTo(x + 4, y - h + 3, x, y - h + 4.5); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.5; c.stroke();
  }
  function ground(c, col, t) {
    if (t >= 4) { const g = c.createRadialGradient(24, 36, 2, 24, 36, 24); g.addColorStop(0, 'rgba(255,215,90,0.55)'); g.addColorStop(1, 'rgba(255,215,90,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(24, 36, 24, 11, 0, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,0.32)'; c.beginPath(); c.ellipse(25, 40, 21, 6.5, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = col; c.lineWidth = 2.2; c.globalAlpha = 0.95; c.beginPath(); c.ellipse(24, 38, 22, 7.5, 0, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1;
    if (t >= 3) { c.strokeStyle = t >= 4 ? '#f7d774' : 'rgba(255,255,255,0.6)'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(24, 38, 23.6, 8.6, 0, 0, Math.PI * 2); c.stroke(); }
  }

  const tierOf = lv => lv >= 10 ? 4 : lv >= 7 ? 3 : lv >= 4 ? 2 : 1;
  CQ.tierOf = tierOf;
  const GOLD = '#e8b923', GOLD2 = '#f7d774';
  function tank(c, x, y, r, h, col) {
    c.fillStyle = shade(col, 0.75); c.fillRect(x - r, y - h, r * 2, h);
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y - h, r, r * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = shade(col, 0.6); c.beginPath(); c.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI); c.fill();
  }
  function chimney(c, x, y, h, t) {
    c.fillStyle = t >= 4 ? '#6d7b88' : '#8e3f2c'; c.fillRect(x, y, 4.2, h);
    c.fillStyle = t >= 4 ? '#93a3b1' : '#b5583f'; c.fillRect(x, y, 1.6, h);
    c.fillStyle = '#eee'; c.fillRect(x, y + 3, 4.2, 1.5);
    if (t >= 3) { c.fillStyle = '#e74c3c'; c.fillRect(x, y + 6, 4.2, 1.2); }
    c.fillStyle = '#2b2b2b'; c.fillRect(x - 0.3, y - 0.5, 4.8, 1.3);
    if (t >= 4) { c.fillStyle = '#ff5252'; c.beginPath(); c.arc(x + 2.1, y - 1.2, 0.9, 0, Math.PI * 2); c.fill(); }
  }

  const DRAW = {
    usine(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#8b8d88'; c.fillRect(4, 30, 40, 9);
      if (t >= 2) box(c, 1, 25, 9, 8, 3, '#8a8f86', '#77736a', '#a39c90');
      if (t >= 3) { tank(c, 39, 37, 3, 6, '#c9cdd1'); tank(c, 44, 35, 2.6, 5, '#c9cdd1'); }
      const roof = t >= 4 ? '#3f7fae' : '#6a7077', glass = t >= 4 ? '#bfe6ff' : '#a9c9de';
      box(c, 9, 18, 26, 14, 4, '#7d8288', '#8f8a82', t >= 4 ? '#c9c4ba' : '#b3aca1');
      for (let i = 0; i < 4; i++) { c.fillStyle = roof; c.beginPath(); c.moveTo(10 + i * 6.5, 22); c.lineTo(13 + i * 6.5, 15); c.lineTo(16.5 + i * 6.5, 22); c.closePath(); c.fill(); c.fillStyle = glass; c.beginPath(); c.moveTo(13 + i * 6.5, 15); c.lineTo(16.5 + i * 6.5, 22); c.lineTo(15 + i * 6.5, 22); c.closePath(); c.fill(); }
      c.fillStyle = col; c.fillRect(9, 30, 26, 2.2);
      if (t >= 4) { c.fillStyle = GOLD; c.fillRect(9, 32, 26, 0.8); }
      for (let i = 0; i < 5; i++) { c.fillStyle = t >= 3 ? '#ffe9a8' : '#4b5560'; c.fillRect(11 + i * 5, 25, 2.5, 3); }
      const n = Math.min(3, t);
      for (let k = 0; k < n; k++) chimney(c, 36 - k * 6, 4 + k * 3, 26 - k * 3, t);
    },
    banque(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      if (t >= 4) { box(c, 27, 0, 10, 16, 3, '#9fd3f2', '#5d8fb0', '#7fb6d8'); for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(28, 3 + i * 4, 9, 0.6); } }
      if (t >= 2) { box(c, 1, 22, 8, 12, 2, '#d8d1c1', '#b8af9c', '#cfc8b7'); box(c, 39, 22, 8, 12, 2, '#d8d1c1', '#b8af9c', '#cfc8b7'); }
      c.fillStyle = '#cbc3b0'; c.fillRect(7, 33, 34, 5); c.fillStyle = '#ddd6c6'; c.fillRect(9, 30.5, 30, 3);
      c.fillStyle = '#d6cfbf'; c.fillRect(10, 16, 28, 15);
      const capCol = t >= 4 ? GOLD : '#b9b09c';
      for (let i = 0; i < 6; i++) { const x = 11 + i * 4.8; c.fillStyle = '#f4f0e6'; c.fillRect(x, 17, 2.8, 13.5); c.fillStyle = capCol; c.fillRect(x + 2.1, 17, 0.7, 13.5); if (t >= 3) { c.fillStyle = capCol; c.fillRect(x - 0.3, 16.6, 3.4, 1); } }
      c.fillStyle = '#e9e3d5'; c.fillRect(9, 14.5, 30, 2.5);
      c.fillStyle = col; c.fillRect(9, 16.6, 30, 1.4);
      if (t >= 3) { c.fillStyle = t >= 4 ? GOLD : '#a9b4bf'; c.beginPath(); c.arc(24, 9, 6.5, Math.PI, 0); c.fill(); c.fillStyle = t >= 4 ? GOLD2 : '#c9d2db'; c.beginPath(); c.arc(22.5, 7.5, 2.5, Math.PI, 0); c.fill(); c.fillStyle = '#333'; c.fillRect(23.6, 0.5, 0.8, 2.5); }
      c.fillStyle = '#efe9dc'; c.beginPath(); c.moveTo(8, 14.5); c.lineTo(24, t >= 3 ? 8.5 : 5); c.lineTo(40, 14.5); c.closePath(); c.fill();
      c.strokeStyle = t >= 4 ? GOLD : '#9c927c'; c.lineWidth = 0.8; c.stroke();
      c.fillStyle = '#e1b23a'; c.beginPath(); c.arc(24, 12, 2.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#6b4a00'; c.font = 'bold 3.4px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('€', 24, 12.2);
      if (t >= 2) flag(c, 5, 22, col, 8);
      if (t >= 3) flag(c, 43, 22, col, 8);
    },
    base(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#7b7a4d'; c.beginPath(); c.ellipse(24, 32, 21, 7.5, 0, 0, Math.PI * 2); c.fill();
      if (t >= 3) { c.fillStyle = '#b9a77a'; for (let i = 0; i < 12; i++) { const a = Math.PI * (0.1 + i * 0.07); c.beginPath(); c.ellipse(24 + Math.cos(a) * 20, 32 + Math.sin(a) * 7, 1.6, 0.9, 0, 0, Math.PI * 2); c.fill(); } }
      if (t >= 4) { c.fillStyle = '#5b5e5f'; c.beginPath(); c.ellipse(36, 18, 7, 3, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#f1c40f'; c.lineWidth = 0.6; c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 3.5px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', 36, 18.2); }
      box(c, 6, 19, t >= 2 ? 16 : 13, 8, 3, '#59633a', '#4b5432', '#6f7a48');
      if (t >= 2) { c.fillStyle = '#d6d0a0'; for (let i = 0; i < 4; i++) c.fillRect(8 + i * 3.6, 24, 1.6, 1.4); }
      const tents = Math.min(6, 2 + Math.floor(lv / 2));
      for (let i = 0; i < tents; i++) {
        const x = 24 + (i % 3) * 5, y = 31 - Math.floor(i / 3) * 5 - (i % 2) * 1.5;
        c.fillStyle = '#5d6b37'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 2.5, y - 6); c.lineTo(x + 5, y); c.closePath(); c.fill();
        c.fillStyle = '#7c8a4c'; c.beginPath(); c.moveTo(x + 2.5, y - 6); c.lineTo(x + 5, y); c.lineTo(x + 3.6, y); c.closePath(); c.fill();
      }
      c.fillStyle = '#3c4428'; c.fillRect(9, 31, 6, 3); c.fillStyle = '#2b2f20'; c.fillRect(10, 33.5, 1.4, 1.2); c.fillRect(13, 33.5, 1.4, 1.2);
      if (t >= 3) { c.fillStyle = '#4a5a2a'; c.fillRect(14, 34, 9, 3.5); c.fillStyle = '#3b4a22'; c.fillRect(16.5, 32.2, 4.5, 2.2); c.fillRect(20.5, 32.9, 6, 0.9); c.fillStyle = '#222'; c.fillRect(14, 37, 9, 0.9); }
      flag(c, 42, 30, col, t >= 2 ? 27 : 24);
      if (t >= 4) { c.fillStyle = GOLD; c.beginPath(); c.arc(42, 2.5, 1, 0, Math.PI * 2); c.fill(); }
    },
    aeroport(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#6f8b52'; c.beginPath(); c.ellipse(24, 30, 22, 10.5, 0, 0, Math.PI * 2); c.fill();
      const runway = (dy, len) => {
        c.save(); c.translate(24, 30 + dy); c.rotate(-0.42);
        c.fillStyle = '#4a4d52'; c.fillRect(-len / 2, -3, len, 6);
        c.fillStyle = '#f0f0f0'; for (let i = -len / 2 + 3; i < len / 2 - 3; i += 5) c.fillRect(i, -0.35, 2.6, 0.7);
        c.fillRect(-len / 2 + 1, -2.4, 1, 4.8); c.fillRect(len / 2 - 2, -2.4, 1, 4.8);
        c.restore();
      };
      runway(0, t >= 2 ? 44 : 40);
      if (t >= 3) runway(-7, 34);
      if (t >= 2) { c.fillStyle = '#9aa2a8'; c.beginPath(); c.moveTo(30, 40); c.lineTo(30, 35); c.quadraticCurveTo(36, 30, 42, 35); c.lineTo(42, 40); c.closePath(); c.fill(); c.fillStyle = '#5f676d'; c.fillRect(33, 37, 6, 3); }
      box(c, 4, 22, t >= 4 ? 14 : 10, 6, 2.5, t >= 4 ? '#bfe6ff' : '#d9dde2', '#a3a9b0', t >= 4 ? '#8cc4e4' : '#c4cad1');
      c.fillStyle = '#8d939a'; c.fillRect(19, 12, 2.2, 11); c.fillStyle = t >= 3 ? '#9fe0ff' : '#6fb3d8'; c.fillRect(18, 10, 4.2, 2.8);
      const plane = (x, y, r) => { c.save(); c.translate(x, y); c.rotate(r); c.fillStyle = '#fff'; c.fillRect(-0.8, -4.5, 1.6, 9); c.fillRect(-4.2, -0.5, 8.4, 1.6); c.fillRect(-2, 3.2, 4, 1); c.fillStyle = col; c.fillRect(-0.8, 3, 1.6, 1.6); c.restore(); };
      plane(32, 19, 0.5);
      if (t >= 4) plane(10, 33, -1.1);
    },
    port(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#2f6f93'; c.beginPath(); c.moveTo(2, 26); c.quadraticCurveTo(24, 22, 47, 30); c.lineTo(47, 41); c.quadraticCurveTo(24, 45, 2, 39); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 7; i++) c.fillRect(5 + i * 6, 37 + (i % 2), 3, 0.6);
      c.fillStyle = '#9c9a93'; c.fillRect(4, 24, 40, 6); c.fillStyle = '#7d7b74'; c.fillRect(4, 29, 40, 1.4);
      const colors = [col, '#c0392b', '#2e86de', '#e1b23a', '#27ae60'];
      const nC = 3 + Math.min(lv, 7);
      for (let i = 0; i < nC; i++) { const x = 5 + (i % 5) * 5.2, y = 19.5 - Math.floor(i / 5) * 2.8; box(c, x, y, 4.6, 2.6, 1.6, '#e8e8e8', 'rgba(0,0,0,0.25)', colors[i % colors.length]); }
      const crane = x => { c.strokeStyle = t >= 4 ? GOLD : '#e07b1a'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x, 28); c.lineTo(x, 9); c.moveTo(x + 4.5, 28); c.lineTo(x + 4.5, 9); c.moveTo(x - 2, 9); c.lineTo(x + 10, 9); c.moveTo(x, 15); c.lineTo(x + 4.5, 15); c.stroke(); c.strokeStyle = '#333'; c.lineWidth = 0.5; c.beginPath(); c.moveTo(x + 8.5, 9); c.lineTo(x + 8.5, 19); c.stroke(); };
      crane(33);
      if (t >= 2) crane(26);
      if (t >= 3) { c.fillStyle = '#2c3e50'; c.beginPath(); c.moveTo(8, 33); c.lineTo(36, 33); c.lineTo(33, 38); c.lineTo(10, 38); c.closePath(); c.fill(); for (let i = 0; i < 5; i++) { c.fillStyle = colors[(i + 1) % colors.length]; c.fillRect(12 + i * 4, 31, 3.5, 2); } c.fillStyle = '#ecf0f1'; c.fillRect(30, 29.5, 4, 3.5); }
      else { c.fillStyle = '#5b3a1e'; c.beginPath(); c.moveTo(14, 34); c.lineTo(28, 34); c.lineTo(26, 37); c.lineTo(16, 37); c.closePath(); c.fill(); c.fillStyle = col; c.fillRect(19, 31.5, 4, 2.5); }
      if (t >= 4) { c.fillStyle = '#fff'; c.fillRect(43, 10, 2.5, 14); c.fillStyle = '#e74c3c'; c.fillRect(43, 13, 2.5, 2); c.fillRect(43, 18, 2.5, 2); c.fillStyle = '#ffe680'; c.beginPath(); c.arc(44.25, 9, 1.6, 0, Math.PI * 2); c.fill(); }
    },
    missile(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#7d7f7a'; c.beginPath(); c.ellipse(24, 33, 19, 7, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5f615c'; c.beginPath(); c.ellipse(24, 33, 13, 4.5, 0, 0, Math.PI * 2); c.fill();
      const n = Math.min(4, 1 + Math.floor((lv - 1) / 3));
      for (let i = 0; i < n; i++) {
        const x = 15 + i * 6, y = 32;
        c.fillStyle = '#3d403c'; c.fillRect(x - 1, y - 2, 4.5, 3);
        c.fillStyle = '#eceff1'; c.fillRect(x, y - 20 + (i % 2) * 2, 2.6, 18 - (i % 2) * 2);
        c.fillStyle = t >= 4 ? GOLD : '#d64532'; c.beginPath(); c.moveTo(x, y - 20 + (i % 2) * 2); c.lineTo(x + 1.3, y - 24 + (i % 2) * 2); c.lineTo(x + 2.6, y - 20 + (i % 2) * 2); c.closePath(); c.fill();
        c.fillStyle = col; c.fillRect(x, y - 10, 2.6, 1.6);
        c.fillStyle = '#9aa0a6'; c.fillRect(x - 1.2, y - 4, 1.2, 3); c.fillRect(x + 2.6, y - 4, 1.2, 3);
      }
      if (t >= 2) box(c, 33, 26, 8, 6, 2, '#8a8d88', '#6b6e69', '#9fa39c');
      if (t >= 3) { c.strokeStyle = '#555'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(37, 26); c.lineTo(37, 18); c.stroke(); c.fillStyle = '#9fe0ff'; c.beginPath(); c.arc(37, 17, 2, Math.PI, 0); c.fill(); }
      c.fillStyle = '#ffd400'; for (let i = 0; i < 6; i++) c.fillRect(8 + i * 6, 38, 3, 0.9);
    },
    antimissile(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.fillStyle = '#6f7a63'; c.beginPath(); c.ellipse(24, 33, 19, 7, 0, 0, Math.PI * 2); c.fill();
      // radar
      c.fillStyle = '#c9ced3'; c.fillRect(30, 20, 2, 12);
      c.save(); c.translate(31, 18); c.rotate(-0.5); c.fillStyle = t >= 4 ? GOLD2 : '#e6eaee'; c.beginPath(); c.ellipse(0, 0, 6, 3.5, 0, Math.PI, 0); c.fill(); c.strokeStyle = '#7a8086'; c.lineWidth = 0.6; c.stroke(); c.restore();
      // lanceurs inclinés : un tube par niveau (max 6 dessinés)
      const n = Math.min(6, lv);
      for (let i = 0; i < n; i++) {
        const x = 9 + (i % 3) * 6, y = 33 - Math.floor(i / 3) * 6;
        c.save(); c.translate(x, y); c.rotate(-0.6);
        c.fillStyle = '#4c5a3c'; c.fillRect(-1.5, -9, 4.5, 10);
        c.fillStyle = '#2f3826'; c.fillRect(-1.5, -9, 4.5, 1.3);
        c.restore();
      }
      c.fillStyle = col; c.fillRect(8, 36, 18, 1.4);
      if (t >= 3) { c.strokeStyle = 'rgba(120,255,180,0.7)'; c.lineWidth = 0.7; c.beginPath(); c.arc(31, 18, 9, -2.4, -0.7); c.stroke(); c.beginPath(); c.arc(31, 18, 12, -2.3, -0.8); c.stroke(); }
    },
    navire(c, col, lv) {
      const t = tierOf(lv), L = 30 + t * 3;
      // sillage et reflet sur l'eau
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(24, 35, L / 2 + 4, 5, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = col; c.lineWidth = 1.8; c.beginPath(); c.ellipse(24, 35, L / 2 + 5, 6.5, 0, 0, Math.PI * 2); c.stroke();
      const x0 = 24 - L / 2;
      c.fillStyle = '#5d6670'; c.beginPath(); c.moveTo(x0, 30); c.lineTo(x0 + L, 30); c.lineTo(x0 + L + 4, 33); c.lineTo(x0 + L - 2, 37); c.lineTo(x0 + 3, 37); c.closePath(); c.fill();
      c.fillStyle = '#7b8590'; c.fillRect(x0 + 2, 28, L - 2, 3);
      c.fillStyle = col; c.fillRect(x0 + 3, 33.5, L - 4, 1.4);
      box(c, x0 + L * 0.35, 20, L * 0.25, 8, 2.5, '#9aa4ae', '#6f7882', '#8a949e');
      c.fillStyle = '#3d454d'; c.fillRect(x0 + L * 0.42, 14, 2, 6);
      if (t >= 3) { c.strokeStyle = '#3d454d'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x0 + L * 0.47, 14); c.lineTo(x0 + L * 0.47, 9); c.stroke(); c.fillStyle = col; c.fillRect(x0 + L * 0.47, 9, 4, 2.5); }
      const turrets = Math.min(4, t + 1);
      for (let i = 0; i < turrets; i++) {
        const tx = i < 2 ? x0 + 4 + i * 5 : x0 + L - 6 - (i - 2) * 5;
        c.fillStyle = t >= 4 ? GOLD : '#4a535c'; c.beginPath(); c.arc(tx, 28.5, 2, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#2d3339'; c.fillRect(tx + (i < 2 ? -5 : 1), 27.9, 4, 1);
      }
    },
    fort(c, col, lv) {
      const t = tierOf(lv);
      ground(c, col, t);
      c.save(); c.translate(24, 26); c.scale(1, 0.72);
      const star = (r1, r2) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); };
      if (t >= 2) { c.fillStyle = '#4f6a3a'; star(26, 17); c.fill(); c.fillStyle = '#8f8774'; star(24, 15.5); c.fill(); c.fillStyle = '#4f6a3a'; star(22.5, 14.5); c.fill(); }
      else { c.fillStyle = '#5e7a45'; star(22, 14); c.fill(); }
      c.fillStyle = '#9d9480'; star(19, 12); c.fill();
      c.strokeStyle = t >= 4 ? GOLD : '#5f5848'; c.lineWidth = 1.2; c.stroke();
      c.fillStyle = '#b3ab96'; star(16, 10); c.fill();
      c.fillStyle = '#6f8f50'; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
      if (t >= 3) for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; c.save(); c.translate(Math.cos(a) * 17, Math.sin(a) * 17); c.rotate(a); c.fillStyle = '#222'; c.fillRect(0, -0.9, 4, 1.8); c.restore(); }
      c.restore();
      box(c, 20, 18, 7, 7, 2.5, t >= 4 ? GOLD2 : '#c4bca6', '#8f8774', t >= 4 ? '#d9b54a' : '#aaa28d');
      flag(c, 27, 21, col, t >= 2 ? 18 : 16);
      if (t >= 4) flag(c, 17, 22, GOLD, 12);
    }
  };

  CQ.drawSprite = function (type, col, lv) {
    const n = 144, cv = document.createElement('canvas'); cv.width = n; cv.height = n;
    const c = cv.getContext('2d'); c.scale(n / 48, n / 48); c.translate(0, 2);
    DRAW[type](c, col, lv);
    return cv;
  };
})();
