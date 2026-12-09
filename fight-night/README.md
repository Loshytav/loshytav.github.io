# Kasongo Fight Night — developer handover

A crash-style multiplier game for BezBets. Kasongo boxes **The Giant** in a sold-out BezBets arena. The multiplier climbs for as long as Kasongo stays on his feet. Players cash out before the Giant lands the knockout. If Kasongo lasts to **100,000x**, he knocks the Giant out and every open bet pays 100,000x.

- **Live demo (real players, free credits):** https://loshytav.github.io/fight-night/
- **Investor/presenter demo (simulated players):** https://loshytav.github.io/fight-night/?presenter=1

> **Not ready for real money yet.** The game screen, round engine, online server and fairness checks are complete. Real-money play still needs BezBets login, the BezBets wallet, persistence and audit, RNG certification and ZLGB approval (see section 6).

---

## 1. Files

| Path | What it is |
|---|---|
| `index.html` | Page layout, styles and `KASONGO_CONFIG` (mode, Supabase URL and public key, currency) |
| `game.js` | The game screen (HTML5 canvas, no framework): scene, camera, animation, sound, bet panels, live bets, chat, fairness checker. **It never decides results.** |
| `backend.js` | Three backends behind one interface: `DemoBackend` (in-browser), `SupabaseBackend` (Supabase RPC) and `LiveBackend` (WebSocket) |
| `engine-core.js` | The authoritative round engine (crash points, bets, cash-outs, golden rounds). Used by the demo and by `server/`. |
| `server/` | Reference WebSocket game server (Node.js + `ws`) |
| `supabase/fight-night.sql` | The online game server inside Postgres: `kf_*` tables and functions |
| `assets/` | Sprites (`*.webp`), arena plate (`arena_bg.jpg`), ring and foreground crowd layers, logo, icons, share image (`og.jpg`), sound effects (`sfx/`) |

## 2. Modes

| Mode | Address | What it is |
|---|---|---|
| **online** (default) | `index.html` | Real players share one round on Supabase with free demo credits. Players choose a name on first visit; balance is kept per device. |
| **demo** | `index.html?mode=demo` or `?presenter=1` | Everything runs in the browser with simulated players. `presenter=1` adds forced results and a speed control for pitches. |
| **live** | `index.html?mode=live&token=...` | Connects to your own WebSocket server (`server/`). This is the route to real money. |

Run locally through any web server (browsers block parts of the game from `file://`):

```
npx serve .                      # demo/online: http://localhost:3000
cd server && npm install && npm start   # live: http://localhost:8080/?mode=live&token=player1
```

## 3. Online server (Supabase)

- `supabase/fight-night.sql` creates the `kf_*` tables and functions. It is already installed in the BezBets `kasongo` Supabase project, next to (and separate from) the Kombi game's `kg_*` objects. Run it once in any other project to move it.
- Row level security locks every table. The browser can only call `kf_join`, `kf_poll`, `kf_bet`, `kf_cancel`, `kf_cashout`, `kf_refill`, `kf_chat_send` and `kf_chat_poll`, using the public key in `index.html`.
- The crash point and server seed never leave the database until the round has ended. Rounds advance from the clock under an advisory lock, and auto cash-outs are paid at settlement even if the player has left.
- Settings live in the one-row `kf_config` table: timings, `growth`, `max_mult`, `house_edge`, `bonus_chance`, `bonus_x3_share`, `min_bet`, `max_bet`, `start_balance`. Each round stores the settings it was played with, so old rounds still verify.
- Chat limits: 2 seconds between messages, 12 per minute, 160 characters, links and phone numbers masked, history kept for one day. Add moderation (mute, report, word filter) before a large public launch.
- The screen polls about 2–4 times a second. That is fine for tens to low hundreds of players. For bigger crowds use Supabase Realtime for the feed, or the WebSocket server.
- The side bet from the Kombi game is **switched off** in Fight Night: its functions are not granted to players and the UI has no side-bet card.

## 4. Live server and protocol (for the BezBets platform)

