/*!
 * Kasongo Fight Night - game server (Node.js 18+)
 *
 *   cd server && npm install && cp .env.example .env && npm start
 *
 * Serves the game files, runs the rounds (one shared fight for every player),
 * takes stakes and pays wins through the wallet connector (wallet.js),
 * and writes an audit trail of every round and bet to DATA_DIR.
 * Settings come from environment variables or a .env file (see .env.example).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* ---------- settings (.env + environment) ---------- */
(function loadEnv() {
  const f = path.join(__dirname, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
})();
const env = process.env;
const PORT = Number(env.PORT || 8080);
const GAME_DIR = path.resolve(__dirname, env.GAME_DIR || (fs.existsSync(path.join(__dirname, '..', 'game', 'index.html')) ? '../game' : '..'));
const DATA_DIR = path.resolve(__dirname, env.DATA_DIR || './data');
const ORIGINS = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const CHAT_ON = (env.CHAT_ENABLED || 'true') !== 'false';
const GAME_ID = env.GAME_ID || 'kasongo-fight-night';
fs.mkdirSync(DATA_DIR, { recursive: true });

const { WebSocketServer } = require('ws');
const Engine = require(path.join(GAME_DIR, 'engine-core.js'));
const { makeWallet, Outbox } = require('./wallet.js');

const log = (...a) => console.log(new Date().toISOString(), ...a);
const r2 = (v) => Math.round(v * 100) / 100;
const audit = (file, obj) => fs.appendFile(path.join(DATA_DIR, file), JSON.stringify(Object.assign({ at: new Date().toISOString() }, obj)) + '\n', () => {});

/* ---------- round numbers continue after a restart (keeps transaction ids unique) ---------- */
const stateFile = path.join(DATA_DIR, 'state.json');
let lastRound = 0;
try { lastRound = JSON.parse(fs.readFileSync(stateFile, 'utf8')).roundId || 0; } catch (e) {}

/* ---------- wallet ---------- */
const wallet = makeWallet(env);
const balances = new Map();                      // playerId -> last known balance (display only)
const setBal = (pid, b) => { if (typeof b === 'number') { balances.set(pid, r2(b)); emitTo(pid, { t: 'balance', balance: balances.get(pid) }); } };
const outbox = new Outbox(DATA_DIR, wallet, setBal, log);
const short = (pid) => crypto.createHash('sha1').update(String(pid)).digest('hex').slice(0, 10);
const txid = (roundId, slot, pid, kind) => GAME_ID + '-' + roundId + '-' + short(pid) + '-' + slot + '-' + kind;
const preauth = new Set();                       // stakes the wallet has already accepted
const betTx = new Map();                         // pid|round|slot -> bet transaction id

const engineWallet = {
  /* called by the engine inside placeBet; the money was already taken by handleBet */
  debit(pid, amount, ctx) { const k = pid + '|' + ctx.roundId + '|' + ctx.slot; if (preauth.has(k)) { preauth.delete(k); return true; } return false; },
  credit(pid, amount, ctx) {
    const k = pid + '|' + ctx.roundId + '|' + ctx.slot, bt = betTx.get(k) || txid(ctx.roundId, ctx.slot, pid, 'bet');
    balances.set(pid, r2((balances.get(pid) || 0) + amount));
    if (ctx.kind === 'refund') {
      const id = bt + '-refund';
      outbox.push({ txId: id, op: 'rollback', tx: { txId: id, refTxId: bt, playerId: pid, amount, roundId: ctx.roundId, slot: ctx.slot, reason: 'cancelled' } });
      audit('bets.jsonl', { type: 'refund', playerId: pid, roundId: ctx.roundId, slot: ctx.slot, amount, txId: id });
    } else {
      const id = bt + '-win' + (ctx.n || 1);
      outbox.push({ txId: id, op: 'win', tx: { txId: id, betTxId: bt, playerId: pid, amount, roundId: ctx.roundId, slot: ctx.slot, multiplier: ctx.mult, final: !!ctx.done } });
      audit('bets.jsonl', { type: 'win', playerId: pid, roundId: ctx.roundId, slot: ctx.slot, amount, multiplier: ctx.mult, bonus: ctx.bonus, final: !!ctx.done, txId: id });
    }
  },
  lost(pid, ctx) {
    const k = pid + '|' + ctx.roundId + '|' + ctx.slot, bt = betTx.get(k) || txid(ctx.roundId, ctx.slot, pid, 'bet'), id = bt + '-lost';
    outbox.push({ txId: id, op: 'win', tx: { txId: id, betTxId: bt, playerId: pid, amount: 0, roundId: ctx.roundId, slot: ctx.slot, multiplier: 0, final: true } });
    audit('bets.jsonl', { type: 'lost', playerId: pid, roundId: ctx.roundId, slot: ctx.slot, stake: ctx.stake, txId: id });
  }
};

/* ---------- engine ---------- */
const sockets = new Map();                       // playerId -> Set(ws)
const sendTo = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
function emitTo(pid, obj) { (sockets.get(pid) || []).forEach((ws) => sendTo(ws, Object.assign({ serverTime: Date.now() }, obj))); }
const keyCache = new Map();
const hashKey = (pid) => { if (!keyCache.has(pid)) keyCache.set(pid, short(pid)); return keyCache.get(pid); };
let savedRound = 0, loggedRound = 0;
const nodeCrypto = {
  randomHex: (n) => crypto.randomBytes(n).toString('hex'),
  sha256: (s) => Promise.resolve(crypto.createHash('sha256').update(s).digest('hex')),
  hmac: (k, m) => Promise.resolve(crypto.createHmac('sha256', k).update(m).digest('hex'))
};
const num = (k, d) => (env[k] !== undefined && env[k] !== '' ? Number(env[k]) : d);
const engine = new Engine({
  config: {
    houseEdge: num('HOUSE_EDGE', 0.06), bonusChance: num('BONUS_CHANCE', 0.04), bonusX3Share: num('BONUS_X3_SHARE', 0.25),
    minBet: num('MIN_BET', 1), maxBet: num('MAX_BET', 10000)
  },
  startRound: lastRound + 1,
  crypto: nodeCrypto,
  wallet: engineWallet,
  emit(type, data, pid) {
    let payload = Object.assign({ t: type, serverTime: Date.now() }, data || {});
    if (type === 'balance' && pid) payload.balance = balances.get(pid) || 0;
    if (type === 'state' && data) {
      if (data.roundId && data.roundId !== savedRound) { savedRound = data.roundId; fs.writeFile(stateFile, JSON.stringify({ roundId: savedRound }), () => {}); }
      if (data.phase === 'crashed' && engine.history[0] && engine.history[0].roundId !== loggedRound) { loggedRound = engine.history[0].roundId; audit('rounds.jsonl', engine.history[0]); }
    }
    if (type === 'feed') { if (data.type === 'bet') audit('bets.jsonl', { type: 'bet', playerId: data.pid, roundId: data.roundId, slot: data.slot, amount: data.amount, txId: betTx.get(data.pid + '|' + data.roundId + '|' + data.slot) }); payload = Object.assign({}, payload); delete payload.pid; payload.key = hashKey(data.pid) + ':' + data.slot; }
    if (pid) emitTo(pid, payload);
    else wss.clients.forEach((ws) => sendTo(ws, payload));
  }
});

/* ---------- placing a bet: take the stake from the wallet first, then enter it in the round ---------- */
const inflight = new Set();
async function handleBet(user, m) {
  const slot = m.slot | 0, amount = r2(+m.amount);
  const err = engine.checkBet(user.id, slot, amount);
  if (err) return { ok: false, error: err };
  const roundId = engine.round.id, k = user.id + '|' + roundId + '|' + slot;
  if (inflight.has(k)) return { ok: false, error: 'This bet is already being placed.' };
  inflight.add(k);
  const id = txid(roundId, slot, user.id, 'bet');
  const tx = { txId: id, playerId: user.id, amount, roundId, slot };
  const undo = (reason) => outbox.push({ txId: id + '-rollback', op: 'rollback', tx: { txId: id + '-rollback', refTxId: id, playerId: user.id, amount, roundId, slot, reason } });
  try {
    const r = await wallet.bet(tx);
    if (!r.ok) {
      if (r.retry) undo('no-answer');             // we do not know if the stake was taken: give it back to be safe
      return { ok: false, error: r.error === 'INSUFFICIENT_FUNDS' ? 'Insufficient balance.' : 'The bet could not be placed. Please try again.' };
    }
    setBal(user.id, r.balance);
    betTx.set(k, id); preauth.add(k);
    const res = engine.placeBet(user.id, slot, amount, m.auto);
    preauth.delete(k);
    if (!res.ok) { betTx.delete(k); undo('round-closed'); balances.set(user.id, r2((balances.get(user.id) || 0) + amount)); emitTo(user.id, { t: 'balance', balance: balances.get(user.id) }); }
    return res;
  } finally { inflight.delete(k); }
}

/* ---------- HTTP: game files + health check ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, round: engine.round && engine.round.id, phase: engine.round && engine.round.phase, players: sockets.size, unconfirmed: outbox.pending.size, wallet: wallet.mode })); }
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p.endsWith('/')) p += 'index.html';
  const f = path.join(GAME_DIR, path.normalize(p));
  if (!f.startsWith(GAME_DIR) || /[\\/](server|data|node_modules)[\\/]/.test(f.slice(GAME_DIR.length)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  const ext = path.extname(f), long = /\/assets\//.test(f);
  res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': long ? 'public, max-age=604800' : 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(f).pipe(res);
});

/* ---------- chat (real players only; links and phone numbers masked) ---------- */
const chatLog = [], lastChat = new Map();
let chatId = 0;
function cleanText(t) {
  return String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/(https?:\/\/|www\.)\S*/gi, '***')
    .replace(/\b[a-z0-9-]+\.(com|net|org|co|zw|io|me|ly|link|xyz|info|biz)(\.[a-z]{2})?\b\S*/gi, '***')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '***').replace(/\s+/g, ' ').trim().slice(0, 160);
}
function chat(user, text) {
  if (!CHAT_ON) return { ok: false, error: 'Chat is switched off.' };
  const t = cleanText(text);
  if (!t) return { ok: false, error: 'Type a message first.' };
  const now = Date.now(), times = (lastChat.get(user.id) || []).filter((x) => now - x < 60000);
  if (times.length && now - times[times.length - 1] < 2000) return { ok: false, error: 'Slow down a little.' };
  if (times.length >= 12) return { ok: false, error: 'Too many messages. Wait a minute.' };
  times.push(now); lastChat.set(user.id, times);
  const msg = { id: ++chatId, name: Engine.maskName(user.name), key: hashKey(user.id), text: t, at: now };
  chatLog.push(msg); if (chatLog.length > 40) chatLog.shift();
  audit('chat.jsonl', { playerId: user.id, text: t });
  wss.clients.forEach((ws) => sendTo(ws, { t: 'chat', msg }));
  return { ok: true };
}

