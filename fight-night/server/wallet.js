/*!
 * Kasongo Fight Night - wallet connector
 *
 * WALLET_MODE=demo    balances live in memory (testing only, never real money)
 * WALLET_MODE=remote  every stake, win and refund goes to the BezBets wallet over HTTPS.
 *                     The API it expects is described in WALLET-API.md. If the platform
 *                     already has its own provider API, only this file needs to change.
 *
 * Every money movement has a transaction id that is unique and repeatable
 * (kfn-<round>-<player>-<slot>-bet / -win<n> / -lost / -refund), so a call that is
 * retried after a timeout can never take or pay money twice.
 * Wins and refunds are written to an outbox file before they are sent, so they are
 * still paid if the server restarts or the wallet is down for a while.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const r2 = (v) => Math.round(v * 100) / 100;

class DemoWallet {
  constructor(start) { this.start = start || 1000; this.bal = new Map(); this.mode = 'demo'; }
  async authenticate(token) {
    const id = String(token || '').slice(0, 40) || 'guest-' + crypto.randomBytes(3).toString('hex');
    if (!this.bal.has(id)) this.bal.set(id, this.start);
    return { ok: true, playerId: id, name: id, balance: this.bal.get(id), currency: 'USD' };
  }
  async bet(t) { const b = this.bal.get(t.playerId) || 0; if (b < t.amount) return { ok: false, error: 'INSUFFICIENT_FUNDS' }; this.bal.set(t.playerId, r2(b - t.amount)); return { ok: true, balance: this.bal.get(t.playerId) }; }
  async win(t) { this.bal.set(t.playerId, r2((this.bal.get(t.playerId) || 0) + t.amount)); return { ok: true, balance: this.bal.get(t.playerId) }; }
  async rollback(t) { return this.win(t); }
}

class RemoteWallet {
  constructor(o) {
    this.mode = 'remote';
    this.url = String(o.url || '').replace(/\/+$/, '');
    this.secret = o.secret || '';
    this.timeout = o.timeoutMs || 5000;
    this.currency = o.currency || 'USD';
    this.gameId = o.gameId || 'kasongo-fight-night';
    if (!this.url || !this.secret) throw new Error('WALLET_URL and WALLET_SECRET are required when WALLET_MODE=remote');
  }
  async call(route, body) {
    const raw = JSON.stringify(Object.assign({ gameId: this.gameId, currency: this.currency, timestamp: Date.now() }, body));
    const sig = crypto.createHmac('sha256', this.secret).update(raw).digest('hex');
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), this.timeout);
    try {
      const res = await fetch(this.url + '/' + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig }, body: raw, signal: ctl.signal });
      const text = await res.text(); let j = {};
      try { j = JSON.parse(text); } catch (e) { return { ok: false, error: 'BAD_RESPONSE', retry: true }; }
      if (res.status >= 500) return { ok: false, error: j.error || 'SERVER_ERROR', retry: true };
      return j;
    } catch (e) {
      return { ok: false, error: 'TIMEOUT', retry: true };
    } finally { clearTimeout(timer); }
  }
  authenticate(token) { return this.call('authenticate', { token }); }
  bet(t) { return this.call('bet', t); }
  win(t) { return this.call('win', t); }
  rollback(t) { return this.call('rollback', t); }
}

/* Outbox: wins, losses and refunds are saved to disk first, then sent until the wallet confirms. */
class Outbox {
  constructor(dir, wallet, onBalance, log) {
    this.file = path.join(dir, 'outbox.jsonl'); this.wallet = wallet; this.onBalance = onBalance; this.log = log;
    this.pending = new Map();
    if (fs.existsSync(this.file)) {
      for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) {
        if (!line) continue; let e; try { e = JSON.parse(line); } catch (x) { continue; }
        if (e.done) this.pending.delete(e.txId); else this.pending.set(e.txId, e);
      }
      if (this.pending.size) this.log('outbox: resending ' + this.pending.size + ' unconfirmed transactions');
    }
    this.busy = false;
    setInterval(() => this.flush(), 3000);
  }
  push(e) {
    if (this.pending.has(e.txId)) return;
    e.tries = 0; this.pending.set(e.txId, e);
    fs.appendFileSync(this.file, JSON.stringify(e) + '\n');
    this.flush();
  }
  async flush() {
    if (this.busy) return; this.busy = true;
    try {
      for (const e of Array.from(this.pending.values())) {
        if (e.nextAt && Date.now() < e.nextAt) continue;
        const fn = e.op === 'rollback' ? 'rollback' : 'win';
        const r = await this.wallet[fn](e.tx);
        if (r.ok || r.error === 'DUPLICATE') {
          this.pending.delete(e.txId);
          fs.appendFileSync(this.file, JSON.stringify({ txId: e.txId, done: true, at: Date.now() }) + '\n');
          if (r.ok && typeof r.balance === 'number') this.onBalance(e.tx.playerId, r.balance);
        } else {
          e.tries++; e.nextAt = Date.now() + Math.min(60000, 2000 * Math.pow(2, Math.min(e.tries, 5)));
          if (e.tries === 1 || e.tries % 10 === 0) this.log('outbox: ' + e.txId + ' not confirmed yet (' + r.error + '), will retry');
        }
      }
    } finally { this.busy = false; }
  }
}

function makeWallet(env) {
  if ((env.WALLET_MODE || 'demo') === 'remote') return new RemoteWallet({ url: env.WALLET_URL, secret: env.WALLET_SECRET, timeoutMs: Number(env.WALLET_TIMEOUT_MS || 5000), currency: env.CURRENCY || 'USD', gameId: env.GAME_ID || 'kasongo-fight-night' });
  return new DemoWallet(Number(env.DEMO_START_BALANCE || 1000));
}

module.exports = { makeWallet, Outbox, DemoWallet, RemoteWallet };
