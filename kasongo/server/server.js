/*!
 * Kasongo Kombi Chase - reference game server (Node.js)
 * Run:  cd server && npm install && npm start      then open http://localhost:8080/?mode=live
 *
 * This is a working reference for the developer, NOT a production deployment:
 *  - Authentication is a stub: the ?token= query string is used as the player id.
 *    Replace authenticate() with BezBets session / JWT validation.
 *  - Balances live in memory. Replace the wallet object with calls to the BezBets
 *    wallet (debit when a bet is accepted, credit on every cash-out / side-bet win),
 *    keeping each call idempotent with the round id + slot as the transaction key.
 *  - The crash-point RNG must be certified (e.g. by an accredited test lab) before real money.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const Engine = require('../engine-core.js');

const PORT = process.env.PORT || 8080;
const ROOT = path.join(__dirname, '..');
const START_BALANCE = 1000; // reference only

/* ---------- wallet (replace with the BezBets wallet API) ---------- */
const balances = new Map();
const wallet = {
  debit(pid, amount) { const b = balances.get(pid) || 0; if (b < amount) return false; balances.set(pid, Math.round((b - amount) * 100) / 100); return true; },
  credit(pid, amount) { balances.set(pid, Math.round(((balances.get(pid) || 0) + amount) * 100) / 100); }
};

/* ---------- auth (replace) ---------- */
function authenticate(req) {
  const url = new URL(req.url, 'http://x');
  const token = (url.searchParams.get('token') || '').slice(0, 40) || ('guest-' + crypto.randomBytes(3).toString('hex'));
  return { id: token, name: url.searchParams.get('name') || token };
}

const nodeCrypto = {
  randomHex: (n) => crypto.randomBytes(n).toString('hex'),
  sha256: (s) => Promise.resolve(crypto.createHash('sha256').update(s).digest('hex')),
  hmac: (k, m) => Promise.resolve(crypto.createHmac('sha256', k).update(m).digest('hex'))
};

const sockets = new Map(); // pid -> Set(ws)
function sendTo(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
const engine = new Engine({
  // promotional settings (about 98.7% return): 6% house edge, golden round 1 in 25 (x3 in a quarter of them)
  config: { houseEdge: Number(process.env.HOUSE_EDGE || 0.06), bonusChance: Number(process.env.BONUS_CHANCE || 0.04), bonusX3Share: Number(process.env.BONUS_X3_SHARE || 0.25) },
  crypto: nodeCrypto,
  wallet,
  emit(type, data, pid) {
    let payload = Object.assign({ t: type, serverTime: Date.now() }, data || {});
    if (type === 'balance' && pid) payload.balance = balances.get(pid) || 0;
    if (type === 'feed') { payload = Object.assign({}, payload); delete payload.pid; payload.key = hashKey(data.pid) + ':' + data.slot; }
    if (pid) (sockets.get(pid) || []).forEach((ws) => sendTo(ws, payload));
    else wss.clients.forEach((ws) => sendTo(ws, payload));
  }
});
const keyCache = new Map();
function hashKey(pid) { if (!keyCache.has(pid)) keyCache.set(pid, crypto.createHash('sha1').update(String(pid)).digest('hex').slice(0, 10)); return keyCache.get(pid); }

/* ---------- static files for local testing ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.mp3': 'audio/mpeg', '.css': 'text/css', '.md': 'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, path.normalize(p));
  if (!f.startsWith(ROOT) || f.includes(path.sep + 'server' + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

/* ---------- chat (add moderation / reporting before a public launch) ---------- */
const chatLog = [], lastChat = new Map();
let chatId = 0;
function cleanText(t) {
  return String(t || '').replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/(https?:\/\/|www\.)\S*/gi, '***')
    .replace(/\b[a-z0-9-]+\.(com|net|org|co|zw|io|me|ly|link|xyz|info|biz)(\.[a-z]{2})?\b\S*/gi, '***')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '***')
    .replace(/\s+/g, ' ').trim().slice(0, 160);
}
function chat(user, text) {
  const t = cleanText(text);
  if (!t) return { ok: false, error: 'Type a message first.' };
  const now = Date.now(), times = (lastChat.get(user.id) || []).filter((x) => now - x < 60000);
  if (times.length && now - times[times.length - 1] < 2000) return { ok: false, error: 'Slow down a little.' };
  if (times.length >= 12) return { ok: false, error: 'Too many messages. Wait a minute.' };
  times.push(now); lastChat.set(user.id, times);
  const msg = { id: ++chatId, name: Engine.maskName(user.name), key: hashKey(user.id), text: t, at: now };
  chatLog.push(msg); if (chatLog.length > 40) chatLog.shift();
  wss.clients.forEach((ws) => sendTo(ws, { t: 'chat', msg }));
  return { ok: true };
}

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const user = authenticate(req);
  if (!balances.has(user.id)) balances.set(user.id, START_BALANCE);
  if (!sockets.has(user.id)) sockets.set(user.id, new Set());
  sockets.get(user.id).add(ws);
  const j = engine.join(user.id, user.name, 0);
  sendTo(ws, { t: 'hello', serverTime: Date.now(), id: hashKey(user.id), balance: balances.get(user.id), state: j.state, history: j.history });
  if (chatLog.length) sendTo(ws, { t: 'chat', msgs: chatLog });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    let r = { ok: false, error: 'Unknown request.' };
    if (m.t === 'bet') r = engine.placeBet(user.id, m.slot, m.amount, m.auto);
    else if (m.t === 'cancel') r = engine.cancelBet(user.id, m.slot);
    else if (m.t === 'cashout') r = engine.cashOut(user.id, m.slot, m.fraction);
    else if (m.t === 'side') r = engine.placeSide(user.id, m.amount);
    else if (m.t === 'unside') r = engine.cancelSide(user.id);
    else if (m.t === 'chat') r = chat(user, m.text);
    sendTo(ws, Object.assign({ t: 'reply', id: m.id, serverTime: Date.now() }, { ok: r.ok, error: r.error, mult: r.mult, win: r.win }));
  });
  ws.on('close', () => { const s = sockets.get(user.id); if (s) { s.delete(ws); if (!s.size) sockets.delete(user.id); } });
});

engine.start().then(() => {
  setInterval(() => engine.tick(), 25);
  server.listen(PORT, () => console.log('Kasongo server on http://localhost:' + PORT + '/?mode=live'));
});
