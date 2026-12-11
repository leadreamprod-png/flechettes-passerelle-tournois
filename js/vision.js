/* OCHE — détection des fléchettes par la caméra (expérimental).
 * Principe : calibration par 4 points (bord extérieur du double, au milieu des secteurs 20, 6, 3 et 11)
 * → homographie image → cible ; détection par différence d'images entre deux états stables ;
 * pointe = extrémité la plus fine de la tache (le fût est fin, l'empennage est large).
 * Fonctions pures, testées sous Node (tests/vision.test.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OcheVision = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  // Dimensions réglementaires (mm, rayons)
  const R = { bull: 6.35, obull: 15.9, tIn: 99, tOut: 107, dIn: 162, dOut: 170 };
  const CALIB_BOARD = [[0, -170], [170, 0], [0, 170], [-170, 0]]; // 20, 6, 3, 11

  /* ---------- géométrie ---------- */
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  /** Homographie qui envoie src[i] → dst[i] (4 paires). */
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const h = solve(A, b);
    return h ? h.concat([1]) : null;
  }
  function apply(H, x, y) { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }
  /** Calibration à partir des 4 points touchés (coordonnées normalisées 0..1 de l'image). */
  function calibrate(imgPts) {
    const toBoard = homography(imgPts, CALIB_BOARD), toImg = homography(CALIB_BOARD, imgPts);
    if (!toBoard || !toImg) return null;
    // contrôle de cohérence : les 4 points doivent former un quadrilatère convexe non dégénéré
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = imgPts[i], b = imgPts[(i + 1) % 4], c = imgPts[(i + 2) % 4];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cr) < 1e-4) return null;
      if (sign && Math.sign(cr) !== sign) return null;
      sign = Math.sign(cr);
    }
    return { toBoard, toImg, points: imgPts.map(p => p.slice()) };
  }
  /** Score d'un point de la cible (mm, x vers la droite, y vers le bas, origine au centre). */
  function scoreAt(x, y) {
    const r = Math.hypot(x, y);
    if (r <= R.bull) return { s: 25, m: 2 };
    if (r <= R.obull) return { s: 25, m: 1 };
    if (r > R.dOut) return { s: 0, m: 1 };
    let th = Math.atan2(x, -y) * 180 / Math.PI; if (th < 0) th += 360;
    const n = ORDER[Math.floor(((th + 9) % 360) / 18)];
    const m = r >= R.dIn ? 2 : (r >= R.tIn && r <= R.tOut) ? 3 : 1;
    return { s: n, m };
  }
  /** Contour de la cible projeté dans l'image (pour l'affichage de contrôle). */
  function outline(cal, steps) {
    steps = steps || 48;
    const ring = rad => { const pts = []; for (let i = 0; i <= steps; i++) { const a = i / steps * 2 * Math.PI; pts.push(apply(cal.toImg, rad * Math.sin(a), -rad * Math.cos(a))); } return pts; };
    const wires = [];
    for (let i = 0; i < 20; i++) { const a = (i * 18 - 9) * Math.PI / 180; wires.push([apply(cal.toImg, R.obull * Math.sin(a), -R.obull * Math.cos(a)), apply(cal.toImg, R.dOut * Math.sin(a), -R.dOut * Math.cos(a))]); }
    return { rings: [R.obull, R.tIn, R.tOut, R.dIn, R.dOut].map(ring), wires };
  }

  /* ---------- traitement d'image ---------- */
  /** RGBA → niveaux de gris flous (Float32Array w*h). */
  function gray(rgba, w, h) {
    const g = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += g[yy * w + xx]; c++; } }
      out[y * w + x] = s / c;
    }
    return out;
  }
  /** RGBA → RVB flou (Float32Array w*h*3), utilisé pour comparer les couleurs. */
  function rgb(rgba, w, h) {
    const out = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const k = (yy * w + xx) * 4; r += rgba[k]; g += rgba[k + 1]; b += rgba[k + 2]; c++; } }
      const o = (y * w + x) * 3; out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c;
    }
    return out;
  }
  /** Différence moyenne (mesure de mouvement), compensée en luminosité globale. */
  function motion(a, b) {
    let m = 0, d = 0; for (let i = 0; i < a.length; i++) m += b[i] - a[i]; m /= a.length;
    for (let i = 0; i < a.length; i++) d += Math.abs(b[i] - a[i] - m);
    return d / a.length;
  }
  /** Taches de changement entre deux images stables (a, b : RVB de rgb()).
   *  Différence de couleur compensée de la dérive globale de chaque canal, puis
   *  dilatation de 2 px pour recoller les morceaux d'une même fléchette. */
  function blobs(a, b, w, h, opts) {
    opts = opts || {};
    const thr = opts.threshold || 60, minArea = opts.minArea || 10, mask = opts.mask || null, n = w * h;
    const mean = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) mean[c] += b[i * 3 + c] - a[i * 3 + c];
    mean[0] /= n; mean[1] /= n; mean[2] /= n;
    const raw = new Uint8Array(n); let total = 0;
    for (let i = 0; i < n; i++) {
      if (mask && !mask[i]) continue;
      const d = Math.abs(b[i * 3] - a[i * 3] - mean[0]) + Math.abs(b[i * 3 + 1] - a[i * 3 + 1] - mean[1]) + Math.abs(b[i * 3 + 2] - a[i * 3 + 2] - mean[2]);
      if (d > thr) { raw[i] = 1; total++; }
    }
    const on = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!raw[y * w + x]) continue;
      for (let dy = -2; dy <= 2; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -2; dx <= 2; dx++) { const xx = x + dx; if (xx >= 0 && xx < w) on[yy * w + xx] = 1; } }
    }
    const seen = new Uint8Array(n), list = [];
    for (let i = 0; i < n; i++) {
      if (!on[i] || seen[i]) continue;
      const px = [], st = [i]; seen[i] = 1; let rawCount = 0;
      while (st.length) {
        const k = st.pop();
        if (raw[k]) { px.push(k); rawCount++; }
        const x = k % w, y = (k - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const kk = yy * w + xx; if (on[kk] && !seen[kk]) { seen[kk] = 1; st.push(kk); }
        }
      }
      if (rawCount >= minArea) list.push(px);
    }
    list.sort((p, q) => q.length - p.length);
    return { blobs: list, changed: total, ratio: total / n };
  }
  /** Pointe d'une tache allongée : extrémité la plus fine selon l'axe principal. */
  function tipOf(px, w) {
    const n = px.length; let mx = 0, my = 0;
    const X = new Float32Array(n), Y = new Float32Array(n);
    for (let i = 0; i < n; i++) { X[i] = px[i] % w; Y[i] = (px[i] - X[i]) / w; mx += X[i]; my += Y[i]; }
    mx /= n; my /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const dx = X[i] - mx, dy = Y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
    let lo = Infinity, hi = -Infinity;
    const t = new Float32Array(n);
    for (let i = 0; i < n; i++) { t[i] = (X[i] - mx) * ux + (Y[i] - my) * uy; if (t[i] < lo) lo = t[i]; if (t[i] > hi) hi = t[i]; }
    const len = hi - lo, band = Math.max(1.5, len * 0.18);
    let cLo = 0, cHi = 0, sxLo = 0, syLo = 0, sxHi = 0, syHi = 0;
    // largeur moyenne près de chaque extrémité + point le plus extrême
    let pLo = null, pHi = null;
    for (let i = 0; i < n; i++) {
      if (t[i] <= lo + band) { cLo++; sxLo += X[i]; syLo += Y[i]; }
      if (t[i] >= hi - band) { cHi++; sxHi += X[i]; syHi += Y[i]; }
      if (t[i] === lo) pLo = [X[i], Y[i]];
      if (t[i] === hi) pHi = [X[i], Y[i]];
    }
    const elong = len / Math.max(1, Math.sqrt(n));
    const tipLow = cLo <= cHi;
    const tip = tipLow ? pLo : pHi;
    return { tip, center: [mx, my], length: len, elongation: elong, confident: elong > 1.6 && Math.abs(cLo - cHi) / Math.max(cLo, cHi) > 0.25 };
  }

  /* ---------- automate de détection ---------- */
  /**
   * Détecteur alimenté image par image. Événements renvoyés par feed() :
   *  {type:'dart', dart:{s,m}, tip:[x,y] (0..1), confident}
   *  {type:'cleared'}  (fléchettes retirées : la cible ressemble de nouveau à la référence vide)
   *  {type:'moving'} / {type:'stable'}
   */
  function Detector(opts) {
    this.o = Object.assign({ motionThr: 3.2, stableFrames: 5, threshold: 60, minArea: 10, maxRatio: 0.12, clearRatio: 0.0015 }, opts || {});
    this.w = 0; this.h = 0; this.prev = null; this.ref = null; this.empty = null; this.stable = 0; this.moving = false; this.cal = null; this.mask = null;
  }
  Detector.prototype.setCalibration = function (cal) { this.cal = cal; this.mask = null; };
  Detector.prototype._mask = function () {
    if (this.mask || !this.cal) return this.mask;
    // zone utile : la cible agrandie de 15 % (on ignore le reste de la pièce)
    const m = new Uint8Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const [bx, by] = apply(this.cal.toBoard, (x + 0.5) / this.w, (y + 0.5) / this.h);
      if (Math.hypot(bx, by) < R.dOut * 1.6) m[y * this.w + x] = 1;
    }
    return (this.mask = m);
  };
  Detector.prototype.reset = function () { this.ref = null; this.empty = null; this.stable = 0; };
  Detector.prototype.feed = function (rgba, w, h) {
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.prev = null; this.ref = null; this.empty = null; this.mask = null; }
    const g = gray(rgba, w, h), c = rgb(rgba, w, h);
    const ev = [];
    if (!this.prev) { this.prev = g; return ev; }
    const mo = motion(this.prev, g);
    this.prev = g;
    if (mo > this.o.motionThr) { if (!this.moving) ev.push({ type: 'moving' }); this.moving = true; this.stable = 0; return ev; }
    this.stable++;
    if (this.stable !== this.o.stableFrames) return ev;
    this.moving = false; ev.push({ type: 'stable' });
    if (!this.ref) { this.ref = c; this.empty = c; return ev; }
    const mask = this._mask();
    // 1) fléchettes retirées ? (l'image redevient proche de la cible vide)
    if (this.empty && this.ref !== this.empty) {
      const e = blobs(this.empty, c, w, h, { threshold: this.o.threshold, minArea: this.o.minArea, mask });
      if (e.blobs.length === 0 || e.ratio < this.o.clearRatio) { this.ref = c; this.empty = c; ev.push({ type: 'cleared' }); return ev; }
    }
    // 2) nouvelle fléchette depuis la dernière image stable
    const d = blobs(this.ref, c, w, h, { threshold: this.o.threshold, minArea: this.o.minArea, mask });
    if (!d.blobs.length) return ev;
    if (d.ratio > this.o.maxRatio) { this.ref = c; ev.push({ type: 'scene' }); return ev; } // grosse perturbation (main, personne) : on se recale
    const t = tipOf(d.blobs[0], w);
    this.ref = c;
    if (!t.tip) return ev;
    const tip = [(t.tip[0] + 0.5) / w, (t.tip[1] + 0.5) / h];
    let dart = null;
    if (this.cal) { const [bx, by] = apply(this.cal.toBoard, tip[0], tip[1]); dart = scoreAt(bx, by); dart.board = [bx, by]; }
    ev.push({ type: 'dart', dart, tip, confident: t.confident });
    return ev;
  };

  return { R, ORDER, CALIB_BOARD, homography, apply, calibrate, scoreAt, outline, gray, rgb, motion, blobs, tipOf, Detector };
});
