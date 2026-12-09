/*!
 * Test wallet that behaves like the BezBets wallet API in WALLET-API.md.
 * For integration testing only.  Run:  WALLET_SECRET=test-secret node mock-wallet.js
 * Then start the game server with WALLET_MODE=remote, WALLET_URL=http://localhost:9090, WALLET_SECRET=test-secret
 * and open  http://localhost:8080/?mode=live&token=test-player-1
 * Tokens test-player-1 ... test-player-5 log in with a balance of 500.
 */
'use strict';
const http = require('http');
const crypto = require('crypto');
const SECRET = process.env.WALLET_SECRET || 'test-secret';
const PORT = Number(process.env.MOCK_WALLET_PORT || 9090);
const players = new Map();
for (let i = 1; i <= 5; i++) players.set('test-player-' + i, { id: 'P' + (1000 + i), name: 'Tester ' + i, balance: 500 });
const byId = new Map([...players.values()].map((p) => [p.id, p]));
const seen = new Map();          // txId -> stored response (idempotency)
const r2 = (v) => Math.round(v * 100) / 100;

function handle(route, b) {
  if (route === 'authenticate') { const p = players.get(b.token); return p ? { ok: true, playerId: p.id, name: p.name, balance: p.balance, currency: 'USD' } : { ok: false, error: 'INVALID_TOKEN' }; }
  const p = byId.get(b.playerId);
  if (!p) return { ok: false, error: 'PLAYER_NOT_FOUND' };
  if (seen.has(b.txId)) return seen.get(b.txId);
  let r;
  if (route === 'bet') { if (!(b.amount > 0)) r = { ok: false, error: 'INVALID_AMOUNT' }; else if (p.balance < b.amount) r = { ok: false, error: 'INSUFFICIENT_FUNDS' }; else { p.balance = r2(p.balance - b.amount); r = { ok: true, balance: p.balance }; } }
  else if (route === 'win') { p.balance = r2(p.balance + (b.amount || 0)); r = { ok: true, balance: p.balance }; }
  else if (route === 'rollback') { const orig = seen.get(b.refTxId); if (orig && orig.ok && !seen.has('rolled:' + b.refTxId)) { p.balance = r2(p.balance + b.amount); seen.set('rolled:' + b.refTxId, true); } r = { ok: true, balance: p.balance }; }
  else return { ok: false, error: 'UNKNOWN_ROUTE' };
  if (r.ok || route !== 'bet') seen.set(b.txId, r);
  console.log(route.padEnd(9), b.txId, b.amount, '->', JSON.stringify(r));
  return r;
}
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const sig = crypto.createHmac('sha256', SECRET).update(raw).digest('hex');
    let out;
    if (req.headers['x-signature'] !== sig) out = { ok: false, error: 'BAD_SIGNATURE' };
    else { try { out = handle(req.url.replace(/^\//, ''), JSON.parse(raw)); } catch (e) { out = { ok: false, error: 'BAD_REQUEST' }; } }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
  });
}).listen(PORT, () => console.log('Mock BezBets wallet on http://localhost:' + PORT));
