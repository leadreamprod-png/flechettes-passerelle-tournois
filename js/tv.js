/* OCHE — écran TV (lecture seule). Syntaxe volontairement prudente (ES2015) pour les navigateurs de TV. */
(function () {
  'use strict';
  var Sync = window.OcheSync, CFG = window.OCHE_CONFIG || {};
  var root = document.getElementById('tv');
  var params = new URLSearchParams(location.search);
  var local = params.get('local') === '1';
  var watch = params.get('watch') === '1';
  var dbParam = params.get('db');
  var db = Sync.cleanDb(dbParam || CFG.dbUrl || '');
  if (db && !/^(https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)|http:\/\/(localhost|127\.0\.0\.1):\d+)$/i.test(db)) db = ''; // http://localhost : banc de test uniquement
  if (local) db = '';
  var CODE_KEY = 'oche-tv-code';
  var code = params.get('s');
  if (!Sync.validCode(code)) {
    try { code = localStorage.getItem(CODE_KEY); } catch (e) { code = null; }
    if (!Sync.validCode(code)) code = Sync.randomCode();
  }
  try { if (!watch) localStorage.setItem(CODE_KEY, code); } catch (e) {}

  var state = { view: null, t: 0, status: 'connecting', lastSeq: null, fxTimer: null, winShown: null };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function statusInfo() {
    if (!db) return { c: 'ok', t: 'Mode local' };
    return { live: { c: 'ok', t: 'En direct' }, connecting: { c: 'warn', t: 'Connexion…' }, reconnecting: { c: 'warn', t: 'Reconnexion…' }, polling: { c: 'ok', t: 'En direct (lent)' }, denied: { c: 'bad', t: 'Accès refusé' }, invalid: { c: 'bad', t: 'Code invalide' }, local: { c: 'ok', t: 'Mode local' } }[state.status] || { c: 'warn', t: state.status };
  }
  function statusHtml() { var s = statusInfo(); return '<div class="status"><span class="dot ' + s.c + '"></span>' + esc(s.t) + (watch ? '' : ' · ' + esc(code)) + '</div>'; }
  function tvUrl() { return location.href.replace(/[?#].*$/, ''); }
  function watchUrl() { var u = tvUrl() + '?s=' + code + '&watch=1'; if (dbParam) u += '&db=' + encodeURIComponent(db); return u; }
  function shortUrl() { return tvUrl().replace(/^https?:\/\//, ''); }
  function tools() { return '<div class="tools">' + (watch ? '' : '<button data-a="newcode">Nouveau code</button>') + '<button data-a="fs">Plein écran</button></div>'; }

  function renderWaiting() {
    var qr = '';
    try { qr = window.OcheQR.svg(watchUrl(), { border: 2 }); } catch (e) { qr = ''; }
    var how = db
      ? '<p>Sur l’iPhone, dans OCHE : touchez <b>TV</b> puis saisissez ce code.</p><div class="code num">' + esc(code.slice(0, 3) + ' ' + code.slice(3)) + '</div><p style="margin-top:2.4vh">Adresse de cet écran : <b>' + esc(shortUrl()) + '</b></p>'
      : '<p><b>Mode local</b> : cet écran affiche la partie jouée dans OCHE sur <b>ce même appareil</b> (onglet voisin).</p><p>Pour piloter depuis un iPhone sans câble, configurez la synchronisation (voir la documentation).</p>';
    root.innerHTML = '<div class="stage"><div class="top"><div class="brand"><i></i>OCHE<b>.</b></div>' + statusHtml() + '</div>' +
      '<div class="wait"><div><h1>' + (watch ? 'En attente de la partie…' : 'Écran prêt.<br>Lancez une partie sur l’iPhone.') + '</h1>' + (watch ? '<p>Code de la TV : <b>' + esc(code) + '</b></p>' : how) +
      '<p style="margin-top:3vh">' + tools() + '</p></div>' +
      (db && qr && !watch ? '<div class="qrbox">' + qr + '<p>Suivre les scores sur son téléphone</p></div>' : '<div></div>') + '</div></div>';
  }

  function heroScore(v, p) { var s = String(p.score); return '<div class="big num' + (s.length > 4 ? ' txt' : '') + '">' + esc(s) + '</div>'; }
  function legsTxt(v, p) { if (!(v.legs > 1 || v.sets > 1)) return ''; return '<span class="lg">' + (v.sets > 1 ? 'Sets ' + p.sets + ' · ' : '') + 'Legs ' + p.legs + '</span>'; }

  function renderGame(v) {
    var cur = v.players[v.current] || v.players[0];
    var shots = (v.turn && v.turn.shots) || [];
    var darts = '';
    for (var i = 0; i < 3; i++) darts += '<div class="dart' + (shots[i] ? ' f' : '') + '">' + esc(shots[i] || '—') + '</div>';
    darts += '<div class="dart tot num">' + (v.turn && v.turn.bust ? '✕' : esc(v.turn ? v.turn.total : 0)) + '</div>';
    var hint = v.target ? '<span class="target">Cible : ' + esc(v.target) + '</span>' : v.checkout ? '<span class="co">Sortie ' + esc(v.checkout.join(' · ')) + '</span>' : '';
    var meta = [];
    if (v.sets > 1) meta.push('Set ' + v.setNo);
    if (v.legs > 1 || v.sets > 1) meta.push('Leg ' + v.legNo);
    if (v.maxRounds) meta.push('Manche ' + v.round + '/' + v.maxRounds);
    var side;
    if (v.mode === 'cricket') {
      var heads = ['20', '19', '18', '17', '16', '15', 'B'];
      var sym = ['', '/', '✕', 'Ⓧ'];
      side = '<table class="cm"><tr><th></th>' + heads.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '<th>Pts</th></tr>' +
        v.players.map(function (p, i) { return '<tr class="' + (i === v.current ? 'on' : '') + '"><td>' + esc(p.name) + '</td>' + (p.marks || []).map(function (m) { return '<td class="' + (m >= 3 ? 'closed' : '') + '">' + sym[m] + '</td>'; }).join('') + '<td class="num">' + esc(p.score) + '</td></tr>'; }).join('') + '</table>';
    } else {
      side = '<div class="plist' + (v.players.length > 5 ? ' many' : '') + '">' + v.players.map(function (p, i) {
        return '<div class="pl' + (i === v.current ? ' on' : '') + (p.alive === false ? ' dead' : '') + '"><div style="min-width:0"><div class="n">' + legsTxt(v, p) + esc(p.name) + '</div><div class="d">' + esc(p.detail) + '</div></div><div class="s num">' + esc(p.score) + '</div></div>';
      }).join('') + '</div>';
    }
    var last = v.last ? 'Dernière volée : <b>' + esc(v.last.name) + '</b> · ' + esc(v.last.darts.join(' ')) + ' · <b>' + (v.last.bust ? 'BUST' : esc(v.last.score)) + '</b>' : '&nbsp;';
    root.innerHTML = '<div class="stage"><div class="top"><div class="brand"><i></i>OCHE<b>.</b></div><div class="game-title">' + esc(v.label) + '<small>' + esc(v.sub) + (meta.length ? ' · ' + esc(meta.join(' · ')) : '') + (v.tournament ? ' · 🏆 ' + esc(v.tournament) : '') + '</small></div>' + statusHtml() + '</div>' +
      '<div class="main"><div class="hero"><div><div class="lbl">' + (v.finished ? 'Partie terminée' : v.legOver ? (v.legOver.setWon ? 'Set gagné' : 'Leg gagné') : 'À vous de jouer') + '</div><div class="who">' + esc(v.legOver && !v.finished ? v.legOver.name : cur.name) + '</div></div>' + heroScore(v, cur) +
      '<div><div class="detail" style="margin-bottom:1.4vh">' + esc(cur.detail) + '</div><div class="darts">' + darts + '</div><div style="margin-top:1.6vh">' + hint + '</div></div></div>' +
      '<div class="side">' + side + '</div></div><div class="bottom"><div>' + last + '</div>' + tools() + '</div></div>';
  }

  function showFx(text, sub, cls, ms) {
    clearTimeout(state.fxTimer);
    var old = document.querySelector('.fx'); if (old) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'fx ' + (cls || '');
    if (ms) el.style.setProperty('--d', ms + 'ms');
    el.innerHTML = '<div class="t">' + esc(text) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
    document.body.appendChild(el);
    if (ms) state.fxTimer = setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, ms);
  }
  function clearWin() { var w = document.querySelector('.fx.win'); if (w) w.parentNode.removeChild(w); }

  function handleEvent(v, first) {
    var e = v.event;
    if (first || state.lastSeq === null) { state.lastSeq = e ? e.seq : 0; }
    else if (e && e.seq > state.lastSeq) {
      state.lastSeq = e.seq;
      if (e.type === '180') showFx('180', e.name, '', 2600);
      else if (e.type === 'bust') showFx('Bust', e.name, 'bust', 1800);
      else if (e.type === 'ton') showFx(String(e.value), e.name, '', 2000);
      else if (e.type === 'checkout') showFx('Game shot', e.name + ' · ' + e.value, '', 2400);
      else if (e.type === 'shanghai') showFx('Shanghai', e.name, '', 2600);
      else if (e.type === 'eliminated') showFx('Éliminé', e.name, 'bust', 2000);
      else if (e.type === 'visit' && v.mode === 'x01' && e.value >= 100) showFx(String(e.value), e.name, '', 1800);
    }
    if (v.finished) {
      if (state.winShown !== v.id) { state.winShown = v.id; showFx(v.winners.length ? v.winners.join(' & ') : 'Fin', (v.message || 'Victoire'), 'win', 0); }
    } else if (state.winShown === v.id) { state.winShown = null; clearWin(); }
    if (v.legOver && !v.finished) {
      var k = v.id + ':' + v.legNo + ':' + v.setNo;
      if (state.legShown !== k) { state.legShown = k; showFx(v.legOver.setWon ? 'Set' : 'Leg', v.legOver.name + ' · ' + (v.legOver.message || ''), '', 3200); }
    }
  }

  function render() {
    var v = state.view;
    var stale = !v || v.idle || (state.t && Date.now() - state.t > 8 * 3600 * 1000);
    if (stale) { renderWaiting(); clearWin(); return; }
    renderGame(v);
  }

  var first = true;
  function onData(payload) {
    if (!payload || typeof payload !== 'object') { state.view = null; render(); return; }
    var v = payload.v || null;
    if (v && state.view && v.id !== state.view.id) { // nouvelle partie : toutes ses annonces sont nouvelles
      state.lastSeq = 0;
      var old = document.querySelector('.fx'); if (old) old.parentNode.removeChild(old);
    }
    state.view = v; state.t = payload.t || Date.now();
    render();
    if (v && !v.idle) handleEvent(v, first);
    first = false;
  }

  var sub = null;
  function connect() {
    if (sub) sub.close();
    sub = new Sync.Subscriber({ dbUrl: db, code: code, onData: onData, onStatus: function (s) { state.status = s; var el = document.querySelector('.status'); if (el) el.outerHTML = statusHtml(); } });
    sub.start();
  }

  // interactions (télécommande : flèches + OK, clavier, souris)
  root.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-a]') : null; if (!b) return;
    if (b.getAttribute('data-a') === 'fs') toggleFs();
    if (b.getAttribute('data-a') === 'newcode') { code = Sync.randomCode(); try { localStorage.setItem(CODE_KEY, code); } catch (_) {} state.view = null; first = true; connect(); render(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'f' || e.key === 'F') toggleFs(); });
  function toggleFs() {
    var d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); }
    else if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }
  var mt; document.addEventListener('mousemove', function () { document.body.classList.remove('nocursor'); clearTimeout(mt); mt = setTimeout(function () { document.body.classList.add('nocursor'); }, 3000); });
  // écran toujours allumé si possible
  var lock = null;
  function wake() { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); }
  document.addEventListener('visibilitychange', wake); wake();
  // rafraîchit l'indicateur d'ancienneté
  setInterval(function () { if (state.view && state.t && Date.now() - state.t > 8 * 3600 * 1000) render(); }, 60000);

  render();
  connect();
  window.OCHE_TV = { get state() { return state; }, get code() { return code; }, get db() { return db; } };
})();
