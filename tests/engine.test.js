// Tests des règles — exécuter : node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

const S = (n) => ({ s: n, m: 1 }), D = (n) => ({ s: n, m: 2 }), T = (n) => ({ s: n, m: 3 }), MISS = { s: 0, m: 1 };
function visit(g, darts) { darts.forEach(d => E.throwDart(g, d)); E.nextTurn(g); }

test('X01 501 : score, bust sous zéro, bust à 1 en double-out, checkout sur double', () => {
  const g = E.create({ mode: 'x01', base: 501, doubleOut: true }, ['A', 'B']);
  visit(g, [T(20), T(20), T(20)]);
  assert.equal(g.players[0].score, 321);
  assert.equal(g.players[0].stats.t180, 1);
  assert.equal(g.current, 1);
  // B descend à 40 puis bust
  g.players[1].score = 40; g.turn.startScore = 40;
  E.throwDart(g, T(20));
  assert.equal(g.turn.bust, true);
  assert.equal(g.players[1].score, 40, 'score restauré après bust');
  assert.equal(E.throwDart(g, S(1)).ok, false, 'aucun tir après bust');
  E.nextTurn(g);
  // A à 32 : S31 impossible, on teste bust à 1
  g.players[0].score = 32; g.turn.startScore = 32;
  E.throwDart(g, S(20)); E.throwDart(g, S(11));
  assert.equal(g.turn.bust, true, 'reste 1 en double-out = bust');
  E.nextTurn(g); E.nextTurn(g);
  g.players[0].score = 32; g.turn.startScore = 32;
  E.throwDart(g, S(16)); // reste 16
  E.throwDart(g, S(16)); // finir sur simple = bust
  assert.equal(g.turn.bust, true);
  E.nextTurn(g); E.nextTurn(g);
  g.players[0].score = 32; g.turn.startScore = 32;
  E.throwDart(g, D(16));
  assert.equal(g.finished, true);
  assert.deepEqual(g.winners, [0]);
  assert.equal(g.players[0].stats.bestCheckout, 32);
});

test('X01 sortie simple : finir sur un simple est valide', () => {
  const g = E.create({ mode: 'x01', base: 301, doubleOut: false }, ['A']);
  g.players[0].score = 20; g.turn.startScore = 20;
  E.throwDart(g, S(20));
  assert.equal(g.finished, true);
});

test('X01 double-in : rien ne compte avant un double', () => {
  const g = E.create({ mode: 'x01', base: 301, doubleIn: true }, ['A']);
  E.throwDart(g, T(20));
  assert.equal(g.players[0].score, 301);
  E.throwDart(g, D(10));
  assert.equal(g.players[0].score, 281);
  E.throwDart(g, S(1));
  assert.equal(g.players[0].score, 280);
});

test('X01 legs et sets : 2 legs gagnants, alternance du joueur qui commence', () => {
  const g = E.create({ mode: 'x01', base: 301, legs: 2, sets: 1 }, ['A', 'B']);
  g.players[0].score = 40; g.turn.startScore = 40;
  E.throwDart(g, D(20));
  assert.equal(g.finished, false);
  assert.ok(g.legOver);
  assert.equal(g.players[0].legs, 1);
  E.nextTurn(g); // lance le leg suivant
  assert.equal(g.legNo, 2);
  assert.equal(g.current, 1, 'B commence le leg 2');
  assert.equal(g.players[0].score, 301);
  g.players[1].score = 50; g.turn.startScore = 50;
  E.throwDart(g, D(25));
  assert.equal(g.players[1].legs, 1);
  E.nextTurn(g);
  assert.equal(g.current, 0);
  g.players[0].score = 2; g.turn.startScore = 2;
  E.throwDart(g, D(1));
  assert.equal(g.finished, true);
  assert.deepEqual(g.winners, [0]);
});

test('X01 sets : set gagné remet les legs à zéro', () => {
  const g = E.create({ mode: 'x01', base: 301, legs: 1, sets: 2 }, ['A', 'B']);
  g.players[0].score = 40; g.turn.startScore = 40; E.throwDart(g, D(20));
  assert.equal(g.legOver.setWon, true);
  E.nextTurn(g);
  assert.equal(g.setNo, 2);
  assert.equal(g.players[0].legs, 0);
  assert.equal(g.players[0].sets, 1);
});

