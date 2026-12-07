# Kasongo Kombi Chase — developer handoff

A crash-style multiplier game for BezBets. Kasongo drives his BezBets kombi and a tow truck chases him. The multiplier climbs until the tow truck hooks him. Players cash out before that.

This package has two parts:

- **A finished game screen** (HTML5 canvas, no framework).
- **A round engine with a reference WebSocket server** that works with real players.

The engine already runs both modes:

- **Demo mode:** everything runs in the browser, with simulated players and presenter controls.
- **Live mode:** the screen connects to the server, where real players share one round.

> **Not ready for real money yet.** The game is complete, but production needs BezBets login, the BezBets wallet, a certified RNG and regulator approval. The production checklist below covers all of these.

---

## 1. Files

| File | What it is |
|---|---|
| `index.html` | Page layout, styles and `KASONGO_CONFIG` (mode, server URL, token, currency) |
| `game.js` | The game screen: drawing, sound, bet panels, live bets panel, fairness checker. It never decides results. |
| `backend.js` | The two backends behind one interface: `DemoBackend` (in-browser) and `LiveBackend` (WebSocket client) |
| `engine-core.js` | The authoritative round engine: crash points, bets, cash-outs, golden rounds, tow truck bet. The browser demo and the Node server use the same file. |
| `server/server.js` | Reference game server (Node.js + `ws`). Serves the game and runs live rounds. |
| `assets/` | Art and audio |

## 2. Modes and how to run them

| Mode | How to open | What it is |
|---|---|---|
| **online** (default) | `index.html` | Real players together on the BezBets demo server (Supabase), with free demo credits. Players choose a name on first visit and keep their balance on that device. |
| **demo** | `index.html?mode=demo` | Everything runs in the browser with simulated players. Add `&presenter=1` (or just `?presenter=1`) for the investor presenter controls. |
| **live** | `index.html?mode=live&token=...` | Connects to your own WebSocket game server (`server/`). |

### Online mode (Supabase)
- The game server runs **inside the database**: `supabase/kasongo.sql` creates the tables and the `kg_*` functions. Run it once in any Supabase project.
- Every table is locked with row level security. The browser can only call the `kg_*` functions, using the public (publishable) key in `index.html`.
- The crash point and server seed never leave the database until the round ends.
- Rounds advance from the clock. Whichever player calls next moves the game forward, and an advisory lock means only one call does it at a time. Auto cash-outs are always paid at settlement, even if the player has left.
- Settings such as timings, house edge, golden-round chance, bet limits and starting credits live in the `kg_config` table (one row). The online game currently runs **launch promotion settings**: a 6% house edge and golden rounds in 1 of 25 rounds (a quarter of them ×3), about **98.7% RTP**. Return to the standard 7.5% / 3% / 0.3 (about 96%) after the promotion: `update kg_config set house_edge = 0.075, bonus_chance = 0.03, bonus_x3_share = 0.3;` Each round stores the settings it was played with, so older rounds still verify.
- **Chat:** `kg_chat_send` (2-second and 12-per-minute limits, links and phone numbers masked, 160 characters) and `kg_chat_poll`. Messages older than a day are deleted. Add moderation (mute, report, word filter) before a big public launch.
- Players are anonymous, identified by an id and secret stored in their browser. For real money, replace this with BezBets login and wallet calls.
- The screen polls `kg_poll` about 2–4 times a second. That is fine for demos with tens of players. For large crowds, move the feed to Supabase Realtime, or use the WebSocket server.

### Running locally

**Screen layout:** past results (one line, expand for the last 20) → game screen → left and right bet panels (each with auto bet and auto cash-out) → all bets list (collapsed until opened). Rules open from the **?** button.

**Presenter controls** (forced results, speed, demo tour) appear only in demo mode with `?presenter=1` in the address, for investor demos.

**Demo (no server):** open `index.html` through any web server. Browsers block parts of the game when the file is opened directly from disk.
```
npx serve .        # then open http://localhost:3000
```

**Live, with the reference server:**
```
cd server
npm install
npm start          # http://localhost:8080/?mode=live&token=player1
```
Open a second tab with `&token=player2` to see two players in the same round.

## 3. How it fits together

```
 Browser (game.js)  ──actions──▶  backend.js  ──WebSocket──▶  server.js ─▶ engine-core.js
        ▲                              │                         │
        └──────── events (state, balance, myBet, side, feed) ────┘
                                                                  ├─▶ BezBets wallet (debit / credit)
                                                                  └─▶ database / audit log (to add)
```

- **The server is the authority.** It owns the clock, the crash point, every bet and every payout. The client only shows them.
- **The client is told when the round started, not where it will end.** It draws the multiplier as `e^(growth × speed × seconds since startedAt)` and never sees the crash point until the round has ended. Cash-outs are priced by the server's clock at the moment the request arrives.
- **Auto cash-out happens on the server**, so it still pays if the player's connection drops.

## 4. WebSocket protocol

All messages are JSON. Every server message carries `serverTime` (ms), which the client uses to keep its clock in step with the server's.

### Client → server
| `t` | Fields | Notes |
|---|---|---|
| `bet` | `id, slot (0–9), amount, auto (0 or ≥1.01)` | Only while `phase = betting` |
| `cancel` | `id, slot` | Only while betting |
| `cashout` | `id, slot, fraction (1 or 0.5)` | Only while running. 0.5 banks half and keeps half in play. |
| `side` | `id, amount` | Tow truck bet. Only while betting. |
| `unside` | `id` | Cancels the tow truck bet |