Production install, wallet connection and test checklist: `deploy/DEPLOY.md` and `deploy/WALLET-API.md`.

The server is the authority: it owns the clock, crash point, bets and payouts. The client is only told when the round started (`startedAt`) and draws `e^(growth × seconds)`; it learns the crash point when the round ends.

Client → server (JSON): `bet {id, slot, amount, auto}` (betting phase only) · `cancel {id, slot}` · `cashout {id, slot, fraction: 1 | 0.5}` (running only). Every request gets `reply {id, ok, error?, mult?, win?}`.

Server → client: `hello {id, balance, state, history[]}` · `state {phase: betting|intro|running|crashed, roundId, hash, clientSeed, bettingAt, endsAt, bonus, introAt, revealAt, startsAt, startedAt, growth, crashPoint, serverSeed, crashedAt, nextAt}` · `balance` · `myBet` · `feed`. All messages carry `serverTime` for clock sync.

Round timeline: betting 8 s → golden-round reel 3 s (golden rounds only) → bell and intro 2.4 s → fight until the crash point → result 4.4 s.

## 5. Maths

- `crashPoint = floor(100·(1 − houseEdge) / (1 − r)) / 100`, `r` uniform in [0, 1), from `HMAC-SHA256(serverSeed, clientSeed:roundId)`. Capped at 100,000x.
- Golden rounds multiply every cash-out in the round (x2, or x3 for `bonusX3Share` of golden rounds). Overall RTP = `(1 − houseEdge) × (1 + bonusChance × (1 + bonusX3Share))`.

| Setting | house edge | golden chance | x3 share | RTP |
|---|---|---|---|---|
| Online build now (launch promotion) | 0.06 | 0.04 | 0.25 | ≈ 98.7% |
| Standard | 0.075 | 0.03 | 0.30 | ≈ 96.0% |
| No golden rounds | 0.04 | 0 | – | 96.0% |
| `engine-core.js` demo defaults | 0.04 | 0.15 | 0.30 | ≈ 114.7% — demo only, **never use for real money** |

`server/server.js` reads `HOUSE_EDGE`, `BONUS_CHANCE` and `BONUS_X3_SHARE` from the environment (defaults 0.06 / 0.04 / 0.25). Set them to the approved values.

## 6. Production checklist

1. **Login:** replace `authenticate()` in `server/server.js` with BezBets session/JWT validation; pass the token to the page (`?token=`).
2. **Wallet:** debit before accepting a bet; credit every cash-out and auto cash-out. Make calls idempotent on `roundId + playerId + slot + action`; reply to a bet only after the debit is confirmed.
3. **Persistence and audit:** store every round (seed, hash, crash point, golden multiplier) and every bet, cash-out and settlement before announcing it. Refund or resume open bets after a restart.
4. **RNG certification and ZLGB approval** before real-money play.
5. **RTP:** set the approved values (section 5).
6. **Limits:** max payout per bet and per round; per-currency `minBet`/`maxBet`.
7. **Responsible gambling:** BezBets deposit, loss and session limits, self-exclusion and age checks.
8. **Demo features off:** presenter controls only work in demo mode; never expose the engine's `demo*` methods on a live server.
9. **Hosting:** HTTPS/WSS (the fairness checker needs a secure page). One engine process per game room; scale the fan-out (for example Redis pub/sub).
10. **Promotions:** the arena screen slides and ring apron offers are hard-coded in `game.js` (`PROMOS` and `buildApron`). Check every offer against its live promotion settings before each release, and never name game providers or payment processors.

## 7. Provably fair

The hash `SHA-256(serverSeed)` shows under the round number before betting closes. The seed is revealed after the round. Tapping any past result recalculates it in the player's browser.

## 8. Scene, animation and timing (for artists and front-end devs)

