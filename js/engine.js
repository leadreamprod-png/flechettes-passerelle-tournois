/* OCHE — moteur de jeu de fléchettes (pur, sans DOM).
 * Utilisable dans le navigateur (window.OcheEngine) et dans Node (require).
 * Toutes les fonctions mutent l'objet partie `g` passé en argument ;
 * l'application se charge des copies pour l'annulation.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OcheEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const HALVE = [15, 16, 'double', 17, 18, 'triple', 19, 20, 'bull'];
  const BERMUDA = [12, 13, 14, 'double', 15, 16, 17, 'triple', 18, 19, 20, 'sbull', 'dbull'];
  const BOBS_ROUNDS = 21; // D1..D20 puis Double Bull

  const MODES = [
    { id: 'x01', label: 'X01', icon: '501', subtitle: '301 · 501 · 701', desc: 'Descendez exactement à zéro. Sortie simple ou double. Legs et sets.' },
    { id: 'cricket', label: 'Cricket', icon: 'CR', subtitle: 'Fermez 15 → 20 + Bull', desc: 'Fermez les numéros (3 marques) et marquez sur ceux que vos adversaires n’ont pas fermés.' },
    { id: 'shanghai', label: 'Shanghai', icon: 'SH', subtitle: 'Simple · Double · Triple', desc: 'Un numéro par manche. Simple + double + triple dans la même volée = victoire immédiate.' },
    { id: 'clock', label: 'Tour du cadran', icon: '1→B', subtitle: 'Du 1 au Bull', desc: 'Touchez chaque numéro dans l’ordre de 1 à 20, puis le Bull.' },
    { id: 'countup', label: 'Count Up', icon: '↑', subtitle: '8 manches', desc: 'Marquez le maximum de points en huit volées.' },
    { id: 'halve', label: 'Halve-It', icon: '½', subtitle: 'Ratez, divisez', desc: 'Départ à 40. Une cible par manche : aucune touche = score divisé par deux.' },
    { id: 'killer', label: 'Killer', icon: 'K', subtitle: 'Éliminez vos rivaux', desc: 'Touchez le double de votre numéro pour devenir Killer, puis visez les doubles adverses.' },
    { id: 'bobs', label: "Bob's 27", icon: '27', subtitle: 'Défi des doubles', desc: 'Départ à 27. D1 à D20 puis Double Bull. Touche = + valeur du double, volée ratée = − valeur.' },
    { id: 'bermuda', label: 'Bermuda', icon: '△', subtitle: '13 cibles imposées', desc: 'Cible imposée à chaque manche. Aucune touche = score divisé par deux.' }
  ];

  const SETTINGS_DEFAULT = { mode: 'x01', base: 501, doubleOut: true, doubleIn: false, rounds: 7, lives: 3, legs: 1, sets: 1 };

  /* ---------- utilitaires ---------- */
  function dartValue(d) { return d.s * d.m; }
  function dartLabel(d) {
    if (!d) return '—';
    if (d.s === 0) return 'Raté';
    if (d.s === 25) return d.m === 2 ? 'Bull' : '25';
    return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : 'S') + d.s;
  }
  function validDart(d) {
    if (!d) return false;
    const s = Number(d.s), m = Number(d.m);
    if (!Number.isInteger(s) || !Number.isInteger(m)) return false;
    if (![1, 2, 3].includes(m)) return false;
    if (s === 0) return m === 1;
    if (s === 25) return m === 1 || m === 2;
    return s >= 1 && s <= 20;
  }
  function modeInfo(id) { return MODES.find(m => m.id === id) || MODES[0]; }
  function fmtTarget(t) {
    if (t === null || t === undefined) return '';
    if (t === 'double') return 'Un double';
    if (t === 'triple') return 'Un triple';
    if (t === 'bull') return 'Bull';
    if (t === 'sbull') return '25 (Bull ext.)';
    if (t === 'dbull') return 'Bull 50';
    if (typeof t === 'string' && t.startsWith('D')) return t === 'D25' ? 'Double Bull' : t;
    return String(t);
  }
  function randomId(prefix) { return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }

  /* ---------- checkouts ---------- */
  const DOUBLE_PREF = [20, 16, 18, 12, 10, 8, 6, 4, 2, 14, 11, 9, 7, 5, 3, 1, 13, 15, 17, 19, 25];
  function allDarts() {
    const list = [];
    for (let n = 20; n >= 1; n--) list.push({ s: n, m: 3 });
    list.push({ s: 25, m: 1 });
    for (let n = 20; n >= 1; n--) list.push({ s: n, m: 1 });
    for (let n = 20; n >= 1; n--) list.push({ s: n, m: 2 });
    list.push({ s: 25, m: 2 });
    return list;
  }
  const DARTS = allDarts();
  function finishDarts(doubleOut) {
    if (doubleOut) return DOUBLE_PREF.map(n => ({ s: n, m: 2 }));
    // sortie simple : on préfère quand même les doubles, puis tout le reste
    return DOUBLE_PREF.map(n => ({ s: n, m: 2 })).concat(DARTS.filter(d => d.m !== 2));
  }
  /** Suggestion de sortie : tableau de libellés (["T20","T20","Bull"]) ou null. */
  function checkout(score, dartsLeft, doubleOut) {
    dartsLeft = dartsLeft === undefined ? 3 : dartsLeft;
    if (doubleOut === undefined) doubleOut = true;
    if (!Number.isInteger(score) || score < 2 && doubleOut || score < 1 || dartsLeft < 1) return null;
    if (score > (doubleOut ? 170 : 180)) return null;
    const fin = finishDarts(doubleOut);
    for (const f of fin) if (dartValue(f) === score) return [dartLabel(f)];
    if (dartsLeft >= 2) {
      for (const a of DARTS) {
        const rest = score - dartValue(a);
        if (rest <= 0) continue;
        for (const f of fin) if (dartValue(f) === rest) return [dartLabel(a), dartLabel(f)];
      }
    }
    if (dartsLeft >= 3) {
      for (const a of DARTS) {
        for (const b of DARTS) {
          const rest = score - dartValue(a) - dartValue(b);
          if (rest <= 0) continue;
          for (const f of fin) if (dartValue(f) === rest) return [dartLabel(a), dartLabel(b), dartLabel(f)];
        }
      }
    }
    return null;
  }

  /* ---------- création ---------- */
  function normSettings(settings) {
    const s = Object.assign({}, SETTINGS_DEFAULT, settings || {});
    s.base = Math.min(1501, Math.max(2, parseInt(s.base, 10) || 501));
    s.rounds = [7, 9, 20].includes(+s.rounds) ? +s.rounds : 7;
    s.lives = Math.min(9, Math.max(1, parseInt(s.lives, 10) || 3));
    s.legs = Math.min(11, Math.max(1, parseInt(s.legs, 10) || 1));
    s.sets = Math.min(7, Math.max(1, parseInt(s.sets, 10) || 1));
    s.doubleOut = !!s.doubleOut; s.doubleIn = !!s.doubleIn;
    if (!['x01', 'cricket'].includes(s.mode)) { s.legs = 1; s.sets = 1; }
    return s;
  }

  function freshPlayerLeg(g, p, i) {
    const mode = g.mode;
    p.score = mode === 'x01' ? g.settings.base : mode === 'halve' ? 40 : mode === 'bobs' ? 27 : 0;
    p.progress = 1;
    p.marks = { 15: 0, 16: 0, 17: 0, 18: 0, 19: 0, 20: 0, 25: 0 };
    p.alive = true;
    p.opened = !g.settings.doubleIn; // double-in
    p.killer = false;
    p.lives = g.settings.lives;
    p.visitsLeg = 0;
    p.dartsLeg = 0;
  }

  /**
   * players : tableau de noms ou d'objets {name, profileId}
   */
  function create(settings, players) {
    const st = normSettings(settings);
    const list = (players || []).map(p => typeof p === 'string' ? { name: p } : p)
      .map((p, i) => ({ name: String(p.name || '').trim().slice(0, 24) || 'Joueur ' + (i + 1), profileId: p.profileId || null }))
      .slice(0, 10);
    if (!list.length) throw new Error('Au moins un joueur est nécessaire.');
    if (st.mode === 'killer' && list.length < 2) throw new Error('Killer nécessite au moins deux joueurs.');
    const nums = shuffle([...Array(20)].map((_, i) => i + 1));
    const g = {
      v: 2,
      id: randomId('partie'),
      mode: st.mode,
      settings: st,
      created: new Date().toISOString(),
      players: list.map((p, i) => ({
        name: p.name, profileId: p.profileId,
        killerNumber: nums[i],
        legs: 0, sets: 0,
        stats: { darts: 0, points: 0, visits: 0, busts: 0, t180: 0, t140: 0, t100: 0, bestCheckout: 0, bestVisit: 0, hits: 0, legsWon: 0, first9Points: 0, first9Darts: 0 }
      })),
      current: 0, starter: 0, round: 1, legNo: 1, setNo: 1,
      turn: null,
      history: [],
      lastVisit: null,
      finished: false, winners: [], message: '',
      legOver: null,
      events: [],
      seq: 0
    };
    g.players.forEach((p, i) => freshPlayerLeg(g, p, i));
    newTurn(g, 0);
    return g;
  }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function newTurn(g, idx) {
    g.current = idx;
    g.turn = { player: idx, shots: [], hit: false, bust: false, startScore: g.players[idx].score, types: [], done: false };
  }

  /* ---------- cibles ---------- */
  function target(g) {
    const p = g.players[g.current];
    switch (g.mode) {
      case 'shanghai': return g.round;
      case 'clock': return p.progress > 20 ? 'bull' : p.progress;
      case 'halve': return HALVE[g.round - 1];
      case 'bobs': return g.round > 20 ? 'D25' : 'D' + g.round;
      case 'bermuda': return BERMUDA[g.round - 1];
      default: return null;
    }
  }
  function matchesTarget(t, d) {
    if (d.s === 0) return false;
    if (typeof t === 'number') return d.s === t;
    if (t === 'double') return d.m === 2;
    if (t === 'triple') return d.m === 3;
    if (t === 'bull') return d.s === 25;
    if (t === 'sbull') return d.s === 25 && d.m === 1;
    if (t === 'dbull') return d.s === 25 && d.m === 2;
    if (typeof t === 'string' && t[0] === 'D') return d.m === 2 && d.s === Number(t.slice(1));
    return false;
  }
  function maxRounds(g) {
    switch (g.mode) {
      case 'countup': return 8;
      case 'shanghai': return g.settings.rounds;
      case 'halve': return HALVE.length;
      case 'bobs': return BOBS_ROUNDS;
      case 'bermuda': return BERMUDA.length;
      default: return Infinity;
    }
  }

  /* ---------- fin de partie / legs ---------- */
  function emit(g, type, data) { g.seq++; g.events.push(Object.assign({ type, seq: g.seq }, data || {})); if (g.events.length > 30) g.events.shift(); }

  function finish(g, winners, message) {
    if (g.finished) return;
    g.finished = true;
    g.winners = winners;
    g.message = message || '';
    g.endedAt = new Date().toISOString();
    emit(g, 'match', { winners: winners.slice(), message });
  }

  function legWon(g, idx, how) {
    const p = g.players[idx];
    p.legs++; p.stats.legsWon++;
    const st = g.settings;
    let setWon = false;
    if (p.legs >= st.legs) {
      setWon = true; p.sets++;
      if (p.sets >= st.sets) {
        finish(g, [idx], how);
        return;
      }
    }
    g.legOver = { winner: idx, setWon, message: how };
    emit(g, setWon ? 'set' : 'leg', { player: idx, name: p.name });
  }

  function startNextLeg(g) {
    const lo = g.legOver; if (!lo) return;
    if (lo.setWon) { g.players.forEach(p => { p.legs = 0; }); g.setNo++; g.legNo = 1; } else g.legNo++;
    g.legOver = null;
    g.starter = (g.starter + 1) % g.players.length;
    g.round = 1;
    g.players.forEach((p, i) => freshPlayerLeg(g, p, i));
    newTurn(g, g.starter);
    g.message = '';
    emit(g, 'newleg', { leg: g.legNo, set: g.setNo });
  }

  function rankedWinners(g) {
    const elig = g.players.map((p, i) => ({ p, i })).filter(x => x.p.alive !== false);
    if (!elig.length) return [];
    const val = x => g.mode === 'clock' ? x.p.progress : g.mode === 'killer' ? x.p.lives : x.p.score;
    const top = Math.max(...elig.map(val));
    return elig.filter(x => val(x) === top).map(x => x.i);
  }

  function cricketCheck(g) {
    for (let i = 0; i < g.players.length; i++) {
      const p = g.players[i];
      if (CRICKET.every(n => p.marks[n] >= 3) && g.players.every((q, j) => i === j || p.score >= q.score)) {
        legWon(g, i, 'Toutes les cibles fermées');
        return true;
      }
    }
    return false;
  }

  /* ---------- tir ---------- */
  function canThrow(g) { return g && !g.finished && !g.legOver && g.turn && !g.turn.bust && !g.turn.done && g.turn.shots.length < 3; }

  function throwDart(g, dart) {
    if (!canThrow(g)) return { ok: false, reason: 'volée terminée' };
    if (!validDart(dart)) return { ok: false, reason: 'tir invalide' };
    const d = { s: Number(dart.s), m: Number(dart.m) };
    const p = g.players[g.current];
    const v = dartValue(d);
    g.turn.shots.push(d);
    p.stats.darts++; p.dartsLeg++;
    switch (g.mode) {
      case 'x01': {
        if (!p.opened) {
          if (d.m === 2) p.opened = true; else break;
        }
        const next = p.score - v;
        const bust = next < 0 || (g.settings.doubleOut && next === 1) || (next === 0 && g.settings.doubleOut && d.m !== 2);
        if (bust) {
          p.score = g.turn.startScore;
          g.turn.bust = true;
          g.message = 'BUST';
          emit(g, 'bust', { player: g.current });
        } else {
          p.score = next;
          if (next === 0) {
            const visitPts = g.turn.startScore;
            p.stats.bestCheckout = Math.max(p.stats.bestCheckout, visitPts);
            g.turn.done = true;
            recordVisit(g);
            emit(g, 'checkout', { player: g.current, value: visitPts });
            legWon(g, g.current, 'Checkout ' + visitPts + ' en ' + p.dartsLeg + ' fléchettes');
          }
        }
        break;
      }
      case 'cricket': {
        if (CRICKET.includes(d.s)) {
          const cur = p.marks[d.s];
          const add = d.m;
          const total = cur + add;
          p.marks[d.s] = Math.min(3, total);
          const excess = Math.max(0, total - 3);
          if (excess && g.players.some((op, j) => j !== g.current && op.marks[d.s] < 3)) p.score += excess * d.s;
          p.stats.hits += add;
          if (cricketCheck(g)) { g.turn.done = true; recordVisit(g); }
        }
        break;
      }
      case 'shanghai': {
        if (d.s === g.round) {
          p.score += v; g.turn.hit = true; p.stats.hits++;
          if (!g.turn.types.includes(d.m)) g.turn.types.push(d.m);
          if ([1, 2, 3].every(m => g.turn.types.includes(m))) {
            g.turn.done = true; recordVisit(g);
            emit(g, 'shanghai', { player: g.current });
            finish(g, [g.current], 'SHANGHAI ! Victoire immédiate');
          }
        }
        break;
      }
      case 'clock': {
        const t = p.progress > 20 ? 25 : p.progress;
        if (d.s === t) {
          p.progress++; p.score = p.progress - 1; p.stats.hits++;
          if (p.progress > 21) { g.turn.done = true; recordVisit(g); finish(g, [g.current], 'Tour du cadran bouclé'); }
        }
        break;
      }
      case 'countup': p.score += v; break;
      case 'halve': case 'bermuda': {
        if (matchesTarget(target(g), d)) { p.score += v; g.turn.hit = true; p.stats.hits++; }
        break;
      }
      case 'bobs': {
        if (matchesTarget(target(g), d)) { p.score += v; g.turn.hit = true; p.stats.hits++; }
        break;
      }
      case 'killer': {
        if (d.m !== 2 || d.s === 25 || d.s === 0) break;
        if (d.s === p.killerNumber) {
          if (!p.killer) { p.killer = true; emit(g, 'killer', { player: g.current }); }
          else { loseLife(g, g.current); }
        } else if (p.killer) {
          g.players.forEach((op, i) => { if (i !== g.current && op.alive && op.killerNumber === d.s) loseLife(g, i); });
        }
        const alive = g.players.map((pp, i) => pp.alive ? i : -1).filter(i => i >= 0);
        if (alive.length <= 1) { g.turn.done = true; recordVisit(g); finish(g, alive, 'Dernier survivant'); }
        else if (!p.alive) { g.turn.done = true; }
        break;
      }
    }
    return { ok: true, dart: d };
  }

  function loseLife(g, i) {
    const op = g.players[i];
    op.lives = Math.max(0, op.lives - 1);
    if (op.lives === 0) { op.alive = false; emit(g, 'eliminated', { player: i, name: op.name }); }
    else emit(g, 'life', { player: i, lives: op.lives });
  }

  function visitScore(g) {
    if (g.mode === 'x01') return g.turn.bust ? 0 : g.turn.startScore - g.players[g.turn.player].score;
    if (g.mode === 'cricket') return g.players[g.turn.player].score - g.turn.startScore;
    return g.turn.shots.reduce((a, d) => a + dartValue(d), 0);
  }

  function recordVisit(g) {
    if (g.turn.recorded) return;
    g.turn.recorded = true;
    const p = g.players[g.turn.player];
    const pts = visitScore(g);
    p.stats.visits++;
    p.visitsLeg++;
    if (g.mode === 'x01') {
      p.stats.points += pts;
      if (g.turn.bust) p.stats.busts++;
      if (p.visitsLeg <= 3) { p.stats.first9Points += pts; p.stats.first9Darts += g.turn.shots.length; }
      if (pts === 180) { p.stats.t180++; }
      else if (pts >= 140) p.stats.t140++;
      else if (pts >= 100) p.stats.t100++;
      if (pts >= 100) emit(g, pts === 180 ? '180' : 'ton', { player: g.turn.player, value: pts });
    } else {
      p.stats.points += Math.max(0, pts);
    }
    p.stats.bestVisit = Math.max(p.stats.bestVisit, pts);
    const visit = { player: g.turn.player, name: p.name, darts: g.turn.shots.slice(), score: pts, bust: g.turn.bust, leg: g.legNo, set: g.setNo, round: g.round, remaining: p.score };
    g.history.push(visit);
    if (g.history.length > 400) g.history.shift();
    g.lastVisit = visit;
    emit(g, 'visit', { player: g.turn.player, value: pts, bust: g.turn.bust });
  }

  /* ---------- passage au joueur suivant ---------- */
  function nextTurn(g) {
    if (!g || g.finished) return { ok: false };
    if (g.legOver) { startNextLeg(g); return { ok: true, newLeg: true }; }
    const p = g.players[g.turn.player];
    // compléter la volée par des ratés implicites n'est pas nécessaire : on enregistre tel quel
    recordVisit(g);
    if (['halve', 'bermuda'].includes(g.mode) && !g.turn.hit) { p.score = Math.floor(p.score / 2); emit(g, 'halved', { player: g.turn.player }); }
    if (g.mode === 'bobs') {
      if (!g.turn.hit) { const t = target(g); p.score -= dartValue({ s: Number(t.slice(1)), m: 2 }); }
      if (p.score <= 0) { p.alive = false; emit(g, 'eliminated', { player: g.turn.player, name: p.name }); }
    }
    const n = g.players.length;
    const alive = g.players.map((pp, i) => pp.alive ? i : -1).filter(i => i >= 0);
    if (g.mode === 'bobs' && alive.length === 0) {
      finish(g, [], 'Tous les joueurs sont éliminés');
      return { ok: true };
    }
    if (g.mode === 'killer' && alive.length <= 1) { finish(g, alive, 'Dernier survivant'); return { ok: true }; }
    // joueur suivant vivant
    let idx = g.current;
    for (let k = 0; k < n; k++) {
      idx = (idx + 1) % n;
      if (g.players[idx].alive) break;
    }
    // Une manche se termine quand l'ordre de jeu (compté depuis le joueur qui a commencé) reboucle.
    const rel = j => (j - g.starter + n) % n;
    if (rel(idx) <= rel(g.current)) g.round++;
    if (g.round > maxRounds(g)) {
      g.round = maxRounds(g);
      finish(g, rankedWinners(g), 'Fin des ' + maxRounds(g) + ' manches');
      return { ok: true };
    }
    g.message = '';
    newTurn(g, idx);
    return { ok: true };
  }

  /* ---------- vues ---------- */
  function avg3(st) { return st.darts ? +(st.points / st.darts * 3).toFixed(1) : 0; }
  function scoreLine(g, p) {
    if (g.mode === 'clock') return Math.min(21, p.progress - 1) + '/21';
    if (g.mode === 'killer') return '♥' + p.lives;
    return String(p.score);
  }
  function detailLine(g, p) {
    switch (g.mode) {
      case 'x01': return 'Moy. ' + avg3(p.stats).toFixed(1) + (p.opened ? '' : ' · attend un double');
      case 'cricket': return CRICKET.filter(n => p.marks[n] >= 3).length + '/7 fermés';
      case 'killer': return 'N° ' + p.killerNumber + (p.alive ? (p.killer ? ' · KILLER' : ' · à armer') : ' · ÉLIMINÉ');
      case 'clock': return 'Cible : ' + (p.progress > 20 ? 'Bull' : p.progress);
      case 'bobs': return p.alive ? 'En jeu' : 'ÉLIMINÉ';
      default: return p.stats.visits + ' volée(s)';
    }
  }

  /** Modèle compact envoyé à l'écran TV (aucune donnée de commande). */
  function tvView(g) {
    if (!g) return null;
    const p = g.players[g.current];
    const t = target(g);
    const dartsLeft = g.turn ? 3 - g.turn.shots.length : 3;
    let co = null;
    if (g.mode === 'x01' && p.opened && !g.finished) co = checkout(p.score, dartsLeft, g.settings.doubleOut);
    const ev = g.events.length ? g.events[g.events.length - 1] : null;
    return {
      id: g.id, mode: g.mode, label: modeInfo(g.mode).label,
      sub: g.mode === 'x01' ? g.settings.base + (g.settings.doubleOut ? ' · Double-out' : ' · Sortie simple') : modeInfo(g.mode).subtitle,
      round: g.round, maxRounds: isFinite(maxRounds(g)) ? maxRounds(g) : null,
      legNo: g.legNo, setNo: g.setNo, legs: g.settings.legs, sets: g.settings.sets,
      current: g.current, target: t === null ? null : fmtTarget(t),
      turn: g.turn ? { shots: g.turn.shots.map(dartLabel), total: g.turn.shots.reduce((a, d) => a + dartValue(d), 0), bust: g.turn.bust } : null,
      checkout: co,
      players: g.players.map(pp => ({
        name: pp.name, score: scoreLine(g, pp), detail: detailLine(g, pp),
        legs: pp.legs, sets: pp.sets, alive: pp.alive, avg: avg3(pp.stats),
        marks: g.mode === 'cricket' ? CRICKET.map(n => pp.marks[n]) : null,
        killerNumber: g.mode === 'killer' ? pp.killerNumber : null
      })),
      last: g.lastVisit ? { name: g.lastVisit.name, darts: g.lastVisit.darts.map(dartLabel), score: g.lastVisit.score, bust: g.lastVisit.bust } : null,
      legOver: g.legOver ? { name: g.players[g.legOver.winner].name, setWon: g.legOver.setWon, message: g.legOver.message } : null,
      finished: g.finished, winners: g.winners.map(i => g.players[i].name), message: g.message,
      event: ev ? { type: ev.type, seq: ev.seq, value: ev.value, name: ev.player !== undefined && g.players[ev.player] ? g.players[ev.player].name : (ev.name || null) } : null
    };
  }

  /** Résumé pour l'historique et les statistiques par profil. */
  function summary(g) {
    return {
      id: g.id, mode: g.mode, date: g.endedAt || new Date().toISOString(),
      settings: { base: g.settings.base, legs: g.settings.legs, sets: g.settings.sets, doubleOut: g.settings.doubleOut },
      winners: g.winners.map(i => g.players[i].name),
      players: g.players.map((p, i) => ({
        name: p.name, profileId: p.profileId, won: g.winners.includes(i),
        score: scoreLine(g, p), legs: p.stats.legsWon,
        darts: p.stats.darts, points: p.stats.points, avg: avg3(p.stats),
        t180: p.stats.t180, t140: p.stats.t140, t100: p.stats.t100, bestCheckout: p.stats.bestCheckout, bestVisit: p.stats.bestVisit, busts: p.stats.busts
      }))
    };
  }

  return {
    ORDER, CRICKET, HALVE, BERMUDA, MODES, SETTINGS_DEFAULT,
    create, throwDart, nextTurn, target, matchesTarget, maxRounds, checkout, canThrow,
    dartValue, dartLabel, validDart, modeInfo, fmtTarget, scoreLine, detailLine, avg3, tvView, summary, randomId, normSettings
  };
});
