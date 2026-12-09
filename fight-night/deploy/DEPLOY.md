# Kasongo Fight Night – Deployment guide (for Aardvark / the BezBets platform team)

Kasongo Fight Night is a BezBets-owned crash game. This package contains everything needed to run it on a BezBets server under a BezBets address, and to connect it to the BezBets player wallet.

## What is in the package

| Folder | Contents |
|---|---|
| `game/` | The game the player sees: `index.html`, `game.js`, `backend.js`, `engine-core.js`, `brand.js` and `assets/` (art, sounds, icons). Static files. |
| `server/` | The game server (Node.js 18+): runs the rounds, takes bets, pays wins through the wallet and records everything. `mock-wallet.js` is a test wallet; `test/smoke.js` is an end-to-end test. |
| `deploy/` | `Dockerfile`, `docker-compose.yml`, `nginx.conf` (HTTPS + WebSocket), `kasongo.service` (systemd), this guide and `WALLET-API.md`. |
| `docs/` | Game README: maths and RTP, provably fair, animation and branding notes. |

## 1. Server requirements

- Linux VM, 2 vCPU, 2 GB RAM, 20 GB disk is plenty to start (one process serves thousands of players). Ubuntu 22.04/24.04 recommended.
- Either Docker, or Node.js 20 LTS + nginx.
- A DNS record: `games.bezbets.co.zw` → the server's IP, plus a TLS certificate (Let's Encrypt is fine).
- Outbound HTTPS from the game server to the wallet API.
- Firewall: open 80/443 only. The game server listens on 127.0.0.1:8080 behind nginx.

## 2. Install with Docker (recommended)

```bash
cd /opt && unzip Kasongo-Fight-Night-Deployment.zip && cd Kasongo-Fight-Night-Deployment
cp server/.env.example server/.env        # then edit server/.env (section 4)
docker compose -f deploy/docker-compose.yml up -d --build
curl http://127.0.0.1:8080/health          # {"ok":true,...}
```
Then put `deploy/nginx.conf` in `/etc/nginx/sites-available/`, enable it, get the certificate (`certbot --nginx -d games.bezbets.co.zw`) and reload nginx.

## 3. Install without Docker

```bash
sudo mkdir -p /opt/kasongo-fight-night && sudo cp -r game server /opt/kasongo-fight-night/
cd /opt/kasongo-fight-night/server && npm install --omit=dev
cp .env.example .env                       # edit it
sudo useradd -r kasongo && sudo chown -R kasongo /opt/kasongo-fight-night
sudo cp ../../deploy/kasongo.service /etc/systemd/system/ && sudo systemctl enable --now kasongo
```
Then set up nginx as above.

## 4. Settings (`server/.env`)

| Setting | Meaning |
|---|---|
| `WALLET_MODE` | `remote` for the real wallet. `demo` uses test balances; never use it for real money. |
| `WALLET_URL`, `WALLET_SECRET` | Base URL of the wallet API and the shared HMAC secret (see `WALLET-API.md`). |
| `CURRENCY` | Currency code sent to the wallet. |
| `ALLOWED_ORIGINS` | Sites allowed to open the game connection (the BezBets domains). |
| `HOUSE_EDGE`, `BONUS_CHANCE`, `BONUS_X3_SHARE` | Game maths. The defaults give about 98.7% return to player. Do not change them without approval: they change the certified RTP. |
| `MIN_BET`, `MAX_BET` | Stake limits per bet. |
| `CHAT_ENABLED` | In-game chat between real players (links and phone numbers are masked automatically). |
| `DATA_DIR` | Where round, bet and transaction records are kept. **Back this up daily**; regulators and reconciliation rely on it. |

## 5. Putting the game on bezbets.co.zw

1. The game is a normal casino tile/game in the lobby.
2. When a logged-in player opens it, the platform creates a short-lived launch token and loads:
   `https://games.bezbets.co.zw/?token=<launch token>&lang=en`
   in an iframe (full width, 16:9 on desktop, full screen on mobile), or in a new page.
3. The game server calls `/authenticate` with that token, then `/bet`, `/win` and `/rollback` as the player plays (`WALLET-API.md`).
4. If the platform already has a provider API for games such as Aviator, send its documentation and we will adapt `server/wallet.js` to it.

Tile and promo artwork is in the Kasongo Fight Night handover and promo packs.

## 6. Test checklist before going live

- [ ] `npm test` (in `server/`, with `mock-wallet.js` running and the server on `WALLET_MODE=remote`) passes: login, bet, auto cash-out, balance updated.
- [ ] On staging with the real wallet: bet, cash out, cash out half, lose, cancel before the bell, two bets in one round, insufficient balance, blocked player.
- [ ] Stop the wallet during a round: wins are paid automatically once it is back (`unconfirmed` in `/health` returns to 0).
- [ ] Restart the game server mid-round: no double payments; round numbers continue.
- [ ] GGR from `bets.jsonl` matches the wallet's report for the same period.
- [ ] Mobile (Android Chrome, iPhone Safari) and desktop inside the website iframe.
- [ ] Responsible-gambling limits and self-exclusion are enforced by the wallet (`/bet` returns `LIMIT_REACHED` / `PLAYER_BLOCKED`).

## 7. Running it

- Health: `GET /health` (from the server itself) → current round, phase, connected players, unconfirmed wallet calls.
- Logs: `docker compose logs -f` or `journalctl -u kasongo -f`.
- Updating the game: replace `game/` (and `server/` if changed), then restart. Active rounds continue after a restart and unpaid wins are re-sent.
- Branding (logos, billboard images on the arena screens): `game/brand.js` and `game/assets/brand/`. See `docs/README.md` section 8a.

## 8. Before real money

- The random number generator and game maths should be tested by an accredited lab (e.g. GLI, BMM, iTech Labs), and the game approved as the Lotteries and Gaming Board requires.
- Every round is provably fair: the hash of the result is published before betting opens, and the seeds are revealed after (`rounds.jsonl`, and the fairness button in the game).

Contact for the game: BezBets (bezbets.co.zw).
