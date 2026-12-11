// Tests de bout en bout (Chrome headless). Lancer : node tests/e2e.js
// Produit tests/report/e2e-results.json et des captures d'écran dans tests/report/.
const path = require('path');
const fs = require('fs');
const assert = require('assert/strict');
let pw;
try { pw = require('playwright'); } catch (_) { pw = require('/opt/node22/lib/node_modules/playwright'); }
const { createMock, createStatic } = require('./mock-firebase');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'report');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
const TV = { viewport: { width: 1920, height: 1080 } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
async function run(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('  ✔ ' + name); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, error: String(e && e.stack || e).slice(0, 1500) }); console.log('  ✘ ' + name + '\n    ' + String(e && e.message || e).split('\n')[0]); }
}
function watchErrors(page, bag) {
  page.on('pageerror', e => bag.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_CONNECTION|Failed to load resource|net::ERR|EventSource/.test(m.text())) bag.push('console: ' + m.text()); });
}
async function waitFor(fn, ms = 8000, step = 100) {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(step); }
  throw new Error('délai dépassé' + (last ? ' : ' + last.message : ''));
}
const dart = (page, d) => page.locator(`[data-d="${d}"]`).first().dispatchEvent('click');
const act = async (page, a, v) => {
  if (a === 'go' && v === 'home' && !(await page.locator('[data-a="go"][data-v="home"]').count())) return page.locator('[data-a="back"]').first().click();
  return page.locator(v === undefined ? `[data-a="${a}"]` : `[data-a="${a}"][data-v="${v}"]`).first().click();
};

