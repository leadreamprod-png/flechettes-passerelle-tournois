// Tests de la détection caméra sur images synthétiques (cible vue en perspective).
// Ce qui est vérifié : géométrie, calibration, chaîne de détection. Ce qui ne l'est pas :
// la précision sur une vraie cible (éclairage, ombres, angle réel) → test matériel.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/vision.js');

test('Score d’un point : secteurs, simple/double/triple, bulls, hors cible', () => {
  assert.deepEqual(V.scoreAt(0, 0), { s: 25, m: 2 });
  assert.deepEqual(V.scoreAt(0, -10), { s: 25, m: 1 });
  assert.deepEqual(V.scoreAt(0, -103), { s: 20, m: 3 });
  assert.deepEqual(V.scoreAt(0, -165), { s: 20, m: 2 });
  assert.deepEqual(V.scoreAt(0, -130), { s: 20, m: 1 });
  assert.deepEqual(V.scoreAt(103, 0), { s: 6, m: 3 });
  assert.deepEqual(V.scoreAt(0, 103), { s: 3, m: 3 });
  assert.deepEqual(V.scoreAt(-103, 0), { s: 11, m: 3 });
  assert.deepEqual(V.scoreAt(0, -175), { s: 0, m: 1 });
  // 1 est juste à droite du 20 (secteur centré à 18°)
  const a = 18 * Math.PI / 180;
  assert.deepEqual(V.scoreAt(130 * Math.sin(a), -130 * Math.cos(a)), { s: 1, m: 1 });
});

test('Homographie : aller-retour exact et calibration refusée si points dégénérés', () => {
  const pts = [[0.52, 0.12], [0.86, 0.47], [0.50, 0.90], [0.17, 0.49]];
  const cal = V.calibrate(pts);
  assert.ok(cal);
  V.CALIB_BOARD.forEach((b, i) => {
    const [x, y] = V.apply(cal.toBoard, pts[i][0], pts[i][1]);
    assert.ok(Math.abs(x - b[0]) < 1e-6 && Math.abs(y - b[1]) < 1e-6);
    const [u, v] = V.apply(cal.toImg, b[0], b[1]);
    assert.ok(Math.abs(u - pts[i][0]) < 1e-9 && Math.abs(v - pts[i][1]) < 1e-9);
  });
  assert.equal(V.calibrate([[0.1, 0.1], [0.2, 0.2], [0.3, 0.3], [0.4, 0.4]]), null, 'points alignés');
  assert.equal(V.calibrate([[0.5, 0.1], [0.5, 0.9], [0.9, 0.5], [0.1, 0.5]]), null, 'ordre croisé');
});

const { W, H, CAL, rng, board, drawDart, hand, run, still, norm } = require('./vision-synth.js');

test('Chaîne complète : 4 fléchettes successives (cible déjà garnie) détectées, retrait détecté', () => {
  const det = new V.Detector(); det.setCalibration(CAL);
  let img = board(1);
  run(det, still(img, 8));
  const targets = [[0, -103], [100, 30], [-2, 3], [-140, -60]].map(([x, y]) => { const w = V.scoreAt(x, y); return [x, y, w.s, w.m]; });
  assert.deepEqual(targets.map(t => t[2] + 'x' + t[3]), ['20x3', '10x3', '25x2', '14x1']);
  const got = [];
  targets.forEach(([x, y], i) => {
    const next = new Uint8ClampedArray(img);
    drawDart(next, [x, y], norm([0.55, -0.83]), [40 + i * 60, 90, 230]);
    const ev = run(det, [hand(img), hand(img), ...still(next, 8)]);
    const d = ev.find(e => e.type === 'dart');
    assert.ok(d, 'fléchette ' + (i + 1) + ' détectée');
    got.push(d.dart);
    img = next;
  });
  assert.deepEqual(got.map(d => [d.s, d.m]), targets.map(t => [t[2], t[3]]));
  const ev = run(det, [hand(img), hand(img), ...still(board(1), 8)]);
  assert.ok(ev.some(e => e.type === 'cleared'), 'retrait détecté');
});

test('Précision sur 200 lancers aléatoires (synthétique, hors fils ±3 mm)', () => {
  const r = rng(42);
  let ok = 0, total = 0, detected = 0;
  const misses = [];
  for (let i = 0; i < 200; i++) {
    const rad = r() * 168, ang = r() * 2 * Math.PI;
    const x = rad * Math.sin(ang), y = -rad * Math.cos(ang);
    // éviter les fils (limites d'anneaux et de secteurs) où même un humain hésite
    const near = [V.R.bull, V.R.obull, V.R.tIn, V.R.tOut, V.R.dIn, V.R.dOut].some(b => Math.abs(rad - b) < 3);
    const th = ((Math.atan2(x, -y) * 180 / Math.PI) + 369) % 18;
    if (near || (rad > 20 && (th < 1.5 || th > 16.5))) continue;
    total++;
    const det = new V.Detector(); det.setCalibration(CAL);
    const base = board(i + 7); run(det, still(base, 7));
    const next = new Uint8ClampedArray(base);
    const dir = norm([r() * 1.2 - 0.6, -0.6 - r() * 0.4]);
    drawDart(next, [x, y], dir, [20 + r() * 60, 60 + r() * 120, 200]);
    const ev = run(det, [hand(base), ...still(next, 7)]);
    const d = ev.find(e => e.type === 'dart');
    if (!d) continue;
    detected++;
    const want = V.scoreAt(x, y);
    if (d.dart.s === want.s && d.dart.m === want.m) ok++; else misses.push(`${want.s}x${want.m}→${d.dart.s}x${d.dart.m}`);
  }
  const rate = ok / total;
  console.log(`    précision synthétique : ${ok}/${total} (${(rate * 100).toFixed(1)} %), détectées ${detected}/${total}` + (misses.length ? ' · erreurs : ' + misses.slice(0, 8).join(', ') : ''));
  assert.ok(rate >= 0.9, 'précision synthétique ' + rate);
});

test('Changement de lumière global ignoré, personne devant la cible ignorée', () => {
  const det = new V.Detector(); det.setCalibration(CAL);
  const img = board(3); run(det, still(img, 8));
  const brighter = new Uint8ClampedArray(img); for (let k = 0; k < brighter.length; k += 4) { brighter[k] += 20; brighter[k + 1] += 20; brighter[k + 2] += 20; }
  const ev = run(det, still(brighter, 8));
  assert.ok(!ev.some(e => e.type === 'dart'), 'pas de fausse fléchette sur variation de lumière');
  const ev2 = run(det, [hand(brighter), ...still(hand(brighter), 8)]);
  assert.ok(!ev2.some(e => e.type === 'dart'), 'pas de fléchette pour une grosse perturbation');
});
