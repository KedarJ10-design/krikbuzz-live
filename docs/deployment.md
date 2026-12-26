# Deployment runbook

No public service has been provisioned. A public repository URL serves source code. The match needs a separate running HTTP server, WebSocket upgrades, persistent PostgreSQL and an AI provider.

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

The compose configuration was checked using `docker compose -f compose.yaml -f compose.live.yaml --profile local-ai config --quiet`. Docker Desktop was unavailable for running these containers on the original Windows machine. Verify the image build, Redis traffic, failover and model on the actual host.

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