Every request gets a reply: `{t:'reply', id, ok, error?, mult?, win?}`.

### Server → client
| `t` | Fields |
|---|---|
| `hello` | `id` (this player's public key), `balance`, `state`, `history[]` |
| `state` | `phase` (`betting`\|`intro`\|`running`\|`crashed`), `roundId`, `hash`, `clientSeed`, `bettingAt`, `endsAt`; from intro on `bonus`, `introAt`, `revealAt`, `startsAt`; from running on `startedAt`, `speed`, `growth`; when crashed `crashPoint`, `serverSeed`, `crashedAt`, `nextAt` |
| `balance` | `balance` |
| `myBet` | `slot, stake, live, win, done, auto, at` or `{slot, cancelled:true}` |
| `side` | `amount, result` (0 = open, −1 = lost, >0 = amount won) |
| `feed` | `type` (`bet`\|`cancel`\|`cashout`\|`lost`), `key` (playerKey:slot), `name` (masked), `amount`/`part`, `mult`, `win`, `bonus` |

Round timeline (defaults):
1. **Betting:** 8 s.
2. **Golden round reel animation:** 3 s, golden rounds only.
3. **"Tow truck is coming" intro:** 2.4 s.
4. **Run:** until the crash point.
5. **Result screen:** 4.4 s.

## 5. Production checklist

1. **Login.** Replace `authenticate()` in `server.js` with BezBets session or JWT validation. Pass the player's session token to the page; `KASONGO_CONFIG.token` reads `?token=`.
2. **Wallet.** Replace the in-memory `wallet` with the BezBets wallet API:
   - Debit before accepting a bet.
   - Credit every cash-out and tow-bet win.
   - Make each call idempotent, keyed on `roundId + playerId + slot + action`.
   - The wallet calls will be async. Restructure `placeBet` so it replies only after the debit is confirmed.
3. **Persistence and audit.** Store every round (seed, hash, crash point, golden multiplier) and every bet, cash-out and settlement in a database before it is announced. Resume or refund open bets after a server restart.
4. **RNG certification.** The crash point comes from `HMAC-SHA256(serverSeed, clientSeed:roundId)`, and `serverSeed` comes from the operating system's secure random source. Have the RNG and maths certified by an accredited test lab, and get approval from the Zimbabwe Lotteries and Gaming Board before real-money play.
5. **RTP and golden rounds.** See section 6. **The demo settings pay out more than they take in.** Set `bonusChance` and `houseEdge` to the approved values before launch.
6. **Liability limits.** Add a maximum payout per bet and per round, and enforce `minBet` and `maxBet` per currency.
7. **Responsible gambling.** Hook in BezBets deposit, loss and session limits, self-exclusion, and age checks.
8. **Remove demo features.** In live mode the presenter controls and simulated players are switched off automatically. Never expose the `demo*` engine methods on a live server.
9. **Hosting.** Serve over HTTPS/WSS (the fairness checker needs a secure page). Run one engine process per game room, because the engine is the single authority. Scale the WebSocket fan-out behind it, for example with Redis pub/sub.
10. **Artwork licence.** **The tow truck image (`assets/c_tow.png`) carries stock-photo watermarks.** License it or replace it before launch.

## 6. Maths

- **Main bet:** `crashPoint = floor(100·(1−houseEdge)/(1−r))/100`, with `r` uniform in [0,1). The return to player is `1 − houseEdge` at any cash-out target (96% at the default 4%). About 4% of rounds end at 1.00×.
- **Golden rounds:** these multiply every cash-out in the round. Overall RTP = `(1 − houseEdge) × E[golden]`, where `E[golden] = 1 + bonusChance × (1·(1−x3Share) + 2·x3Share)`.

| bonusChance | houseEdge | Overall RTP |
|---|---|---|
| 0.15 (demo) | 0.04 | **≈ 114.7% — loses money** |
| 0.02 | 0.064 | ≈ 96.0% |
| 0.03 | 0.075 | ≈ 96.0% (standard) |
| 0.04 (x3 share 0.25) | 0.06 | ≈ 98.7% (launch promotion) |
| 0 (no golden rounds) | 0.04 | 96.0% |

- **Tow truck bet:** wins when the crash point is below 2.00×. That happens with probability 0.52, and it pays 1.84×, so its RTP is 95.7% (97.5% with the 6% promotion edge, where the probability is 0.53).

## 7. Provably fair

- **Before betting closes:** the screen shows `SHA-256(serverSeed)` under the round number.
- **After the round:** the seed is revealed.
- **Checking:** tapping any past result opens a panel that recalculates the result in the player's browser. Rounds forced from the demo presenter controls are labelled as forced.

## 8. Changing the look and sound

- **Theme:** colours are CSS variables at the top of `index.html`.
- **Text and gags:** Kasongo's lines, the tow truck driver's lines and the news ticker are arrays near the top of the client state section in `game.js`.
- **Music:** `assets/mischief.mp3` (betting), `assets/chase.mp3` (run) and `assets/voice.mp3` (voice under the chase).
- **Gags never affect the result:** close calls, potholes and ZESA blackouts are cosmetic and random. They never use or hint at the crash point, which the client does not know until the round ends.
