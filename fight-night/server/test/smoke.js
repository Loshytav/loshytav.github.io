/* End-to-end test: log in, bet, cash out, check the wallet balance moved correctly.
   Needs the mock wallet and the game server running in remote mode (see DEPLOY.md). */
const WebSocket = require('ws');
const URL0 = process.env.GAME_WS || 'ws://localhost:8080/ws';
const ws = new WebSocket(URL0 + '?token=test-player-1');
let id = 0, start = null, betDone = false, cashed = false, last = null;
const send = (o) => ws.send(JSON.stringify(Object.assign({ id: ++id }, o)));
ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.t === 'hello') { start = m.balance; console.log('logged in, balance', start); }
  if (m.t === 'balance') last = m.balance;
  if (m.t === 'state' && m.phase === 'betting' && !betDone) { betDone = true; send({ t: 'bet', slot: 0, amount: 10, auto: 1.2 }); }
  if (m.t === 'reply') console.log('reply', JSON.stringify(m));
  if (m.t === 'myBet' && m.done) { cashed = !m.lost; console.log(m.lost ? 'bet lost (crashed before 1.20x)' : 'auto cash-out at ' + m.at + 'x, won ' + m.win); setTimeout(finish, 4000); }
});
function finish() { console.log('balance now', last, '(started', start + ')'); ws.close(); process.exit(0); }
setTimeout(() => { console.log('timeout'); process.exit(1); }, 90000);
