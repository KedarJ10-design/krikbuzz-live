# Krikbuzz Live architecture

## What runs today

```mermaid
flowchart LR
    Browser -->|GET /api/health| Express
    Express -->|200 and JSON| Browser
    Check[Database check] -->|SELECT current_database| PG[(PostgreSQL)]
    PG -->|Database name| Check
```

The Express application defines the health route in `src/app.ts`. The listener in `src/server.ts` opens a network port. Splitting them lets a test run the same application on an unused port. The health response confirms that the process can answer HTTP. The separate database check verifies credentials and runs a query.

## Planned match flow

```mermaid
flowchart TD
    Simulator -->|one delivery| Rules[Scoring rules]
    Rules -->|one transaction| DB[(PostgreSQL)]
    DB -->|committed deliveries| Hub[WebSocket hub]
    Hub -->|ordered balls| Phone[React client]
    Phone -->|accounts, predictions, chat, questions| API[Express API]
    API <--> DB
    API <-->|moderation and question intent| Gemini
    DB -->|pending commentary| Worker
    Worker <--> Gemini
    Worker -->|save verified line| DB
    Worker -->|update by ball number| Hub
    Hub <-->|notify second hub| Redis
```

## Proposed data model

No match tables exist yet. One match stream can hold many games. Each game has innings, overs and deliveries. The pair of match ID and sequence number identifies a delivery across all loops. Store the legal ball count separately so a wide changes the score without advancing the over.

One fan can have many sessions and messages but only one prediction for a particular game, innings and over. Store commentary against the original delivery. Keep generated text out of the score calculation.

## Design choices

- PostgreSQL transactions keep the delivery and updated totals together. Storing both speeds up the first screen but requires a test that recalculates totals from the delivery log.
- A plain WebSocket fits the evaluator. The hub must handle replay and buffer new deliveries until history has been sent.
- An AI worker can finish later while the score stays live. This requires retries and a way to attach late commentary.
- Redis will distribute updates between hubs. PostgreSQL will supply missed deliveries if a notice is lost.
