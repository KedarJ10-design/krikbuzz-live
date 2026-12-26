# How one ball reaches your phone

Start with the score on the screen. Imagine India have 60 runs after 10 overs. Each over has six legal balls, so 60 legal balls have been bowled.

1. **Create the next delivery.** [The simulator](../src/jobs.ts) regularly checks whether a delivery is due. [The database code](../src/store.ts) locks the match row. If two servers try at once, one waits. It checks the new deadline when the lock opens.
2. **Calculate the score.** [The cricket rules](../src/cricket.ts) handle a wide by adding one run and zero legal balls. The score becomes 61 after 10 overs. The run rate is 61 divided by 10, or 6.1.
3. **Save it.** PostgreSQL gives the app persistent storage. The app saves the delivery and score together in a transaction. If a write fails, both changes roll back. A wide still gets a new sequence number, called `seq`.
4. **Send it.** [The WebSocket hub](../src/hub.ts) keeps a connection open to each fan. Once the database confirms the change, the hub sends the ball. Redis passes it to the other server, which sends it to its own fans.
5. **Show it.** [The browser](../web/live.ts) accepts the next sequence number and updates [the screen](../web/main.tsx). A background job generates commentary. The fan sees the score while the model is still working.

## What happens if your internet drops?

Suppose you last received delivery 41. Your phone reconnects with `/ws?matchId=demo&since=41`. The server reads deliveries 42 onward from PostgreSQL. If delivery 46 arrives while the server is sending 42–45, it finishes those first. The browser checks every number and reconnects if there is a gap. It shows the latest score once it catches up. The visible feed keeps the latest 60 deliveries.

Try it by opening the app, going offline for ten seconds and reconnecting. Check the saved score and then the new deliveries. The offline score is a saved copy, so it cannot change until the connection returns.

## Why can’t someone predict twice?

[The API](../src/routes.ts) checks the signed-in fan and locks the match row while checking the eligible over. Even a wide starts an over. A unique database key allows only one pick for each fan, match, game, innings and over. If the over ends with 8 runs, a pick of 6–10 earns 10 points. Either neighboring bucket earns 3. Try finding that calculation in `points()`.

## How does Ask avoid making up numbers?

[The language code](../src/language.ts) recognizes a limited set of questions. For the top scorer, it compares the saved batting figures, including ties. The server writes several valid answers using those figures. The model can select one of them. An invalid reply falls back to the calculated answer. A question about tomorrow's winner gets a refusal. This limits the kinds of questions the app understands.

## How do sign-in and chat work?

Signup creates a fan. The database stores a password hash. After sign-in, the browser sends a temporary token with protected requests. The server checks the stored role before allowing simulation. Chat reserves one of five attempts per ten seconds per account, checks rules and asks the model for a verdict before saving or sharing the message. A blocked message returns 422. A sixth attempt returns 429. An unavailable moderator returns 503.

## What might fail with 100,000 fans?

Sending a 1 KB message to 100,000 phones uses about 100 MB for one delivery. The actual score snapshot can be larger. Slow connections can fill outgoing queues. Many fans reconnecting together can overload the database. Measure network traffic, delays and database load, then test smaller messages, more hubs and shared copies of recent history. A 50-fan local test cannot prove capacity at that scale.

For practice, trace a wide, a wicket and a lost connection through the linked files. Explain each step in your own words and check it against the tests.