test('Checkouts', () => {
  assert.deepEqual(E.checkout(170, 3, true), ['T20', 'T20', 'Bull']);
  assert.equal(E.checkout(169, 3, true), null);
  assert.equal(E.checkout(159, 3, true), null);
  assert.deepEqual(E.checkout(40, 1, true), ['D20']);
  assert.deepEqual(E.checkout(50, 1, true), ['Bull']);
  assert.equal(E.checkout(41, 1, true), null);
  assert.equal(E.checkout(1, 3, true), null);
  const c = E.checkout(100, 2, true);
  assert.ok(c && c.length === 2);
  assert.equal(E.dartValue({ s: 20, m: 3 }) + 40, 100);
  // vérification exhaustive : toute suggestion totalise le score et finit sur un double
  const val = l => l === 'Bull' ? 50 : l === '25' ? 25 : ({ S: 1, D: 2, T: 3 })[l[0]] * Number(l.slice(1));
  for (let s = 2; s <= 170; s++) {
    const co = E.checkout(s, 3, true);
    if (co) {
      assert.equal(co.reduce((a, l) => a + val(l), 0), s, 'somme ' + s);
      assert.ok(co[co.length - 1][0] === 'D' || co[co.length - 1] === 'Bull', 'fin double ' + s);
    }
  }
  const bogeys = [];
  for (let s = 2; s <= 170; s++) if (!E.checkout(s, 3, true)) bogeys.push(s);
  assert.deepEqual(bogeys, [159, 162, 163, 165, 166, 168, 169]);
});

test('Cricket : fermeture, points sur numéros ouverts chez l’adversaire, victoire', () => {
  const g = E.create({ mode: 'cricket' }, ['A', 'B']);
  E.throwDart(g, T(20)); E.throwDart(g, T(20));
  assert.equal(g.players[0].marks[20], 3);
  assert.equal(g.players[0].score, 60);
  E.nextTurn(g);
  E.throwDart(g, T(20));
  assert.equal(g.players[1].marks[20], 3);
  E.throwDart(g, S(20));
  assert.equal(g.players[1].score, 0, 'pas de points sur un numéro fermé par tous');
  E.nextTurn(g);
  // A ferme tout
  [19, 18, 17, 16, 15].forEach(n => { g.players[0].marks[n] = 3; });
  E.throwDart(g, D(25)); E.throwDart(g, S(25));
  assert.equal(g.finished, true);
  assert.deepEqual(g.winners, [0]);
});

test('Cricket : tout fermé mais score inférieur = pas de victoire', () => {
  const g = E.create({ mode: 'cricket' }, ['A', 'B']);
  g.players[1].score = 100;
  [20, 19, 18, 17, 16, 15].forEach(n => { g.players[0].marks[n] = 3; });
  E.throwDart(g, D(25)); E.throwDart(g, S(25));
  assert.equal(g.finished, false);
});

test('Shanghai : points sur le numéro de la manche et victoire S+D+T', () => {
  const g = E.create({ mode: 'shanghai', rounds: 7 }, ['A', 'B']);
  E.throwDart(g, S(1)); E.throwDart(g, T(2)); E.throwDart(g, D(1));
  assert.equal(g.players[0].score, 3);
  E.nextTurn(g); visit(g, [MISS]);
  assert.equal(g.round, 2);
  E.throwDart(g, T(2)); E.throwDart(g, S(2)); E.throwDart(g, D(2));
  assert.equal(g.finished, true);
  assert.match(g.message, /SHANGHAI/);
});

test('Shanghai : fin après N manches, meilleur score gagne', () => {
  const g = E.create({ mode: 'shanghai', rounds: 7 }, ['A', 'B']);
  for (let r = 1; r <= 7; r++) { visit(g, [S(r)]); visit(g, [MISS]); }
  assert.equal(g.finished, true);
  assert.deepEqual(g.winners, [0]);
  assert.equal(g.players[0].score, 28);
});

test('Tour du cadran : progression 1 → 20 → Bull', () => {
  const g = E.create({ mode: 'clock' }, ['A']);
  for (let n = 1; n <= 20; n++) E.throwDart(g, S(n)) && (g.turn.shots.length === 3 ? E.nextTurn(g) : 0);
  assert.equal(g.players[0].progress, 21);
  assert.equal(E.target(g), 'bull');
  if (!E.canThrow(g)) E.nextTurn(g);
  E.throwDart(g, S(25));
  assert.equal(g.finished, true);
});

test('Count Up : 8 manches', () => {
  const g = E.create({ mode: 'countup' }, ['A', 'B']);
  for (let r = 0; r < 8; r++) { visit(g, [T(20), T(20), T(20)]); visit(g, [S(1)]); }
  assert.equal(g.finished, true);
  assert.equal(g.players[0].score, 1440);
  assert.deepEqual(g.winners, [0]);
});

test('Halve-It : départ 40, cible ratée = divisé par deux, cibles spéciales', () => {
  const g = E.create({ mode: 'halve' }, ['A']);
  assert.equal(g.players[0].score, 40);
  visit(g, [S(15)]); // manche 1 : 15
  assert.equal(g.players[0].score, 55);
  visit(g, [S(1)]); // manche 2 : 16 raté
  assert.equal(g.players[0].score, 27);
  assert.equal(E.target(g), 'double');
  visit(g, [D(5)]);
  assert.equal(g.players[0].score, 37);
  for (let i = 0; i < 6; i++) visit(g, [MISS]);
  assert.equal(g.finished, true);
});

test('Bermuda : 13 manches, Bull extérieur puis Bull 50', () => {
  const g = E.create({ mode: 'bermuda' }, ['A']);
  for (let i = 0; i < 11; i++) visit(g, [MISS]);
  assert.equal(E.target(g), 'sbull');
  E.throwDart(g, D(25)); // ne compte pas pour la cible 25 simple
  assert.equal(g.turn.hit, false);
  E.throwDart(g, S(25));
  assert.equal(g.turn.hit, true);
  E.nextTurn(g);
  assert.equal(E.target(g), 'dbull');
  visit(g, [D(25)]);
  assert.equal(g.finished, true);
});

