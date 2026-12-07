/*!
 * Kasongo Kombi Chase - backends
 * The game screen talks to ONE object with this shape (see README "Backend interface"):
 *
 *   backend.now()                         -> server time in ms
 *   backend.placeBet(slot, amount, auto)  -> Promise<{ok, error?}>
 *   backend.cancelBet(slot)               -> Promise<{ok, error?}>
 *   backend.cashOut(slot, fraction)       -> Promise<{ok, mult, win, error?}>
 *   backend.placeSide(amount)             -> Promise<{ok, error?}>
 *   backend.cancelSide()                  -> Promise<{ok, error?}>
 *   backend.demo                          -> presenter controls (demo backend only, null when live)
 *
 * and receives events through the handlers object:
 *   hello({id, balance, state, history}), state(s), balance(n), myBet(b), side(s), feed(e), status(text)
 *
 * DemoBackend runs the real engine (engine-core.js) inside the browser with simulated players.
 * LiveBackend connects to a server over WebSocket (protocol in README, reference server in /server).
 */
(function (root) {
  'use strict';
  var enc = function (s) { return new TextEncoder().encode(s); };
  var hex = function (buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); };
  var BrowserCrypto = {
    ok: !!(root.crypto && root.crypto.subtle),
    randomHex: function (n) { var a = new Uint8Array(n); root.crypto.getRandomValues(a); return hex(a); },
    sha256: function (s) { return root.crypto.subtle.digest('SHA-256', enc(s)).then(hex); },
    hmac: function (k, m) {
      return root.crypto.subtle.importKey('raw', enc(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
        .then(function (key) { return root.crypto.subtle.sign('HMAC', key, enc(m)); }).then(hex);
    }
  };
  root.KasongoCrypto = BrowserCrypto;

  /* ======================= DEMO ======================= */
  var NAMES = ['Tendai Moyo', 'Rudo Ncube', 'Nkosi Dube', 'Sipho Ndlovu', 'Farai Chikwanha', 'Thandi Sibanda', 'Kuda Mhlanga', 'Nyasha Banda', 'Themba Nyoni', 'Chipo Mpofu',
    'Tatenda Phiri', 'Lindiwe Khumalo', 'Tinashe Gumbo', 'Mthulisi Tshuma', 'Precious Mlilo', 'Blessing Zulu', 'Gift Ngwenya', 'Sibusiso Moyo', 'Tafadzwa Shumba', 'Busi Dlamini',
    'Nomsa Nkomo', 'Tawanda Marufu', 'Langa Mathe', 'Zanele Mahlangu', 'Musa Hove', 'Sizwe Masuku', 'Ruvimbo Chari', 'Panashe Sithole', 'Kudzai Mutasa', 'Vusi Ncube'];
  var AMTS = [1, 1, 2, 2, 5, 5, 5, 10, 10, 10, 20, 20, 25, 50, 100, 200];

  function DemoBackend(cfg, h) {
    var self = this, ME = 'me';
    var engine = new root.KasongoEngine({
      config: cfg.engine, crypto: BrowserCrypto, now: function () { return Date.now(); },
      emit: function (type, data, pid) {
        if (pid && pid !== ME) return;
        if (data && typeof data === 'object') data = JSON.parse(JSON.stringify(data));
        if (type === 'state') { onState(data); h.state(data); }
        else if (type === 'balance') h.balance(data.balance);
        else if (type === 'myBet') h.myBet(data);
        else if (type === 'side') h.side(data);
        else if (type === 'feed') h.feed(data);
      }
    });
    var bots = NAMES.map(function (n, i) { var id = 'bot' + i; engine.join(id, n, 1e12); return { id: id }; });
    var queue = [];
    function onState(s) {
      if (s.phase !== 'betting') return;
      queue = [];
      var n = 14 + (Math.random() * 13 | 0), pool = bots.slice();
      for (var i = 0; i < n; i++) {
        var b = pool.splice(Math.random() * pool.length | 0, 1)[0];
        var slots = Math.random() < .2 ? 2 : 1;
        for (var k = 0; k < slots; k++) {
          var auto = Math.random() < .12 ? 0 : Math.round((1.08 + (-Math.log(1 - Math.random())) * 1.7) * 100) / 100;
          queue.push({ id: b.id, slot: k, amount: AMTS[Math.random() * AMTS.length | 0], auto: auto, at: s.serverTime + Math.random() * Math.max(500, (s.endsAt - s.serverTime) - 700) });
        }
      }
    }
    var hello = engine.join(ME, 'You', cfg.demoBalance || 1000);
    engine.start().then(function () { h.hello({ id: ME, balance: hello.balance, state: engine.publicState(), history: engine.history }); });
    setInterval(function () {
      var now = Date.now();
      for (var i = queue.length - 1; i >= 0; i--) if (queue[i].at <= now) { var q = queue.splice(i, 1)[0]; engine.placeBet(q.id, q.slot, q.amount, q.auto); }
      engine.tick();
    }, 40);
    function P(v) { return Promise.resolve(v); }
    this.live = false;
    this.now = function () { return Date.now(); };
    this.placeBet = function (slot, amount, auto) { return P(engine.placeBet(ME, slot, amount, auto)); };
    this.cancelBet = function (slot) { return P(engine.cancelBet(ME, slot)); };
    this.cashOut = function (slot, f) { return P(engine.cashOut(ME, slot, f)); };
    this.placeSide = function (a) { return P(engine.placeSide(ME, a)); };
    this.cancelSide = function () { return P(engine.cancelSide(ME)); };
    this.demo = {
      force: function (cp, bonus) { engine.demoForce(cp, bonus); },
      speed: function (s) { engine.demoSpeed(s); },
      roundSpeed: function (s) { engine.demoRoundSpeed(s); },
      introScale: function (k) { engine.demoIntroScale(k); },
      endBetting: function (ms) { engine.demoEndBetting(ms); },
      jump: function (x) { engine.demoJump(x); },
      setBalance: function (v) { engine.demoSetBalance(ME, v); },
      phase: function () { return engine.round ? engine.round.phase : 'waiting'; }
    };
    setTimeout(function () { h.status('demo'); }, 0);
  }

  /* ======================= LIVE ======================= */
  function LiveBackend(cfg, h) {
    var ws = null, off = 0, synced = false, rid = 1, pending = {}, retry = 0;
    function connect() {
      h.status('connecting');
      var url = cfg.wsUrl + (cfg.token ? (cfg.wsUrl.indexOf('?') < 0 ? '?' : '&') + 'token=' + encodeURIComponent(cfg.token) : '');
      try { ws = new WebSocket(url); } catch (e) { h.status('offline'); return later(); }
      ws.onopen = function () { retry = 0; h.status('online'); };
      ws.onclose = function () { h.status('offline'); Object.keys(pending).forEach(function (k) { pending[k]({ ok: false, error: 'Connection lost.' }); }); pending = {}; later(); };
      ws.onerror = function () {};
      ws.onmessage = function (ev) {
        var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.serverTime) { var o = msg.serverTime - Date.now(); off = synced ? off * 0.8 + o * 0.2 : o; synced = true; }
        switch (msg.t) {
          case 'hello': h.hello(msg); break;
          case 'state': h.state(msg); break;
          case 'balance': h.balance(msg.balance); break;
          case 'myBet': h.myBet(msg); break;
          case 'side': h.side(msg.result === undefined ? null : msg); break;
          case 'feed': h.feed(msg); break;
          case 'reply': if (pending[msg.id]) { pending[msg.id](msg); delete pending[msg.id]; } break;
        }
      };
    }
    function later() { setTimeout(connect, Math.min(10000, 1000 * Math.pow(2, retry++))); }
    function send(t, data) {
      return new Promise(function (res) {
        if (!ws || ws.readyState !== 1) return res({ ok: false, error: 'Not connected to the game server.' });
        var id = rid++; pending[id] = res; data.t = t; data.id = id; ws.send(JSON.stringify(data));
        setTimeout(function () { if (pending[id]) { pending[id]({ ok: false, error: 'The server did not answer.' }); delete pending[id]; } }, 8000);
      });
    }
    this.live = true;
    this.now = function () { return Date.now() + off; };
    this.placeBet = function (slot, amount, auto) { return send('bet', { slot: slot, amount: amount, auto: auto || 0 }); };
    this.cancelBet = function (slot) { return send('cancel', { slot: slot }); };
    this.cashOut = function (slot, f) { return send('cashout', { slot: slot, fraction: f || 1 }); };
    this.placeSide = function (a) { return send('side', { amount: a }); };
    this.cancelSide = function () { return send('unside', {}); };
    this.demo = null;
    connect();
  }

  root.KasongoBackend = {
    create: function (cfg, handlers) { return cfg.mode === 'live' ? new LiveBackend(cfg, handlers) : new DemoBackend(cfg, handlers); }
  };
})(this);
