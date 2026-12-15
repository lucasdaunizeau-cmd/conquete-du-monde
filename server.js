/* =========================================================
   Conquête du monde — serveur en ligne (sécurisé)
   - sert uniquement les fichiers du dossier public/ (liste blanche d'extensions)
   - en-têtes de sécurité (CSP stricte, anti-iframe, nosniff, HSTS…)
   - relaie les parties multijoueur : une salle par code (WebSocket sur /ws)
   - seul le créateur d'une salle (l'hôte) peut diffuser l'état de la partie
   - limites : taille des messages, débit, connexions par IP, essais de codes
   ========================================================= */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname, 'public');
// Origines autorisées en plus de l'adresse du site lui-même (séparées par des virgules), ex. "https://mon-jeu.fr"
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.json': 'application/json; charset=utf-8'
};

const LIMITS = {
  msgBytes: 16 * 1024,        // taille max d'un message WebSocket
  msgPerSec: 40,              // débit moyen autorisé par connexion
  burst: 80,                  // rafale autorisée
  connPerIp: 8,               // connexions simultanées par adresse IP
  connTotal: 3000,            // connexions simultanées au total
  roomsPerConn: 2,            // salles par connexion
  joinsPerMin: 12,            // essais de code par minute et par connexion (anti force brute)
  playersPerRoom: 16,
  roomsTotal: 2000,
  presenceBytes: 6 * 1024,
  presenceKeys: 16
};
const ROOM_NAME = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const HOST_TOPICS = new Set(['cq.u', 'cq.s', 'cq.x']);  // messages que seul l'hôte peut envoyer
const KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;              // clés de présence autorisées (pas de __proto__)

function log(...a) { console.log(new Date().toISOString(), ...a); }

/* ---------- En-têtes de sécurité ---------- */
function securityHeaders(req) {
  const h = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'" + wsSelf(req),
      "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
    ].join('; ')
  };
  if (isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
}
function isHttps(req) { return (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'; }
function hostOf(req) { const h = String(req.headers.host || ''); return /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(h) ? h.toLowerCase() : ''; }
function wsSelf(req) { const h = hostOf(req); return h ? ` wss://${h}` + (isHttps(req) ? '' : ` ws://${h}`) : ''; }

/* ---------- Fichiers du jeu ---------- */
const server = http.createServer((req, res) => {
  try {
    const head = securityHeaders(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, Object.assign({ Allow: 'GET, HEAD' }, head)); return res.end(); }
    const raw = String(req.url || '/');
    if (raw.length > 512) { res.writeHead(414, head); return res.end(); }
    let url;
    try { url = decodeURIComponent(raw.split('?')[0]); } catch (e) { res.writeHead(400, head); return res.end(); }
    if (url.includes('\0')) { res.writeHead(400, head); return res.end(); }
    if (url === '/' || url === '') url = '/index.html';
    if (url === '/healthz') { res.writeHead(200, Object.assign({ 'Content-Type': 'text/plain' }, head)); return res.end('ok'); }
    const file = path.resolve(ROOT, '.' + path.posix.normalize(url));
    const ext = path.extname(file).toLowerCase();
    // interdit de sortir du dossier public, les fichiers cachés et les extensions inconnues
    if (!file.startsWith(ROOT + path.sep) || file.split(path.sep).some(p => p.startsWith('.')) || !TYPES[ext]) {
      res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, head)); return res.end('Introuvable');
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, head)); return res.end('Introuvable'); }
      res.writeHead(200, Object.assign({ 'Content-Type': TYPES[ext], 'Content-Length': st.size, 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' }, head));
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  } catch (e) { log('erreur http', e.message); try { res.writeHead(500); res.end(); } catch (er) {} }
});
server.headersTimeout = 15000;
server.requestTimeout = 20000;

/* ---------- Multijoueur ---------- */
const rooms = new Map();   // nom -> { host, members: Map(peer -> { ws, presence }) , created }
const perIp = new Map();
const crypto = require('crypto');
const newId = () => crypto.randomBytes(9).toString('base64url');
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const others = (room, peer, o) => { const s = JSON.stringify(o); for (const [p, m] of room.members) if (p !== peer && m.ws.readyState === 1) m.ws.send(s); };

function clientIp(req) {
  // derrière l'hébergeur (Render…), la vraie adresse est la dernière ajoutée par le proxy
  const xf = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return xf.length ? xf[xf.length - 1] : req.socket.remoteAddress || '?';
}
function originAllowed(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return false;
  const host = hostOf(req);
  try { const u = new URL(origin); if (host && u.host.toLowerCase() === host) return true; } catch (e) { return false; }
  return EXTRA_ORIGINS.includes(origin);
}
function leave(name, peer) {
  const room = rooms.get(name); if (!room || !room.members.has(peer)) return;
  room.members.delete(peer);
  if (room.host === peer) {
    // l'hôte part : la partie est terminée pour tout le monde
    others(room, peer, { t: 'closed', room: name });
    rooms.delete(name);
    return;
  }
  others(room, peer, { t: 'left', room: name, peer });
  if (!room.members.size) rooms.delete(name);
}
function cleanPatch(patch, current) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  const next = Object.assign(Object.create(null), current);
  for (const k of Object.keys(patch)) {
    if (!KEY.test(k) || k in Object.prototype) return null;
    if (patch[k] === null) delete next[k]; else next[k] = patch[k];
  }
  if (Object.keys(next).length > LIMITS.presenceKeys) return null;
  if (Buffer.byteLength(JSON.stringify(next)) > LIMITS.presenceBytes) return null;
  return next;
}

