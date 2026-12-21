# Krikbuzz Live

Krikbuzz Live is a cricket match centre in development. The first working feature is an HTTP health check. This repository also includes a separate check for the local PostgreSQL database.

## First run

Use Node.js 22.17 or later and npm. Open PowerShell in the project folder. On a fresh clone run these commands in order.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Open [the health check](http://127.0.0.1:3000/api/health) in your browser. Expect HTTP 200 with exactly `{"status":"ok"}`. The root path has no website yet. Press Ctrl+C in the server terminal to stop it.

For development, use `npm.cmd run dev` instead of starting a second server on the same port. The development server restarts after a source change. The default host is 127.0.0.1 and the default port is 3000.

## Database

The health check works without PostgreSQL. To test actual database access, choose one setup below, then run `npm.cmd run db:check`. Expect `Connected to PostgreSQL database: krikbuzz`.

### Fresh clone with Docker

Start Docker Desktop. If you have no local settings yet, copy the example and set a new local password in the copy. Never put a real password in the example.

```powershell
Copy-Item .env.example .env
```

Set `POSTGRES_PASSWORD` in `.env` before starting the container. The default database and user are both named `krikbuzz`. The container uses a named volume and exposes port 55432 only on this computer.

```powershell
npm.cmd run db:docker:start
npm.cmd run db:check
npm.cmd run db:docker:stop
```

### Existing Windows practice database

On the original development computer, PostgreSQL 18 already has a separate database in `.local/pgdata` with matching settings in `.env`. Do not replace that file or run Docker on the same port. From the project folder, use the following commands to check its state and start it if stopped.

```powershell
$pg = "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe"
& $pg -D .local/pgdata status
# Only when stopped
& $pg -D .local/pgdata -l .local/postgres.log -o "-p 55432 -h 127.0.0.1" -w start
npm.cmd run db:check
```

To stop only the practice database, run `& $pg -D .local/pgdata -w stop` in the same PowerShell window. The data stays on disk.

## Feature status and test logins

| Feature | Status |
| --- | --- |
| GET /api/health | Implemented and tested |
| Local database connection | Verified with PostgreSQL 18. Docker configuration validated separately |
| Signup, login and admin role | Planned. No test accounts yet |
| Demo simulator, scores, WebSocket replay and phone interface | Planned |
| Predictions, leaderboard, chat, AI and bonuses | Planned |
| Public deployment and 50-client test | Pending |

Read [the Day 1 lesson](docs/day-1.md) and [architecture notes](ARCHITECTURE.md).

## AI usage log

| Date (IST) | Tool | Assistance and verification |
| --- | --- | --- |
| 21 Dec 2026 | OpenAI Codex | Drafted the plan and teaching material, generated the initial Express and TypeScript project, database configuration, connection check and endpoint test. Codex ran the build, API test, local HTTP request and native database check. Student review is pending. |

The application does not yet call an AI provider. Keep this log current as the project changes.
