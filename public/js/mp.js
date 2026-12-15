/* =========================================================
   Multijoueur : salle en direct, code de partie.
   L'hôte fait tourner la partie et envoie l'état ; les invités
   envoient leurs actions (via leur « présence ») et affichent.
   ========================================================= */
'use strict';
(function () {
  const G = CQ.G;
  const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  // pseudo sûr : sans caractères de contrôle ni d'inversion de texte, 18 caractères max
  CQ.cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'Joueur';
  const rnd32 = () => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return Math.random(); } };
  const MP = CQ.MP = {
    room: null, ready: false, nroom: null, role: null, code: null, myPeer: null, hostPeer: null,
    name: '', city: -1, diff: 'normal', acts: [], seq: 0, lastSeq: {}, peerPid: {}, snapReq: 0, snapSeen: {},
    inbox: {}, nextQ: 1, waitSince: 0, unsub: [], started: false,

    async init() {
      try {
        if (window.claude && window.claude.use) this.room = await window.claude.use('room');
        else if (CQ.wsRoom && /^https?:$/.test(location.protocol)) { this.online = true; this.room = await CQ.wsRoom(); }
      } catch (e) { this.room = null; }
      this.ready = true;
      CQ.emit('mp-ready', !!this.room);
    },
    available() { return !!this.room; },
    genCode() { let s = ''; for (let i = 0; i < 6; i++) s += ALPH[(rnd32() * ALPH.length) | 0]; return s; },
    clean(code) { return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); },

    async enter(code, role) {
      this.leave();
      this.code = code; this.role = role; this.started = false;
      this.acts = []; this.seq = 0; this.lastSeq = {}; this.peerPid = {}; this.inbox = {}; this.nextQ = 1; this.snapParts = {}; this.rate = {}; this.hostPeer = null;
      this.nroom = await this.room.join('cq-' + code.toLowerCase(), { create: role === 'host' });
      const me = () => this.nroom.peers().find(p => p.sameTab);
      this.unsub.push(this.nroom.onPeers(ch => this.onPeers(ch)));
      this.unsub.push(this.nroom.on('cq.u', m => this.onUpdate(m)));
      this.unsub.push(this.nroom.on('cq.s', m => this.onSnap(m)));
      this.unsub.push(this.nroom.on('cq.x', m => { if (!m.isMe && m.peer === this.hostPeer) CQ.emit('mp-closed', 'host'); }));
      await this.nroom.presence({ role, nm: this.name, city: this.city, phase: 'lobby', diff: this.diff });
      setTimeout(() => { const p = me(); if (p) this.myPeer = p.peer; }, 50);
    },
    leave() {
      for (const u of this.unsub) try { u(); } catch (e) {}
      this.unsub = [];
      if (this.nroom) { if (this.role === 'host' && this.started) this.emit('cq.x', {}); this.nroom.leave().catch(() => {}); }
      this.nroom = null; this.role = null; this.code = null; this.started = false; this.hostPeer = null;
      if (G.S && G.S.mp) G.track = null;
    },
    peers() { return this.nroom ? this.nroom.peers() : []; },
    players() {
      // joueurs de la salle (hôte d'abord)
      return this.peers().filter(p => p.presence && (p.presence.role === 'host' || p.presence.role === 'player'))
        .sort((a, b) => (b.presence.role === 'host') - (a.presence.role === 'host'));
    },
    setMe(patch) { Object.assign(this, patch); if (this.nroom) this.nroom.presence({ nm: this.name, city: this.city }).catch(() => {}); },

    onPeers(ch) {
      const me = ch.peers.find(p => p.sameTab); if (me) this.myPeer = me.peer;
      // l'hôte est fixé une fois pour toutes (personne ne peut le remplacer en cours de route)
      if (!this.hostPeer) { const host = this.role === 'host' ? me : ch.peers.find(p => !p.sameTab && p.presence && p.presence.role === 'host'); if (host) this.hostPeer = host.peer; }
      if (this.role === 'host' && this.started) {
        for (const p of ch.updated.concat(ch.joined)) this.readActs(p);
        for (const p of ch.left) {
          const pid = this.peerPid[p.peer];
          if (pid && G.S) { const pl = G.S.players[pid]; if (pl) { pl.human = false; pl.name += ' (IA)'; } }
        }
      }
      if (this.role === 'player' && this.hostPeer && ch.left.some(p => p.peer === this.hostPeer)) CQ.emit('mp-closed', 'host');
      CQ.emit('mp-peers');
    },

    /* ---------- hôte ---------- */
    async start() {
      const list = this.players(), used = new Set(), humans = [];
      const n = CQ.W.cities.length, pickFree = () => { let c; do c = (Math.random() * n) | 0; while (used.has(c)); return c; };
      for (const p of list) {
        let c = p.presence.city;
        if (!(c >= 0 && c < n) || used.has(c)) c = pickFree();
        used.add(c);
        humans.push({ city: c, name: CQ.cleanName(p.presence.nm), peer: p.peer });
      }
      G.newGame({ humans, diff: this.diff, mp: 'host' });
      G.me = 1;
      G.S.humans.forEach(h => { this.peerPid[h.peer] = h.pid; });
      G.track = [];
      this.started = true;
      await this.nroom.presence({ phase: 'game' });
      this.sendSnap();
    },
    emit(topic, data) {
      if (!this.nroom) return Promise.resolve();
      return this.nroom.emit(topic, data).catch(e => { if (e && e.code === 'not_permitted') CQ.emit('mp-error', 'not_permitted'); });
    },
    sendChunks(topic, obj, extra) {
      const str = JSON.stringify(obj);
      let size = 3000, parts;
      for (;;) {
        parts = []; for (let i = 0; i < str.length; i += size) parts.push(str.slice(i, i + size));
        if (!parts.length) parts.push('');
        const test = JSON.stringify(Object.assign({ i: 0, n: parts.length, s: parts[0] }, extra));
        if (new TextEncoder().encode(test).length < 3900 || size < 500) break;
        size = Math.floor(size * 0.7);
      }
      parts.forEach((s, i) => this.emit(topic, Object.assign({ i, n: parts.length, s }, extra)));
    },
    sendSnap() {
      if (!G.S) return;
      this.snapId = (this.snapId || 0) + 1;
      G.track = [];
      this.sendChunks('cq.s', G.serialize(), { id: this.snapId, q: this.q || 0 });
      this.lastSnap = performance.now();
    },
    hostFrame() {
      if (this.role !== 'host' || !this.started || !G.S) return;
      const now = performance.now();
      if (now - (this.lastU || 0) < 250) return;
      this.lastU = now;
      this.q = (this.q || 0) + 1;
      G.S.paused = CQ.UI.paused;
      this.sendChunks('cq.u', G.makeUpdate(), { q: this.q });
      if (now - (this.lastSnap || 0) > 30000) this.sendSnap();
    },
    readActs(p) {
      const pid = this.peerPid[p.peer]; if (!pid || !p.presence) return;
      const pr = p.presence;
      // limite : 10 actions par seconde et par joueur
      const now = performance.now(), rl = this.rate[p.peer] = this.rate[p.peer] || { t: now, n: 0 };
      if (now - rl.t > 1000) { rl.t = now; rl.n = 0; }
      if (pr.snapReq && pr.snapReq !== this.snapSeen[p.peer]) { this.snapSeen[p.peer] = pr.snapReq; if (performance.now() - (this.lastSnap || 0) > 1500) this.sendSnap(); }
      const acts = Array.isArray(pr.acts) ? pr.acts : [];
      const last = this.lastSeq[p.peer] || 0;
      for (const a of acts) {
        if (!Array.isArray(a) || a.length > 4 || !Number.isInteger(a[0]) || !(a[0] > last)) continue;
        this.lastSeq[p.peer] = a[0];
        if (++rl.n > 10) continue;
        try { this.apply(pid, a); } catch (e) {}
      }
    },
    apply(pid, a) {
      const S = G.S; if (!S || S.over) return;
      const p = S.players[pid]; if (!p || !p.alive) return;
      const [, k, x, y] = a;
      if (k === 'a') { // attaque ou bateau : x = case, y = part envoyée
        if (!Number.isInteger(x) || typeof y !== 'number' || !isFinite(y)) return;
        const t = x, r = Math.max(0.01, Math.min(1, y));
        if (t < 0 || t >= CQ.W.N || !CQ.W.playable(t)) return;
        const o = G.ownerAt(t); if (o === pid) return;
        const err = G.attack(pid, o, p.troops * r);
        if (err === 'NOBORDER') G.boat(pid, t, p.troops * r);
      } else if (k === 'b') { if (typeof x === 'string' && Object.prototype.hasOwnProperty.call(CQ.BUILD, x) && Number.isInteger(y)) G.build(pid, x, y); }
      else if (k === 'u') { const b = S.buildings.find(q => q.id === x); if (b) G.upgrade(pid, b); }
      else if (k === 'm') { const b = S.buildings.find(q => q.id === x); if (b && Number.isInteger(y)) G.fire(pid, b, y); }
    },

    /* ---------- invité ---------- */
    act(k, x, y) {
      this.seq++;
      this.acts.push([this.seq, k, x, y]);
      if (this.acts.length > 12) this.acts.shift();
      if (this.nroom) this.nroom.presence({ acts: this.acts }).catch(() => {});
    },
    requestSnap() { this.snapReq++; if (this.nroom) this.nroom.presence({ snapReq: this.snapReq }).catch(() => {}); },
    onSnap(m) {
      if (this.role !== 'player' || m.isMe || !this.hostPeer || m.peer !== this.hostPeer) return;
      const d = m.data || {};
      if (!Number.isInteger(d.i) || !Number.isInteger(d.n) || d.n < 1 || d.n > 400 || d.i < 0 || d.i >= d.n || typeof d.s !== 'string') return;
      if (Object.keys(this.snapParts).length > 4) this.snapParts = {};
      const box = this.snapParts[d.id] = this.snapParts[d.id] || { n: d.n, parts: [], got: 0 };
      if (box.n !== d.n) return;
      if (box.parts[d.i] == null) { box.parts[d.i] = d.s; box.got++; }
      if (box.got < box.n) return;
      delete this.snapParts[d.id];
      let obj; try { obj = JSON.parse(box.parts.join('')); } catch (e) { return; }
      if (!obj || !Array.isArray(obj.humans)) return;
      const mine = obj.humans.find(h => h && h.peer === this.myPeer);
      if (!G.loadData(obj, 'client')) return;
      G.me = mine ? mine.pid : 0;
      this.nextQ = (d.q || 0) + 1; this.inbox = {};
      if (!this.started) { this.started = true; CQ.emit('mp-start'); } else CQ.emit('mp-resync');
    },
    onUpdate(m) {
      if (this.role !== 'player' || !this.started || m.isMe || m.peer !== this.hostPeer) return;
      const d = m.data || {};
      if (!Number.isInteger(d.q) || !Number.isInteger(d.i) || !Number.isInteger(d.n) || d.n < 1 || d.n > 200 || d.i < 0 || d.i >= d.n || typeof d.s !== 'string') return;
      if (d.q < this.nextQ || d.q > this.nextQ + 200) return;
      const box = this.inbox[d.q] = this.inbox[d.q] || { n: d.n, parts: [], got: 0 };
      if (box.n !== d.n) return;
      if (box.parts[d.i] == null) { box.parts[d.i] = d.s; box.got++; }
      this.flush();
    },
    flush() {
      for (;;) {
        const box = this.inbox[this.nextQ];
        if (!box || box.got < box.n) break;
        delete this.inbox[this.nextQ]; this.nextQ++; this.waitSince = 0;
        try { G.applyUpdate(JSON.parse(box.parts.join(''))); } catch (e) {}
      }
      // un morceau perdu : on redemande l'état complet
      const pending = Object.keys(this.inbox).map(Number);
      if (pending.length) {
        if (!this.waitSince) this.waitSince = performance.now();
        else if (performance.now() - this.waitSince > 1500) { this.waitSince = 0; this.inbox = {}; this.requestSnap(); }
      }
    }
  };
  MP.init();
})();
