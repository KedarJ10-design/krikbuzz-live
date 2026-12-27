# Krikbuzz Live

[Open the live match](https://krikbuzz-live.de.deplexo.com/) · [Check service health](https://krikbuzz-live.de.deplexo.com/api/health)

The public demo runs one Node.js container on Deplexo with Aiven PostgreSQL and Gemini. You can watch and ask questions without signing in. Create a fan account to predict and chat.

Follow a simulated India vs Australia T20 match, make a prediction before the next over, chat with fans and ask questions about the score. The game loops under `demo`. The players and events are fictional.

The web app, API and WebSocket share one origin. See [architecture and data model](ARCHITECTURE.md), [deployment steps](docs/deployment.md) and [the first server lesson](docs/day-1.md).

Read [how one ball reaches your phone](docs/walkthrough.md) for a beginner walkthrough of the code.

## Run from a clean checkout

Use Node.js 22.17 or newer, npm and PostgreSQL. The examples below use PowerShell. On other platforms use `npm` for `npm.cmd` and `cp` for `Copy-Item`.

```powershell
npm.cmd ci
Copy-Item .env.example .env
```

Only copy the example on a fresh checkout. In `.env`, set a new local `POSTGRES_PASSWORD`. Choose one database option.

- For Docker Desktop, run `npm.cmd run db:docker:start`. This starts a persistent PostgreSQL instance on loopback port 55432. Stop it with `npm.cmd run db:docker:stop`.
- For an existing database, set `DATABASE_URL` to a dedicated PostgreSQL database with permission to create tables. Alternatively configure the individual `POSTGRES_*` values. Keep all connection credentials private.

The app creates its tables and the demo stream on startup. To enable AI, use one of the following options before launching.

1. **Local Qwen.** Run `node scripts/model.mjs` to download and verify the 491 MB [Qwen2.5 0.5B Instruct model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). Install [llama.cpp](https://github.com/ggml-org/llama.cpp) and run the command below in a separate terminal. Set `LLM_URL=http://127.0.0.1:18765/v1` in `.env`.
2. **Gemini.** Set `GEMINI_API_KEY` and a model accessible to your account in `GEMINI_MODEL`. A nonempty Gemini key takes priority. Check quota before running continuously. Gemini selects wording for each distinct delivery outcome and orders highlights for comparable innings finishes. The server reuses these choices in memory, inserting current names and verified facts each time. New outcomes, restarts, retries, supported questions and chat moderation consume quota.

For managed PostgreSQL, keep `DATABASE_URL` in the hosting dashboard. When the provider uses its own certificate authority, put its public PEM certificate in `DATABASE_CA`. The app accepts the PEM on one line or multiple lines and verifies the server identity.

```powershell
llama-server -m .local/qwen.gguf --host 127.0.0.1 --port 18765 --threads 5 -c 4096 -np 2
```

Without a reachable provider the simulator keeps running. Factual delivery descriptions and supported statistical answers still work. AI commentary and summaries wait for retry. Chat requires moderation and returns 503 if moderation cannot run.

For a small database set `COMPACT_HISTORY=1`. Once a game finishes and all AI work for it is saved, the app packs its complete delivery history into a verified gzip archive inside PostgreSQL. HTTP and WebSocket replay read both forms. Pending AI work, users, picks, chat and summaries still use normal storage. Monitor actual database usage and provider limits.

```powershell
npm.cmd run build
npm.cmd start
```

Open [the match](http://127.0.0.1:3000/) or [health endpoint](http://127.0.0.1:3000/api/health). The server defaults to loopback port 3000. Use `npm.cmd run dev` to watch server source changes after building. Rebuild to update the web client.

### Test logins

Run `npm.cmd run test:login` with the app running to create and verify a fresh fan account. Open the printed `.local/fan-….txt` path for the app URL, email and password, one per line. Only you have this file. The script defaults to localhost. Set `BASE_URL` to your own HTTPS deployment to create an account there.

Public viewing and asking need no account. Use **Sign in → Create account** with a fresh test address such as `fan1@example.test` and a password you choose (6–128 characters). Use the same address and password to sign back in. Every signup is a fan. No privileged password is distributed.

For a local admin test, create a second fan you control, then run `node --env-file=.env dist/admin.js your-test-email` with the actual email. Only the operator should run this command. Sign back in. The server looks up roles on each request.

### Feature status

| Area | Implementation and checks |
| --- | --- |
| Scoring | Two innings, wickets, extras, free hits, chase, run rate, new match. Test fixtures cover boundaries and resets. |
| Realtime | Plain WebSocket, ordered catch-up, periodic reconciliation. Tested with 50 clients locally and on the public demo. |
| Accounts and predictions | Argon2id, expiring bearer sessions, server roles, one pick per over, live standings. Tested in an isolated schema. |
| Fan chat | Five attempts per rolling ten seconds per account. Rules plus model moderation before persistence and broadcast. Model verdicts can be wrong. |
| AI | Tested Qwen locally for commentary, answers, moderation and three innings highlights. Verified live Gemini commentary, match questions and moderated chat on Deplexo. |
| Mobile and offline | Responsive interface, cached public scorecard, keyboard controls, install manifest and offline reload test. Voice Ask and Web Push depend on browser support and permission. Real device delivery unverified. |
| Scaling | Two local Node processes with PostgreSQL and Redis Pub/Sub. Optional HTTPS and Nginx configurations supplied. See deployment notes for host checks. |

## HTTP and WebSocket contract

For protected requests send `Authorization: Bearer <token>`. JSON request keys are listed below. Substitute `demo` for `:id`.

| Request | Input and response |
| --- | --- |
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | email, password, name → token, user |
| POST /api/auth/login | email, password → token, user |
| POST /api/auth/logout | Revoke current session |
| GET /api/matches | matches array with score, seq, innings and open pick |
| GET /api/matches/:id/snapshot | Latest score, 60 recent deliveries, messages, standings, signed-in picks and summaries |
| GET /api/matches/:id/balls?since=41 | balls array with every seq above 41, ordered |
| WS /ws?matchId=demo&since=41 | Replays 42 onward before live messages. Only a ball advances seq. |
| POST /api/matches/:id/predictions | Signed in. innings, over, bucket. Use 0-5, 6-10 or 11+. Optional game prevents stale submissions across loops. |
| GET /api/matches/:id/leaderboard | leaderboard array for the current game |
| POST /api/matches/:id/chat | Signed in. text, up to 300 characters. 422 blocked, 429 throttled |
| POST /api/matches/:id/ask | question → answer and snapshot seq |
| POST /api/matches/:id/simulate | Admin only. Advance one delivery |
| POST /api/matches/:id/push | Register or remove a browser subscription |

## Tests

- `npm.cmd test` runs the fast scoring, guardrail and health tests.
- `npm.cmd run test:contract` uses built files and creates then drops a random test schema in the configured database. Use a development database with schema creation rights. With AI enabled it also exercises real moderation and commentary.
- `npm.cmd run test:browser` requires a running local app and Chrome. It creates a disposable fan and submits a real pick on the local demo. Tests include offline reload, reconnect and viewport widths from 320 to 1440 pixels.
- `npm.cmd run test:accessibility` runs axe in Chrome on desktop and mobile layouts, tests keyboard focus and simulates microphone and notification permissions. Still test real devices and a screen reader.
- `npm.cmd run test:redis` starts two temporary app processes with a separate schema and Redis channel. Set `TEST_REDIS_URL` to a development Redis URL. It checks a Redis-only message on both servers, counts ball publications and runs the load test. Inference is disabled for these temporary servers.
- `npm.cmd run test:deployment` checks one origin in `BASE_URL` or localhost. It exercises health, the app shell, live and recorded balls, fresh commentary, the leaderboard and supported and unsupported questions.
- `npm.cmd run test:load` requires a running app. By default it checks 50 sockets over 60 new balls, compares ordered streams to HTTP history, then replays through a new live delivery. Set `BASE_URL` to a test origin or two comma-separated origins for split traffic. Synchronize clocks before remote measurements.

The public demo on 27 December 2026 delivered all 60 balls to 50 clients in order, matched HTTP history and replayed through the next live delivery. The largest ball interval was 2,514 ms. Clock skew invalidated the first latency measurement. For a single remote instance, set `CHECK_CLOCK=1` with `BASE_URL` to measure the server clock offset before and after the test. The script reports the raw differences and uses the largest plausible offset for its one-second check, assuming stable clocks. It never changes the system clock.

One local run on 26 December 2026 recorded 3,000 receipts, 9 ms p95, 41 ms maximum and a maximum delivery gap of 2,513 ms. The clock starts at delivery creation and stops at WebSocket receipt. These are development measurements.

The separate two-server Redis run on 26 December delivered all 60 balls to all 50 clients in order. The 3,000 receipts took at most 9.66 ms each, with a 6.03 ms p95 and a maximum ball gap of 2,508 ms. Reconnect replay continued into the next live delivery. The test used a shared machine timer and disabled model work on the two test servers. A separate PostgreSQL and Qwen contract test checked commentary on every delivery of a short innings and three distinct highlights.

## AI usage log

| Date (IST) | Tool | Use |
| --- | --- | --- |
| 21 Dec 2026 | OpenAI Codex | Planning, lesson materials, initial server, database configuration, health test and setup. |
| 26 Dec 2026 | OpenAI Codex | Generated and revised the match engine, API, UI, WebSocket flow, AI integration, deployment configuration, documentation and tests. Ran local tests and reviewed screenshots. |
| 26 Dec 2026 | OpenAI Codex | Improved abuse checks, accessibility and offline behavior. Added test logins, simulated browser permission tests, two-server checks and HTTPS deployment instructions. |
| 27 Dec 2026 | OpenAI Codex | Checked free hosting limits, added optional compressed game history, reduced startup memory for single-server deployments and tested replay across storage formats. |
| 27 Dec 2026 | OpenAI Codex | Prepared managed PostgreSQL TLS validation, reduced idle database traffic and cached identical Gemini commentary requests. |
| 27 Dec 2026 | OpenAI Codex | Reduced repeated Gemini requests by caching wording and recap order. Added a mock provider test for player and score changes. |
| 27 Dec 2026 | OpenAI Codex | Deployed to Deplexo with Aiven PostgreSQL and Gemini. Tested the public app in Chrome Incognito, checked accounts, picks, chat and replay, and added optional remote clock checks. |
| 27 Dec 2026 | OpenAI Codex | Observed a temporarily stalled browser stream. Added a 6.5-second silence check to resume from the last ball and diagnostics for disconnections during load tests. |
| 26 Dec 2026 | Qwen2.5 via llama.cpp | Runtime commentary, structured moderation, fact-constrained answers and highlight ordering. Normal chat initially triggered false positives. The prompt was revised and samples retested. |

Do not commit `.env`, model files, local database files, test credentials or live tokens.