(async () => {
  const mock = await createMock({ port: 9090, keepAliveMs: 1500 });
  const web = await createStatic({ port: 8080, dir: ROOT });
  const browser = await pw.chromium.launch({ executablePath: CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
  const APP = web.url + '/index.html';
  const TVURL = web.url + '/tv.html';
  console.log('Tests E2E — Chrome', browser.version());

  await run('iPhone : accueil sans erreur, 9 modes affichés, pas de débordement horizontal', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    assert.equal(await page.locator('.mode').count(), 9);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, 'débordement ' + over);
    await page.screenshot({ path: path.join(OUT, 'iphone-accueil.png'), fullPage: true });
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  await run('iPhone : partie 501 complète via la cible tactile, annulation, persistance après rechargement', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    await act(page, 'mode', 'x01');
    await page.fill('[data-f="player"][data-i="0"]', 'Alice');
    await page.fill('[data-f="player"][data-i="1"]', 'Bruno');
    await act(page, 'start');
    await page.screenshot({ path: path.join(OUT, 'iphone-partie-501.png'), fullPage: true });
    for (let i = 0; i < 3; i++) await dart(page, '20,3');
    assert.equal(await page.locator('.sc.on .pts').innerText(), '321');
    // vrai clic au centre de la cible = Bull 50 (géométrie réelle)
    await act(page, 'next');
    const box = await page.locator('svg.board').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await page.locator('.sc.on .pts').innerText(), '451');
    await act(page, 'undo');
    assert.equal(await page.locator('.sc.on .pts').innerText(), '501');
    await page.reload(); // la partie en cours est rouverte directement
    assert.equal(await page.locator('.sc.on .pts').innerText(), '501');
    await act(page, 'go', 'home');
    assert.match(await page.locator('.resume').innerText(), /Reprendre/);
    await page.locator('.resume').click();
    assert.equal(await page.locator('.sc.on .nm').innerText(), 'Bruno');
    // fin de partie : Alice 321 → T20 T19 D2 = 121 ? non : on joue jusqu’au bout
    await act(page, 'fill'); await act(page, 'next');           // Bruno rate
    await dart(page, '20,3'); await dart(page, '20,3'); await dart(page, '20,3'); await act(page, 'next'); // Alice 141
    await act(page, 'fill'); await act(page, 'next');
    await dart(page, '20,3'); await dart(page, '19,3'); await dart(page, '12,2');  // 60+57+24 = 141
    await waitFor(() => page.locator('.modal h2').isVisible());
    assert.match(await page.locator('.modal h2').innerText(), /alice/i);
    await page.screenshot({ path: path.join(OUT, 'iphone-victoire.png') });
    await page.locator('.modal [data-a="go"][data-v="home"]').click();
    await act(page, 'go', 'history');
    assert.match(await page.locator('.list-card').first().innerText(), /Alice/);
    await act(page, 'go', 'home'); await act(page, 'go', 'profiles');
    assert.match(await page.locator('main').innerText(), /Alice/);
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  await run('iPhone : les 9 modes démarrent et acceptent une saisie (clavier inclus)', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    for (const m of ['x01', 'cricket', 'shanghai', 'clock', 'countup', 'halve', 'killer', 'bobs', 'bermuda']) {
      await page.evaluate(() => { const s = window.OCHE.state; s.view = 'home'; }); await page.goto(APP);
      await act(page, 'mode', m); await act(page, 'start');
      assert.equal(await page.locator('svg.board').count(), 1, m + ' cible');
      await act(page, 'input', 'keys'); await act(page, 'mult', '2'); await page.locator('.key', { hasText: /^1$/ }).first().click();
      const shots = await page.locator('.shot.f').count();
      assert.equal(shots, 1, m + ' saisie clavier');
      await act(page, 'input', 'board');
      await act(page, 'fill'); await act(page, 'next');
    }
    await page.screenshot({ path: path.join(OUT, 'iphone-bermuda.png'), fullPage: true });
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  await run('Navigation : bouton ‹ Retour visible en haut de chaque fenêtre, retour Safari reste dans l’app', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    await act(page, 'mode', 'x01');
    assert.equal(await page.locator('[data-a="back"]').count(), 1, 'retour sur l’écran de réglage');
    await page.goBack();
    assert.equal(await page.locator('.mode').count(), 9, 'retour Safari → accueil');
    await page.goForward();
    await act(page, 'start');
    for (let i = 0; i < 3; i++) await dart(page, '20,1');
    await act(page, 'stats');
    const b = page.locator('.mhead [data-a="close"]').first();
    const box = await b.boundingBox();
    assert.ok(box && box.y >= 0 && box.y < 844, 'bouton retour visible sans défiler');
    await page.locator('.modal').evaluate(el => { el.scrollTop = 9999; });
    const box2 = await b.boundingBox();
    assert.ok(box2 && box2.y >= 0 && box2.y < 844, 'bouton retour reste visible après défilement');
    await b.click();
    assert.equal(await page.locator('.modal').count(), 0, 'fenêtre fermée');
    await act(page, 'stats'); await page.goBack();
    assert.equal(await page.locator('.modal').count(), 0, 'retour Safari ferme la fenêtre');
    assert.equal(await page.locator('svg.board').count(), 1, 'et reste dans la partie');
    await act(page, 'tv');
    assert.equal(await page.locator('.mhead').count(), 1, 'fenêtre TV avec retour');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal').count(), 0);
    for (const v of ['profiles', 'history', 'settings', 'tournament']) {
      await page.evaluate(x => { window.OCHE.state.view = x; }, v); await page.reload();
      assert.equal(await page.locator('[data-a="back"]').count(), 1, 'retour sur ' + v);
    }
    await page.locator('[data-a="back"]').click();
    assert.equal(await page.locator('.mode').count(), 9);
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  await run('Erreurs de saisie : code TV invalide, 4e fléchette refusée, nom vide remplacé', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    await page.evaluate(u => { window.OCHE.state.prefs.dbUrl = u; }, mock.url);
    await act(page, 'mode', 'countup');
    await page.fill('[data-f="player"][data-i="0"]', '   ');
    await act(page, 'start');
    assert.equal(await page.locator('.sc .nm').first().innerText(), 'Joueur 1');
    for (let i = 0; i < 4; i++) await dart(page, '5,1');
    assert.equal(await page.locator('.shot.f').count(), 3);
    await act(page, 'tv');
    await page.fill('#tvcode', '12a4');
    assert.equal(await page.inputValue('#tvcode'), '124');
    await act(page, 'tvgo');
    assert.match(await page.locator('#toast').innerText(), /6 chiffres/);
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  let tvCtx, tvPage, phoneCtx, phone, code;
  await run('Synchronisation iPhone → TV entre deux navigateurs (code à 6 chiffres)', async () => {
    tvCtx = await browser.newContext(TV); tvPage = await tvCtx.newPage(); const errs = []; watchErrors(tvPage, errs);
    await tvPage.goto(TVURL + '?db=' + encodeURIComponent(mock.url));
    code = await tvPage.evaluate(() => window.OCHE_TV.code);
    assert.match(code, /^\d{6}$/);
    await waitFor(async () => /En direct/.test(await tvPage.locator('.status').innerText()));
    await tvPage.screenshot({ path: path.join(OUT, 'tv-attente.png') });
    phoneCtx = await browser.newContext(IPHONE); phone = await phoneCtx.newPage(); watchErrors(phone, errs);
    await phone.goto(APP);
    await act(phone, 'go', 'settings');
    await phone.fill('#dburl', mock.url); await act(phone, 'dbsave');
    await act(phone, 'go', 'home');
    await act(phone, 'mode', 'x01');
    await phone.fill('[data-f="player"][data-i="0"]', 'Chloé'); await phone.fill('[data-f="player"][data-i="1"]', 'David');
    await phone.locator('[data-a="set"][data-k="legs"][data-v="2"]').click();
    await act(phone, 'start');
    await act(phone, 'tv'); await phone.fill('#tvcode', code); await act(phone, 'tvgo');
    await waitFor(async () => (await tvPage.locator('.hero .who').count()) && /Chloé/.test(await tvPage.locator('.hero .who').innerText())).catch(async e => { await tvPage.screenshot({ path: path.join(OUT, 'echec-sync.png') }); throw new Error('TV sans la partie : ' + (await tvPage.locator('body').innerText()).slice(0, 200) + ' | statut iPhone ' + await phone.evaluate(() => window.OCHE.tvStatus)); });
    const t0 = Date.now();
    await dart(phone, '20,3'); await dart(phone, '20,3'); await dart(phone, '20,3');
    await waitFor(async () => /321/.test(await tvPage.locator('.hero .big').innerText()), 5000, 50);
    const latency = Date.now() - t0;
    await act(phone, 'next');
    await waitFor(async () => (await tvPage.locator('.fx').count()) > 0, 4000, 50).catch(() => { throw new Error('pas d’animation 180'); }); // animation 180
    await tvPage.screenshot({ path: path.join(OUT, 'tv-180.png') });
    await waitFor(async () => /David/.test(await tvPage.locator('.hero .who').innerText()));
    await sleep(2700);
    await tvPage.screenshot({ path: path.join(OUT, 'tv-partie.png') });
    const ui = await tvPage.evaluate(() => document.body.innerText);
    assert.ok(!/Annuler|Suivant|RATÉ/.test(ui), 'la TV ne montre pas les commandes');
    const fit = await tvPage.evaluate(() => ({ h: document.documentElement.scrollHeight - innerHeight, w: document.documentElement.scrollWidth - innerWidth }));
    assert.ok(fit.h <= 0 && fit.w <= 0, 'TV déborde ' + JSON.stringify(fit));
    assert.deepEqual(errs, []);
    results.push({ name: 'mesure : latence iPhone → TV (banc local)', ok: true, ms: latency, info: latency + ' ms' });
    console.log('    latence mesurée : ' + latency + ' ms');
  });

  await run('Coupure réseau : panne serveur 5 s pendant le jeu, reconnexion automatique des deux côtés', async () => {
    await fetch(mock.url + '/__down?ms=5000');
    await waitFor(async () => /Reconnexion/.test(await tvPage.locator('.status').innerText()), 6000);
    await dart(phone, '19,3'); // 501-57 = 444 pour David, envoyé pendant la panne
    await waitFor(async () => ['retry', 'sending'].includes(await phone.evaluate(() => window.OCHE.tvStatus)), 6000);
    await tvPage.screenshot({ path: path.join(OUT, 'tv-reconnexion.png') });
    await waitFor(async () => /444/.test(await tvPage.locator('.hero .big').innerText()), 25000, 200);
    await waitFor(async () => /En direct/.test(await tvPage.locator('.status').innerText()), 5000);
    assert.equal(await phone.evaluate(() => window.OCHE.tvStatus), 'ok');
  });

  await run('Coupure réseau côté iPhone (mode avion simulé) puis retour', async () => {
    await phoneCtx.setOffline(true);
    await dart(phone, '19,1'); // 444-19 = 425
    await waitFor(async () => ['offline', 'retry'].includes(await phone.evaluate(() => window.OCHE.tvStatus)), 6000);
    assert.equal(await phone.locator('.sc.on .pts').innerText(), '425', 'le jeu continue hors ligne');
    await phoneCtx.setOffline(false);
    await waitFor(async () => /425/.test(await tvPage.locator('.hero .big').innerText()), 20000, 200);
  });

  await run('TV : rechargement de la page → même code, état restauré immédiatement', async () => {
    await tvPage.reload();
    assert.equal(await tvPage.evaluate(() => window.OCHE_TV.code), code);
    await waitFor(async () => /425/.test(await tvPage.locator('.hero .big').innerText()), 8000);
  });

  await run('Sécurité : un autre téléphone ne peut pas écrire sur une session déjà prise', async () => {
    const r = await fetch(mock.url + '/.json', { method: 'PATCH', body: JSON.stringify({ ['sessions/' + code]: { v: { hacked: true }, t: 1 }, ['w/' + code + '/k']: 'x'.repeat(32) }) });
    assert.equal(r.status, 401);
    const r2 = await fetch(mock.url + '/w/' + code + '/k.json');
    assert.equal(r2.status, 401, 'la clé n’est pas lisible');
    const r3 = await fetch(mock.url + '/sessions.json');
    assert.equal(r3.status, 401, 'pas de liste des sessions');
    const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
    assert.ok(!/(apiKey|secret|private_key|AIza[0-9A-Za-z_-]{20,})/i.test(src.replace(/aucun secret/gi, '')), 'aucun secret dans le code client');
  });

  await run('Legs : fin de leg affichée sur la TV, leg suivant', async () => {
    await phone.evaluate(() => { const g = window.OCHE.state.game; g.players[g.current].score = 40; g.turn.startScore = 40; window.OCHE.publish(); });
    await dart(phone, '20,2');
    await waitFor(async () => /Leg suivant/.test(await phone.locator('.modal').innerText()));
    await waitFor(async () => /Legs 1/.test(await tvPage.locator('.side').innerText()), 5000);
    await tvPage.screenshot({ path: path.join(OUT, 'tv-leg.png') });
    await phone.locator('.modal [data-a="next"]').click();
    await waitFor(async () => /501/.test(await tvPage.locator('.hero .big').innerText()), 5000);
  });

  await run('Cricket affiché sur la TV (tableau des marques)', async () => {
    await phone.evaluate(() => { const s = window.OCHE.state; s.setup.mode = 'cricket'; s.setup.legs = 1; s.setup.sets = 1; window.OCHE.startGame(['Chloé', 'David', 'Emma']); });
    await dart(phone, '20,3'); await dart(phone, '19,2');
    await waitFor(async () => (await tvPage.locator('table.cm').count()) === 1, 5000);
    await tvPage.screenshot({ path: path.join(OUT, 'tv-cricket.png') });
  });

  await run('Écrans TV : 1280×720, 1920×1080, 3840×2160 et 10 joueurs sans débordement', async () => {
    await phone.evaluate(() => { const s = window.OCHE.state; s.setup.mode = 'x01'; s.setup.base = 501; window.OCHE.startGame(['Alexandre', 'Béatrice', 'Charles', 'Dominique', 'Élodie', 'François', 'Gabrielle', 'Hugo', 'Inès', 'Jean-Baptiste']); });
    await dart(phone, '20,1');
    for (const [w, h] of [[1280, 720], [1920, 1080], [3840, 2160]]) {
      await tvPage.setViewportSize({ width: w, height: h });
      await waitFor(async () => (await tvPage.locator('.pl').count()) === 10, 5000);
      const fit = await tvPage.evaluate(() => ({ h: document.documentElement.scrollHeight - innerHeight, w: document.documentElement.scrollWidth - innerWidth }));
      assert.ok(fit.h <= 0 && fit.w <= 0, w + 'x' + h + ' déborde ' + JSON.stringify(fit));
      await tvPage.screenshot({ path: path.join(OUT, `tv-10-joueurs-${w}x${h}.png`) });
    }
  });

  await run('Spectateur : la page TV en mode « watch » s’affiche sur un téléphone', async () => {
    const ctx = await browser.newContext(IPHONE); const p = await ctx.newPage();
    await p.goto(TVURL + '?s=' + code + '&watch=1&db=' + encodeURIComponent(mock.url));
    await waitFor(async () => (await p.locator('.pl').count()) === 10, 6000);
    await p.screenshot({ path: path.join(OUT, 'spectateur-iphone.png'), fullPage: true });
    await ctx.close();
  });

  await run('Tournoi : 3 joueurs (exempt), match joué, vainqueur propagé, annulation retirée du tableau', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    await act(page, 'go', 'tournament');
    await page.fill('#tplayers', 'Ana\nBen\nCléo');
    await page.locator('[data-a="set"][data-k="base"][data-v="301"]').click();
    await act(page, 'tcreate');
    await page.locator('[data-a="tplay"]').first().click();
    const g0 = await page.evaluate(() => window.OCHE.state.game.players.map(p => p.name));
    await page.evaluate(() => { const g = window.OCHE.state.game; g.players[0].score = 32; g.turn.startScore = 32; });
    await dart(page, '16,2');
    await waitFor(() => page.locator('.modal h2').isVisible());
    await act(page, 'replay');
    const t = await page.evaluate(() => window.OCHE.state.tournament);
    assert.equal(t.rounds[0].find(m => !m.bye).winner, g0[0]);
    assert.ok(t.rounds[1][0].a && t.rounds[1][0].b, 'finale remplie');
    await page.screenshot({ path: path.join(OUT, 'iphone-tournoi.png'), fullPage: true });
    // annulation du dernier tir depuis la partie terminée
    await page.evaluate(() => { window.OCHE.state.view = 'game'; }); await page.evaluate(() => window.OCHE.undo());
    const t2 = await page.evaluate(() => window.OCHE.state.tournament);
    assert.equal(t2.rounds[0].find(m => !m.bye).winner, null);
    assert.ok(!t2.rounds[1][0].a || !t2.rounds[1][0].b);
    assert.deepEqual(errs, []);
    await ctx.close();
  });

  await run('Mode local sans serveur : iPhone → onglet TV du même navigateur (BroadcastChannel)', async () => {
    const ctx = await browser.newContext(TV); const page = await ctx.newPage();
    await page.goto(APP);
    await act(page, 'mode', 'countup'); await act(page, 'start');
    await act(page, 'tv'); await act(page, 'tvlocal');
    const tv = await ctx.newPage(); await tv.goto(TVURL + '?local=1');
    await dart(page, '7,3');
    await waitFor(async () => /21/.test(await tv.locator('.hero .big').innerText()), 5000);
    await ctx.close();
  });

  await run('Hors connexion : après une visite, l’app et l’écran TV se rechargent sans réseau (service worker)', async () => {
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage();
    await page.goto(APP);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.evaluate(() => navigator.serviceWorker.ready);
    await sleep(500);
    await ctx.setOffline(true);
    await page.reload();
    assert.equal(await page.locator('.mode').count(), 9);
    await act(page, 'mode', 'cricket'); await act(page, 'start');
    await dart(page, '20,3');
    assert.equal(await page.locator('.shot.f').count(), 1);
    await page.goto(TVURL);
    assert.match(await page.locator('body').innerText(), /OCHE/);
    await ctx.setOffline(false);
    await ctx.close();
  });

  await run('Aucune dépendance au Mac mini ni au réseau local dans les fichiers de production', async () => {
    const files = ['index.html', 'tv.html', 'sw.js', 'manifest.webmanifest', 'js/app.js', 'js/tv.js', 'js/sync.js', 'js/engine.js', 'js/qr.js', 'js/config.js', 'css/app.css', 'css/tv.css'];
    for (const f of files) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const bad = s.match(/(192\.168\.|10\.\d+\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\.local\b|tailscale|ts\.net|mac-?mini|file:\/\/|:11434|ollama)/i);
      // http://localhost est toléré uniquement comme adresse de banc de test dans une expression de validation
      assert.ok(!bad, f + ' contient ' + (bad && bad[0]));
      const ext = s.match(/https?:\/\/(?!localhost|127\.0\.0\.1|www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
      assert.ok(ext.every(u => /firebasedatabase\.app|firebaseio\.com/.test(u)), f + ' appelle un domaine externe : ' + ext.join(', '));
    }
  });

  await run('Caméra (simulée) : calibration 4 points, 3 fléchettes détectées et saisies, retrait → joueur suivant', async () => {
    const synth = require('./vision-synth.js');
    const y4m = path.join(require('os').tmpdir(), 'oche-fake-cam.y4m');
    require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'make-fake-camera.js'), y4m]);
    const cb = await pw.chromium.launch({ executablePath: CHROME, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + y4m] });
    const ctx = await cb.newContext(Object.assign({}, IPHONE, { permissions: ['camera'] }));
    const page = await ctx.newPage(); const errs = []; watchErrors(page, errs);
    await page.goto(APP);
    await act(page, 'mode', 'x01');
    await page.fill('[data-f="player"][data-i="0"]', 'Alice'); await page.fill('[data-f="player"][data-i="1"]', 'Bruno');
    await act(page, 'start');
    await act(page, 'input', 'cam');
    await waitFor(() => page.evaluate(() => { const v = document.querySelector('.cambox video'); return v && v.videoWidth > 0; }), 8000);
    await act(page, 'camcal');
    const ov = page.locator('.camov'); const b = await ov.boundingBox();
    for (const [x, y] of synth.VIEW) await page.mouse.click(b.x + x * b.width, b.y + y * b.height);
    assert.ok(await page.evaluate(() => Array.isArray(window.OCHE.state.prefs.camCal)), 'calibration enregistrée');
    await page.screenshot({ path: path.join(OUT, 'iphone-camera-calibree.png'), fullPage: true });
    await waitFor(() => page.evaluate(() => window.OCHE.state.game.turn.shots.length === 3 || window.OCHE.state.game.current === 1), 25000, 200);
    const shots = await page.evaluate(() => { const g = window.OCHE.state.game; const h = g.history.find(v => v.player === 0); return (h ? h.darts : g.turn.shots).map(d => d.s + 'x' + d.m); });
    assert.deepEqual(shots, ['20x3', '10x3', '25x2'], 'fléchettes détectées : ' + shots.join(' '));
    await page.screenshot({ path: path.join(OUT, 'iphone-camera-detection.png'), fullPage: true });
    await waitFor(() => page.evaluate(() => window.OCHE.state.game.current === 1), 15000, 200);
    assert.equal(await page.evaluate(() => window.OCHE.state.game.players[0].score), 361);
    await act(page, 'camstop');
    assert.deepEqual(errs, []);
    await cb.close();
  });

  await run('Mise à jour : nouvelle version reçue en 1 rechargement malgré un cache HTTP de 10 min (comme GitHub Pages)', async () => {
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oche-deploy-'));
    for (const f of ['index.html', 'tv.html', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    for (const d of ['js', 'css', 'icons']) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true });
    const srv = await createStatic({ port: 8083, dir: tmp, maxAge: 600 });
    const ctx = await browser.newContext(IPHONE); const page = await ctx.newPage();
    await page.goto(srv.url + '/index.html');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await act(page, 'go', 'settings');
    assert.match(await page.locator('.foot').innerText(), /v2\.0\.3/);
    // « déploiement » d'une nouvelle version
    const bump = (f, a, b) => { const p = path.join(tmp, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split(a).join(b)); };
    bump('sw.js', 'oche-v2.0.3', 'oche-v9.9.9'); bump('js/app.js', 'v2.0.3', 'v9.9.9');
    await page.reload();
    await waitFor(async () => /v9\.9\.9/.test(await page.locator('.foot').innerText()), 15000, 250);
    await ctx.close(); srv.close();
  });

  if (tvCtx) await tvCtx.close(); if (phoneCtx) await phoneCtx.close();
  await browser.close(); mock.close(); web.close();
  const ok = results.filter(r => r.ok && !r.info).length, ko = results.filter(r => !r.ok).length;
  fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify({ date: new Date().toISOString(), browser: 'Chrome headless', passed: ok, failed: ko, results }, null, 2));
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
