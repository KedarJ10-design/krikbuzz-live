# Krikbuzz Live architecture

## Follow a delivery

```mermaid
flowchart LR
    Sim[Simulator] -->|claim due tick| Score[Scoring rules]
    Score -->|transaction| DB[(PostgreSQL)]
    DB -->|committed sequence| Hub[WebSocket hub]
    Hub -->|ordered balls| Phone[React app]
    Phone -->|HTTPS| API[Express API]
    API <--> DB
    API <-->|moderation and grounded answers| Model[Qwen or Gemini]
    DB -->|pending lines and highlights| Jobs[AI worker]
    Jobs <--> Model
    Jobs -->|save line| DB
    Jobs -->|commentary by ballSeq| Hub
    Hub <-->|live events| Redis[(Redis)]
    Redis <--> Peer[Second hub]
    Peer --> Fans[Other fans]
    Hub -->|wicket job| Push[Browser push service]
```

A process embeds a scheduler, API, WebSocket hub and asynchronous worker. Every scheduler checks the same due time. A PostgreSQL transaction locks the demo row, rechecks the time, calculates one delivery, appends it and updates the score and deadline. Other instances see the new deadline and skip the tick. Admin simulation uses the same writer with an explicit manual override.

The target interval is 2.4 seconds plus scheduler and database overhead. Check the largest gap rather than relying on the average. The worker runs separately from the delivery transaction. Push and commentary never delay the first broadcast.

## Deployment and measurement

The optional HTTPS overlay sends traffic from Caddy directly to either app instance. Both instances share PostgreSQL, push keys, the model and one Redis channel. Nginx exposes a separate loopback endpoint for local testing. The two proxies run in parallel. Each path has one trusted proxy hop.

The two-process Redis test creates a private channel and a temporary database schema. A synthetic message sent only through Redis must reach both hubs. The test then observes real publications, connects 25 clients per hub and compares all 50 streams against stored deliveries. On a single machine it uses the same monotonic OS timer in the sender and receiver. Public tests use Unix milliseconds and require synchronized clocks. The local timing field is omitted from production deliveries.

## Storage and rules

With `COMPACT_HISTORY=1`, a background job checks once a minute for a prior game with completed commentary and summaries. A transaction takes an advisory lock, verifies contiguous sequence numbers and checks that gzip decompression gives back the exact original bytes. It inserts a row in `ball_archives` and removes the corresponding uncompressed rows in the same transaction. A failed transaction keeps the old rows. The reader uses one SQL snapshot for both sources, decompresses matching archives and applies the requested sequence range. This saves disk at the cost of extra work during long replays. Disabling the job preserves access to existing archives.

| Record | Identity and purpose |
| --- | --- |
| matches | ID, last seq, due time and current score including rosters, target, strike and the open over |
| balls | Primary key (match_id, seq). Game and innings for lookups, delivery and score snapshot, optional commentary and retry time |
| fans and sessions | Unique normalized email, Argon2id password hash and server role. Store a bearer token digest, fan ID and expiry |
| predictions | Primary key (match_id, game, innings, over_no, fan). Bucket, points and void status |
| attempts and chat | Timestamps for rolling limits. Only approved messages enter chat history |
| highlights | One job per game and innings, with closing seq, three lines and a retry time |
| push_config and subscriptions | Server key pair and browser subscriptions for the demo. Treat database backups as confidential |

The single stream `demo` loops through games. Sequence numbers never reset. A game has two innings of up to 120 legal balls. The generator supports ordinary bat runs, wides, no-balls, free hits and bowled dismissals. The first side bats first each game. The second innings ends early if the chase succeeds. The simulated rules omit reviews, rain adjustments and specialist dismissals.

A wide at 5.4 overs is another sequence number. Add one to extras and runs, keep 34 legal balls, divide six times the total by 34 for run rate. The scoreboard and Ask read the same saved state. Storing each post-ball snapshot costs space but makes reconnection and historical checks straightforward.

Prediction checks and the first delivery use the same match lock. Only the next open one-based over can be selected. The first delivery closes it even if it is a wide. The database rejects double picks. At the sixth legal ball, pending entries earn 10, 3 or 0 for a correct, adjacent or distant bucket. Include extras. Void unfinished or never played overs when an innings ends. Rank summed points by game and give ties equal rank.

## Reconnection and fan-out

The first visit gets a consistent score and cursor with the last 60 deliveries. The browser persists a public snapshot and connects over plain WebSocket. On network loss it remembers the last contiguous sequence. Suppose the last applied delivery was 41. The browser opens `/ws?matchId=demo&since=41`.

1. The hub registers the socket and gives it a private replay cursor. Only its replay loop can write balls while it catches up.
2. Fetch rows above 41 in ascending batches of 100. While sending 42–44, a new delivery advances the shared head to 45. The loop reads 45 from PostgreSQL before returning the socket to the normal broadcast path.
3. Discard duplicates. Resume the same replay path on gaps. Slow sockets pause history reads and can be closed to bound outgoing data. Ping and pong detect dead connections.
4. The browser checks every received sequence. During catch-up it uses the matching snapshot once that sequence has arrived, then appends new balls. Reconnect also refreshes chat, standings and picks. The PWA stores only public match information for offline display. The login token lives in session storage.

For two instances, Redis Pub/Sub passes committed events to the other hub. A periodic database check every 250 ms per active hub recovers missing ball notifications even if the last one is lost. Redis is still needed for prompt cross-hub chat, leaderboard and commentary updates. Those events do not advance the ball cursor. One query per hub avoids one query per fan for each ball.

## AI boundaries

Gemini receives role placeholders for the batter and bowler. The cache key includes bat runs, total runs, wicket, extra type and extras. After a validated model choice, the server fills the placeholders from each saved ball. A second cache reuses the order of the three highlights for similar finishes. Its categories distinguish a target set, a successful chase, a tie and a defended total. Only the order is shared. Every score and result comes from the current innings. Both caches start empty after a restart. This saves free-tier requests at the cost of repeated phrasing.

Each unsatisfied commentary row doubles as a persistent job. A worker leases it for 30 seconds using a locking query with SKIP LOCKED. It gives the model only that delivery and a set of safe phrasings. The model returns a constrained JSON choice. Reject invalid choices, retry later and show the factual line immediately. A separate job orders three verified innings highlights.

Ask recognizes supported questions and computes an answer from one saved score and the corresponding delivery. A top scorer uses batter runs across the current game, with tied names included. A question explicitly about this innings stays within it. Model choices may vary wording but cannot supply new numbers. Decline unsupported questions. No generated SQL is executed. The limited intents trade conversational breadth for verifiable answers.

Chat locks a fan row briefly while reserving a slot in a rolling ten-second window. It checks abuse rules and the model before inserting or broadcasting. A failed provider yields 503. A rejected message yields 422 and counts toward throttling. Automated moderation can miss abuse or reject legitimate banter.

## What would break at 100,000 fans?

At 1 KB per frame, 100,000 recipients need about 100 MB of egress in a single burst. The current ball includes a score snapshot and can exceed 1 KB. Measure actual frame sizes, egress, socket queues, event loop lag and reconnect rates first. Split viewers across more hubs, reduce per-ball payloads, reuse serialized messages, cache replay ranges, batch chat and leaderboard changes and cap reconnect concurrency. Test again before claiming that capacity. The local test covers 50 fans.
