// Banc de test : imite l'API REST + flux SSE de Firebase Realtime Database
// et applique la même logique que firebase/database.rules.json (clé d'écriture par session).
// Contrôles : POST /__down?ms=4000 (panne simulée), POST /__up, GET /__dump
const http = require('http');

function createMock({ port = 9090, keepAliveMs = 2000 } = {}) {
  let data = {};
  const streams = new Set();
  let downUntil = 0;

  const get = (path) => path.split('/').filter(Boolean).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), data);
  const set = (path, val) => {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) { data = val || {}; return; }
    let o = data;
    for (let i = 0; i < parts.length - 1; i++) { if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    if (val === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
  };
  const isCode = c => /^[0-9]{6}$/.test(c);

  function allowed(updates) {
    for (const [p, v] of Object.entries(updates)) {
      const parts = p.split('/').filter(Boolean);
      if (parts[0] === 'sessions' && parts.length === 2) {
        const code = parts[1];
        const newKey = updates['w/' + code + '/k'];
        const oldKey = get('w/' + code + '/k');
        if (!isCode(code) || typeof newKey !== 'string') return false;
        if (oldKey !== undefined && oldKey !== newKey) return false;
        if (v !== null && (typeof v !== 'object' || !('v' in v) || typeof v.t !== 'number')) return false;
      } else if (parts[0] === 'w' && parts.length === 3 && parts[2] === 'k') {
        const old = get(p);
        if (!isCode(parts[1]) || typeof v !== 'string' || v.length < 16 || v.length > 64) return false;
        if (old !== undefined && old !== v) return false;
      } else return false;
    }
    return true;
  }

  function notify(changedPaths) {
    for (const s of streams) {
      for (const cp of changedPaths) {
        if (cp === s.path || cp.startsWith(s.path + '/')) {
          const rel = cp.slice(s.path.length) || '/';
          const val = get(cp);
          s.res.write('event: put\ndata: ' + JSON.stringify({ path: rel, data: val === undefined ? null : val }) + '\n\n');
        } else if (s.path.startsWith(cp + '/')) {
          const val = get(s.path);
          s.res.write('event: put\ndata: ' + JSON.stringify({ path: '/', data: val === undefined ? null : val }) + '\n\n');
        }
      }
    }
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,PATCH,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (url.pathname === '/__down') { downUntil = Date.now() + Number(url.searchParams.get('ms') || 4000); for (const s of streams) s.res.destroy(); streams.clear(); res.end('down'); return; }
    if (url.pathname === '/__up') { downUntil = 0; res.end('up'); return; }
    if (url.pathname === '/__dump') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); return; }
    if (Date.now() < downUntil) { req.socket.destroy(); return; }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (!url.pathname.endsWith('.json')) { res.writeHead(404); res.end(); return; }
    const path = url.pathname.slice(0, -5).replace(/^\/+/, '');
    if (req.method === 'GET') {
      const parts = path.split('/').filter(Boolean);
      if (!(parts[0] === 'sessions' && parts.length >= 2 && isCode(parts[1]))) { res.writeHead(401); res.end('{"error":"Permission denied"}'); return; }
      if ((req.headers.accept || '').includes('text/event-stream')) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        const s = { path, res };
        streams.add(s);
        const val = get(path);
        res.write('event: put\ndata: ' + JSON.stringify({ path: '/', data: val === undefined ? null : val }) + '\n\n');
        const ka = setInterval(() => res.write('event: keep-alive\ndata: null\n\n'), keepAliveMs);
        req.on('close', () => { clearInterval(ka); streams.delete(s); });
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      const v = get(path); res.end(JSON.stringify(v === undefined ? null : v)); return;
    }
    if (req.method === 'PATCH' || req.method === 'PUT') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 256 * 1024) req.socket.destroy(); });
      req.on('end', () => {
        let obj; try { obj = JSON.parse(body); } catch (_) { res.writeHead(400); res.end('{"error":"Invalid data"}'); return; }
        const updates = req.method === 'PATCH' ? Object.fromEntries(Object.entries(obj).map(([k, v]) => [(path ? path + '/' : '') + k, v])) : { [path]: obj };
        if (!allowed(updates)) { res.writeHead(401); res.end('{"error":"Permission denied"}'); return; }
        Object.entries(updates).forEach(([k, v]) => set(k, v));
        res.setHeader('Content-Type', 'application/json'); res.end(body);
        notify(Object.keys(updates).filter(k => k.startsWith('sessions/')));
      });
      return;
    }
    res.writeHead(405); res.end();
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, url: 'http://127.0.0.1:' + port, close: () => { for (const s of streams) s.res.destroy(); server.close(); }, dump: () => data })));
}

function createStatic({ port = 8080, dir, maxAge = 0 }) {
  const fs = require('fs'), path = require('path');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dir, p);
    if (!f.startsWith(dir)) { res.writeHead(403); res.end(); return; }
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': maxAge ? 'max-age=' + maxAge : 'no-cache' });
      res.end(buf);
    });
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, url: 'http://127.0.0.1:' + port, close: () => server.close() })));
}

module.exports = { createMock, createStatic };
if (require.main === module) {
  createMock({}).then(m => console.log('Mock Firebase', m.url));
  createStatic({ dir: require('path').resolve(__dirname, '..') }).then(s => console.log('App', s.url));
}