- **Layers and camera:** `sceneBegin()` draws the arena plate (parallax 0.35, blank LED screens filled with live promo slides), haze and spotlights (0.6), then the ring at world depth (1.0). Fighters and the referee are drawn in world space. `sceneEnd()` adds the ringside crowd (1.45) and the vignette. `camAim(x, y, zoom)` moves the 2.5D camera smoothly; `CAM.kick` adds a short punch-in.
- **Sprites:** one image per pose (`k_*` Kasongo, `g_*` Giant, `r_*` referee). `SPR` holds each pose's feet anchor; `KS`, `GS` and `RS` set on-screen height. Replace a pose by dropping in a new WebP of the same name (transparent, side view, same scale).
- **The Giant never lands a punch during the fight.** His attacks are a visible wind-up (`g_load`) → fast strike (`g_swing` → `g_punch`, whoosh and camera punch-in) that Kasongo slips under, then Kasongo counters. He attacks less as he gets hurt and not at all on the ropes. His only landed punch is the knockout (the crash).
- **Fight director (`FT`, `fightStep`, `strikeLands`):** Kasongo throws combos (jab, cross, hook, uppercut; lists in `CMB`). Each strike has a contact frame where the sound, flare and the Giant's reaction fire.
  - below 2x: everything is blocked (`g_block`, glove-on-glove sound);
  - 2x: shots start landing (`g_dazed` flinch, head snap, sweat spray);
  - 10x: most shots land, the Giant breathes heavy and drops his guard;
  - 25x: a finishing combo drives him back onto the right-hand ropes (`FT.push`), the ropes shake on every hit and he covers up between flurries.
  Crossing each of these tiers plays a scripted finishing combo with hit-stop and slow motion.
- **Round cards:** each round (`DIST`) opens with a letterbox, a light streak and a title band (`drawCine`, subtitles in `RSUB`) plus the bell.
- **Knockout:** strike 0.16 s → 0.14 s hit-stop with the camera snapped in on the impact → slow motion (40%) → Kasongo flies, lands, the referee counts. The heavy punch sound plays on the impact frame, not on a timer, so it stays in sync online.
- **100,000x:** on the ropes, a last jab-cross-hook, then the uppercut with hit-stop and slow motion; the Giant is launched, crashes to the canvas and bounces; the referee counts him out.
- **Camera director:** every betting window plays a different running order of shots, seeded by the round number so all players see the same cut: one of three arena angles (`plate_wide`, `plate_top` overhead with a slow turn, `plate_corner` low angle), then the ring card girl walking in with the next round number (`drawGirl`, broadcast lower third `lowerThird`), then fighter close-ups or a second arena angle. During the fight `fightShot()` cuts every 2.6 to 5 s between wide, two-shot, Kasongo close-up, Giant close-up and a low shot. It never cuts to a close-up while the Giant is winding up, during a round card or during hit-stop.
- **Accessibility:** if the device asks for reduced motion, screen shake, flashes and the camera punch-in are switched off. Flashes are short and dim for everyone.
- **Text:** Kasongo's lines, the Giant's lines, round names and milestone call-outs are arrays near the top of the client state section of `game.js`.

## 8a. Branding (no code changes needed)

All BezBets branding comes from `brand.js` and the files in `assets/brand/`:

| Entry | Used on | Format |
|---|---|---|
| `mark` | ring canvas centre (all angles), jumbotron, lower third | transparent PNG, light (white + red) |
| `markDark` | white corner pads, the ring card | transparent PNG, dark (black + red) |
| `wordmark` | ring apron, mat edges, canvas | transparent PNG for dark surfaces |
| `billboards` | LED screens round the arena and the jumbotron, in order | 800 x 480 JPG/PNG |
| `site` | mat, ticker, round card | text |

Replace a file with one of the same name (or edit the list) and reload. Logos are printed onto the arena plates in perspective at load time (`buildPlate`), so new logos land on the mat, apron, corner pad and screens automatically. Billboard rule: name games only (Aviator, Skypilot), never game providers.

## 9. Credits and licences

- Character, referee and arena artwork created for BezBets with Google Gemini.
- Sound effects: recorded punches, impacts, body fall, whoosh and bell from Pixabay (Pixabay Content License, free for commercial use). Details in `assets/sfx/CREDITS.txt`. No music track is included.
- Promotional fonts: Anton and Inter (SIL Open Font License). The game itself uses system fonts.