test('Bob’s 27 : touches, pénalité, élimination, comptage des manches avec joueur éliminé', () => {
  const g = E.create({ mode: 'bobs' }, ['A', 'B']);
  assert.equal(E.target(g), 'D1');
  visit(g, [D(1), D(1), MISS]);
  assert.equal(g.players[0].score, 31);
  visit(g, [MISS, MISS, MISS]);
  assert.equal(g.players[1].score, 25);
  assert.equal(g.round, 2);
  // A s'élimine
  g.players[0].score = 2;
  visit(g, [MISS]); // D2 raté : -4
  assert.equal(g.players[0].alive, false);
  assert.equal(g.current, 1);
  visit(g, [D(2)]);
  assert.equal(g.round, 3, 'la manche avance même si le premier joueur est éliminé');
  assert.equal(g.current, 1);
  visit(g, [D(3)]);
  assert.equal(g.round, 4);
});

test('Bob’s 27 : 21 manches dont Double Bull', () => {
  const g = E.create({ mode: 'bobs' }, ['A']);
  for (let r = 1; r <= 20; r++) visit(g, [D(r)]);
  assert.equal(E.target(g), 'D25');
  visit(g, [D(25)]);
  assert.equal(g.finished, true);
  assert.equal(g.players[0].score, 27 + 2 * 210 + 50);
});

test('Killer : armement, attaque, élimination, dernier survivant', () => {
  const g = E.create({ mode: 'killer', lives: 2 }, ['A', 'B']);
  const a = g.players[0], b = g.players[1];
  E.throwDart(g, D(b.killerNumber));
  assert.equal(b.lives, 2, 'pas d’attaque avant d’être Killer');
  E.throwDart(g, D(a.killerNumber));
  assert.equal(a.killer, true);
  E.throwDart(g, D(b.killerNumber));
  assert.equal(b.lives, 1);
  E.nextTurn(g);
  E.nextTurn(g);
  E.throwDart(g, D(b.killerNumber));
  assert.equal(b.alive, false);
  assert.equal(g.finished, true);
  assert.deepEqual(g.winners, [0]);
});

test('Killer : refuse 1 joueur', () => {
  assert.throws(() => E.create({ mode: 'killer' }, ['Solo']));
});

test('Saisie invalide refusée', () => {
  const g = E.create({ mode: 'x01' }, ['A']);
  for (const d of [{ s: 21, m: 1 }, { s: 25, m: 3 }, { s: 0, m: 2 }, { s: -1, m: 1 }, { s: 5, m: 4 }, { s: 'x', m: 1 }, null]) {
    assert.equal(E.throwDart(g, d).ok, false, JSON.stringify(d));
  }
  E.throwDart(g, S(1)); E.throwDart(g, S(1)); E.throwDart(g, S(1));
  assert.equal(E.throwDart(g, S(1)).ok, false, 'max 3 fléchettes');
  assert.equal(g.players[0].score, 498);
});

test('1 à 10 joueurs, noms tronqués et vides remplacés', () => {
  const names = Array.from({ length: 12 }, (_, i) => i === 3 ? '   ' : 'P' + i);
  const g = E.create({ mode: 'countup' }, names);
  assert.equal(g.players.length, 10);
  assert.equal(g.players[3].name, 'Joueur 4');
});

test('Annulation par instantané JSON (comme l’app)', () => {
  const g = E.create({ mode: 'x01', base: 301 }, ['A', 'B']);
  const snap = JSON.stringify(g);
  E.throwDart(g, T(20));
  const back = JSON.parse(snap);
  assert.equal(back.players[0].score, 301);
  assert.equal(back.turn.shots.length, 0);
});

test('Vue TV : pas de commandes, contient joueurs, checkout, dernière volée', () => {
  const g = E.create({ mode: 'x01', base: 501 }, ['A', 'B']);
  visit(g, [T(20), T(19), S(1)]);
  g.players[1].score = 100; g.turn.startScore = 100;
  const v = E.tvView(g);
  assert.equal(v.players.length, 2);
  assert.equal(v.last.score, 118);
  assert.deepEqual(v.checkout, ['T20', 'D20']);
  assert.equal(JSON.stringify(v).includes('undo'), false);
  assert.ok(JSON.stringify(v).length < 4000);
});

test('Résumé de partie pour statistiques', () => {
  const g = E.create({ mode: 'x01', base: 301 }, [{ name: 'A', profileId: 'p1' }]);
  g.players[0].score = 60; g.turn.startScore = 60;
  E.throwDart(g, S(20)); E.throwDart(g, D(20));
  const s = E.summary(g);
  assert.equal(s.players[0].profileId, 'p1');
  assert.equal(s.players[0].won, true);
  assert.equal(s.players[0].bestCheckout, 60);
});
