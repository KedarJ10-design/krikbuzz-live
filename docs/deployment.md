# Deployment runbook

The match needs a running HTTP server, WebSocket upgrades, persistent PostgreSQL and an AI provider. The [submission notes](submission.md) track the public link.

## Deplexo, Aiven and Gemini

Use the existing accounts and the dedicated project for this demo. Keep all credentials in the providers' dashboards. Never put them in the Git URL, a screenshot or an issue.

1. Open the [Aiven console](https://console.aiven.io/) and verify the PostgreSQL service is running. Locate its service URI and CA certificate.
2. Open [Google AI Studio](https://aistudio.google.com/api-keys) and verify that the Krikbuzz Live key belongs to the free project. Check model availability and remaining quota. Leave billing disabled.
3. In [Deplexo](https://dashboard.deplexo.com/), select the existing project or deploy the public repository from `main` as a web service. Use the repository root and the included Dockerfile. The image starts the web app, API, WebSocket hub and simulator together. One instance needs no Redis.
4. Configure the following runtime settings and check the source revision before deploying.

| Name | Value |
| --- | --- |
| `PORT` | `3000` |
| `COMPACT_HISTORY` | `1` to compress completed games after AI processing |
| `TRUST_PROXY_HOPS` | `1` for a single trusted proxy. Recheck the proxy chain after any routing changes. |
| `DATABASE_URL` | Private Aiven PostgreSQL service URI including the password |
| `DATABASE_CA` | Public CA certificate for that same Aiven project, in PEM format |
| `GEMINI_API_KEY` | Dedicated server key from AI Studio |
| `VAPID_SUBJECT` | A monitored contact URI for push notifications |

5. Watch the build and runtime logs. Verify the public HTTPS origin with the commands in step 5 below. Check fan sign-in, picks and moderation separately. Keep the database and key active through 31 January 2027. Check storage, app memory, AI quota and the advancing match sequence regularly. AI outages delay compression and can increase disk use.

## Alternative self-hosted setup

Use one always-on Linux server, a domain you control and the included Docker Compose files. This runs PostgreSQL, Redis, two copies of the app and a local AI model together. Caddy accepts public HTTPS and WebSocket connections and forwards them directly to the two app containers. The separate Nginx port remains available on loopback for diagnostics. The server is a single point of failure.

1. Choose a host that will stay running through **31 January 2027**. As a starting estimate for local inference, allow 4 CPU cores, 8 GB RAM and 30 GB of persistent free disk. Check actual CPU use, disk growth, traffic costs and available memory during testing. Point a domain or subdomain at the server. Allow inbound TCP 80 and 443 and restrict administrator access. Keep database, model and Redis ports private.
2. On the Linux server install Git, Docker Engine with Compose, and Node.js 22.17 or newer. In a fresh directory run these commands once.

```sh
git clone https://github.com/KedarJ10-design/krikbuzz-live.git
cd krikbuzz-live
umask 077
cp .env.example .env
node -e "const fs=require('node:fs'),file='.env'; fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/^POSTGRES_PASSWORD=$/m,'POSTGRES_PASSWORD='+require('node:crypto').randomBytes(32).toString('hex')))"
nano .env
```

3. Set `PUBLIC_DOMAIN` to your actual hostname without a scheme or slash. Set `VAPID_SUBJECT` to `mailto:` followed by a real contact email. Leave the Gemini and other model credentials blank for this option. Save the file privately. Keep the same database password on future restarts.
4. Download the verified model, validate the configuration and launch the services. Run commands from this project directory. The shell function below is local to that terminal. Define it again after reconnecting.

```sh
node scripts/model.mjs
match_compose() {
  docker compose -p krikbuzz-live -f compose.yaml -f compose.live.yaml -f compose.https.yaml --profile local-ai "$@"
}
match_compose config --quiet
match_compose up -d --build
match_compose ps
match_compose logs --tail 40 https hub1 hub2 model
```

5. Once DNS, TLS and model startup are ready, run the following from **your own computer** in the project directory. Replace the example address. The first check uses no saved login, follows three deliveries over a WebSocket, compares them with HTTP history and checks fresh AI commentary and Ask. The load test takes about 2½ minutes. Run both again after any deployment changes.

```powershell
$env:BASE_URL = "https://your-real-hostname.example"
npm.cmd run test:deployment
npm.cmd run test:load
Remove-Item Env:BASE_URL
```

6. Follow the manual checks below. Test again with the development computer switched off, from a phone using mobile data. Only submit the working HTTPS address. If a check fails, inspect the container logs, DNS, firewall, AI endpoint and storage before submitting.

For updates, use `git pull --ff-only` and `match_compose up -d --build`. Back up the named PostgreSQL volume with regular database dumps stored privately off the server. Test restoring a dump into a separate database. Monitor disk space with `df -h`, service health with `match_compose ps` and model backlog with `test:deployment`. Preserve the data volumes. Running Compose with `down -v` deletes them.

## One always-on container

1. Attach a dedicated persistent PostgreSQL database. Use an operator-supplied connection string with the database provider’s TLS settings. Keep it out of Git.
2. Build the repository Dockerfile on the target host. Run the image with `HOST=0.0.0.0`, the host-assigned `PORT`, `DATABASE_URL`, `VAPID_SUBJECT` set to a monitored contact and either Gemini credentials or the base URL of a private model endpoint. The image serves both the client and backend. It starts the simulator and creates the tables automatically.
3. Configure the public HTTPS origin to forward HTTP and WebSocket upgrades on `/ws`. Leave the request paths unchanged. Set `TRUST_PROXY_HOPS` only to the known number of trusted reverse proxies. No cache should sit in front of the API.
4. Use `/api/health` as the process check. Monitor that `/api/matches` advances, recent commentary catches up and the database has disk space. Check plan expiry, service sleep, TLS, backups and AI quotas through **31 January 2027**. The application does not reserve hosting or model capacity.

## Two hubs with Docker Compose

The base compose file runs PostgreSQL. The overlay adds Redis, two app instances and a round-robin Nginx gateway. Use a new strong local database password in `.env`. If another local server already owns port 55432, set a different `POSTGRES_PORT` for Docker in the deployment environment.

For a self-hosted model with the verified GGUF file, run the following on a Docker host with enough memory and CPU.

```sh
node scripts/model.mjs
docker compose -p krikbuzz-live -f compose.yaml -f compose.live.yaml --profile local-ai up -d --build
```

For Gemini, supply `GEMINI_API_KEY` and `GEMINI_MODEL` through the server environment, then omit the local model profile.

```sh
docker compose -p krikbuzz-live -f compose.yaml -f compose.live.yaml up -d --build
```

Open http://127.0.0.1:8080/ on the host. For public access, terminate HTTPS on a reverse proxy and forward upgrades to that loopback port. Keep PostgreSQL, Redis and the model private. The two instances must share the same database and Redis service. If using a remote OpenAI-compatible AI endpoint with this overlay, set `CONTAINER_LLM_URL` including its /v1 prefix. Configure any required token as `LLM_KEY`.

Compose configuration checks passed with and without the local model, including the optional HTTPS overlay. Docker Desktop was unavailable for running the containers on the original Windows machine. Verify the image build, certificate, Redis traffic, failover and model on the actual host.

## Check the exact deployed link

- Open a signed-out incognito window. Confirm a changing score and correct replay after going offline. Check the exact JSON contract with independent tools. Verify a fan receives 403 for simulation.
- Point `BASE_URL` at the HTTPS origin, then run `npm run test:load`. Inspect maximum receipt latency, not just p95. Compare synchronized clocks. The test reads the public stream and takes about 2.5 minutes.
- Verify picks and chat in two browsers, ask about the top scorer and ask an unsupported question. Check three highlights after the innings. Test microphone permissions and background push delivery with a real device.
- Confirm a cold offline reload shows the saved score and time. Confirm it reconnects once online.
- Keep the submitted URLs stable. Check the entire Git history for exposed secrets. Review the recorded AI assistance and the organizer’s authorship policy before making a personal declaration.

## Restart the original Windows practice setup

The original machine has a dedicated local PostgreSQL 18 cluster and a verified llama.cpp runtime inside the ignored .local directory. A fresh clone uses the README instructions instead. Do not copy local database files into Git.

From the project folder, start only the services that are stopped.

```powershell
$pg = "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe"
& $pg -D .local/pgdata status
# If stopped
& $pg -D .local/pgdata -l .local/postgres.log -o "-p 55432 -h 127.0.0.1" -w start
npm.cmd run db:check
```

In a separate terminal run the local model, then start the app in another terminal using `npm.cmd start`. Do not start duplicate processes on occupied ports.

```powershell
.local\llama\llama-server.exe -m .local/qwen.gguf --host 127.0.0.1 --port 18765 --threads 5 -c 4096 -np 2
```

The local app uses http://127.0.0.1:3000/. It is only accessible while these local services run.
