/*!
 * Kasongo Fight Night - round engine
 * One file shared by the browser demo (DemoBackend) and the Node.js reference server.
 * The engine is authoritative: it decides crash points, accepts bets, pays cash-outs
 * and settles rounds. The game screen only displays what the engine tells it.
 *
 * Provably fair:
 *   serverSeed  = 32 random bytes (hex), kept secret until the round ends
 *   hash        = SHA-256(serverSeed)            -> published when betting opens
 *   h           = HMAC-SHA256(key = serverSeed, msg = clientSeed + ":" + roundId)
 *   r           = first 13 hex chars of h / 2^52            (0 <= r < 1)
 *   crashPoint  = max(1, floor((100 * (1 - houseEdge)) / (1 - r)) / 100), capped at maxMultiplier
 *   golden      = next 8 hex chars / 2^32 < bonusChance  -> x2 or x3 (see bonusX3Share)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KasongoEngine = factory();
})(this, function () {
  'use strict';

  var DEFAULTS = {
    betTime: 8000,          // ms the betting window is open
    introTime: 2400,        // ms of "the bell rings" before the run
    bonusIntroTime: 3000,   // extra ms for the golden round animation
    crashTime: 4400,        // ms the result stays on screen
    growth: 0.12,           // multiplier = e^(growth * seconds)
    maxMultiplier: 100000,
    houseEdge: 0.04,        // 4% -> 96% RTP on the main bet (before golden rounds)
    bonusChance: 0.15,      // chance a round is golden (demo value, see README for RTP)
    bonusX3Share: 0.3,      // share of golden rounds that are x3 (the rest are x2)
    towLine: 2,             // tow truck side bet wins if the round crashes below this
    towPay: 1.84,
    minBet: 1,
    maxBet: 10000,
    maxSlots: 10,
    clientSeed: 'bezbets-kasongo'
  };

  function outcomeFromHmac(hex, cfg) {
    var r = parseInt(hex.slice(0, 13), 16) / Math.pow(2, 52);
    var k = Math.round(100 * (1 - cfg.houseEdge) * 100) / 100;
    var cp = Math.floor(k / (1 - r)) / 100;
    cp = Math.max(1, Math.min(cfg.maxMultiplier, cp));
    var u = parseInt(hex.slice(13, 21), 16) / 4294967296;
    var bonus = u < cfg.bonusChance ? (u < cfg.bonusChance * (1 - cfg.bonusX3Share) ? 2 : 3) : 1;
    return { crashPoint: cp, bonus: bonus };
  }

  function maskName(n) {
    n = String(n || 'Player');
    var parts = n.split(' '), f = parts[0];
    var m = f.length <= 2 ? f[0] + '*' : f[0] + '***' + f[f.length - 1];
    return parts.length > 1 ? m + ' ' + parts.slice(1).join(' ') : m;
  }
  function r2(x) { return Math.round(x * 100) / 100; }

  function Engine(opts) {
    this.cfg = Object.assign({}, DEFAULTS, (opts && opts.config) || {});
    this.crypto = opts.crypto;
    this.now = opts.now || function () { return Date.now(); };
    this.emit = opts.emit || function () {};
    this.wallet = opts.wallet || null; // optional {debit(pid,amount)->bool, credit(pid,amount)}
    this.players = {};
    this.roundId = opts.startRound || 1;
    this.speed = 1;          // demo only
    this.roundSpeed = 0;     // demo only: speed for the current round
    this.introScale = 1;     // demo only
    this.history = [];
    this.round = null;
    this.preparing = false;
  }
  Engine.outcomeFromHmac = outcomeFromHmac;
  Engine.DEFAULTS = DEFAULTS;
  Engine.maskName = maskName;

  var P = Engine.prototype;

  P.start = function () { return this._newRound(); };

  P._newRound = function () {
    var self = this, c = this.crypto, cfg = this.cfg;
    if (this.preparing) return Promise.resolve();
    this.preparing = true;
    var id = this.roundId++, seed = c.randomHex(32);
    return Promise.all([c.sha256(seed), c.hmac(seed, cfg.clientSeed + ':' + id)]).then(function (v) {
      var o = outcomeFromHmac(v[1], cfg), now = self.now();
      self.roundSpeed = 0;
      self.round = { id: id, seed: seed, hash: v[0], clientSeed: cfg.clientSeed, crashPoint: o.crashPoint, bonus: o.bonus,
        phase: 'betting', bettingAt: now, endsAt: now + cfg.betTime, forced: false };
      Object.keys(self.players).forEach(function (pid) { self.players[pid].bets = {}; self.players[pid].side = null; });
      self.preparing = false;
      self.emit('state', self.publicState());
    });
  };

  P.spd = function () { return this.roundSpeed || this.speed; };

  P.mult = function (now) {
    var R = this.round;
    if (!R || R.phase !== 'running') return 1;
    return Math.min(this.cfg.maxMultiplier, Math.exp(this.cfg.growth * this.spd() * (now - R.startedAt) / 1000));
  };

  P.publicState = function () {
    var R = this.round;
    if (!R) return { phase: 'waiting', serverTime: this.now() };
    var s = { phase: R.phase, roundId: R.id, hash: R.hash, clientSeed: R.clientSeed, serverTime: this.now(), bettingAt: R.bettingAt,
      endsAt: R.endsAt, growth: this.cfg.growth, maxMultiplier: this.cfg.maxMultiplier, towLine: this.cfg.towLine, towPay: this.cfg.towPay };
    if (R.phase !== 'betting') { s.bonus = R.bonus; s.introAt = R.introAt; s.revealAt = R.revealAt; s.startsAt = R.startsAt; }
    if (R.phase === 'running' || R.phase === 'crashed') { s.startedAt = R.startedAt; s.speed = this.spd(); }
    if (R.phase === 'crashed') { s.crashPoint = R.crashPoint; s.serverSeed = R.seed; s.crashedAt = R.crashedAt; s.nextAt = R.nextAt; s.forced = R.forced; }
    return s;
  };

  P.tick = function () {
    var R = this.round, now = this.now(), cfg = this.cfg, self = this;
    if (!R) return;
    if (R.phase === 'betting' && now >= R.endsAt) {
      R.phase = 'intro'; R.introAt = now;
      var bonusPart = R.bonus > 1 ? cfg.bonusIntroTime * this.introScale : 0;
      R.revealAt = now + bonusPart;
      R.startsAt = R.revealAt + cfg.introTime * this.introScale;
      this.emit('state', this.publicState());
    } else if (R.phase === 'intro' && now >= R.startsAt) {
      R.phase = 'running'; R.startedAt = now;
      this.emit('state', this.publicState());
    } else if (R.phase === 'running') {
      var m = this.mult(now);
      Object.keys(this.players).forEach(function (pid) {
        var p = self.players[pid];
        Object.keys(p.bets).forEach(function (sl) {
          var b = p.bets[sl];
          if (!b.done && b.auto && b.auto >= 1.01 && m >= b.auto && b.auto <= R.crashPoint) self._cash(p, b, b.auto, 1);
        });
        if (p.side && p.side.result === 0 && m >= cfg.towLine && R.crashPoint >= cfg.towLine) {
          p.side.result = -1; self.emit('side', p.side, pid);
        }
      });
      if (m >= R.crashPoint) this._crash(now);
    } else if (R.phase === 'crashed' && now >= R.nextAt) {
      this._newRound();
    }
  };

  P._crash = function (now) {
    var R = this.round, cfg = this.cfg, self = this, maxed = R.crashPoint >= cfg.maxMultiplier;
    R.phase = 'crashed'; R.crashedAt = now; R.nextAt = now + cfg.crashTime + (maxed ? 1100 : 0);
    Object.keys(this.players).forEach(function (pid) {
      var p = self.players[pid];
      Object.keys(p.bets).forEach(function (sl) {
        var b = p.bets[sl];
        if (b.done) return;
        if (maxed) self._cash(p, b, cfg.maxMultiplier, 1);
        else { b.done = true; b.live = 0; b.lost = true; if (self.wallet && self.wallet.lost) self.wallet.lost(pid, { kind: 'lost', roundId: R.id, slot: b.slot, n: (b.n || 0) + 1, stake: b.stake, win: b.win }); self.emit('myBet', b, pid); self.emit('feed', { type: 'lost', roundId: R.id, pid: pid, name: p.name, slot: b.slot }); }
      });
      if (p.side && p.side.result === 0) {
        if (R.crashPoint < cfg.towLine) { var w = r2(p.side.amount * cfg.towPay); self._credit(p, w); p.side.result = w; self.emit('balance', { balance: p.balance }, pid); }
        else p.side.result = -1;
        self.emit('side', p.side, pid);
      }
    });
    this.history.unshift({ roundId: R.id, crashPoint: R.crashPoint, bonus: R.bonus, hash: R.hash, serverSeed: R.seed, clientSeed: R.clientSeed, forced: R.forced });
    if (this.history.length > 50) this.history.pop();
    this.emit('state', this.publicState());
  };

  /* ---------- wallet helpers ---------- */
  /* ctx tells an external wallet what the money is for: {kind: bet|refund|win|side, roundId, slot, n} */
  P._debit = function (p, a, ctx) {
    if (this.wallet) return this.wallet.debit(p.id, a, ctx || {});
    if (p.balance < a) return false; p.balance = r2(p.balance - a); return true;
  };
  P._credit = function (p, a, ctx) { if (this.wallet) this.wallet.credit(p.id, a, ctx || {}); else p.balance = r2(p.balance + a); };
  /* pre-check a bet without taking money (used by servers whose wallet is asynchronous) */
  P.checkBet = function (pid, slot, amount) {
    var R = this.round, p = this.players[pid], cfg = this.cfg; amount = r2(+amount); slot = slot | 0;
    if (!p) return 'Not connected.';
    if (!R || R.phase !== 'betting') return 'Betting is closed for this round.';
    if (slot < 0 || slot >= cfg.maxSlots) return 'Invalid bet slot.';
    if (p.bets[slot]) return 'This slot already has a bet.';
    if (!(amount >= cfg.minBet) || amount > cfg.maxBet) return 'Bet must be between ' + cfg.minBet + ' and ' + cfg.maxBet + '.';
    return '';
  };

  /* ---------- player actions ---------- */
  P.join = function (pid, name, balance) {
    if (!this.players[pid]) this.players[pid] = { id: pid, name: maskName(name), balance: balance || 0, bets: {}, side: null };
    var p = this.players[pid];
    this.emit('balance', { balance: p.balance }, pid);
    return { ok: true, id: pid, balance: p.balance, state: this.publicState(), history: this.history.slice(0, 50) };
  };
  P.leave = function (pid) { /* bets stay in play; nothing to do */ };

  P.placeBet = function (pid, slot, amount, auto) {
    var R = this.round, p = this.players[pid], cfg = this.cfg;
    amount = r2(+amount); slot = slot | 0; auto = auto ? r2(+auto) : 0;
    if (!p) return { ok: false, error: 'Not connected.' };
    if (!R || R.phase !== 'betting') return { ok: false, error: 'Betting is closed for this round.' };
    if (slot < 0 || slot >= cfg.maxSlots) return { ok: false, error: 'Invalid bet slot.' };
    if (p.bets[slot]) return { ok: false, error: 'This slot already has a bet.' };
    if (!(amount >= cfg.minBet) || amount > cfg.maxBet) return { ok: false, error: 'Bet must be between ' + cfg.minBet + ' and ' + cfg.maxBet + '.' };
    if (auto && auto < 1.01) auto = 0;
    if (!this._debit(p, amount, { kind: 'bet', roundId: R.id, slot: slot })) return { ok: false, error: 'Insufficient balance.' };
    var b = { slot: slot, stake: amount, live: amount, win: 0, done: false, auto: auto, at: 0, roundId: R.id };
    p.bets[slot] = b;
    this.emit('myBet', b, pid); this.emit('balance', { balance: p.balance }, pid);
    this.emit('feed', { type: 'bet', roundId: R.id, pid: pid, name: p.name, slot: slot, amount: amount });
    return { ok: true, bet: b };
  };

  P.cancelBet = function (pid, slot) {
    var R = this.round, p = this.players[pid];
    if (!p || !R || R.phase !== 'betting' || !p.bets[slot]) return { ok: false, error: 'Nothing to cancel.' };
    var b = p.bets[slot]; delete p.bets[slot]; this._credit(p, b.stake, { kind: 'refund', roundId: R.id, slot: slot });
    this.emit('myBet', { slot: slot, cancelled: true }, pid); this.emit('balance', { balance: p.balance }, pid);
    this.emit('feed', { type: 'cancel', roundId: R.id, pid: pid, slot: slot });
    return { ok: true };
  };

  P.cashOut = function (pid, slot, fraction) {
    var R = this.round, p = this.players[pid];
    if (!p || !R || R.phase !== 'running') return { ok: false, error: 'You can only cash out while Kasongo is driving.' };
    var b = p.bets[slot];
    if (!b || b.done) return { ok: false, error: 'No running bet in this slot.' };
    var m = this.mult(this.now());
    if (m >= R.crashPoint) { this._crash(this.now()); return { ok: false, error: 'Too late, he has already been knocked out.' }; }
    return this._cash(p, b, Math.floor(m * 100) / 100, fraction || 1);
  };

  P._cash = function (p, b, x, fraction) {
    var R = this.round, bm = R.bonus || 1;
    var part = fraction < 1 && b.live >= 0.02 ? Math.floor(b.live * fraction * 100) / 100 : b.live;
    var win = Math.floor(part * x * bm * 100) / 100;
    b.n = (b.n || 0) + 1;
    var done = r2(b.live - part) <= 0;
    this._credit(p, win, { kind: 'win', roundId: R.id, slot: b.slot, n: b.n, mult: x, bonus: bm, done: done, stake: b.stake });
    b.win = r2(b.win + win); b.live = r2(b.live - part); b.at = x;
    if (b.live <= 0) { b.live = 0; b.done = true; }
    this.emit('myBet', b, p.id); this.emit('balance', { balance: p.balance }, p.id);
    this.emit('feed', { type: 'cashout', roundId: R.id, pid: p.id, name: p.name, slot: b.slot, part: part, mult: x, win: win, bonus: bm, done: b.done });
    return { ok: true, mult: x, win: win, part: part, bet: b };
  };

  P.placeSide = function (pid, amount) {
    var R = this.round, p = this.players[pid], cfg = this.cfg; amount = r2(+amount);
    if (!p || !R || R.phase !== 'betting') return { ok: false, error: 'Betting is closed for this round.' };
    if (p.side) return { ok: false, error: 'You already have an Early KO bet.' };
    if (!(amount >= cfg.minBet) || amount > cfg.maxBet) return { ok: false, error: 'Bet must be between ' + cfg.minBet + ' and ' + cfg.maxBet + '.' };
    if (!this._debit(p, amount)) return { ok: false, error: 'Insufficient balance.' };
    p.side = { amount: amount, result: 0, roundId: R.id };
    this.emit('side', p.side, pid); this.emit('balance', { balance: p.balance }, pid);
    return { ok: true, side: p.side };
  };
  P.cancelSide = function (pid) {
    var R = this.round, p = this.players[pid];
    if (!p || !R || R.phase !== 'betting' || !p.side) return { ok: false, error: 'Nothing to cancel.' };
    this._credit(p, p.side.amount); p.side = null;
    this.emit('side', null, pid); this.emit('balance', { balance: p.balance }, pid);
    return { ok: true };
  };

  /* ---------- demo / presenter controls (never expose these on a live server) ---------- */
  P.demoForce = function (cp, bonus) {
    var R = this.round; if (!R || R.phase !== 'betting') return;
    if (cp) R.crashPoint = Math.max(1, Math.min(this.cfg.maxMultiplier, +cp));
    if (bonus) R.bonus = +bonus;
    R.forced = true;
  };
  P.demoSpeed = function (s) {
    var R = this.round, now = this.now(), m = this.mult(now);
    this.speed = s;
    if (R && R.phase === 'running' && !this.roundSpeed) { R.startedAt = now - Math.log(m) / (this.cfg.growth * s) * 1000; this.emit('state', this.publicState()); }
  };
  P.demoRoundSpeed = function (s) { this.roundSpeed = s; };
  P.demoIntroScale = function (k) { this.introScale = k; };
  P.demoEndBetting = function (ms) { var R = this.round; if (R && R.phase === 'betting') { R.endsAt = Math.min(R.endsAt, this.now() + (ms || 0)); this.emit('state', this.publicState()); } };
  P.demoJump = function (X) {
    var R = this.round, now = this.now(); if (!R || R.phase !== 'running') return;
    var tgt = Math.min(X, R.crashPoint * 0.98); if (tgt <= this.mult(now)) return;
    R.startedAt = now - Math.log(tgt) / (this.cfg.growth * this.spd()) * 1000; this.emit('state', this.publicState());
  };
  P.demoSetBalance = function (pid, v) { var p = this.players[pid]; if (p) { p.balance = v; this.emit('balance', { balance: v }, pid); } };

  return Engine;
});
