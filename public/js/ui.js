/* =========================================================
   Interface : menu, solo, multijoueur, barre du bas,
   bulle d'amélioration, classement, alerte bords rouges
   ========================================================= */
'use strict';
(function () {
  const G = CQ.G, R = CQ.R, Wd = CQ.W, B = CQ.BUILD, fmt = CQ.fmt, MP = CQ.MP;
  const $ = s => document.querySelector(s);
  const svg = (k, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${CQ.ICONS[k]}"/></svg>`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PKEY = 'cq-profile';
  const prof = (() => { let p = {}; try { p = JSON.parse(localStorage.getItem(PKEY)) || {}; } catch (e) {} return Object.assign({ name: 'Commandant', wins: 0, played: 0, record: 0, diff: 'normal', clouds: true }, p); })();
  const saveProf = () => { try { localStorage.setItem(PKEY, JSON.stringify(prof)); } catch (e) {} };
  const me = () => G.me;
  const isGuest = () => MP.role === 'player';

  const TUTO = [
    ['Choisissez votre ville', 'Lancez une partie et cliquez sur une ville de la carte du monde. Vous démarrez avec un petit territoire autour d\'elle ; les 87 autres villes sont des bots.'],
    ['Étendez-vous', 'Réglez « Envoi » dans la barre du bas, puis cliquez sur la terre libre à côté de vous. Vos soldats avancent case par case ; le nombre sur le front, ce sont les soldats qui restent.'],
    ['Attaquez vos voisins', 'Cliquez sur le territoire d\'un voisin pour lui prendre des cases. Chaque case coûte des soldats, d\'autant plus qu\'il en a beaucoup. Au-delà de la mer, un clic envoie un bateau.'],
    ['Construisez', 'Touches 1 à 6 ou boutons de la barre : usine, banque, base militaire, aéroport, port, fort. Cliquez sur votre territoire pour les poser ; des routes les relient avec voitures et camions.'],
    ['Gardez votre argent', 'Sans banque vous ne gardez que 10K €. L\'argent est réparti dans vos banques : si l\'ennemi en prend une, il vole ce qu\'elle contient. Cliquez sur un bâtiment pour l\'améliorer jusqu\'au niveau 10.'],
    ['Défendez-vous', 'Les bords de l\'écran deviennent rouges quand on vous attaque : contre-attaquez le même voisin pour annuler son attaque, posez des forts et des bases. Contrôlez 80 % des terres pour gagner !']
  ];

  const UI = CQ.UI = {
    screen: 'menu', placing: null, ratio: 0.3, popB: null, pick: -1, diff: prof.diff, paused: false, lastBomb: 0, tuStep: 0, endShown: false,

    init() {
      R.init($('#map'));
      R.paintAll();
      R.mode = 'menu';
      R.clouds = prof.clouds;
      R.onClick = (x, y, e) => this.click(x, y, e);
      R.onRight = () => { this.stopPlace(); this.stopAim(); this.closePop(); };
      R.onHover = (x, y) => this.hover(x, y);
      this.buildBar();
      this.bindKeys();
      this.bindMenu();
      CQ.on('city', d => {
        const c = Wd.cities[d.ci];
        if (d.np === me()) R.addFX({ type: 'text', x: c.x, y: c.y - 2, text: '🏴 ' + c.name, color: '#ffd27a', dur: 2200, size: 14 });
        else if (d.op === me()) R.addFX({ type: 'text', x: c.x, y: c.y - 2, text: c.name + ' perdue', color: '#ff8a80', dur: 2200, size: 14 });
      });
      CQ.on('steal', d => {
        if (d.np === me()) R.addFX({ type: 'text', x: d.b.x, y: d.b.y - 2, text: '+' + fmt(d.amount) + ' € volés', color: '#ffd27a', dur: 2200, size: 14 });
        if (d.op === me()) { R.addFX({ type: 'text', x: d.b.x, y: d.b.y - 2, text: '−' + fmt(d.amount) + ' € (banque prise)', color: '#ff8a80', dur: 2600, size: 14 }); this.lastBomb = performance.now(); }
      });
      CQ.on('delivered', k => { if (k.owner === me() && k.amount && R.cam.z > 2.2) { const t = k.pts[k.pts.length - 1]; R.addFX({ type: 'text', x: t[0], y: t[1] - 1.5, text: '+' + fmt(k.amount) + ' €', color: '#ffd27a', dur: 1300, size: 11 }); } });
      CQ.on('bomb', d => { R.addFX({ type: 'boom', x: d.x, y: d.y, dur: 700 }); if (d.victim === me()) this.lastBomb = performance.now(); });
      CQ.on('built', b => R.addFX({ type: 'spark', x: b.x + 0.5, y: b.y + 0.5, dur: 700 }));
      CQ.on('upgraded', b => R.addFX({ type: 'spark', x: b.x + 0.5, y: b.y + 0.5, dur: 700 }));
      CQ.on('over', r => this.showEnd(r));
      CQ.on('shot', f => R.addFX({ type: 'shot', x: f.x1, y: f.y1, x2: f.x2, y2: f.y2, dur: 350 }));
      CQ.on('sunk', f => { R.addFX({ type: 'boom', x: f.x, y: f.y, dur: 900 }); R.addFX({ type: 'text', x: f.x, y: f.y - 1.5, text: 'Coulé !', color: '#9fdcff', dur: 1600, size: 12 }); });
      CQ.on('intercept', f => { R.addFX({ type: 'beam', x: f.from[0], y: f.from[1], x2: f.x, y2: f.y, dur: 500 }); R.addFX({ type: 'boom', x: f.x, y: f.y, dur: 600 }); });
      CQ.on('impact', f => { R.addFX({ type: 'nuke', x: f.x, y: f.y, dur: 1300 }); if (f.victim === me()) this.lastBomb = performance.now(); });
      CQ.on('mp-peers', () => this.renderLobby());
      CQ.on('mp-start', () => this.enterGame(false));
      CQ.on('mp-error', () => { this.lobbyMsg('Tu ne peux pas héberger : seul le propriétaire du jeu (ou un éditeur) peut créer une partie. Demande à ton ami de créer la partie.', 'bad'); });
      CQ.on('mp-closed', () => { if (this.screen === 'hud' || this.screen === 'lobby') { MP.leave(); this.showMenu(); this.menuNote('L\'hôte a quitté la partie.'); } });
      CQ.on('mp-ready', ok => { if (!ok) $('#mp-msg').textContent = ''; });
      this.showMenu();
    },

    /* ---------- Écrans ---------- */
    show(id) { for (const el of document.querySelectorAll('.screen')) el.classList.toggle('hidden', el.id !== id); this.screen = id; },
    showMenu() {
      if (G.S && !G.S.over && this.screen === 'hud' && !G.S.mp) G.save();
      if (MP.role) MP.leave();
      this.show('menu'); R.mode = 'menu'; G.S = null; G.me = 1; R.paintAll(); R.fit();
      $('#end').classList.add('hidden');
      const has = G.hasSave();
      $('#m-cont').classList.toggle('hidden', !has);
      $('#m-note').textContent = has ? 'Une partie solo est sauvegardée : vous pouvez la reprendre.' : 'Aucune sauvegarde : lancez une nouvelle partie.';
      $('#mc-name').textContent = prof.name; $('#mc-wins').textContent = prof.wins; $('#mc-rec').textContent = prof.record.toFixed(1).replace('.', ',') + ' %';
    },
    menuNote(t) { $('#m-note').textContent = t; },
    showPick() {
      this.show('pick'); R.mode = 'pick'; G.S = null; R.paintAll(); R.fit();
      this.pick = -1; this.updatePick();
    },
    updatePick() {
      R.picked = this.pick;
      const c = Wd.cities[this.pick];
      $('#pk-city').innerHTML = c ? `<b>${esc(c.name)}</b> · ${esc(c.land)}` : 'Cliquez sur une ville de la carte';
      $('#pk-go').disabled = !c;
      for (const b of document.querySelectorAll('[data-diff]')) b.classList.toggle('on', b.dataset.diff === this.diff);
    },
    start(load) {
      if (load) { if (!G.load()) { this.showPick(); return; } }
      else { G.clearSave(); G.newGame({ humans: [{ city: this.pick, name: 'Vous' }], diff: this.diff }); prof.played++; saveProf(); }
      this.enterGame(load);
    },
    enterGame(load) {
      this.show('hud'); R.mode = 'game'; this.paused = false; this.placing = null; this.endShown = false; this.closePop();
      $('#end').classList.add('hidden');
      R.paintAll();
      const h = G.human();
      if (h) { const c = Wd.cities[h.capital >= 0 ? h.capital : h.startCity]; R.focus(c.x, c.y, Math.max(R.fitZ * 2.6, 3.2)); }
      $('#b-pause').classList.toggle('hidden', isGuest());
      $('#b-speed').classList.toggle('hidden', isGuest());
      if (!load) this.msg(MP.role ? `Partie multijoueur · code ${MP.code}. Cliquez sur la terre libre à côté de vous pour vous étendre.` : 'Cliquez sur la terre libre à côté de vous pour vous étendre. Au-delà de la mer, un clic envoie un bateau.', '', 8000);
      this.refresh(true);
    },
    showEnd(r, watching) {
      const S = G.S, h = G.human(); if (!S || this.endShown) return;
      this.endShown = true;
      let win = r === 'win';
      if (r === 'end') win = S.winner === me();
      if (!S.mp) G.clearSave();
      if (h) { prof.record = Math.max(prof.record, h.stats.maxTiles / Wd.landCount * 100); }
      if (win) prof.wins++;
      saveProf();
      $('#end-t').textContent = win ? 'VICTOIRE' : 'DÉFAITE';
      $('#end-t').className = win ? 'win' : 'lose';
      const wp = S.winner ? S.players[S.winner] : null;
      $('#end-w').textContent = r === 'end' && wp && !win ? `${wp.name} a gagné la partie.` : (watching ? 'Votre territoire est tombé. La partie continue sans vous.' : '');
      const m = Math.floor(S.time / 60), s = Math.floor(S.time % 60);
      $('#end-s').innerHTML = `<div><small>Durée</small><b>${m} min ${String(s).padStart(2, '0')}</b></div><div><small>Territoire max</small><b>${h ? (h.stats.maxTiles / Wd.landCount * 100).toFixed(1).replace('.', ',') : 0} %</b></div><div><small>Villes prises</small><b>${h ? h.stats.citiesTaken : 0}</b></div>`;
      $('#end-watch').classList.toggle('hidden', !watching);
      $('#end-again').classList.toggle('hidden', !!S.mp);
      $('#end').classList.remove('hidden');
    },

    /* ---------- Menu, tutoriel, paramètres ---------- */
    bindMenu() {
      $('#m-new').onclick = () => this.showPick();
      $('#m-cont').onclick = () => this.start(true);
      $('#m-set').onclick = () => this.openSettings();
      document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
        const g = b.dataset.go;
        if (g === 'solo') this.showPick();
        else if (g === 'mp') this.showMP();
        else if (g === 'tuto') { this.tuStep = 0; this.renderTuto(); $('#tuto').classList.remove('hidden'); }
        else if (g === 'rules') $('#rules').classList.remove('hidden');
        else if (g === 'set') this.openSettings();
      });
      for (const id of ['#rules', '#tuto', '#settings']) $(id).addEventListener('click', e => { if (e.target.id === id.slice(1) || e.target.closest('[data-close]')) { $(id).classList.add('hidden'); if (id === '#settings') this.saveSettings(); } });
      $('#tu-prev').onclick = () => { if (this.tuStep > 0) { this.tuStep--; this.renderTuto(); } };
      $('#tu-next').onclick = () => { if (this.tuStep < TUTO.length - 1) { this.tuStep++; this.renderTuto(); } else $('#tuto').classList.add('hidden'); };
      document.querySelectorAll('[data-stdiff]').forEach(b => b.onclick = () => { prof.diff = b.dataset.stdiff; this.renderSettings(); });
      // multijoueur
      document.querySelectorAll('[data-mpdiff]').forEach(b => b.onclick = () => { MP.diff = b.dataset.mpdiff; this.renderMP(); });
      $('#mp-back').onclick = () => this.showMenu();
      $('#mp-code').addEventListener('input', e => { e.target.value = MP.clean(e.target.value); });
      $('#mp-create').onclick = () => this.mpCreate();
      $('#mp-join').onclick = () => this.mpJoin();
      $('#lo-quit').onclick = () => { MP.leave(); this.showMP(); };
      $('#lo-copy').onclick = () => { try { navigator.clipboard.writeText(MP.code); this.lobbyMsg('Code copié !', 'good'); } catch (e) {} };
      $('#lo-start').onclick = async () => { if (MP.role !== 'host') return; prof.played++; saveProf(); await MP.start(); this.enterGame(false); };
      $('#lo-city').onchange = e => MP.setMe({ city: +e.target.value });
      $('#lo-city').innerHTML = '<option value="-1">Au hasard</option>' + Wd.cities.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(c => `<option value="${c.idx}">${esc(c.name)} (${esc(c.land)})</option>`).join('');
    },
    renderTuto() {
      const [t, p] = TUTO[this.tuStep];
      $('#tu-step').textContent = this.tuStep + 1; $('#tu-t').textContent = t; $('#tu-p').textContent = p;
      $('#tu-dots').innerHTML = TUTO.map((_, i) => `<i class="${i === this.tuStep ? 'on' : ''}"></i>`).join('');
      $('#tu-prev').disabled = this.tuStep === 0;
      $('#tu-next').textContent = this.tuStep === TUTO.length - 1 ? 'C\'est parti !' : 'Suivant';
    },
    openSettings() { $('#st-name').value = prof.name; $('#st-clouds').checked = prof.clouds; this.renderSettings(); $('#settings').classList.remove('hidden'); },
    renderSettings() { document.querySelectorAll('[data-stdiff]').forEach(b => b.classList.toggle('on', b.dataset.stdiff === prof.diff)); },
    saveSettings() {
      prof.name = CQ.cleanName($('#st-name').value || 'Commandant');
      prof.clouds = $('#st-clouds').checked; R.clouds = prof.clouds; this.diff = prof.diff;
      saveProf(); if (this.screen === 'menu') this.showMenu();
    },
    showMP() {
      this.show('mp'); MP.diff = MP.diff || prof.diff;
      $('#mp-name').value = prof.name;
      this.renderMP();
      $('#mp-msg').className = 'mp-msg'; $('#mp-msg').textContent = MP.ready && !MP.available() ? 'Le multijoueur n\'est pas disponible : le serveur de jeu est injoignable.' : '';
      $('#mp-hint').classList.toggle('hidden', !!MP.online);
    },
    renderMP() { document.querySelectorAll('[data-mpdiff]').forEach(b => b.classList.toggle('on', b.dataset.mpdiff === MP.diff)); },
    takeName() { prof.name = CQ.cleanName($('#mp-name').value || prof.name); saveProf(); MP.name = prof.name; },
    mpErr(t) { $('#mp-msg').className = 'mp-msg bad'; $('#mp-msg').textContent = t; },
    async mpCreate() {
      if (!MP.available()) return this.mpErr(MP.ready ? 'Le multijoueur n\'est pas disponible : le serveur de jeu est injoignable.' : 'Connexion en cours… réessayez dans un instant.');
      this.takeName(); MP.city = -1;
      let ok = false;
      for (let k = 0; k < 4 && !ok; k++) {
        try { await MP.enter(MP.genCode(), 'host'); ok = true; }
        catch (e) { if (!e || e.code !== 'taken') return this.mpErr(e && e.code === 'limit' ? 'Trop de parties ouvertes : réessaie dans un instant.' : 'Impossible de créer la salle pour le moment.'); }
      }
      if (!ok) return this.mpErr('Impossible de créer la salle pour le moment.');
      this.showLobby();
    },
    async mpJoin() {
      const code = MP.clean($('#mp-code').value);
      if (code.length !== 6) return this.mpErr('Le code fait 6 caractères.');
      if (!MP.available()) return this.mpErr(MP.ready ? 'Le multijoueur n\'est pas disponible : le serveur de jeu est injoignable.' : 'Connexion en cours… réessayez dans un instant.');
      this.takeName(); MP.city = -1;
      $('#mp-msg').className = 'mp-msg'; $('#mp-msg').textContent = 'Recherche de la partie…';
      try { await MP.enter(code, 'player'); }
      catch (e) {
        const c = e && e.code;
        return this.mpErr(c === 'notfound' ? 'Aucune partie avec ce code.' : c === 'full' ? 'Cette partie est pleine (16 joueurs).' : c === 'started' ? 'Cette partie a déjà commencé.' : c === 'limit' ? 'Trop d\'essais : attends une minute.' : 'Impossible de rejoindre pour le moment.');
      }
      this.showLobby();
      setTimeout(() => { if (this.screen === 'lobby' && !MP.hostPeer) this.lobbyMsg('Aucun hôte trouvé avec ce code pour l\'instant. Vérifie le code, ou attends que ton ami crée la partie.', 'bad'); }, 5000);
    },
    showLobby() {
      this.show('lobby');
      $('#lo-code').textContent = MP.code; $('#lo-city').value = String(MP.city);
      $('#lo-start').classList.toggle('hidden', MP.role !== 'host');
      this.lobbyMsg(MP.role === 'host' ? 'Donne ce code à tes amis. Lance quand tout le monde est là : les autres villes seront des bots.' : 'En attente que l\'hôte lance la partie…', '');
      this.renderLobby();
    },
    lobbyMsg(t, k) { const el = $('#lo-msg'); el.textContent = t; el.className = 'mp-msg ' + (k || ''); },
    renderLobby() {
      if (this.screen !== 'lobby') return;
      const list = MP.players();
      $('#lo-list').innerHTML = list.map((p, i) => {
        const c = Wd.cities[p.presence.city];
        return `<div class="lo-p"><i style="background:rgb(${[[47, 139, 255], [255, 77, 109], [46, 204, 113], [255, 196, 0], [176, 96, 255], [0, 210, 211], [255, 140, 40], [240, 240, 240]][i % 8].join(',')})"></i><b>${esc(String(p.presence.nm || 'Joueur').slice(0, 18))}</b><em>${c ? esc(c.name) : 'ville au hasard'}</em>${p.presence.role === 'host' ? '<span class="tag">HÔTE</span>' : ''}${p.sameTab ? '<span class="tag me">VOUS</span>' : ''}</div>`;
      }).join('') || '<p>Connexion…</p>';
      if (MP.role === 'player' && MP.hostPeer && $('#lo-msg').classList.contains('bad')) this.lobbyMsg('En attente que l\'hôte lance la partie…', '');
    },

    /* ---------- Barre du bas ---------- */
    buildBar() {
      const SHORT = { usine: 'Usine', banque: 'Banque', base: 'Base militaire', aeroport: 'Aéroport', port: 'Port', fort: 'Fort', missile: 'Lance-missiles', antimissile: 'Antimissile', navire: 'Navire' };
      $('#b-blds').innerHTML = CQ.ORDER.map((t, i) => `<button class="bb" data-b="${t}" title="${esc(B[t].info(1))}${B[t].coastal ? ' · au bord de la mer' : ''} (touche ${i + 1})"><span class="k">${i + 1}</span>${svg(t, 22)}<span class="nm">${SHORT[t]}</span><small data-c="${t}"></small></button>`).join('');
      $('#b-blds').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) this.togglePlace(b.dataset.b); });
      const rr = $('#b-r');
      rr.addEventListener('input', () => { this.ratio = rr.value / 100; this.refresh(true); });
      $('#b-pause').onclick = () => this.togglePause();
      $('#b-speed').onclick = () => { if (G.S && !isGuest()) { G.S.speed = G.S.speed === 1 ? 2 : 1; this.refresh(true); } };
      $('#b-help').onclick = () => $('#rules').classList.remove('hidden');
      $('#b-home').onclick = () => { this.closePop(); this.showMenu(); };
      $('#pop').addEventListener('click', e => {
        if (e.target.closest('[data-up]')) {
          if (isGuest()) { MP.act('u', this.popB.id, 0); this.msg('Amélioration demandée…', '', 1200); }
          else { const err = G.upgrade(me(), this.popB); if (err) this.msg(err, 'bad'); }
          this.renderPop();
        }
        if (e.target.closest('[data-fire]')) { this.startAim(this.popB); return; }
        if (e.target.closest('[data-x]')) this.closePop();
      });
    },
    togglePause() { if (!G.S || isGuest()) return; this.paused = !this.paused; this.refresh(true); },
    refresh(force) {
      if (!G.S || this.screen !== 'hud') return;
      const now = performance.now();
      if (!force && now - (this._r || 0) < 200) return;
      this._r = now;
      const h = G.human(); if (!h) return;
      const cap = G.cap(h), mx = G.maxTroops(h);
      for (const t of CQ.ORDER) {
        const c = G.buildCost(h, t), el = document.querySelector(`[data-c="${t}"]`), btn = el.parentNode;
        el.textContent = fmt(c);
        btn.classList.toggle('poor', h.money < c); btn.classList.toggle('on', this.placing === t);
      }
      $('#b-money').innerHTML = `${svg('banque', 18)}<b>${fmt(h.money)}</b><span>/ ${fmt(cap)}</span><em>+${fmt(h.income * 60)}/min</em>`;
      $('#b-money').title = h.banks.length ? `Argent réparti dans vos ${h.banks.length} banque${h.banks.length > 1 ? 's' : ''} : ${fmt(h.money / h.banks.length)} € chacune` : 'Sans banque, vous ne pouvez garder que 10K €. Construisez une banque pour stocker plus.';
      $('#b-troops').innerHTML = `<i style="width:${Math.min(100, h.troops / mx * 100).toFixed(1)}%"></i><span>⚔ <b>${fmt(h.troops)}</b> / ${fmt(mx)}</span><em>+${fmt(h.rate)}/s</em>`;
      $('#b-rv').textContent = Math.round(this.ratio * 100) + ' %';
      $('#b-rn').textContent = '⚔ ' + fmt(h.troops * this.ratio);
      const paused = isGuest() ? !!G.S.paused : this.paused;
      $('#b-pause').innerHTML = paused ? '▶' : '❚❚';
      $('#b-pause').classList.toggle('on', paused);
      $('#b-speed').textContent = '×' + G.S.speed;
      this.leaderboard();
      if (this.popB) this.renderPop();
    },
    leaderboard() {
      const S = G.S, all = S.players.filter(p => p && p.alive).sort((a, b) => b.tiles - a.tiles);
      const rank = all.findIndex(p => p.id === me());
      const rows = all.slice(0, 5); if (rank >= 5) rows.push(all[rank]);
      const html = `<div class="lb-h">Classement <span>${all.length} en vie${MP.code ? ' · code ' + MP.code : ''}</span></div>` + rows.map(p => `<div class="lb-r ${p.id === me() ? 'me' : ''}"><span>${all.indexOf(p) + 1}</span><i style="background:${p.color}"></i><b>${esc(p.id === me() ? 'Vous' : p.name)}${p.human && p.id !== me() ? ' 👤' : ''}</b><em>${(p.tiles / Wd.landCount * 100).toFixed(1).replace('.', ',')} %</em><em>${fmt(p.troops)}</em></div>`).join('');
      const el = $('#lb'); if (el._h !== html) { el.innerHTML = html; el._h = html; }
    },
    msg(text, kind, dur) {
      const el = $('#msg'); el.textContent = text; el.className = 'show ' + (kind || '');
      clearTimeout(this._mt); this._mt = setTimeout(() => { el.className = ''; }, dur || 2600);
    },

    /* ---------- Placement ---------- */
    togglePlace(t) { this.stopAim(); if (this.placing === t) this.stopPlace(); else { this.placing = t; R.ghost = t; this.closePop(); this.refresh(true); } },
    startAim(b) { this.aiming = b; R.aim = b; this.closePop(); this.stopPlace(); this.msg('Cliquez sur la cible (territoire ennemi à portée). Échap pour annuler.', '', 3000); },
    stopAim() { this.aiming = null; R.aim = null; },
    stopPlace() { this.placing = null; R.ghost = null; this.refresh(true); },

    /* ---------- Clics sur la carte ---------- */
    click(sx, sy, e) {
      if (this.screen === 'pick') { const c = R.pickCity(sx, sy); if (c >= 0) { this.pick = c; this.updatePick(); } return; }
      if (this.screen !== 'hud' || !G.S || G.S.over) return;
      const h = G.human(); if (!h || !h.alive) return;
      const t = R.tileAt(sx, sy);
      if (this.aiming) {
        const b = this.aiming; this.stopAim();
        let err;
        if (isGuest()) { err = G.fireError(me(), b, t); if (!err) { MP.act('m', b.id, t); this.msg('🚀 Salve demandée…', '', 1200); } }
        else { err = G.fire(me(), b, t); if (!err) this.msg(`🚀 ${b.level} missile${b.level > 1 ? 's' : ''} en route !`, '', 1500); }
        if (err) this.msg(err, 'bad');
        return;
      }
      if (this.placing) {
        let err;
        if (isGuest()) { err = G.placeError(me(), this.placing, t); if (!err) MP.act('b', this.placing, t); }
        else err = G.build(me(), this.placing, t);
        if (err) this.msg(err, 'bad');
        else if (!e.shiftKey) this.stopPlace();
        this.refresh(true);
        return;
      }
      const b = R.pickBuilding(sx, sy);
      if (b && b.owner === me()) { this.openPop(b); return; }
      this.closePop();
      if (t < 0 || !Wd.playable(t)) return;
      const o = G.ownerAt(t);
      if (o === me()) return;
      if (isGuest()) { MP.act('a', t, this.ratio); return; }
      let err = G.attack(me(), o, h.troops * this.ratio);
      if (err === 'NOBORDER') { err = G.boat(me(), t, h.troops * this.ratio); if (!err) this.msg('⛵ Bateau de débarquement en route !', '', 1800); }
      if (err) this.msg(err, 'bad');
      this.refresh(true);
    },
    hover(sx, sy) {
      if (this.screen === 'pick') { const c = R.pickCity(sx, sy); R.hoverCity = c; R.cv.style.cursor = c >= 0 ? 'pointer' : ''; return; }
      if (this.screen !== 'hud' || !G.S) return;
      const b = R.pickBuilding(sx, sy);
      R.hoverB = b && b.owner === me() ? b : null;
      const t = R.tileAt(sx, sy), o = t >= 0 && Wd.playable(t) ? G.ownerAt(t) : -1;
      R.cv.style.cursor = this.placing || this.aiming ? 'crosshair' : R.hoverB ? 'pointer' : o >= 0 && o !== me() ? 'crosshair' : '';
    },

    /* ---------- Bulle d'amélioration ---------- */
    openPop(b) { this.popB = b; this.stopPlace(); this.renderPop(); $('#pop').classList.remove('hidden'); },
    closePop() { this.popB = null; $('#pop').classList.add('hidden'); },
    renderPop() {
      const b = this.popB; if (!b) return;
      if (b.owner !== me()) { this.closePop(); return; }
      const h = G.human(), d = B[b.type], c = G.upCost(b), max = b.level >= CQ.MAX_LV;
      const tier = CQ.tierOf(b.level), nextLook = [4, 7, 10].find(l => l > b.level);
      let extra = '';
      if (b.type === 'banque') extra = `<div class="pp-bank">Contient <b>${fmt(h.money / Math.max(1, h.banks.length))} €</b> / ${fmt(CQ.BANK_CAP[b.level])}</div>`;
      else if (b.type === 'navire') extra = `<div class="pp-bank">Coque : <b>${Math.max(0, Math.round(b.hp))}</b> / ${100 * b.level} PV</div>`;
      else if (b.type === 'antimissile') extra = `<div class="pp-bank">Interceptions prêtes : <b>${b.charges}</b> / ${b.level}</div>`;
      else if (b.type === 'missile') extra = b.cd > 0 ? `<div class="pp-bank">Rechargement : <b>${Math.ceil(b.cd)} s</b></div>` : `<button class="btn-up fire" data-fire ${h.money < CQ.MISSILE_COST * b.level ? 'disabled' : ''}>🚀 Tirer ${b.level} missile${b.level > 1 ? 's' : ''} · ${fmt(CQ.MISSILE_COST * b.level)} €</button>`;
      const html = `<button class="pp-x" data-x aria-label="Fermer">✕</button>
        <div class="pp-h"><span class="pp-i" style="background:${h.color}">${svg(b.type, 20)}</span><div><b>${d.name}</b><small>Niveau ${b.level} / ${CQ.MAX_LV}${tier >= 2 ? ' · ' + ['', '', 'amélioré', 'avancé', 'légendaire'][tier] : ''}</small></div></div>
        <div class="pp-lv">${Array.from({ length: CQ.MAX_LV }, (_, i) => `<i class="${i < b.level ? 'on' : ''} ${i === 3 || i === 6 || i === 9 ? 'mk' : ''}"></i>`).join('')}</div>
        <p>${d.info(b.level)}</p>${extra}
        ${max ? '<div class="pp-max">Niveau maximum : bâtiment légendaire</div>' : `<p class="pp-next">Niveau ${b.level + 1} : ${d.info(b.level + 1)}${nextLook ? `<br>Nouveau look au niveau ${nextLook}.` : ''}</p>
        <button class="btn-up" data-up ${h.money < c ? 'disabled' : ''}>Améliorer · ${fmt(c)} €</button>`}`;
      const el = $('#pop'); if (el._h !== html) { el.innerHTML = html; el._h = html; }
    },
    placePop() {
      const b = this.popB; if (!b) return;
      const [x, y] = R.toScreen(b.x + 0.5, b.y + 0.5), el = $('#pop'), w = el.offsetWidth, hh = el.offsetHeight;
      let top = y - hh - R.bSize() * 1.2;
      if (top < 10) top = y + R.bSize();
      el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) + 'px';
      el.style.top = Math.max(8, top) + 'px';
    },

    /* ---------- Chaque image ---------- */
    frame() {
      if (this.screen !== 'hud' || !G.S) { $('#alarm').classList.remove('on'); return; }
      const h = G.human();
      const att = G.attacksOn(me()).length > 0 || performance.now() - this.lastBomb < 1500;
      $('#alarm').classList.toggle('on', att && !G.S.over && !!h && h.alive);
      if (G.S.mp && h && !h.alive && !this.endShown) this.showEnd('lose', true);
      this.placePop();
      this.refresh();
    },
    drawMenuMap(now) {
      if (this.screen !== 'menu' || !CQ.TERRAIN) return;
      const cv = $('#m-mapc'), r = cv.getBoundingClientRect(); if (!r.width) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
      const ctx = cv.getContext('2d'), T = CQ.TERRAIN.canvas, Wt = T.width, Ht = T.height;
      const sc = Math.max(cv.width / Wt, cv.height / Ht) * 1.35;
      const w = Wt * sc, off = (now / 1000 * 18 * d) % w;
      ctx.fillStyle = '#0c2242'; ctx.fillRect(0, 0, cv.width, cv.height);
      const y0 = (cv.height - Ht * sc) / 2 + 20 * d;
      ctx.drawImage(T, -off, y0, w, Ht * sc); ctx.drawImage(T, w - off, y0, w, Ht * sc);
      for (const c of Wd.cities) for (const k of [0, 1]) {
        const x = c.x * CQ.TERRAIN.S * sc - off + k * w, y = y0 + c.y * CQ.TERRAIN.S * sc;
        if (x < -10 || x > cv.width + 10) continue;
        const pu = 0.5 + 0.5 * Math.sin(now / 400 + c.idx);
        ctx.beginPath(); ctx.arc(x, y, (3 + pu * 2.5) * d, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,179,71,${0.25 + 0.25 * pu})`; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 2.4 * d, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      }
      const g = ctx.createLinearGradient(cv.width * 0.7, 0, cv.width, 0); g.addColorStop(0, 'rgba(9,18,34,0)'); g.addColorStop(1, 'rgba(9,18,34,0.85)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
    },

    bindKeys() {
      document.addEventListener('keydown', e => {
        if (e.target.matches('input, textarea, select')) return;
        if (e.key === 'Escape') { for (const id of ['#rules', '#tuto', '#settings']) if (!$(id).classList.contains('hidden')) { $(id).classList.add('hidden'); if (id === '#settings') this.saveSettings(); return; } this.stopPlace(); this.stopAim(); this.closePop(); return; }
        if (this.screen !== 'hud') return;
        if (e.key === ' ') { e.preventDefault(); this.togglePause(); return; }
        const i = +e.key;
        if (i >= 1 && i <= CQ.ORDER.length) { e.preventDefault(); this.togglePlace(CQ.ORDER[i - 1]); }
      });
      $('#pk-back').onclick = () => this.showMenu();
      $('#pk-rand').onclick = () => { this.pick = (Math.random() * Wd.cities.length) | 0; this.updatePick(); };
      $('#pk-go').onclick = () => { if (this.pick >= 0) this.start(false); };
      document.querySelectorAll('[data-diff]').forEach(b => b.onclick = () => { this.diff = b.dataset.diff; this.updatePick(); });
      $('#end-again').onclick = () => { $('#end').classList.add('hidden'); this.showPick(); };
      $('#end-menu').onclick = () => { $('#end').classList.add('hidden'); this.showMenu(); };
      $('#end-watch').onclick = () => $('#end').classList.add('hidden');
    }
  };

  /* ---------- Boucle principale ---------- */
  let last = performance.now(), acc = 0, saveT = 0;
  function loop(now) {
    const real = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
    let dtGame = 0;
    if (UI.screen === 'hud' && G.S) {
      if (isGuest()) {
        if (!G.S.paused && !G.S.over) { dtGame = real * G.S.speed; G.clientTick(dtGame); }
        MP.flush();
      } else if (!G.S.over && !UI.paused) {
        dtGame = real * G.S.speed; acc += dtGame;
        let n = 0;
        while (acc >= 0.1 && n++ < 6) { G.tick(0.1); acc -= 0.1; }
        if (n >= 6) acc = 0;
        saveT += real;
        if (saveT > 20) { saveT = 0; G.save(); }
      }
      MP.hostFrame();
    }
    R.draw(dtGame, now);
    UI.drawMenuMap(now);
    UI.frame();
    requestAnimationFrame(loop);
  }
  window.addEventListener('beforeunload', () => { if (UI.screen === 'hud') G.save(); MP.leave(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && UI.screen === 'hud') G.save(); });
  CQ.boot = () => setTimeout(() => { CQ.buildTerrain(); CQ.CLOUDS = CQ.buildClouds(); UI.init(); document.getElementById('loading').remove(); requestAnimationFrame(loop); }, 30);
  CQ.boot();
})();
