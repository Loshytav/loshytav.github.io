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
        if (type === 'state') { onState(data); reactTo(data); h.state(data); }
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
    /* demo chat: simulated players talk now and then, and react to the result */
    var chatId = 0, LINES = ['Kasongo ndiyani manje \uD83D\uDE02', 'Tow truck yauya!! \uD83D\uDE9A', 'cash out at 2x guys, dont be greedy', 'eish towed again \uD83D\uDE29', 'This kombi has no brakes \uD83D\uDE02',
      'golden round please \uD83D\uDE4F', 'who cashed at 10x?? teach me', 'Kasongo drive faster!!', 'small small 1.5x every round \uD83D\uDCB0', 'BezBets yakarongeka', 'Ndatora 3x \uD83D\uDD25', 'next round is a big one, I feel it',
      'aaah I cashed too early', 'Kombi ride to the moon \uD83D\uDE80', 'Hello everyone from Byo \uD83D\uDC4B', 'Mr Kasongo please pay your fines \uD83D\uDE02'];
    function botSay(text) { var n = NAMES[Math.random() * NAMES.length | 0]; h.chat && h.chat([{ id: ++chatId, name: root.KasongoEngine.maskName(n), key: 'b' + n.length, text: text, at: Date.now() }]); }
    (function chatter() { setTimeout(function () { botSay(LINES[Math.random() * LINES.length | 0]); chatter(); }, 4000 + Math.random() * 9000); })();
    setTimeout(function () { botSay('Hello everyone from Byo \uD83D\uDC4B'); botSay('Kasongo ndiyani manje \uD83D\uDE02'); }, 600);
    var lastCrash = 0;
    function reactTo(s) {
      if (s.phase !== 'crashed' || s.roundId === lastCrash || Math.random() < .45) return; lastCrash = s.roundId;
      var x = s.crashPoint;
      setTimeout(function () { botSay(x < 1.2 ? ['eish ' + x.toFixed(2) + 'x \uD83D\uDE29', 'Kasongo why!!', 'instant tow \uD83D\uDE2D'][Math.random() * 3 | 0] : x >= 10 ? [x.toFixed(2) + 'x!!! \uD83D\uDD25\uD83D\uDD25', 'who held to ' + Math.floor(x) + 'x??', 'that was a big one \uD83D\uDE80'][Math.random() * 3 | 0] : ['nice one', 'got my ' + Math.min(2, x).toFixed(1) + 'x \uD83D\uDCB0', 'again again'][Math.random() * 3 | 0]); }, 700 + Math.random() * 1500);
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
    this.refill = function () { engine.demoSetBalance(ME, cfg.demoBalance || 1000); return P({ ok: true }); };
    var lastMine = 0;
    this.sendChat = function (text) {
      text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!text) return P({ ok: false, error: 'Type a message first.' });
      if (Date.now() - lastMine < 2000) return P({ ok: false, error: 'Slow down a little.' });
      lastMine = Date.now(); h.chat && h.chat([{ id: ++chatId, name: 'You', key: 'me', mine: true, text: text, at: Date.now() }]); return P({ ok: true });
    };
    this.chatOpen = function () {};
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
    var ws = null, off = 0, synced = false, rid = 1, pending = {}, retry = 0, myKey = '';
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
          case 'hello': myKey = msg.id; h.hello(msg); break;
          case 'state': h.state(msg); break;
          case 'balance': h.balance(msg.balance); break;
          case 'myBet': h.myBet(msg); break;
          case 'side': h.side(msg.result === undefined ? null : msg); break;
          case 'feed': h.feed(msg); break;
          case 'chat': if (h.chat) h.chat((msg.msgs || [msg.msg]).filter(Boolean).map(function (m) { m.mine = m.key === myKey; return m; })); break;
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
    this.sendChat = function (text) { return send('chat', { text: String(text || '') }); };
    this.chatOpen = function () {};
    this.demo = null;
    connect();
  }


  /* ======================= ONLINE (Supabase) =======================
   * Real players on a shared server with demo credits. The database runs the rounds
   * (see supabase/kasongo.sql). The browser only calls the kg_* functions.          */
  function SupabaseBackend(cfg, h) {
    var base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/', key = cfg.supabaseKey, STORE = 'kasongo_player_v1';
    var me = null, off = 0, synced = false, helloSent = false, timer = null, busy = false, again = false;
    var st = null, roundId = null, myPrev = {}, sidePrev = 'null', feedPrev = {}, autoSent = {}, failures = 0, bal = 0, pend = 0, epoch = 0;
    function rpc(fn, args) {
      return fetch(base + fn, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error((j && j.message) || ('Server error ' + r.status)); e.code = j && j.code; throw e; } return j; }); });
    }
    function cred(o) { o = o || {}; o.p_id = me.id; o.p_secret = me.secret; return o; }
    function load() { try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; } }
    function save(v) { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch (e) {} }
    function join(name, old) {
      return rpc('kg_join', { p_name: name || '', p_id: old ? old.id : null, p_secret: old ? old.secret : null }).then(function (j) {
        me = j; save({ id: j.id, secret: j.secret, name: j.name }); h.status('online'); poll();
      });
    }
    function start() {
      var old = load();
      if (old && old.id) join(old.name, old).catch(function () { h.status('offline'); setTimeout(start, 3000); });
      else h.needName(function (name) { join(name, null).catch(function (e) { h.status('offline'); h.error && h.error(e.message); }); });
    }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(poll, ms); }
    function poll() {
      if (!me) return;
      if (busy) { again = true; return; }
      busy = true; var t0 = Date.now(), ep = epoch;
      rpc('kg_poll', cred({ p_hist: !helloSent })).then(function (j) {
        var t1 = Date.now(), o = j.state.serverTime - (t0 + t1) / 2;
        if (!synced || t1 - t0 < 400) { off = synced ? off * 0.8 + o * 0.2 : o; synced = true; }
        failures = 0; process(j, ep !== epoch || pend > 0);
      }).catch(function (e) {
        failures++;
        if (/Unknown player/.test(e.message)) { save(null); me = null; helloSent = false; start(); return; }
        if (failures === 3) h.status('offline');
      }).then(function () {
        busy = false;
        if (again) { again = false; return poll(); }
        var ph = st ? st.phase : '';
        schedule(failures ? 2000 : ph === 'running' ? 250 : ph === 'intro' ? 350 : 600);
      });
    }
    function process(j, stale) {
      var s = j.state;
      if (failures === 0 && helloSent) h.status('online');
      if (s.roundId !== roundId) { roundId = s.roundId; myPrev = {}; sidePrev = 'null'; feedPrev = {}; autoSent = {}; }
      st = s;
      if (!helloSent) { helloSent = true; h.hello({ id: j.key, balance: j.balance, state: s, history: j.history || [] }); }
      else h.state(s);
      if (h.online) h.online(j.online);
      if (!stale) { bal = +j.balance; h.balance(bal);
      var seen = {};
      (j.my || []).forEach(function (b) {
        seen[b.slot] = 1; b.stake = +b.stake; b.live = +b.live; b.win = +b.win; b.auto = +b.auto; b.at = +b.at;
        var k = JSON.stringify(b); if (myPrev[b.slot] !== k) { myPrev[b.slot] = k; h.myBet(b); }
      });
      Object.keys(myPrev).forEach(function (sl) { if (!seen[sl]) { delete myPrev[sl]; h.myBet({ slot: +sl, cancelled: true }); } });
      var sk = JSON.stringify(j.side || null);
      if (sk !== sidePrev) { sidePrev = sk; h.side(j.side ? { amount: +j.side.amount, result: +j.side.result } : null); }
      }
      var now = {};
      (j.feed || []).forEach(function (r) {
        now[r.key] = r; var p = feedPrev[r.key];
        if (!p) h.feed({ type: 'bet', key: r.key, name: r.name, slot: 0, amount: +r.amount });
        if ((+r.win) > (p ? +p.win : 0)) h.feed({ type: 'cashout', key: r.key, win: Math.round((+r.win - (p ? +p.win : 0)) * 100) / 100, mult: +r.at, done: r.done, bonus: s.bonus || 1 });
        if (r.lost && !(p && p.lost)) h.feed({ type: 'lost', key: r.key });
      });
      Object.keys(feedPrev).forEach(function (k) { if (!now[k]) h.feed({ type: 'cancel', key: k }); });
      feedPrev = now;
    }
    /* auto cash-out: the server always pays it at settlement; this just makes it instant on screen */
    setInterval(function () {
      if (!me || !st || st.phase !== 'running') return;
      var m = Math.exp(st.growth * (Date.now() + off - st.startedAt) / 1000);
      Object.keys(myPrev).forEach(function (sl) {
        var b = JSON.parse(myPrev[sl]);
        if (!b.done && b.auto >= 1.01 && m >= b.auto && !autoSent[sl]) { autoSent[sl] = 1;
          fast('kg_cashout', { p_slot: +sl, p_fraction: 1, p_at: b.auto }, null, function (r) {
            if (r.bet) return setBet(r.bet);
            b.win = Math.round((b.win + (+r.win)) * 100) / 100; b.live = 0; b.at = +r.mult; b.done = true; setBet(b); if (r.balance == null) setBal(bal + (+r.win));
          }); }
      });
    }, 60);
    function act(fn, args) { if (!me) return Promise.resolve({ ok: false, error: 'Not connected yet.' }); return rpc(fn, cred(args)).then(function (r) { poll(); return r; }, function (e) { return { ok: false, error: e.message }; }); }
    /* bets and cash-outs update the screen from their own reply (one trip), not from the next poll */
    function norm(b) { return { slot: +b.slot, stake: +b.stake, live: +b.live, win: +b.win, done: !!b.done, lost: !!b.lost, auto: +b.auto, at: +b.at }; }
    function setBet(b) { b = norm(b); myPrev[b.slot] = JSON.stringify(b); h.myBet(b); }
    function setBal(v) { if (v != null && !isNaN(+v)) { bal = +v; h.balance(bal); } }
    function fast(fn, args, optimistic, done, undo) {
      if (!me) return Promise.resolve({ ok: false, error: 'Not connected yet.' });
      pend++; epoch++; if (optimistic) optimistic();
      return rpc(fn, cred(args)).then(function (r) { return r; }, function (e) { return { ok: false, error: e.message }; }).then(function (r) {
        pend--; epoch++;
        if (r && r.ok) { if (r.balance != null) setBal(r.balance); if (done) done(r); } else if (undo) undo();
        return r || { ok: false, error: 'No reply from the server.' };
      });
    }
    this.live = true;
    this.now = function () { return Date.now() + off; };
    this.placeBet = function (slot, amount, auto) {
      if (myPrev[slot]) return Promise.resolve({ ok: false, error: 'This panel already has a bet.' });
      var a = Math.round(amount * 100) / 100, au = auto >= 1.01 ? Math.round(auto * 100) / 100 : 0, b0 = bal;
      if (a > bal + 1e-9) return Promise.resolve({ ok: false, error: 'Insufficient balance.' });
      var nb = { slot: slot, stake: a, live: a, win: 0, done: false, lost: false, auto: au, at: 0 };
      return fast('kg_bet', { p_slot: slot, p_amount: a, p_auto: au },
        function () { myPrev[slot] = JSON.stringify(nb); h.myBet(nb); bal = b0 - a; h.balance(bal); },
        function (r) { setBet(r.bet || nb); },
        function () { delete myPrev[slot]; h.myBet({ slot: slot, cancelled: true }); bal = b0; h.balance(bal); });
    };
    this.cancelBet = function (slot) {
      var k = myPrev[slot]; if (!k) return Promise.resolve({ ok: false, error: 'Nothing to cancel.' });
      var b = JSON.parse(k), b0 = bal;
      return fast('kg_cancel', { p_slot: slot },
        function () { delete myPrev[slot]; h.myBet({ slot: slot, cancelled: true }); bal = b0 + b.stake; h.balance(bal); },
        null,
        function () { setBet(b); bal = b0; h.balance(bal); });
    };
    this.cashOut = function (slot, f) {
      var k = myPrev[slot]; if (!k || !st || st.phase !== 'running') return Promise.resolve({ ok: false, error: 'No running bet in this panel.' });
      var b = JSON.parse(k), m = Math.floor(Math.exp(st.growth * (Date.now() + off - st.startedAt) / 1000) * 100) / 100;
      /* the multiplier on screen when the button was pressed is the one paid, as long as the kombi was still running when the server got it */
      return fast('kg_cashout', { p_slot: slot, p_fraction: f || 1, p_at: m >= 1.01 ? m : 0 }, null, function (r) {
        if (r.bet) return setBet(r.bet);
        var part = (f || 1) < 1 && b.live >= 0.02 ? Math.floor(b.live * 50) / 100 : b.live;
        b.win = Math.round((b.win + (+r.win)) * 100) / 100; b.live = Math.round((b.live - part) * 100) / 100; b.at = +r.mult; b.done = b.live <= 0;
        setBet(b); if (r.balance == null) setBal(bal + (+r.win));
      });
    };
    this.placeSide = function (a) { return act('kg_side', { p_amount: a }).then(function (r) { if (r && r.ok && r.balance != null) setBal(r.balance); return r; }); };
    this.cancelSide = function () { return act('kg_unside', {}); };
    /* chat: read every 1.5 s while the chat is open, every 5 s while it is closed (for the unread count) */
    var chatAfter = 0, chatOpen = false, chatTimer = null, chatBusy = false;
    function chatPoll() {
      clearTimeout(chatTimer);
      if (chatBusy) return; chatBusy = true;
      rpc('kg_chat_poll', { p_after: chatAfter }).then(function (list) {
        list = (list || []).filter(function (m) { return m.id > chatAfter; });
        if (list.length) { chatAfter = list[list.length - 1].id; if (h.chat) h.chat(list.map(function (m) { m.mine = me && m.key === me.key; return m; })); }
      }).catch(function () {}).then(function () { chatBusy = false; chatTimer = setTimeout(chatPoll, document.hidden ? 15000 : chatOpen ? 1500 : 5000); });
    }
    setTimeout(chatPoll, 300);
    this.chatOpen = function (on) { chatOpen = !!on; if (on) chatPoll(); };
    this.sendChat = function (text) {
      if (!me) return Promise.resolve({ ok: false, error: 'Not connected yet.' });
      return rpc('kg_chat_send', cred({ p_text: String(text || '').slice(0, 300) })).then(function (r) {
        if (r && r.ok && r.msg && h.chat) { r.msg.mine = true; h.chat([r.msg]); }
        return r;
      }, function (e) { return { ok: false, error: e.message }; });
    };
    this.refill = function () { return act('kg_refill', {}); };
    this.playerName = function () { return me ? me.name : ''; };
    this.demo = null;
    h.status('connecting');
    setTimeout(start, 0);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  }

  root.KasongoBackend = {
    create: function (cfg, handlers) {
      if (cfg.mode === 'online' && cfg.supabaseUrl) return new SupabaseBackend(cfg, handlers);
      if (cfg.mode === 'live') return new LiveBackend(cfg, handlers);
      return new DemoBackend(cfg, handlers);
    }
  };
})(this);
