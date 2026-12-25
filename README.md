# Krikbuzz Live

India vs Australia in a looping T20 simulator. Node 22.16+, SQLite, native browser WebSockets and ws. No build step.

## Run the full app in Chrome

Use Node.js 22.16 or later with npm. No separate database server or API key is required for the local demo.

**Windows with dependencies already present** — Double-click **Start Krikbuzz.cmd** and keep its window open. If your default browser is different, open [the match centre](http://127.0.0.1:3000) in Chrome.

**From a fresh checkout** — Once the source is published, run these commands in a terminal. If you already have the source folder, open a terminal there and skip the first two commands.

```sh
git clone https://github.com/karthikeyan-2023/krikbuzz-live.git
cd krikbuzz-live
npm ci
npm start
```

Wait for `Ready 3000`, then open [http://127.0.0.1:3000](http://127.0.0.1:3000) in Chrome. The LIVE indicator should appear and the feed should update every 2.5 seconds. Check [server health](http://127.0.0.1:3000/api/health) if it does not connect. Opening index.html directly bypasses the server.

Press Ctrl+C to stop the server. Use `npm start` to restart it. Run `npm test` for isolated scoring, persistence, HTTP and WebSocket tests. The Node SQLite experimental warning is expected on Node 22.

Sign in → Create account. Predict the next over while the current one is being bowled. Sign in on a second device to compare the leaderboard and chat. Wicket alerts use browser Web Push after sign-in. Allow notifications and use a browser with PushManager support. After one online visit the service worker caches the shell and local storage retains the last 400 deliveries. Use HTTPS outside localhost.

## Configuration

- PORT defaults to 3000. HOST defaults to 127.0.0.1. Set HOST to 0.0.0.0 on a single persistent Node host behind TLS with WebSocket upgrades enabled. Mount a writable persistent volume and set DB to its database path. GitHub Pages cannot host this server.
- OPENAI_API_KEY enables model selection of commentary, answer facts and chat moderation. MODEL defaults to gpt-4o-mini. Only send questions and chat if comfortable sharing them with the provider. At one call every 2.5 seconds, continuous commentary can incur substantial charges. Omit the key for local rules. Never commit credentials.
- ADMIN_SECRET is optional. To bootstrap an administrator, set a long random secret, include the matching adminSecret in a signup request over HTTPS, then remove the environment variable and restart. The server ignores client role claims. Signups otherwise produce fans. Passwords use salted scrypt and only session token hashes are stored. Tokens expire in 24 hours.

## API and walkthrough

GET /api/health, /api/matches, /api/matches/demo/balls?since=0, /api/matches/demo/leaderboard and /api/matches/demo/chat are public. POST JSON to /api/auth/signup with email, password (8+ characters), name or /api/auth/login with email and password. Use the returned token as Authorization Bearer for POST requests under /api/matches/demo/.

| Route | JSON fields | Result |
|---|---|---|
| predictions | innings, over, bucket, optional round | One pick per user per round and over. Buckets 0-5, 6-10, 11+ |
| chat | text | Four attempts per ten seconds per user, 240 characters |
| ask | question | answer, seq, source |
| simulate | empty object | Admin advances one delivery |

The first run seeds 46 events. Sequence numbers continue across innings and rounds. A wide adds a run without consuming a ball. The first delivery locks its over, even a wide. Each over settles atomically with its closing ball. Exact picks earn 10, adjacent picks 3, others 0. The top 100 accumulate across rounds.

Connect to /ws?matchId=demo&since=42 with the last processed sequence. The server synchronously queues later committed balls in order before sync and live traffic. Ignore non-ball frames when advancing the cursor. The client reconnects on a gap. To verify, disconnect the browser network for ten seconds then reconnect and compare against GET balls.

The model can select only a server-authored fact or line. Invalid model output, network errors or missing credentials trigger deterministic rules. Unsupported questions can return unavailable. Local moderation has limited language coverage. No player-level statistics are simulated.

## Capacity

The load test uses 50 local sockets with three replayed events each and twelve live deliveries each. It does not measure hosted latency. At 100,000 fans, synchronous fan-out, socket buffers, full-history replay and database contention become bottlenecks. Use a single simulator writer, bounded replay pages, shared durable storage, Redis pub/sub across gateway instances with sequence gap repair, distributed rate limits and separate model workers. The default launch runs one instance. Monitor database growth and archive old rounds before sustained use.


## Full application and optional services

Use the Windows launcher for the actual application. The standalone HTML preview is separate and has no server access. The launcher checks for dependencies without automatically installing anything. The match uses the required demo simulator, not a sports data provider.

- Sign in to enable alerts and My predictions. The latter shows ten recent picks with settlement points. Admin accounts also see Simulate delivery. Signing out revokes the token.
- Web Push keys are generated once in SQLite. Set VAPID_CONTACT to a real mailto address or public HTTPS contact URL for production. Apple's service rejects localhost contacts. Browser subscriptions remain active until disabled. A browser may deliver alerts after the tab closes. Voice questions need browser speech recognition and microphone permission.
- For two local processes use the same absolute DB path on a local disk and the same REDIS_URL on both. Start the primary on port 3000 first. In a second terminal set REPLICA=1, PORT=3001 and PRIMARY_URL=http://127.0.0.1:3000 and run npm start. The primary owns simulation and writes. The second instance forwards API requests and fans out Redis events, checking SQLite every 500 ms for missed deliveries. This configuration does not support independent disks or automatic primary failover. Open one client per port, compare sequences, post chat across ports and reconnect with the last sequence. Use a separate database for tests.
- The model ranks grounded commentary and three-highlight summaries and classifies questions and chat. The scorecard remains authoritative. Set a valid OPENAI_API_KEY in the server environment and restart to enable live model requests. No keys belong in browser code.
- Tests exercise a local server and a temporary database. Browser permission prompts, actual push delivery, speech recognition, external AI responses, service-worker offline reload and Redis fan-out require separate environment checks.
