// Fabrique une vidéo .y4m (caméra simulée pour Chrome) : cible vide, main, fléchettes, retrait.
const fs = require('fs');
process.env.SYNTH_W = process.env.SYNTH_W || '480'; process.env.SYNTH_H = process.env.SYNTH_H || '640'; // résolution proche d'une vraie caméra (zone de la cible)
const V = require('../js/vision.js');
const S = require('./vision-synth.js');
const { W, H } = S;
const out = process.argv[2] || '/tmp/oche-fake-cam.y4m';
const FPS = 10;
function yuv(img) {
  const Y = Buffer.alloc(W * H), U = Buffer.alloc(W * H / 4), Vv = Buffer.alloc(W * H / 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4; Y[y * W + x] = Math.max(0, Math.min(255, 0.299 * img[k] + 0.587 * img[k + 1] + 0.114 * img[k + 2])); }
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
    let r = 0, g = 0, b = 0; for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((y + dy) * W + x + dx) * 4; r += img[k]; g += img[k + 1]; b += img[k + 2]; }
    r /= 4; g /= 4; b /= 4; const i = (y / 2) * (W / 2) + x / 2;
    U[i] = Math.max(0, Math.min(255, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b)); Vv[i] = Math.max(0, Math.min(255, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b));
  }
  return Buffer.concat([Buffer.from('FRAME\n'), Y, U, Vv]);
}
const base = S.board(5);
const darts = [[0, -103], [100, 30], [-2, 3]]; // T20, T10, Bull 50
const frames = [];
const push = (img, n) => { const f = yuv(img); for (let i = 0; i < n; i++) frames.push(f); };
let cur = base;
push(cur, 40); // 4 s de cible vide (temps pour calibrer)
darts.forEach((p, i) => { push(S.hand(cur), 4); const next = new Uint8ClampedArray(cur); S.drawDart(next, p, S.norm([0.55, -0.83]), [40 + 60 * i, 90, 230]); cur = next; push(cur, 25); });
push(S.hand(cur), 6); push(base, 60); // retrait des fléchettes puis cible vide
fs.writeFileSync(out, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F${FPS}:1 Ip A1:1 C420jpeg\n`), ...frames]));
console.log(out, frames.length + ' images', 'attendu :', darts.map(([x, y]) => E(V.scoreAt(x, y))).join(' '));
function E(d) { return d.s === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', 'S', 'D', 'T'][d.m] + d.s; }
