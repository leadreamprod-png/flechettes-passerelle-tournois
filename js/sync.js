/* OCHE — synchronisation iPhone → TV.
 * Transport distant : Firebase Realtime Database via API REST (écriture PATCH)
 * et flux Server-Sent Events (lecture). Aucun SDK, aucun secret côté client.
 * Transport local : BroadcastChannel (même appareil / même navigateur, tests, Mac + HDMI).
 */
(function (root) {
  'use strict';

  const CHANNEL = 'oche-tv';
  function cleanDb(url) { return String(url || '').trim().replace(/\/+$/, ''); }
  function validCode(c) { return /^[0-9]{6}$/.test(String(c || '')); }
  function randomKey() {
    const a = new Uint8Array(18);
    (root.crypto || {}).getRandomValues ? root.crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 256); });
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  }
  function randomCode() {
    const a = new Uint32Array(1);
    if (root.crypto && root.crypto.getRandomValues) root.crypto.getRandomValues(a); else a[0] = Math.floor(Math.random() * 4294967295);
    return String(100000 + (a[0] % 900000));
  }
  function bc() { try { return 'BroadcastChannel' in root ? new BroadcastChannel(CHANNEL) : null; } catch (_) { return null; } }

  /* ------------------------------------------------------------------ */
  /* Émetteur (iPhone)                                                   */
  /* ------------------------------------------------------------------ */
  function Publisher(opts) {
    this.db = cleanDb(opts.dbUrl);
    this.code = String(opts.code || '');
    this.key = opts.key || randomKey();
    this.onStatus = opts.onStatus || function () {};
    this.fetch = opts.fetch || (root.fetch ? root.fetch.bind(root) : null);
    this.pending = null;
    this.inFlight = false;
    this.timer = null;
    this.retryMs = 1000;
    this.status = 'idle';
    this.lastOk = 0;
    this.channel = bc();
    this.closed = false;
    const self = this;
    this._online = function () { self.retryMs = 1000; self._flush(); };
    if (root.addEventListener) root.addEventListener('online', this._online);
  }
  Publisher.prototype._set = function (s, detail) { this.status = s; this.onStatus(s, detail); };
  Publisher.prototype.publish = function (view) {
    if (this.closed) return;
    const payload = { v: view, t: Date.now() };
    if (this.channel) { try { this.channel.postMessage({ code: this.code, payload }); } catch (_) {} }
    if (!this.db || this.code === 'local' || !validCode(this.code) || !this.fetch) { this._set(!this.db || this.code === 'local' ? 'local' : 'invalid'); return; }
    this.pending = payload;
    const self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self._flush(); }, 80);
  };
  Publisher.prototype._flush = function () {
    if (this.closed || this.inFlight || !this.pending) return;
    if (root.navigator && root.navigator.onLine === false) { this._set('offline'); this._schedule(); return; }
    const payload = this.pending;
    this.pending = null;
    this.inFlight = true;
    this._set('sending');
    const body = {};
    body['sessions/' + this.code] = payload;
    body['w/' + this.code + '/k'] = this.key;
    const self = this;
    const ctrl = root.AbortController ? new AbortController() : null;
    const to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    this.fetch(this.db + '/.json', { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }, signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' })
      .then(function (r) {
        clearTimeout(to);
        self.inFlight = false;
        if (r.status === 401 || r.status === 403) { self._set('denied'); return; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        self.retryMs = 1000; self.lastOk = Date.now();
        self._set('ok');
        if (self.pending) self._flush();
      })
      .catch(function (e) {
        clearTimeout(to);
        self.inFlight = false;
        if (!self.pending) self.pending = payload; // on garde le dernier état connu
        self._set('retry', String(e && e.message || e));
        self._schedule();
      });
  };
  Publisher.prototype._schedule = function () {
    const self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self._flush(); }, this.retryMs);
    this.retryMs = Math.min(15000, Math.round(this.retryMs * 1.8));
  };
  Publisher.prototype.close = function () {
    this.closed = true; clearTimeout(this.timer);
    if (root.removeEventListener) root.removeEventListener('online', this._online);
    if (this.channel) try { this.channel.close(); } catch (_) {}
  };

  /* ------------------------------------------------------------------ */
  /* Récepteur (TV)                                                      */
  /* ------------------------------------------------------------------ */
  function setPath(obj, path, val) {
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) return val;
    obj = obj && typeof obj === 'object' ? obj : {};
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) { if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    if (val === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = val;
    return obj;
  }

  function Subscriber(opts) {
    this.db = cleanDb(opts.dbUrl);
    this.code = String(opts.code || '');
    this.onData = opts.onData || function () {};
    this.onStatus = opts.onStatus || function () {};
    this.watchdogMs = opts.watchdogMs || 70000;
    this.pollMs = opts.pollMs || 2500;
    this.data = null;
    this.es = null;
    this.retryMs = 1000;
    this.closed = false;
    this.lastMsg = 0;
    this.channel = bc();
    const self = this;
    if (this.channel) this.channel.onmessage = function (e) {
      const m = e.data || {};
      if (m.code === self.code || m.code === '*' || (!self.db && m.payload)) { self.lastLocal = Date.now(); self._deliver(m.payload, 'local'); }
    };
    this._online = function () { self.retryMs = 1000; self._reconnect(); };
    if (root.addEventListener) root.addEventListener('online', this._online);
  }
  Subscriber.prototype._status = function (s) { if (s !== this.st) { this.st = s; this.onStatus(s); } };
  Subscriber.prototype._deliver = function (payload, via) { if (payload) this.onData(payload, via); };
  Subscriber.prototype.start = function () {
    if (!this.db || !validCode(this.code)) { this._status(this.channel ? 'local' : 'invalid'); return; }
    const url = this.db + '/sessions/' + this.code + '.json';
    const self = this;
    this.lastMsg = Date.now();
    if (!root.EventSource) { this._poll(url); return; }
    try { this.es = new EventSource(url); } catch (e) { this._poll(url); return; }
    this._status('connecting');
    const onEvt = function (type) {
      return function (e) {
        self.lastMsg = Date.now();
        self.retryMs = 1000;
        self._status('live');
        if (type === 'keep-alive') return;
        if (type === 'cancel' || type === 'auth_revoked') { self._status('denied'); return; }
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (!m || typeof m.path !== 'string') return;
        if (type === 'put') self.data = setPath(self.data, m.path, m.data);
        else if (type === 'patch') { Object.keys(m.data || {}).forEach(function (k) { self.data = setPath(self.data, (m.path === '/' ? '' : m.path) + '/' + k, m.data[k]); }); }
        self._deliver(self.data, 'remote');
      };
    };
    ['put', 'patch', 'keep-alive', 'cancel', 'auth_revoked'].forEach(function (t) { self.es.addEventListener(t, onEvt(t)); });
    this.es.onopen = function () { self.lastMsg = Date.now(); self._status('live'); };
    this.es.onerror = function () {
      self._status('reconnecting');
      if (self.es && self.es.readyState === 2) self._later(); // CLOSED : le navigateur n'insiste plus
    };
    clearInterval(this.wd);
    this.wd = setInterval(function () { if (Date.now() - self.lastMsg > self.watchdogMs) { self._status('reconnecting'); self._reconnect(); } }, Math.min(10000, this.watchdogMs / 2));
  };
  Subscriber.prototype._later = function () {
    const self = this;
    clearTimeout(this.rt);
    this.rt = setTimeout(function () { self._reconnect(); }, this.retryMs);
    this.retryMs = Math.min(15000, Math.round(this.retryMs * 1.8));
  };
  Subscriber.prototype._reconnect = function () {
    if (this.closed) return;
    if (this.es) { try { this.es.close(); } catch (_) {} this.es = null; }
    clearInterval(this.wd); clearInterval(this.pt);
    this.start();
  };
  Subscriber.prototype._poll = function (url) {
    const self = this;
    this._status('polling');
    const tick = function () {
      fetch(url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (d) { self.lastMsg = Date.now(); self._status('live'); self.data = d; self._deliver(d, 'remote'); })
        .catch(function () { self._status('reconnecting'); });
    };
    tick();
    clearInterval(this.pt);
    this.pt = setInterval(tick, this.pollMs);
  };
  Subscriber.prototype.close = function () {
    this.closed = true;
    if (this.es) try { this.es.close(); } catch (_) {}
    clearInterval(this.wd); clearInterval(this.pt); clearTimeout(this.rt);
    if (root.removeEventListener) root.removeEventListener('online', this._online);
    if (this.channel) try { this.channel.close(); } catch (_) {}
  };

  root.OcheSync = { Publisher, Subscriber, randomCode, randomKey, validCode, cleanDb, setPath, CHANNEL };
})(typeof self !== 'undefined' ? self : this);
