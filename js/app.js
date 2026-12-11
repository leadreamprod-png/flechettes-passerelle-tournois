/* OCHE — application iPhone (contrôleur). */
(function () {
  'use strict';
  const E = window.OcheEngine, Sync = window.OcheSync, CFG = window.OCHE_CONFIG || {};
  const KEY = 'oche-v2';
  const LEGACY_KEY = 'darts-fidelity-prototype-v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- état ---------------- */
  function defaults() {
    return {
      v: 2, view: 'home',
      setup: { mode: 'x01', base: 501, doubleOut: true, doubleIn: false, rounds: 7, lives: 3, legs: 1, sets: 1, players: ['Joueur 1', 'Joueur 2'] },
      game: null, undo: [], results: [], profiles: [], tournament: null,
      prefs: { voice: false, vibrate: true, autoNext: false, input: 'board', dbUrl: '', camCal: null, camAutoNext: true },
      tv: { code: '', key: '' }, mult: 1
    };
  }
  let state = defaults();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.v === 2) state = Object.assign(defaults(), s, { prefs: Object.assign(defaults().prefs, s.prefs || {}), setup: Object.assign(defaults().setup, s.setup || {}) });
      } else {
        // reprise de l'historique du prototype s'il existe sur ce même site
        const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
        if (old && Array.isArray(old.results)) state.results = old.results.map(r => ({ id: r.id, mode: r.mode, date: r.date, winners: r.winners || [], players: (r.names || []).map((n, i) => ({ name: n, won: (r.winners || []).includes(n), score: String((r.score || [])[i] ?? '') })), legacy: true }));
      }
    } catch (e) { console.warn('lecture impossible', e); }
    if (!['home', 'setup', 'game', 'profiles', 'history', 'tournament', 'settings'].includes(state.view)) state.view = 'home';
    if (state.view === 'game' && !state.game) state.view = 'home';
  }
  let saveTimer = null;
  function save(now) {
    clearTimeout(saveTimer);
    const run = () => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) { state.undo = state.undo.slice(-20); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) { toast('Stockage plein : historique réduit'); } }
    };
    if (now) run(); else saveTimer = setTimeout(run, 60);
  }
  window.addEventListener('pagehide', () => save(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  /* ---------------- profils ---------------- */
  function profileFor(name) {
    const n = String(name).trim(); if (!n) return null;
    let p = state.profiles.find(x => x.name.toLowerCase() === n.toLowerCase());
    if (!p) { p = { id: E.randomId('profil'), name: n, created: new Date().toISOString() }; state.profiles.push(p); }
    return p;
  }
  function profileStats(p) {
    const st = { games: 0, wins: 0, darts: 0, points: 0, t180: 0, t140: 0, t100: 0, best: 0, bestVisit: 0, legs: 0, byMode: {} };
    state.results.forEach(r => (r.players || []).forEach(pl => {
      const match = pl.profileId ? pl.profileId === p.id : pl.name && pl.name.toLowerCase() === p.name.toLowerCase();
      if (!match) return;
      st.games++; if (pl.won) st.wins++;
      st.byMode[r.mode] = (st.byMode[r.mode] || 0) + 1;
      if (r.mode === 'x01') { st.darts += pl.darts || 0; st.points += pl.points || 0; }
      st.t180 += pl.t180 || 0; st.t140 += pl.t140 || 0; st.t100 += pl.t100 || 0; st.legs += pl.legs || 0;
      st.best = Math.max(st.best, pl.bestCheckout || 0);
      if (r.mode === 'x01') st.bestVisit = Math.max(st.bestVisit, pl.bestVisit || 0);
    }));
    st.avg = st.darts ? (st.points / st.darts * 3).toFixed(1) : '—';
    st.rate = st.games ? Math.round(st.wins / st.games * 100) + ' %' : '—';
    return st;
  }

  /* ---------------- TV ---------------- */
  let pub = null, tvStatus = 'off';
  function dbUrl() { return Sync.cleanDb(state.prefs.dbUrl || CFG.dbUrl || ''); }
  function tvConnect(code) {
    if (pub) pub.close();
    if (!state.tv.key || state.tv.code !== code) state.tv.key = Sync.randomKey();
    state.tv.code = code;
    pub = new Sync.Publisher({ dbUrl: dbUrl(), code, key: state.tv.key, onStatus: s => { tvStatus = s; updateTvPill(); if (s === 'denied') toast('Code TV déjà utilisé par un autre téléphone. Rechargez la page TV pour un nouveau code.'); } });
    tvStatus = dbUrl() ? 'sending' : 'local';
    publish();
    save();
  }
  function tvDisconnect() { if (pub) pub.close(); pub = null; state.tv = { code: '', key: '' }; tvStatus = 'off'; save(); }
  function publish() {
    if (!pub) return;
    const g = state.game;
    const view = g ? E.tvView(g) : null;
    pub.publish(view ? Object.assign(view, { app: 'OCHE', tournament: g && g.tour ? state.tournament && state.tournament.name : null }) : { idle: true });
  }
  function tvDotClass() { return { ok: 'ok', local: 'ok', sending: 'warn', retry: 'warn', offline: 'bad', denied: 'bad', invalid: 'bad' }[tvStatus] || ''; }
  function tvLabel() { return { ok: 'TV', local: 'TV local', sending: 'TV…', retry: 'TV ↻', offline: 'Hors ligne', denied: 'Refusé', invalid: 'Code ?', off: 'TV' }[tvStatus] || 'TV'; }
  function updateTvPill() { document.querySelectorAll('[data-tvpill]').forEach(el => { el.innerHTML = `<span class="dot ${tvDotClass()}"></span>${esc(tvLabel())}`; }); }
  function tvPageUrl() { return new URL('tv.html', location.href).href.replace(/[?#].*$/, ''); }

  /* ---------------- voix / retours ---------------- */
  function vibrate(ms) { if (state.prefs.vibrate && navigator.vibrate) try { navigator.vibrate(ms); } catch (_) {} }
  function say(text) {
    if (!state.prefs.voice || !('speechSynthesis' in window)) return;
    try { const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (_) {}
  }
  let lastSeq = 0;
  function handleEvents(g) {
    if (!g) return;
    const fresh = g.events.filter(e => e.seq > lastSeq);
    lastSeq = g.seq;
    fresh.forEach(e => {
      const name = e.player !== undefined && g.players[e.player] ? g.players[e.player].name : e.name;
      switch (e.type) {
        case 'bust': say('Bust'); vibrate([30, 40, 30]); break;
        case '180': say('Cent quatre-vingts !'); vibrate([20, 30, 20, 30, 60]); break;
        case 'visit': if (g.mode === 'x01' && !e.bust && e.value < 180) say(String(e.value)); break;
        case 'checkout': say('Game shot ! ' + e.value); break;
        case 'leg': say('Leg pour ' + name); break;
        case 'set': say('Set pour ' + name); break;
        case 'match': say(g.winners.length ? 'Victoire de ' + g.winners.map(i => g.players[i].name).join(' et ') : 'Partie terminée'); vibrate([40, 40, 120]); break;
        case 'shanghai': say('Shanghai !'); break;
        case 'eliminated': say(name + ' éliminé'); break;
      }
    });
  }

  /* ---------------- actions de jeu ---------------- */
  function snapshot() { state.undo.push(JSON.stringify(state.game)); if (state.undo.length > 150) state.undo.shift(); }
  function afterAction() {
    const g = state.game;
    handleEvents(g);
    if (g && g.finished && !g.recorded) recordResult(g);
    save(); publish(); render();
  }
  function throwDart(s, m) {
    const g = state.game; if (!E.canThrow(g)) { vibrate(60); return; }
    snapshot();
    const r = E.throwDart(g, { s, m });
    if (!r.ok) { state.undo.pop(); return; }
    vibrate(12);
    state.mult = 1;
    afterAction();
    if (state.prefs.autoNext && g.turn && g.turn.shots.length === 3 && !g.finished && !g.legOver) {
      const seq = g.seq, shots = g.turn.shots.length;
      setTimeout(() => { if (state.game === g && g.turn.shots.length === shots && g.seq === seq && !g.turn.recorded) nextTurn(); }, 1300);
    }
  }
  function nextTurn() {
    const g = state.game; if (!g || g.finished) return;
    snapshot(); E.nextTurn(g); afterAction();
  }
  function undo() {
    if (!state.undo.length) return;
    const before = state.game;
    state.game = JSON.parse(state.undo.pop());
    if (before && before.recorded && !state.game.recorded) unrecord(before);
    lastSeq = state.game.seq;
    state.view = 'game';
    vibrate(8);
    save(); publish(); render();
  }
  function recordResult(g) {
    g.recorded = true;
    const sum = E.summary(g);
    if (g.tour) sum.tournament = g.tour;
    state.results.unshift(sum);
    state.results = state.results.slice(0, 400);
    if (g.tour && state.tournament && state.tournament.id === g.tour.id) {
      const m = findMatch(g.tour.match);
      if (m && g.winners.length === 1) { m.winner = g.players[g.winners[0]].name; m.gameId = g.id; propagate(state.tournament); }
    }
  }
  function unrecord(g) {
    state.results = state.results.filter(r => r.id !== g.id);
    if (g.tour && state.tournament && state.tournament.id === g.tour.id) {
      const m = findMatch(g.tour.match);
      if (m && m.gameId === g.id) { m.winner = null; m.gameId = null; propagate(state.tournament); }
    }
  }
  function startGame(players, tour) {
    const st = Object.assign({}, state.setup);
    const names = (players || st.players).map((n, i) => String(n).trim() || 'Joueur ' + (i + 1));
    let g;
    try { g = E.create(st, names.map(n => { const p = profileFor(n); return { name: n, profileId: p && p.id }; })); }
    catch (e) { toast(e.message); return; }
    if (tour) g.tour = tour;
    state.game = g; state.undo = []; state.view = 'game'; state.mult = 1; lastSeq = g.seq;
    save(); publish(); render();
  }
  function replay() {
    const g = state.game; if (!g) return;
    if (g.tour) { state.view = 'tournament'; render(); return; }
    Object.assign(state.setup, g.settings);
    startGame(g.players.map(p => p.name));
  }

  /* ---------------- tournoi (élimination directe) ---------------- */
  function makeTournament(names, name) {
    const list = names.map(n => n.trim()).filter(Boolean);
    const players = list.slice().sort(() => Math.random() - .5);
    let size = 2; while (size < players.length) size *= 2;
    const byes = size - players.length;
    const r1 = [];
    let k = 0;
    for (let i = 0; i < size / 2; i++) {
      if (i < byes) { r1.push({ id: 'r0m' + i, a: players[k++], b: null, bye: true, winner: null }); }
      else { r1.push({ id: 'r0m' + i, a: players[k++], b: players[k++], winner: null }); }
    }
    const rounds = [r1];
    for (let r = 1, n = size / 4; n >= 1; r++, n /= 2) rounds.push(Array.from({ length: n }, (_, i) => ({ id: 'r' + r + 'm' + i, a: null, b: null, winner: null })));
    const t = { id: E.randomId('tournoi'), name: name || 'Tournoi', created: new Date().toISOString(), settings: Object.assign({}, state.setup), rounds, champion: null };
    propagate(t);
    return t;
  }
  function findMatch(id) { const t = state.tournament; if (!t) return null; for (const r of t.rounds) for (const m of r) if (m.id === id) return m; return null; }
  function propagate(t) {
    t.rounds[0].forEach(m => { if (m.bye) m.winner = m.a; });
    for (let r = 1; r < t.rounds.length; r++) {
      t.rounds[r].forEach((m, i) => {
        const a = t.rounds[r - 1][2 * i].winner || null, b = t.rounds[r - 1][2 * i + 1].winner || null;
        if (m.a !== a || m.b !== b) { m.a = a; m.b = b; if (m.winner && m.winner !== a && m.winner !== b) { m.winner = null; m.gameId = null; } }
      });
    }
    const final = t.rounds[t.rounds.length - 1][0];
    t.champion = final.winner || null;
  }
  function roundName(t, r) {
    const left = t.rounds.length - r;
    return left === 1 ? 'Finale' : left === 2 ? 'Demi-finales' : left === 3 ? 'Quarts' : 'Tour ' + (r + 1);
  }

  /* ---------------- UI utilitaires ---------------- */
  let toastTimer;
  function toast(msg) {
    let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }
  let modal = null; // {type}
  // Navigation : chaque écran et chaque fenêtre ajoute une entrée d'historique,
  // pour que le bouton retour de Safari / Android et le geste retour restent dans l'app.
  function go(view, fromPop) {
    if (!fromPop && view !== state.view) { try { history.pushState({ oche: 1, view }, ''); } catch (_) {} }
    state.view = view; modal = null; save(); render(); window.scrollTo(0, 0);
  }
  function openModal(m) { modal = m; try { history.pushState({ oche: 1, view: state.view, modal: m.type }, ''); } catch (_) {} render(); }
  function closeModal() { if (!modal) return; if (history.state && history.state.modal) history.back(); else { modal = null; render(); } }
  function back() {
    if (modal) { closeModal(); return; }
    if (history.state && history.state.oche && history.length > 1 && state.view !== 'home') { history.back(); return; }
    go('home');
  }
  window.addEventListener('popstate', e => {
    const st = e.state || {};
    if (modal && !st.modal) { modal = null; render(); return; }
    go(st.view || 'home', true);
  });
  function mhead(title) { return `<div class="mhead"><button class="ibtn" data-a="close" aria-label="Retour">‹ Retour</button><span class="eyebrow">${esc(title)}</span><button class="ibtn" data-a="close" aria-label="Fermer">✕</button></div>`; }

  function board() {
    const C = 160;
    const rings = [{ a: 20, b: 78, m: 1 }, { a: 78, b: 96, m: 3 }, { a: 96, b: 122, m: 1 }, { a: 122, b: 140, m: 2 }];
    const P = (r, deg) => { const a = deg * Math.PI / 180; return (C + r * Math.cos(a)).toFixed(2) + ',' + (C + r * Math.sin(a)).toFixed(2); };
    const sector = (r1, r2, a, b) => `M${P(r1, a)}L${P(r2, a)}A${r2},${r2} 0 0 1 ${P(r2, b)}L${P(r1, b)}A${r1},${r1} 0 0 0 ${P(r1, a)}Z`;
    let s = `<circle class="z" data-d="0,1" cx="${C}" cy="${C}" r="159" fill="#0a0b0d" stroke="#2c333d" stroke-width="2"/>`;
    E.ORDER.forEach((n, i) => {
      const a = -99 + i * 18, b = a + 18, even = i % 2 === 0;
      rings.forEach(r => {
        const fill = r.m === 1 ? (even ? '#1b1d20' : '#efe6d2') : (even ? '#d6343a' : '#14a06a');
        s += `<path class="z" data-d="${n},${r.m}" d="${sector(r.a, r.b, a, b)}" fill="${fill}" stroke="#8b8f96" stroke-width=".6"/>`;
      });
      const [x, y] = P(150, a + 9).split(',');
      s += `<text x="${x}" y="${y}">${n}</text>`;
    });
    s += `<circle class="z" data-d="25,1" cx="${C}" cy="${C}" r="20" fill="#14a06a" stroke="#8b8f96" stroke-width=".6"/>`;
    s += `<circle class="z" data-d="25,2" cx="${C}" cy="${C}" r="9" fill="#d6343a" stroke="#8b8f96" stroke-width=".6"/>`;
    return `<svg class="board" viewBox="0 0 320 320" role="group" aria-label="Cible tactile : touchez la zone atteinte, l’anneau noir extérieur compte un raté">${s}</svg>`;
  }
  function keypad(g) {
    const t = E.target(g);
    let k = '';
    for (let n = 1; n <= 20; n++) k += `<button class="key ${t === n || t === 'D' + n ? 't' : ''}" data-d="${n},${state.mult}">${n}</button>`;
    k += `<button class="key sp" data-d="25,1">25</button><button class="key sp" data-d="25,2">BULL</button><button class="key miss" data-d="0,1">RATÉ</button>`;
    return `<div class="mults">${[1, 2, 3].map(m => `<button data-a="mult" data-v="${m}" class="${state.mult === m ? 'on' : ''}">${['Simple', 'Double', 'Triple'][m - 1]}</button>`).join('')}</div><div class="keys">${k}</div>`;
  }
  function header(back) {
    return `<header class="bar">${back ? `<button class="ibtn" data-a="back" aria-label="Retour">‹ Retour</button>` : `<div class="logo"><i></i>OCHE<b>.</b></div>`}
      <div style="display:flex;gap:6px"><button class="tvpill" data-a="tv" data-tvpill aria-label="Écran TV"></button><button class="ibtn" data-a="go" data-v="settings" aria-label="Réglages">⚙</button></div></header>`;
  }

  /* ---------------- vues ---------------- */
  function vHome() {
    const g = state.game;
    return `<main class="wrap">${header()}
      <section class="hero"><div class="eyebrow">Fléchettes · bar · compétition</div><h1>Lance.<br><em>Le score suit.</em></h1><p>9 jeux, legs et sets, tournois, statistiques. Les scores s’affichent en grand sur la TV du bar.</p></section>
      ${g && !g.finished ? `<button class="resume" data-a="go" data-v="game"><span>↪ Reprendre · ${esc(E.modeInfo(g.mode).label)}<br><small class="muted">${esc(g.players.map(p => p.name).join(', '))}</small></span><span>›</span></button>` : ''}
      <div class="quick"><button class="tile" data-a="mode" data-v="x01"><span>🎯</span>501 rapide</button><button class="tile" data-a="go" data-v="tournament"><span>🏆</span>Tournoi</button><button class="tile" data-a="tv"><span>📺</span>Écran TV</button></div>
      <div class="sec"><h2>Les jeux</h2><span class="small muted">9 modes</span></div>
      <div class="modes">${E.MODES.map(m => `<button class="mode" data-a="mode" data-v="${m.id}"><span class="ic">${esc(m.icon)}</span><div><strong>${esc(m.label)}</strong><small>${esc(m.subtitle)}</small></div></button>`).join('')}</div>
      <div class="quick"><button class="tile" data-a="go" data-v="profiles"><span>👤</span>Joueurs</button><button class="tile" data-a="go" data-v="history"><span>🕘</span>Historique</button><button class="tile" data-a="go" data-v="settings"><span>⚙</span>Réglages</button></div>
      <div class="foot">OCHE · données enregistrées sur cet iPhone · fonctionne hors connexion</div></main>`;
  }
  function vSetup() {
    const s = state.setup, m = E.modeInfo(s.mode);
    const inList = s.players.map(n => n.toLowerCase());
    const chips = state.profiles.filter(p => !inList.includes(p.name.toLowerCase())).slice(0, 20);
    return `<main class="wrap narrow">${header('home')}
      <div style="margin:14px 0 4px"><div class="eyebrow">${esc(m.subtitle)}</div><h1 style="font-family:var(--cond);font-size:40px;font-weight:900;text-transform:uppercase">${esc(m.label)}</h1><p class="small muted" style="margin-top:6px">${esc(m.desc)}</p></div>
      <section class="panel"><h3>Joueurs (${s.players.length}/10)</h3>
        ${s.players.map((n, i) => `<div class="prow"><span class="n">${i + 1}</span><input class="field" data-f="player" data-i="${i}" maxlength="24" value="${esc(n)}" aria-label="Nom du joueur ${i + 1}" autocomplete="off"><button class="x" data-a="rmp" data-i="${i}" ${s.players.length <= 1 ? 'disabled' : ''} aria-label="Retirer">×</button></div>`).join('')}
        <button class="btn full" data-a="addp" ${s.players.length >= 10 ? 'disabled' : ''}>＋ Ajouter un joueur</button>
        ${chips.length ? `<div class="chips">${chips.map(p => `<button class="chip" data-a="addprof" data-v="${esc(p.name)}">＋ ${esc(p.name)}</button>`).join('')}</div>` : ''}
        ${s.players.length > 1 ? `<button class="btn ghost full" data-a="shuffle">⇄ Ordre aléatoire</button>` : ''}
      </section>
      ${s.mode === 'x01' ? `<section class="panel"><h3>Score de départ</h3><div class="seg">${[301, 501, 701].map(n => `<button data-a="set" data-k="base" data-v="${n}" class="${s.base === n ? 'on' : ''}">${n}</button>`).join('')}</div>
        <label class="label">Autre valeur</label><input class="field" data-f="base" type="number" inputmode="numeric" min="2" max="1501" value="${s.base}">
        <label class="label">Sortie</label><div class="seg"><button data-a="set" data-k="doubleOut" data-v="0" class="${!s.doubleOut ? 'on' : ''}">Simple</button><button data-a="set" data-k="doubleOut" data-v="1" class="${s.doubleOut ? 'on' : ''}">Double-out</button></div>
        <label class="label">Entrée</label><div class="seg"><button data-a="set" data-k="doubleIn" data-v="0" class="${!s.doubleIn ? 'on' : ''}">Libre</button><button data-a="set" data-k="doubleIn" data-v="1" class="${s.doubleIn ? 'on' : ''}">Double-in</button></div></section>` : ''}
      ${['x01', 'cricket'].includes(s.mode) ? `<section class="panel"><h3>Format du match</h3><label class="label" style="margin-top:0">Legs pour gagner un set</label><div class="seg">${[1, 2, 3, 4, 5].map(n => `<button data-a="set" data-k="legs" data-v="${n}" class="${s.legs === n ? 'on' : ''}">${n}</button>`).join('')}</div>
        <label class="label">Sets pour gagner le match</label><div class="seg">${[1, 2, 3, 4].map(n => `<button data-a="set" data-k="sets" data-v="${n}" class="${s.sets === n ? 'on' : ''}">${n}</button>`).join('')}</div><p class="small muted" style="margin-top:10px">${s.sets > 1 ? `Premier à ${s.sets} sets de ${s.legs} leg${s.legs > 1 ? 's' : ''}.` : s.legs > 1 ? `Premier à ${s.legs} legs.` : 'Un seul leg.'}</p></section>` : ''}
      ${s.mode === 'shanghai' ? `<section class="panel"><h3>Manches</h3><div class="seg">${[7, 9, 20].map(n => `<button data-a="set" data-k="rounds" data-v="${n}" class="${s.rounds === n ? 'on' : ''}">${n}</button>`).join('')}</div></section>` : ''}
      ${s.mode === 'killer' ? `<section class="panel"><h3>Vies</h3><div class="seg">${[3, 5, 7].map(n => `<button data-a="set" data-k="lives" data-v="${n}" class="${s.lives === n ? 'on' : ''}">${n}</button>`).join('')}</div><p class="small muted" style="margin-top:10px">2 joueurs minimum. Chaque joueur reçoit un numéro au hasard.</p></section>` : ''}
      <div class="sticky"><button class="btn primary big full" data-a="start">LANCER LA PARTIE →</button></div></main>`;
  }
  function vGame() {
    const g = state.game; if (!g) return vHome();
    const cur = g.players[g.current], m = E.modeInfo(g.mode), t = E.target(g);
    const left = g.turn ? 3 - g.turn.shots.length : 3;
    const co = g.mode === 'x01' && cur.opened ? E.checkout(cur.score, left, g.settings.doubleOut) : null;
    const meta = (['x01', 'cricket'].includes(g.mode) && (g.settings.legs > 1 || g.settings.sets > 1) ? (g.settings.sets > 1 ? 'Set ' + g.setNo + ' · ' : '') + 'Leg ' + g.legNo + ' · ' : '') +
      (isFinite(E.maxRounds(g)) ? 'Manche ' + g.round + '/' + E.maxRounds(g) : 'Volée ' + (cur.visitsLeg + 1)) + (g.tour ? ' · ' + esc(state.tournament ? state.tournament.name : 'Tournoi') : '');
    const tot = g.turn ? g.turn.shots.reduce((a, d) => a + E.dartValue(d), 0) : 0;
    const cricket = g.mode === 'cricket' ? `<div class="panel" style="padding:10px 12px;margin:10px 0 0"><div class="cmarks"><span></span>${E.CRICKET.map(n => `<span class="h">${n === 25 ? 'B' : n}</span>`).join('')}
      ${g.players.map((p, i) => `<span class="nmc" style="color:${i === g.current ? 'var(--lime)' : 'inherit'}">${esc(p.name)}</span>${E.CRICKET.map(n => `<span class="${p.marks[n] >= 3 ? 'on' : ''}">${['·', '/', '✕', 'Ⓧ'][p.marks[n]]}</span>`).join('')}`).join('')}</div></div>` : '';
    return `<main class="wrap">
      <header class="gtop"><div style="display:flex;align-items:center;gap:8px"><button class="ibtn" data-a="go" data-v="home" aria-label="Accueil">‹</button><div><h1>${esc(m.label)}${g.mode === 'x01' ? ' ' + g.settings.base : ''}</h1><div class="meta">${meta}</div></div></div>
        <div style="display:flex;gap:6px"><button class="tvpill" data-a="tv" data-tvpill></button><button class="ibtn" data-a="stats" aria-label="Statistiques">≡</button></div></header>
      <div class="scores">${g.players.map((p, i) => `<div class="sc ${i === g.current ? 'on' : ''} ${p.alive ? '' : 'dead'}">${(g.settings.legs > 1 || g.settings.sets > 1) ? `<span class="lg">${g.settings.sets > 1 ? p.sets + 'S ' : ''}${p.legs}L</span>` : ''}<div class="nm">${esc(p.name)}</div><div class="pts num">${esc(E.scoreLine(g, p))}</div><div class="dt">${esc(E.detailLine(g, p))}</div></div>`).join('')}</div>
      <div class="glayout"><div class="left">
        <div class="cur"><div><div class="who">${esc(cur.name)}</div><div class="sub">${g.turn ? g.turn.shots.length : 0}/3 fléchettes${g.mode === 'killer' ? ' · votre n° ' + cur.killerNumber : ''}</div></div>
          ${t !== null ? `<span class="tag">🎯 ${esc(E.fmtTarget(t))}</span>` : co ? `<span class="tag co">${esc(co.join(' · '))}</span>` : ''}</div>
        ${cricket}
        <div class="boardbox" style="margin-top:10px"><div class="tabs"><button data-a="input" data-v="board" class="${state.prefs.input === 'board' ? 'on' : ''}">◎ Cible</button><button data-a="input" data-v="keys" class="${state.prefs.input === 'keys' ? 'on' : ''}">▦ Clavier</button><button data-a="input" data-v="cam" class="${state.prefs.input === 'cam' ? 'on' : ''}">📷 Caméra</button></div>
          ${state.prefs.input === 'keys' ? keypad(g) : state.prefs.input === 'cam' ? camPanel() : board() + `<div style="display:flex;gap:6px;justify-content:center;margin-top:6px"><button class="btn" style="min-height:42px" data-d="0,1">Raté</button></div>`}</div>
      </div><div class="right">
        <div class="shots">${[0, 1, 2].map(i => `<div class="shot ${g.turn && g.turn.shots[i] ? 'f' : ''}">${g.turn && g.turn.shots[i] ? E.dartLabel(g.turn.shots[i]) : '—'}</div>`).join('')}<div class="vtot num">${g.turn && g.turn.bust ? '✕' : tot}</div></div>
        <div class="acts"><button class="btn" data-a="undo" ${state.undo.length ? '' : 'disabled'}>↶ Annuler</button><button class="btn" data-a="fill">Ratés</button><button class="btn primary" data-a="next" ${g.finished ? 'disabled' : ''}>${g.turn && g.turn.bust ? 'BUST · suivant' : 'Suivant →'}</button></div>
        ${g.turn && g.turn.bust ? `<div class="alert">BUST — la volée ne compte pas</div>` : ''}
        ${g.lastVisit ? `<p class="lastv">Dernière volée : <b>${esc(g.lastVisit.name)}</b> · ${g.lastVisit.darts.map(E.dartLabel).join(' ') || '—'} · <b>${g.lastVisit.bust ? 'BUST' : g.lastVisit.score}</b></p>` : ''}
        <p class="small dim" style="margin-top:14px">Saisie : touchez la zone atteinte. L’anneau noir = raté. « Annuler » revient sur chaque action, y compris un bust ou une victoire.</p>
      </div></div>
      ${g.legOver && !g.finished ? `<div class="shade"><div class="modal"><div class="eyebrow">${g.legOver.setWon ? 'Set gagné' : 'Leg gagné'}</div><h2>${esc(g.players[g.legOver.winner].name)}</h2><p>${esc(g.legOver.message)}<br>${g.players.map(p => esc(p.name) + ' ' + (g.settings.sets > 1 ? p.sets + ' set(s) · ' : '') + p.legs + ' leg(s)').join('<br>')}</p><button class="btn primary big" data-a="next">Leg suivant →</button><button class="btn" data-a="undo">↶ Annuler le dernier tir</button></div></div>` : ''}
      ${g.finished ? `<div class="shade"><div class="modal"><div style="font-size:40px">🏆</div><div class="eyebrow">${/SHANGHAI/.test(g.message) ? 'Shanghai !' : 'Partie terminée'}</div><h2>${g.winners.length ? g.winners.map(i => esc(g.players[i].name)).join(' & ') : 'Fin'}</h2><p>${esc(g.message)}</p>
        <button class="btn primary big" data-a="replay">${g.tour ? 'Retour au tournoi' : 'Rejouer'}</button><button class="btn" data-a="stats">Statistiques</button><button class="btn" data-a="undo">↶ Annuler le dernier tir</button><button class="btn ghost" data-a="go" data-v="home">Accueil</button></div></div>` : ''}
      ${modal && modal.type === 'stats' ? statsModal(g) : ''}
    </main>`;
  }
  function statsModal(g) {
    return `<div class="shade" data-a="close"><div class="modal" style="text-align:left" data-stop>${mhead('Statistiques de la partie')}
      ${g.players.map(p => `<div class="panel" style="margin:10px 0"><h3 style="color:var(--ink)">${esc(p.name)}</h3>
        <div class="row"><span>Score</span><strong>${esc(E.scoreLine(g, p))}</strong></div>
        <div class="row"><span>Fléchettes</span><strong>${p.stats.darts}</strong></div>
        ${g.mode === 'x01' ? `<div class="row"><span>Moyenne / 3</span><strong>${E.avg3(p.stats).toFixed(1)}</strong></div><div class="row"><span>Moyenne 9 premières</span><strong>${p.stats.first9Darts ? (p.stats.first9Points / p.stats.first9Darts * 3).toFixed(1) : '—'}</strong></div><div class="row"><span>180 · 140+ · 100+</span><strong>${p.stats.t180} · ${p.stats.t140} · ${p.stats.t100}</strong></div><div class="row"><span>Meilleur checkout</span><strong>${p.stats.bestCheckout || '—'}</strong></div><div class="row"><span>Busts</span><strong>${p.stats.busts}</strong></div>` : `<div class="row"><span>Touches</span><strong>${p.stats.hits}</strong></div><div class="row"><span>Meilleure volée</span><strong>${p.stats.bestVisit}</strong></div>`}
        ${g.settings.legs > 1 || g.settings.sets > 1 ? `<div class="row"><span>Legs gagnés</span><strong>${p.stats.legsWon}</strong></div>` : ''}</div>`).join('')}
      <button class="btn primary" data-a="close">Fermer</button></div></div>`;
  }
  function tvModal() {
    const db = dbUrl();
    const connected = !!pub;
    return `<div class="shade" data-a="close"><div class="modal" data-stop>${mhead('Écran TV')}<h2>Afficher sur la TV</h2>
      ${db ? `<p>1. Sur la TV, ouvrez le navigateur à l’adresse :<br><b style="color:var(--ink);-webkit-user-select:all;user-select:all">${esc(tvPageUrl().replace(/^https?:\/\//, ''))}</b><br>2. Saisissez ici le code à 6 chiffres affiché sur la TV.</p>
        <input id="tvcode" class="field code-in" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="000000" value="${esc(state.tv.code)}" autocomplete="off">
        <button class="btn primary big" data-a="tvgo">${connected ? 'Changer de TV' : 'Connecter'}</button>`
        : `<p>Aucune base de synchronisation n’est configurée : la TV ne fonctionne qu’en <b>mode local</b> (même appareil, ou Mac relié à la TV) ou par <b>recopie AirPlay</b>. Ajoutez l’adresse Firebase dans Réglages pour le mode TV indépendant.</p><button class="btn primary big" data-a="tvlocal">Activer le mode local</button>`}
      ${connected ? `<p class="small" style="margin-top:12px"><span class="dot ${tvDotClass()}" style="display:inline-block"></span> ${esc(tvLabel())} · code ${esc(state.tv.code || 'local')}</p><button class="btn danger" data-a="tvoff">Déconnecter la TV</button>` : ''}
      <button class="btn" data-a="tvopen">Ouvrir l’écran TV sur cet appareil</button>
      <p class="small dim" style="margin-top:12px">AirPlay reste possible en secours (Centre de contrôle → Recopie de l’écran), mais il recopie aussi les commandes.</p>
      <button class="btn ghost" data-a="close">Fermer</button></div></div>`;
  }
  function vProfiles() {
    const list = state.profiles.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return `<main class="wrap narrow">${header('home')}<div class="sec"><h2>Joueurs</h2><span class="small muted">${list.length} profil(s)</span></div>
      ${list.length ? list.map(p => { const s = profileStats(p); return `<div class="panel"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="color:var(--ink);font-size:16px;letter-spacing:0;text-transform:none;margin:0">${esc(p.name)}</h3><span><button class="chip" data-a="renp" data-v="${p.id}">Renommer</button> <button class="chip" data-a="delp" data-v="${p.id}">Suppr.</button></span></div>
        <div class="row"><span>Parties · victoires</span><strong>${s.games} · ${s.wins} (${s.rate})</strong></div>
        <div class="row"><span>Moyenne X01 / 3</span><strong>${s.avg}</strong></div>
        <div class="row"><span>Meilleur checkout</span><strong>${s.best || '—'}</strong></div>
        <div class="row"><span>180 · 140+ · 100+</span><strong>${s.t180} · ${s.t140} · ${s.t100}</strong></div>
        <div class="row"><span>Legs gagnés</span><strong>${s.legs}</strong></div></div>`; }).join('') : '<p class="muted">Les profils sont créés automatiquement au lancement d’une partie.</p>'}
      <div class="foot">Statistiques calculées sur l’historique de cet appareil.</div></main>`;
  }
  function vHistory() {
    return `<main class="wrap narrow">${header('home')}<div class="sec"><h2>Historique</h2><span class="small muted">${state.results.length} partie(s)</span></div>
      ${state.results.length ? state.results.slice(0, 120).map(r => `<div class="list-card"><b>${esc(E.modeInfo(r.mode).label)}${r.settings && r.mode === 'x01' ? ' ' + r.settings.base : ''}</b>${r.tournament ? ' · 🏆' : ''}<small>${new Date(r.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</small><small>${(r.players || []).map(p => (p.won ? '🏆 ' : '') + esc(p.name) + ' ' + esc(p.score) + (r.mode === 'x01' && p.avg ? ' (moy. ' + p.avg + ')' : '')).join(' · ')}</small></div>`).join('') : '<p class="muted">Aucune partie terminée.</p>'}
      </main>`;
  }
  function vTournament() {
    const t = state.tournament;
    if (!t) {
      const s = state.setup;
      if (!state.tdraft) state.tdraft = { name: 'Tournoi du ' + new Date().toLocaleDateString('fr-FR'), players: s.players.join('\n') };
      const draft = state.tdraft;
      return `<main class="wrap narrow">${header('home')}<div class="sec"><h2>Nouveau tournoi</h2></div>
        <section class="panel"><h3>Nom</h3><input id="tname" data-f="tname" class="field" maxlength="40" value="${esc(draft.name)}"></section>
        <section class="panel"><h3>Participants (2 à 32, un par ligne)</h3><textarea id="tplayers" data-f="tplayers" class="field" style="min-height:160px" placeholder="Un nom par ligne">${esc(draft.players)}</textarea>
          ${state.profiles.length ? `<div class="chips">${state.profiles.map(p => `<button class="chip" data-a="tadd" data-v="${esc(p.name)}">＋ ${esc(p.name)}</button>`).join('')}</div>` : ''}</section>
        <section class="panel"><h3>Jeu des matchs</h3><div class="seg">${['x01', 'cricket'].map(id => `<button data-a="set" data-k="mode" data-v="${id}" class="${s.mode === id ? 'on' : ''}">${E.modeInfo(id).label}</button>`).join('')}</div>
          ${s.mode === 'x01' ? `<label class="label">Départ</label><div class="seg">${[301, 501, 701].map(n => `<button data-a="set" data-k="base" data-v="${n}" class="${s.base === n ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
          <label class="label">Legs gagnants par match</label><div class="seg">${[1, 2, 3, 4, 5].map(n => `<button data-a="set" data-k="legs" data-v="${n}" class="${s.legs === n ? 'on' : ''}">${n}</button>`).join('')}</div></section>
        <div class="sticky"><button class="btn primary big full" data-a="tcreate">Créer le tableau →</button></div></main>`;
    }
    return `<main class="wrap">${header('home')}<div class="sec"><div><div class="eyebrow">${esc(E.modeInfo(t.settings.mode).label)}${t.settings.mode === 'x01' ? ' ' + t.settings.base : ''} · ${t.settings.legs} leg(s) gagnant(s)</div><h2>${esc(t.name)}</h2></div><button class="chip" data-a="tdel">Supprimer</button></div>
      ${t.champion ? `<div class="resume" style="border-color:var(--lime)"><span>🏆 Vainqueur : ${esc(t.champion)}</span></div>` : ''}
      <div class="bracket">${t.rounds.map((r, ri) => `<div class="bcol"><div class="eyebrow">${roundName(t, ri)}</div>${r.map(m => {
        const playable = m.a && m.b && !m.winner;
        const pl = (n) => n ? `<div class="p ${m.winner ? (m.winner === n ? 'w' : 'l') : ''}"><span>${esc(n)}</span>${m.winner === n ? '✓' : ''}</div>` : `<div class="p dim"><span>${m.bye && ri === 0 ? 'exempt' : 'à déterminer'}</span></div>`;
        return `<div class="bm">${pl(m.a)}${pl(m.b)}${playable ? `<button class="btn primary full" style="min-height:38px;margin-top:6px" data-a="tplay" data-v="${m.id}">Jouer</button>` : ''}</div>`;
      }).join('')}</div>`).join('')}</div>
      <p class="small muted" style="margin-top:10px">Le vainqueur de chaque match avance automatiquement. « Annuler » dans un match terminé retire aussi le résultat du tableau.</p></main>`;
  }
  function vSettings() {
    const p = state.prefs;
    const sw = (k, label, sub) => `<div class="toggle"><div><b>${label}</b>${sub ? `<div class="small muted">${sub}</div>` : ''}</div><button class="sw ${p[k] ? 'on' : ''}" data-a="pref" data-v="${k}" role="switch" aria-checked="${!!p[k]}" aria-label="${label}"></button></div>`;
    return `<main class="wrap narrow">${header('home')}<div class="sec"><h2>Réglages</h2></div>
      <section class="panel">${sw('voice', 'Annonces vocales', 'Scores, bust, 180, victoire (voix de l’iPhone)')}${sw('vibrate', 'Vibrations', 'Sur les appareils compatibles')}${sw('autoNext', 'Joueur suivant automatique', 'Après la 3e fléchette (1,3 s)')}</section>
      <section class="panel"><h3>Synchronisation TV</h3><p class="small muted">Adresse de la Firebase Realtime Database. Vide = valeur intégrée${CFG.dbUrl ? ' (' + esc(CFG.dbUrl) + ')' : ' (aucune : mode local)'}.</p>
        <input id="dburl" class="field" style="margin-top:10px" placeholder="https://xxx-default-rtdb.europe-west1.firebasedatabase.app" value="${esc(p.dbUrl)}" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn full" style="margin-top:8px" data-a="dbsave">Enregistrer l’adresse</button></section>
      <section class="panel"><h3>Données</h3><button class="btn full" data-a="export">Exporter une sauvegarde (.json)</button><label class="btn full" style="margin-top:8px">Importer une sauvegarde<input type="file" id="imp" accept="application/json,.json" hidden></label><button class="btn danger full" style="margin-top:8px" data-a="wipe">Tout effacer</button></section>
      <section class="panel"><h3>Version</h3><div class="row"><span>Installée</span><strong>2.0.3</strong></div><button class="btn full" data-a="update">Rechercher une mise à jour</button></section>
      <div class="foot">OCHE v2.0.3 · <a style="color:var(--muted)" href="tv.html">écran TV</a></div></main>`;
  }

  function render() {
    const root = $('#app'); if (!root) return;
    const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.f ? { f: document.activeElement.dataset.f, i: document.activeElement.dataset.i, pos: document.activeElement.selectionStart } : null;
    const v = state.view;
    let html = v === 'setup' ? vSetup() : v === 'game' ? vGame() : v === 'profiles' ? vProfiles() : v === 'history' ? vHistory() : v === 'tournament' ? vTournament() : v === 'settings' ? vSettings() : vHome();
    if (modal && modal.type === 'tv') html += tvModal();
    root.innerHTML = html;
    updateTvPill();
    if (focus) { const el = root.querySelector(`[data-f="${focus.f}"]${focus.i !== undefined ? `[data-i="${focus.i}"]` : ''}`); if (el) { el.focus(); try { el.setSelectionRange(focus.pos, focus.pos); } catch (_) {} } }
    const imp = $('#imp'); if (imp) imp.onchange = importFile;
    Cam.mount();
  }


  /* ---------------- caméra (expérimental) ---------------- */
  function camPanel() {
    const c = Cam.info();
    return `<div class="cam">
      <div id="camslot" class="camslot"></div>
      <div class="camstat ${c.cls}">${esc(c.text)}</div>
      <div class="camacts">
        ${c.running ? `<button class="btn" data-a="camcal">${state.prefs.camCal ? 'Recalibrer' : 'Calibrer (4 points)'}</button><button class="btn" data-a="camreset">Recaler</button><button class="btn ghost" data-a="camstop">Arrêter</button>`
                    : `<button class="btn primary full" data-a="camstart">Activer la caméra</button>`}
      </div>
      <div class="toggle" style="border:0;padding:8px 2px"><div class="small">Joueur suivant quand les fléchettes sont retirées</div><button class="sw ${state.prefs.camAutoNext ? 'on' : ''}" data-a="camauto" role="switch" aria-checked="${!!state.prefs.camAutoNext}" aria-label="Joueur suivant automatique"></button></div>
      <p class="small dim">Expérimental. Fixez le téléphone (support latéral ou trépied), calibrez, puis lancez. Chaque fléchette détectée est saisie ; une erreur se corrige avec « Annuler » puis la cible. Une fléchette hors cible n’est pas vue : touchez « Ratés ».</p>
    </div>`;
  }
  const Cam = (function () {
    const V = window.OcheVision;
    const STEPS = ['au milieu du 20 (en haut)', 'au milieu du 6 (à droite)', 'au milieu du 3 (en bas)', 'au milieu du 11 (à gauche)'];
    let stream = null, timer = null, det = null, box = null, video = null, overlay = null, work = null, wake = null;
    let calib = null, calPts = [], status = 'off', lastTip = null, lastLabel = '', error = '';
    function cal() { return state.prefs.camCal ? V.calibrate(state.prefs.camCal) : null; }
    function ensureBox() {
      if (box) return;
      box = document.createElement('div'); box.className = 'cambox';
      video = document.createElement('video'); video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
      overlay = document.createElement('canvas'); overlay.className = 'camov';
      box.appendChild(video); box.appendChild(overlay);
      overlay.addEventListener('click', onTap);
      work = document.createElement('canvas');
    }
    function info() {
      if (error) return { cls: 'bad', text: error, running: false };
      if (!stream) return { cls: '', text: 'Caméra arrêtée', running: false };
      if (calib) return { cls: 'warn', text: `Calibration ${calPts.length + 1}/4 : touchez le bord extérieur du double ${STEPS[calPts.length]}`, running: true };
      if (!state.prefs.camCal) return { cls: 'warn', text: 'Calibration nécessaire : touchez « Calibrer »', running: true };
      if (status === 'moving') return { cls: 'warn', text: 'Mouvement…', running: true };
      return { cls: 'ok', text: lastLabel ? 'Dernière détection : ' + lastLabel : 'Prêt — lancez', running: true };
    }
    function setStat() { const el = document.querySelector('.camstat'); if (el) { const i = info(); el.className = 'camstat ' + i.cls; el.textContent = i.text; } }
    function mount() {
      const slot = document.getElementById('camslot');
      if (slot && box) { slot.appendChild(box); draw(); }
      else if (!slot && stream && !(state.view === 'game' && state.prefs.input === 'cam')) stop();
    }
    async function start() {
      error = '';
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { error = 'Caméra indisponible dans ce navigateur (HTTPS requis)'; render(); return; }
      ensureBox();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      } catch (e) { error = e && e.name === 'NotAllowedError' ? 'Accès à la caméra refusé (Réglages iPhone → Safari → Caméra)' : 'Caméra impossible à ouvrir'; stream = null; render(); return; }
      video.srcObject = stream;
      try { await video.play(); } catch (_) {}
      det = new V.Detector(); roi = null;
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { wake = l; }).catch(() => {});
      clearInterval(timer); timer = setInterval(tick, 125);
      render();
    }
    function stop() {
      clearInterval(timer); timer = null;
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null; calib = null; status = 'off';
      if (wake) { try { wake.release(); } catch (_) {} wake = null; }
    }
    // Zone analysée : la cible seule (d'après la calibration), à 320 px de côté maximum.
    let roi = null;
    function computeRoi() {
      const c = cal(); roi = null;
      if (!c || !video || !video.videoWidth) return;
      const pts = V.outline(c, 32).rings[4];
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      pts.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
      const mx = (x1 - x0) * 0.25, my = (y1 - y0) * 0.25;
      x0 = Math.max(0, x0 - mx); y0 = Math.max(0, y0 - my); x1 = Math.min(1, x1 + mx); y1 = Math.min(1, y1 + my);
      roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      const local = state.prefs.camCal.map(([x, y]) => [(x - roi.x) / roi.w, (y - roi.y) / roi.h]);
      det.setCalibration(V.calibrate(local)); det.reset();
    }
    function tick() {
      if (!stream || !video.videoWidth || calib) return;
      if (state.prefs.camCal && !roi) computeRoi();
      const r = roi || { x: 0, y: 0, w: 1, h: 1 };
      const sw = r.w * video.videoWidth, sh = r.h * video.videoHeight;
      const k = Math.min(1, 320 / Math.max(sw, sh)) || 1;
      const W = Math.max(16, Math.round(sw * k)), H = Math.max(16, Math.round(sh * k));
      if (work.width !== W || work.height !== H) { work.width = W; work.height = H; }
      const ctx = work.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, r.x * video.videoWidth, r.y * video.videoHeight, sw, sh, 0, 0, W, H);
      const evs = det.feed(ctx.getImageData(0, 0, W, H).data, W, H);
      evs.forEach(e => { if (e.tip) e.tip = [r.x + e.tip[0] * r.w, r.y + e.tip[1] * r.h]; onEvent(e); });
    }
    function onEvent(e) {
      if (e.type === 'moving') { status = 'moving'; setStat(); return; }
      if (e.type === 'stable') { status = 'ready'; setStat(); return; }
      const g = state.game; if (!g) return;
      if (e.type === 'dart' && e.dart) {
        lastTip = e.tip; lastLabel = E.dartLabel(e.dart) + (e.confident ? '' : ' (à vérifier)');
        if (E.canThrow(g)) { throwDart(e.dart.s, e.dart.m); toast('📷 ' + lastLabel); }
        draw(); setStat();
      } else if (e.type === 'cleared') {
        lastTip = null; lastLabel = ''; draw();
        if (!state.prefs.camAutoNext) return;
        if (g.legOver && !g.finished) { nextTurn(); return; }
        if (!g.finished && g.turn && g.turn.shots.length > 0) {
          if (E.canThrow(g)) { snapshot(); while (E.canThrow(g) && g.turn.shots.length < 3) E.throwDart(g, { s: 0, m: 1 }); afterAction(); }
          nextTurn();
        }
      }
    }
    function startCalibration() { if (!stream) return; calib = true; calPts = []; lastTip = null; render(); }
    function onTap(ev) {
      if (!calib) return;
      const r = overlay.getBoundingClientRect();
      calPts.push([(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height]);
      vibrate(10);
      if (calPts.length === 4) {
        const c = V.calibrate(calPts);
        calib = null;
        if (!c) { toast('Calibration incohérente : recommencez en suivant l’ordre 20, 6, 3, 11'); calPts = []; }
        else { state.prefs.camCal = calPts.map(p => p.slice()); save(); roi = null; computeRoi(); toast('Calibration enregistrée : vérifiez que le contour vert suit la cible'); }
        calPts = [];
      }
      draw(); setStat();
    }
    function resetRef() { if (det) det.reset(); lastTip = null; lastLabel = ''; draw(); setStat(); toast('Référence recalée sur la cible actuelle'); }
    function draw() {
      if (!overlay || !box) return;
      const w = overlay.clientWidth, h = overlay.clientHeight; if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1; overlay.width = w * dpr; overlay.height = h * dpr;
      const x = overlay.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
      const c = cal();
      if (c && !calib) {
        const o = V.outline(c);
        x.strokeStyle = 'rgba(200,255,46,.75)'; x.lineWidth = 1.5;
        o.rings.forEach(ring => { x.beginPath(); ring.forEach((p, i) => i ? x.lineTo(p[0] * w, p[1] * h) : x.moveTo(p[0] * w, p[1] * h)); x.stroke(); });
        x.strokeStyle = 'rgba(200,255,46,.35)'; o.wires.forEach(([a, b]) => { x.beginPath(); x.moveTo(a[0] * w, a[1] * h); x.lineTo(b[0] * w, b[1] * h); x.stroke(); });
      }
      x.fillStyle = '#ff4d4f';
      calPts.forEach((p, i) => { x.beginPath(); x.arc(p[0] * w, p[1] * h, 6, 0, 7); x.fill(); x.fillText(String(i + 1), p[0] * w + 8, p[1] * h - 8); });
      if (lastTip) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(lastTip[0] * w, lastTip[1] * h, 9, 0, 7); x.stroke(); }
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && stream) { stop(); render(); } });
    return { start, stop, mount, info, startCalibration, resetRef, get running() { return !!stream; } };
  })();

  /* ---------------- données ---------------- */
  function exportData() {
    const blob = new Blob([JSON.stringify({ app: 'OCHE', exported: new Date().toISOString(), profiles: state.profiles, results: state.results, tournament: state.tournament }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'oche-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importFile(e) {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const d = JSON.parse(t);
      if (!d || d.app !== 'OCHE') throw new Error('Fichier non reconnu');
      const ids = new Set(state.results.map(r => r.id));
      (d.results || []).forEach(r => { if (!ids.has(r.id)) state.results.push(r); });
      state.results.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      (d.profiles || []).forEach(p => { if (!state.profiles.some(x => x.id === p.id || x.name.toLowerCase() === p.name.toLowerCase())) state.profiles.push(p); });
      save(); render(); toast('Sauvegarde importée');
    }).catch(err => toast('Import impossible : ' + err.message));
  }

  /* ---------------- événements ---------------- */
  document.addEventListener('click', e => {
    const d = e.target.closest('[data-d]');
    if (d && state.view === 'game' && !modal) { const [s, m] = d.dataset.d.split(',').map(Number); throwDart(s, s === 0 ? 1 : m); return; }
    const el = e.target.closest('[data-a]'); if (!el) return;
    const stop = e.target.closest('[data-stop]');
    if (stop && !stop.contains(el)) return;
    const a = el.dataset.a, v = el.dataset.v, s = state.setup;
    switch (a) {
      case 'go': go(v); break;
      case 'mode': s.mode = v; if (v === 'killer' && s.players.length < 2) s.players.push('Joueur 2'); go('setup'); break;
      case 'set': { const n = Number(v); s[el.dataset.k] = el.dataset.k === 'mode' ? v : (el.dataset.k === 'doubleOut' || el.dataset.k === 'doubleIn') ? n === 1 : n; save(); render(); break; }
      case 'addp': if (s.players.length < 10) s.players.push('Joueur ' + (s.players.length + 1)); save(); render(); break;
      case 'addprof': if (s.players.length < 10) { const blank = s.players.findIndex(n => /^Joueur \d+$/.test(n)); if (blank >= 0) s.players[blank] = v; else s.players.push(v); } save(); render(); break;
      case 'rmp': if (s.players.length > 1) s.players.splice(Number(el.dataset.i), 1); save(); render(); break;
      case 'shuffle': s.players.sort(() => Math.random() - .5); save(); render(); break;
      case 'start': startGame(); break;
      case 'mult': state.mult = Number(v); render(); break;
      case 'input': state.prefs.input = v; save(); render(); if (v === 'cam') Cam.start(); break;
      case 'camcal': Cam.startCalibration(); break;
      case 'camreset': Cam.resetRef(); break;
      case 'camstop': Cam.stop(); render(); break;
      case 'camstart': Cam.start(); break;
      case 'camauto': state.prefs.camAutoNext = !state.prefs.camAutoNext; save(); render(); break;
      case 'next': nextTurn(); break;
      case 'fill': { const g = state.game; if (!E.canThrow(g)) return; snapshot(); while (E.canThrow(g) && g.turn.shots.length < 3) E.throwDart(g, { s: 0, m: 1 }); afterAction(); break; }
      case 'undo': undo(); break;
      case 'replay': replay(); break;
      case 'stats': openModal({ type: 'stats' }); break;
      case 'close': closeModal(); break;
      case 'back': back(); break;
      case 'tv': openModal({ type: 'tv' }); setTimeout(() => { const i = $('#tvcode'); if (i && !i.value) i.focus(); }, 50); break;
      case 'tvgo': { const c = ($('#tvcode').value || '').replace(/\D/g, ''); if (!Sync.validCode(c)) { toast('Le code TV comporte 6 chiffres'); return; } tvConnect(c); modal = null; render(); toast('TV connectée · code ' + c); break; }
      case 'tvlocal': tvConnect('local'); modal = null; render(); toast('Mode local : ouvrez l’écran TV sur cet appareil'); break;
      case 'tvoff': tvDisconnect(); modal = null; render(); break;
      case 'tvopen': window.open('tv.html?local=1', '_blank'); if (!pub) tvConnect(dbUrl() ? (state.tv.code || 'local') : 'local'); break;
      case 'pref': state.prefs[v] = !state.prefs[v]; save(); render(); if (v === 'voice' && state.prefs.voice) say('Annonces activées'); break;
      case 'dbsave': { const u = ($('#dburl').value || '').trim(); if (u && !/^(https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)|http:\/\/(localhost|127\.0\.0\.1):\d+)\/?$/i.test(u)) { toast('Adresse Firebase invalide (https://…firebasedatabase.app)'); return; } state.prefs.dbUrl = u; save(); if (pub && state.tv.code) tvConnect(state.tv.code); toast(u ? 'Adresse enregistrée' : 'Adresse effacée'); render(); break; }
      case 'export': exportData(); break;
      case 'update': {
        const reg = window.OCHE_SW; toast('Recherche de mise à jour…');
        if (!reg) { location.reload(); break; }
        reg.update().then(() => { if (!reg.installing && !reg.waiting) { toast('Vous avez la dernière version'); } }).catch(() => toast('Pas de réseau : réessayez plus tard'));
        break;
      }
      case 'wipe': if (confirm('Effacer profils, historique, tournoi et partie en cours sur cet appareil ?')) { tvDisconnect(); state = defaults(); save(true); render(); } break;
      case 'renp': { const p = state.profiles.find(x => x.id === v); const n = p && prompt('Nouveau nom', p.name); if (n && n.trim()) { p.name = n.trim().slice(0, 24); save(); render(); } break; }
      case 'delp': { const p = state.profiles.find(x => x.id === v); if (p && confirm('Supprimer le profil « ' + p.name + ' » ? L’historique est conservé.')) { state.profiles = state.profiles.filter(x => x.id !== v); save(); render(); } break; }
      case 'tadd': { const ta = $('#tplayers'); const lines = ta.value.split('\n').map(x => x.trim()).filter(Boolean); if (!lines.some(x => x.toLowerCase() === v.toLowerCase())) lines.push(v); ta.value = lines.join('\n'); state.tdraft.players = ta.value; save(); break; }
      case 'tcreate': {
        const names = $('#tplayers').value.split('\n').map(x => x.trim()).filter(Boolean);
        const uniq = [...new Set(names.map(n => n.toLowerCase()))];
        if (names.length < 2 || names.length > 32) { toast('Entre 2 et 32 participants'); return; }
        if (uniq.length !== names.length) { toast('Deux participants portent le même nom'); return; }
        if (!['x01', 'cricket'].includes(state.setup.mode)) state.setup.mode = 'x01';
        state.tournament = makeTournament(names, $('#tname').value.trim()); state.tdraft = null; save(); render(); break;
      }
      case 'tplay': { const t = state.tournament, m = findMatch(v); if (!t || !m) return; Object.assign(state.setup, t.settings, { players: [m.a, m.b] }); startGame([m.a, m.b], { id: t.id, match: m.id }); break; }
      case 'tdel': if (confirm('Supprimer ce tournoi ? Les parties jouées restent dans l’historique.')) { state.tournament = null; save(); render(); } break;
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.f === 'player') { state.setup.players[Number(t.dataset.i)] = t.value.slice(0, 24); save(); }
    if (t.dataset.f === 'base') { const n = parseInt(t.value, 10); if (n >= 2 && n <= 1501) { state.setup.base = n; save(); } }
    if (t.id === 'tvcode') t.value = t.value.replace(/\D/g, '').slice(0, 6);
    if (t.dataset.f === 'tname' && state.tdraft) { state.tdraft.name = t.value; save(); }
    if (t.dataset.f === 'tplayers' && state.tdraft) { state.tdraft.players = t.value; save(); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { back(); return; }
    if (state.view !== 'game' || e.target.matches('input,textarea')) return;
    if (e.key === 'Enter') nextTurn();
    else if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); undo(); }
  });

  /* ---------------- démarrage ---------------- */
  load();
  try { history.replaceState({ oche: 1, view: state.view }, ''); } catch (_) {}
  if (state.game) lastSeq = state.game.seq || 0;
  if (state.tv && state.tv.code) tvConnect(state.tv.code);
  render();
  window.OCHE = { get state() { return state; }, throwDart, nextTurn, undo, startGame, tvConnect, tvDisconnect, publish, makeTournament, get tvStatus() { return tvStatus; } };
})();
