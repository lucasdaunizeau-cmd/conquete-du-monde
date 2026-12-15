/* Multijoueur hors de claude.ai : même interface que la « salle » de Claude,
   mais via le serveur WebSocket du jeu (/ws). */
'use strict';
(function () {
  CQ.wsRoom = function () {
    return new Promise(resolve => {
      let ws;
      try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return resolve(null); }
      const rooms = new Map(); let myPeer = null, done = false;
      const finish = v => { if (!done) { done = true; resolve(v); } };
      const timer = setTimeout(() => finish(null), 8000);
      const send = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
      const mk = p => ({ peer: p.peer, presence: p.presence || {}, isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null, updatedAt: Date.now() });
      class Named {
        constructor(name) { this.name = name; this.others = new Map(); this.pres = {}; this.h = {}; this.ph = []; }
        self() { return { peer: myPeer, presence: Object.assign({}, this.pres), isMe: true, sameTab: true, kind: 'viewer', guest: false, by: null, updatedAt: Date.now() }; }
        peers() { return [this.self(), ...this.others.values()]; }
        fire(ch) { const full = { peers: this.peers(), joined: ch.joined || [], left: ch.left || [], updated: ch.updated || [] }; this.ph.slice().forEach(f => f(full)); }
        handle(m) {
          if (m.t === 'joined') { for (const p of m.peers) this.others.set(p.peer, mk(p)); }
          else if (m.t === 'peer') { const was = this.others.has(m.peer), p = mk(m); this.others.set(m.peer, p); this.fire(was ? { updated: [p] } : { joined: [p] }); }
          else if (m.t === 'left') { const p = this.others.get(m.peer); this.others.delete(m.peer); if (p) this.fire({ left: [p] }); }
          else if (m.t === 'msg') (this.h[m.topic] || []).slice().forEach(f => f({ topic: m.topic, data: m.data, peer: m.peer, isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null }));
        }
        lost() { const gone = [...this.others.values()]; this.others.clear(); if (gone.length) this.fire({ left: gone }); }
        onPeers(f) { this.ph.push(f); setTimeout(() => f({ peers: this.peers(), joined: this.peers(), left: [], updated: [] }), 0); return () => { this.ph = this.ph.filter(x => x !== f); }; }
        on(t, f) { (this.h[t] = this.h[t] || []).push(f); return () => { this.h[t] = (this.h[t] || []).filter(x => x !== f); }; }
        async emit(topic, data) { send({ t: 'emit', room: this.name, topic, data }); }
        async presence(patch) {
          for (const k in patch) { if (patch[k] === null) delete this.pres[k]; else this.pres[k] = patch[k]; }
          send({ t: 'pres', room: this.name, patch }); this.fire({ updated: [this.self()] });
        }
        connected() { return ws.readyState === 1; }
        async leave() { send({ t: 'leave', room: this.name }); rooms.delete(this.name); }
      }
      const api = {
        join(name, opts) {
          return new Promise((res, rej) => {
            if (ws.readyState !== 1) return rej({ code: 'upstream_error' });
            const r = new Named(name); rooms.set(name, r);
            const t = setTimeout(() => { rooms.delete(name); rej({ code: 'upstream_error' }); }, 8000);
            r.onJoined = () => { clearTimeout(t); res(r); };
            r.onFail = code => { clearTimeout(t); rooms.delete(name); rej({ code }); };
            send({ t: 'join', room: name, create: !!(opts && opts.create) });
          });
        }
      };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (er) { return; }
        if (m.t === 'hello') { myPeer = m.peer; clearTimeout(timer); finish(api); return; }
        const r = rooms.get(m.room); if (!r) return;
        if (m.t === 'error') { if (r.onFail) { const f = r.onFail; r.onFail = null; f(String(m.reason || 'upstream_error')); } return; }
        if (m.t === 'closed') { r.lost(); return; }
        r.handle(m);
        if (m.t === 'joined' && r.onJoined) { const f = r.onJoined; r.onJoined = null; r.onFail = null; f(); }
      };
      ws.onclose = () => { clearTimeout(timer); finish(null); for (const r of rooms.values()) r.lost(); };
      ws.onerror = () => {};
    });
  };
})();