/* ---------- WebSocket: one connection per open game screen ---------- */
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 4096,
  verifyClient: (info) => !ORIGINS.length || ORIGINS.includes(info.origin)
});
wss.on('connection', async (ws, req) => {
  const token = new URL(req.url, 'http://x').searchParams.get('token') || '';
  const a = await wallet.authenticate(token).catch(() => ({ ok: false }));
  if (!a || !a.ok || !a.playerId) { sendTo(ws, { t: 'error', error: 'Please log in to BezBets to play.' }); return ws.close(4001, 'unauthorised'); }
  const user = { id: String(a.playerId), name: a.name || 'Player' };
  setBal(user.id, a.balance);
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  const j = engine.join(user.id, user.name, 0);
  sendTo(ws, { t: 'hello', serverTime: Date.now(), id: hashKey(user.id), balance: balances.get(user.id) || 0, currency: a.currency, state: j.state, history: j.history });
  if (CHAT_ON && chatLog.length) sendTo(ws, { t: 'chat', msgs: chatLog });
  let window0 = Date.now(), count = 0;
  ws.on('message', async (raw) => {
    if (Date.now() - window0 > 1000) { window0 = Date.now(); count = 0; }
    if (++count > 20) return;                    // flood guard
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    let r = { ok: false, error: 'Unknown request.' };
    try {
      if (m.t === 'bet') r = await handleBet(user, m);
      else if (m.t === 'cancel') r = engine.cancelBet(user.id, m.slot | 0);
      else if (m.t === 'cashout') r = engine.cashOut(user.id, m.slot | 0, m.fraction === 0.5 ? 0.5 : 1);
      else if (m.t === 'side' || m.t === 'unside') r = { ok: false, error: 'Side bets are not offered in Kasongo Fight Night.' };
      else if (m.t === 'chat') r = chat(user, m.text);
    } catch (e) { log('error', e); r = { ok: false, error: 'Something went wrong. Please try again.' }; }
    sendTo(ws, { t: 'reply', id: m.id, serverTime: Date.now(), ok: r.ok, error: r.error, mult: r.mult, win: r.win });
  });
  ws.on('close', () => { const s = sockets.get(user.id); if (s) { s.delete(ws); if (!s.size) sockets.delete(user.id); } });
});

engine.start().then(() => {
  setInterval(() => engine.tick(), 25);
  server.listen(PORT, () => log('Kasongo Fight Night on port ' + PORT + ' | wallet: ' + wallet.mode + ' | game files: ' + GAME_DIR + ' | data: ' + DATA_DIR));
});
process.on('SIGTERM', () => { log('shutting down'); server.close(); setTimeout(() => process.exit(0), 1500); });