const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: LIMITS.msgBytes, perMessageDeflate: false,
  verifyClient: (info, cb) => {
    const req = info.req, ip = clientIp(req);
    if (!originAllowed(req)) return cb(false, 403, 'Origine refusée');
    if (wss.clients.size >= LIMITS.connTotal) return cb(false, 503, 'Serveur plein');
    if ((perIp.get(ip) || 0) >= LIMITS.connPerIp) return cb(false, 429, 'Trop de connexions');
    cb(true);
  }
});

wss.on('connection', (ws, req) => {
  const ip = clientIp(req), peer = newId(), mine = new Set();
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  let tokens = LIMITS.burst, last = Date.now(), joins = [], strikes = 0;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, { t: 'hello', peer });

  ws.on('message', (raw, isBinary) => {
    try {
      if (isBinary) return ws.close(1003, 'Texte uniquement');
      const now = Date.now();
      tokens = Math.min(LIMITS.burst, tokens + (now - last) / 1000 * LIMITS.msgPerSec); last = now;
      if (tokens < 1) { if (++strikes > 200) ws.close(1008, 'Trop de messages'); return; }
      tokens--;
      let m; try { m = JSON.parse(raw); } catch (e) { return; }
      if (!m || typeof m !== 'object' || typeof m.room !== 'string' || !ROOM_NAME.test(m.room)) return;
      const name = m.room, room = rooms.get(name);

      if (m.t === 'join') {
        joins = joins.filter(t => now - t < 60000);
        if (joins.length >= LIMITS.joinsPerMin) return send(ws, { t: 'error', room: name, reason: 'limit' });
        joins.push(now);
        if (mine.has(name)) return;
        if (mine.size >= LIMITS.roomsPerConn) return send(ws, { t: 'error', room: name, reason: 'limit' });
        if (m.create === true) {
          if (room) return send(ws, { t: 'error', room: name, reason: 'taken' });
          if (rooms.size >= LIMITS.roomsTotal) return send(ws, { t: 'error', room: name, reason: 'limit' });
          rooms.set(name, { host: peer, members: new Map([[peer, { ws, presence: Object.create(null) }]]), created: now });
          mine.add(name);
          return send(ws, { t: 'joined', room: name, peers: [] });
        }
        if (!room) return send(ws, { t: 'error', room: name, reason: 'notfound' });
        if (room.started) return send(ws, { t: 'error', room: name, reason: 'started' });
        if (room.members.size >= LIMITS.playersPerRoom) return send(ws, { t: 'error', room: name, reason: 'full' });
        room.members.set(peer, { ws, presence: Object.create(null) });
        mine.add(name);
        send(ws, { t: 'joined', room: name, peers: [...room.members].filter(([p]) => p !== peer).map(([p, v]) => ({ peer: p, presence: v.presence })) });
        return others(room, peer, { t: 'peer', room: name, peer, presence: {} });
      }
      if (!room || !room.members.has(peer)) return;
      if (m.t === 'leave') { mine.delete(name); return leave(name, peer); }
      if (m.t === 'emit') {
        // seul l'hôte peut diffuser l'état de la partie
        if (peer !== room.host || typeof m.topic !== 'string' || !HOST_TOPICS.has(m.topic)) return;
        if (m.topic === 'cq.s') room.started = true;
        return others(room, peer, { t: 'msg', room: name, topic: m.topic, data: m.data, peer });
      }
      if (m.t === 'pres') {
        const me = room.members.get(peer), next = cleanPatch(m.patch, me.presence);
        if (!next) return;
        me.presence = next;
        return others(room, peer, { t: 'peer', room: name, peer, presence: next });
      }
    } catch (e) { log('erreur ws', e.message); }
  });
  ws.on('error', () => {});
  ws.on('close', () => {
    for (const r of mine) leave(r, peer);
    const n = (perIp.get(ip) || 1) - 1; if (n <= 0) perIp.delete(ip); else perIp.set(ip, n);
  });
});

// connexions mortes et vieilles salles vides
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (e) {} }
  const now = Date.now();
  for (const [n, r] of rooms) if (!r.members.size || now - r.created > 12 * 3600 * 1000) rooms.delete(n);
}, 30000).unref();

process.on('uncaughtException', e => log('exception', e && e.message));
process.on('unhandledRejection', e => log('rejet', e && e.message));
process.on('SIGTERM', () => { server.close(); process.exit(0); });

server.listen(PORT, () => log(`Conquête du monde en ligne sur le port ${PORT}`));
