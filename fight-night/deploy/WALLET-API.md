# Kasongo Fight Night – Wallet API

This is how the game server talks to the BezBets player wallet. It is the usual "seamless wallet" setup: players use their normal BezBets balance and no money is held inside the game.

**If your platform already has its own game-provider wallet API**, send us its documentation. We will change `server/wallet.js` to call your API instead, and nothing on your side has to change.

---

## 1. How the money moves

```
Player opens the game from bezbets.co.zw
  -> website launches  https://games.bezbets.co.zw/?token=<launch token>
  -> game server  POST /authenticate {token}          -> player id, name, balance
Player places a bet
  -> game server  POST /bet       {txId, amount}       -> stake taken, new balance
Player cashes out (or the auto cash-out triggers)
  -> game server  POST /win       {txId, amount}       -> win paid, new balance
Bet loses (Kasongo is knocked out first)
  -> game server  POST /win       {txId, amount: 0}    -> bet closed, nothing paid
Player cancels a bet before the bell, or a bet must be undone
  -> game server  POST /rollback  {txId, refTxId}      -> stake returned
```

## 2. General rules

- All calls are `POST <WALLET_URL>/<route>` with a JSON body over HTTPS.
- **Signature:** header `X-Signature` = HMAC-SHA256 of the raw request body, using the shared secret (`WALLET_SECRET`), written as lowercase hex. Reject any request whose signature does not match.
- Every body also contains `gameId` ("kasongo-fight-night"), `currency` (e.g. "USD") and `timestamp` (Unix time in milliseconds). Reject requests whose timestamp is more than 5 minutes old.
- **Answer with HTTP 200 and JSON** `{ "ok": true, "balance": 123.45 }`, or `{ "ok": false, "error": "<CODE>" }`. Amounts and balances have 2 decimal places.
- **Idempotency (important):** every money call has a `txId`. If the same `txId` arrives twice, do not move the money again; return the original answer (or `{ "ok": false, "error": "DUPLICATE" }`). The game server retries calls that time out.
- Answer within 5 seconds. If `/bet` gets no answer, the game refuses the bet and sends a `/rollback` for it, in case the stake was taken.
- `/win` and `/rollback` are retried until they succeed, including after a server restart, so a player is always paid.

## 3. Routes

### POST /authenticate
Checks the launch token and identifies the player.

Request: `{ "token": "abc123…" }`
Response: `{ "ok": true, "playerId": "P1001", "name": "Tendai M", "balance": 500.00, "currency": "USD" }`
Errors: `INVALID_TOKEN`, `PLAYER_BLOCKED`

Use a short-lived, single-use launch token (for example valid for 2 minutes), not the player's website session cookie. The game shows only a masked name to other players (e.g. "T***i").

### POST /bet
Takes the stake.

Request: `{ "txId": "kasongo-fight-night-1532-a1b2c3d4e5-0-bet", "playerId": "P1001", "amount": 10.00, "roundId": 1532, "slot": 0 }`
Response: `{ "ok": true, "balance": 490.00 }`
Errors: `INSUFFICIENT_FUNDS`, `PLAYER_BLOCKED`, `LIMIT_REACHED` (responsible-gambling limits), `INVALID_AMOUNT`

`slot` is 0 or 1: a player can have two bets in the same round.

### POST /win
Pays a win or closes a losing bet.

Request: `{ "txId": "…-0-bet-win1", "betTxId": "…-0-bet", "playerId": "P1001", "amount": 15.40, "roundId": 1532, "slot": 0, "multiplier": 1.54, "final": true }`
Response: `{ "ok": true, "balance": 505.40 }`

- `amount: 0` with `txId` ending `-lost` means the bet lost. Use it to close the bet in your reports.
- A bet can be paid in two parts ("cash out half"): `…-win1` with `final: false`, then `…-win2` (or `…-lost`) with `final: true`.
- A `/win` must always succeed when it refers to a valid bet, even if the player has logged out or is blocked, because the player has already won the money.

### POST /rollback
Returns a stake (the player cancelled before the bell, or the game could not accept the bet).

Request: `{ "txId": "…-0-bet-refund", "refTxId": "…-0-bet", "playerId": "P1001", "amount": 10.00, "roundId": 1532, "slot": 0, "reason": "cancelled" }`
Response: `{ "ok": true, "balance": 500.00 }`

If `refTxId` was never processed, or was already rolled back, change nothing and return `ok: true` with the current balance.

## 4. Reports and reconciliation

The game server keeps its own records in `DATA_DIR`:
- `rounds.jsonl`: every round's result, with the provably fair hash, server seed and client seed;
- `bets.jsonl`: every bet, win, loss and refund, with transaction ids;
- `outbox.jsonl`: every money call and whether the wallet confirmed it.

GGR for a period = sum of `/bet` amounts − sum of `/win` amounts − sum of `/rollback` amounts. The game's totals and the wallet's totals should match exactly. `GET /health` shows how many money calls are still unconfirmed; this should normally be 0.

## 5. Testing

`server/mock-wallet.js` is a working example of this API, including signature checks and idempotency. Point the game at it to test, then at your staging wallet:

```
WALLET_SECRET=test-secret node mock-wallet.js
WALLET_MODE=remote WALLET_URL=http://localhost:9090 WALLET_SECRET=test-secret node server.js
open http://localhost:8080/?token=test-player-1
```
