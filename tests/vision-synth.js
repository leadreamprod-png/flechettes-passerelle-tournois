// Générateur d'images synthétiques : cible vue en perspective + fléchettes.
const V = require('../js/vision.js');
/* --------- générateur d'images synthétiques --------- */
const W = +process.env.SYNTH_W || 240, H = +process.env.SYNTH_H || 320;
const VIEW = [[0.55, 0.16], [0.88, 0.50], [0.53, 0.86], [0.20, 0.48]]; // perspective oblique (téléphone sur le côté)
const CAL = V.calibrate(VIEW);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function board(noiseSeed) {
  const img = new Uint8ClampedArray(W * H * 4), r = rng(noiseSeed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [bx, by] = V.apply(CAL.toBoard, (x + .5) / W, (y + .5) / H);
    const rr = Math.hypot(bx, by);
    let c;
    if (rr > 225) c = [150, 145, 140];
    else if (rr > 170) c = [25, 25, 25];
    else { const sc = V.scoreAt(bx, by), even = V.ORDER.indexOf(sc.s) % 2 === 0; c = sc.s === 25 ? (sc.m === 2 ? [200, 40, 40] : [30, 150, 90]) : sc.m === 1 ? (even ? [30, 30, 30] : [230, 220, 200]) : (even ? [200, 40, 40] : [30, 150, 90]); }
    const n = (r() - .5) * 6, k = (y * W + x) * 4;
    img[k] = c[0] + n; img[k + 1] = c[1] + n; img[k + 2] = c[2] + n; img[k + 3] = 255;
  }
  return img;
}
function drawDart(img, tipMm, dir, color) {
  const [tx, ty] = V.apply(CAL.toImg, tipMm[0], tipMm[1]);
  const K = W / 240, px = tx * W, py = ty * H, L = 46 * K;
  for (let s = 0; s <= L; s += 0.5) {
    const cx = px + dir[0] * s, cy = py + dir[1] * s;
    const half = s < 30 * K ? 0.9 * K : 4.5 * K; // fût fin puis empennage large
    for (let a = -half; a <= half; a += 0.5) {
      const x = Math.round(cx - dir[1] * a), y = Math.round(cy + dir[0] * a);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const k = (y * W + x) * 4; img[k] = color[0]; img[k + 1] = color[1]; img[k + 2] = color[2];
    }
  }
}
function hand(img) { const out = new Uint8ClampedArray(img); for (let y = Math.round(H * .31); y < Math.round(H * .81); y++) for (let x = Math.round(W * .25); x < Math.round(W * .83); x++) { const k = (y * W + x) * 4; out[k] = 210; out[k + 1] = 160; out[k + 2] = 130; } return out; }
function run(det, frames) { const ev = []; frames.forEach(f => ev.push(...det.feed(f, W, H))); return ev; }
const still = (img, n) => Array.from({ length: n }, () => img);
const norm = d => { const v = Math.hypot(d[0], d[1]); return [d[0] / v, d[1] / v]; };

module.exports = { W, H, VIEW, CAL, rng, board, drawDart, hand, run, still, norm };
