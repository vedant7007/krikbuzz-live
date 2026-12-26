# Architecture

One Node process does everything the live site needs: it plays the match, serves the API and the WebSocket, and hands out the website. Postgres is the durable log. Redis joins only when there is more than one server.

```mermaid
flowchart LR
  Browser["Browser<br/>exported Next.js site"]
  subgraph Server["Match server (Node)"]
    Feed["Feed<br/>decide, save, announce"]
    Engine["Engine<br/>generator + pure reducer"]
    Model["Read model<br/>in memory"]
    Hub["Hub<br/>WebSocket rooms, replay"]
    API["API and website"]
    Words["Commentary, ask,<br/>moderation, summary"]
    Store["Feed store<br/>write queue"]
  end
  PG[("Postgres")]
  Redis[("Redis<br/>optional")]
  Other["Second server"]
  LLM["LLM API"]

  Browser -- "HTTP" --> API
  Browser -- "WebSocket" --> Hub
  Feed --> Engine
  Feed --> Store --> PG
  Feed --> Model
  Feed --> Hub
  API --> Model
  API -- "accounts, chat, predictions" --> PG
  Feed -. "after the ball" .-> Words
  API --> Words --> LLM
  Feed <--> Redis <--> Other
```

## The life of a ball

1. **Decide.** `generator.ts` picks the next delivery from the match state and a random number source. From this moment predictions for the over are closed.
2. **Save.** The delivery goes into Postgres, 600 ms before it is due.
3. **Announce.** Exactly on the beat the reducer applies it to the read model and the hub sends it to every fan. The text is built once and sent to all.
4. **Decorate.** Settling predictions, wicket alerts, the innings summary and LLM commentary happen after the announcement and cannot delay it.

Saving ahead of time means a slow database never shows as an uneven feed. If saving takes more than 600 ms the ball is announced anyway and stays queued.

## Engine

`engine/reducer.ts` is a pure function, `applyDelivery(state, delivery)`. Score, cards, run rate and win chance are all derived from it, on every server and after every restart, so they cannot disagree with the stored balls. It refuses a delivery that does not follow from the state, which protects against a damaged log.

The generator knows phases (powerplay, middle, death), batter and bowler skill, wickets lost and the required rate. In 2000 simulated games the first innings averages about 168, with about 6 wickets an innings, and the chasing side wins a little over half. `geometry.ts` gives each ball a pitch point, a shot, a direction and a distance that agree with each other, because the client draws them.

## Never missing a ball

`seq` goes up for ever and is never reset between games. A client that reconnects sends its last `seq`. The server reads the missed balls from memory, sends them, and adds the socket to the room **in one synchronous step**. Node cannot run anything else in between, so no ball can fall into the gap and none can overtake the replay. There is no queue to get wrong.

A fan whose socket has more than 1 MB waiting is dropped. The client reconnects and gets a replay, which is cheaper than letting one slow phone fill the server's memory.

## Memory is the read model, Postgres is the log

The free database is in Singapore and the server in Oregon, about 170 ms apart. Everything a fan reads (state, balls, cards, leaderboard, chat) comes from memory. The page itself is served with the current state inside it, so the first paint has the real score with no second request.

### Idle mode

Neon's free tier gives 100 compute hours a month and sleeps after 5 idle minutes. A write every 2.8 seconds for ever would keep it awake and use the month up in about 17 days, and then the site would be down. So:

- While anyone is here (a socket, a page view or an API call in the last 90 seconds), every ball is written straight away.
- When nobody is, balls collect in memory and are written in one batch every 30 minutes.
- When somebody arrives, the batch is written at once and write-through resumes. On a normal stop everything is written first.

Health checks and the server's own keep-alive call do not count as somebody.

A crash while idle loses balls that nobody saw. What it must never do is reuse a number somebody did see. Each write therefore also reserves the next 5000 numbers (`feed_state.reserved_seq`). After a crash the server continues above the reservation: there may be a jump in `seq`, never a step back. A clean stop hands the unused reservation back, so a normal stop and start leaves no jump. In a rolling deploy the new server can start before the old one has stopped; it then takes the crash path and `seq` jumps ahead, which clients accept because they only rely on it going up.

### When the database is away

The match goes on from memory. Balls, settlements, chat and predictions are queued and retried with growing pauses, and `/api/status` shows how many are waiting. If the database is missing at boot, the server plays a stand-in game and moves to the stored one when the database appears. Logging in needs the database and answers 503 meanwhile.

### Two servers during a deploy

The host starts the new version before it stops the old one. `feed_state.writer` names the one server that may write. The new server puts its own id there, and from then on every write by the old one matches no rows. The old server notices, stops saving, and keeps showing the match to its fans until it is shut down.

## More than one server (G1)

With `REDIS_URL` set, one server plays and the others follow.

- **Leader:** whoever holds a Postgres advisory lock. The lock belongs to a connection, so it frees itself when a server dies, and another takes over within about three seconds.
- **Followers** get each ball over Redis pub/sub, apply it with the same reducer and send it to their own fans.
- **Gaps:** pub/sub does not store messages. A follower that sees `seq` jump asks the leader to save, reads the log, and gives its fans what they missed, in order.
- **Shared:** chat, predictions, cheers, viewer counts and rate limits. One prediction per over is guaranteed by a unique constraint, whichever server is asked.

Each server's own fans are served directly, never through Redis, so losing Redis only delays the followers.

## Data model

| Table | Key | Holds |
|---|---|---|
| `users` | `id` (uuid), unique `email` | bcrypt hash, name, role |
| `deliveries` | `match_id, seq` | One row per ball: who, runs, extras, wicket, geometry, commentary. Kept for this game and the two before it |
| `feed_state` | `match_id` | Current writer and reserved `seq` |
| `games` | `match_id, game` | Results of the last 50 games |
| `predictions` | unique `match_id, game, user_id, innings, over` | Bucket, points, runs in the over |
| `summaries` | `match_id, game, innings` | Three highlights |
| `chat_messages` | `id` | Last 500 messages |
| `push_subscriptions` | `endpoint` | Wicket alert subscriptions, at most 500 |
| `settings`, `ai_usage` | `key`, `day` | Push key pair, LLM calls and spend per day |

Migrations are numbered, run in one transaction under a lock, and are recorded in `schema_migrations`. Tables from the first version are renamed to `legacy_*`, not dropped, and accounts carry over.

## Predictions

An over closes when its first ball is decided. The check and the closing happen in the same thread, and the insert repeats the check in SQL for the case of several servers. Settling is one `UPDATE ... WHERE NOT settled`, so running it twice changes nothing. On restart the server settles any over that finished while its predictions were open. Overs that are never bowled count neither for nor against.

## Keeping the LLM honest and affordable

The LLM never touches the score. It receives facts and returns words, and code checks the words: every number, in figures or spelled out, must be in the facts; so must every player. A line that fails is replaced by a template. Questions are first tried by a deterministic answerer that only speaks when it knows every word in the question. The LLM gets the rest, and an answer with an unknown number becomes a refusal.

Each call is priced from its real token count. Commentary stops at 75% of the daily budget, so moderation and questions still work late in the day. At most two commentary calls run at once, with a 2.5 second limit.

## Security

[SECURITY.md](SECURITY.md) lists each risk and what stops it. The decisions behind it:

- Tokens carry a user id and a session version. The role is read from the database, cached for a minute. "Log out everywhere" raises the version, which ends every older token without keeping a list of them.
- The website's token is in an httpOnly, Secure, SameSite=Lax cookie. Changes made with the cookie must come from our own origin. Any other origin may use the API with a Bearer token, never with the cookie.
- bcrypt runs off the main thread. An unknown email takes as long as a wrong password. Ten wrong passwords in five minutes lock that address and email pair, and sixty in fifteen minutes lock the address, which catches one password list tried on many accounts.
- The content security policy allows only our own scripts, with a hash for each inline script in the exported pages.
- A socket that sends more than 30 messages in a second is cut off.
- Push endpoints must belong to a known push service, so a subscription cannot point the server at a private address.
- If Redis does not answer, rate limits are counted locally. They are never skipped.

## Trade-offs

| Choice | Instead of | Why, and what it costs |
|---|---|---|
| One process for site, API and feed | A site host plus an API host | One address, no CORS, one cold start. They scale together |
| Memory as the read model | Reading from Postgres | Answers in milliseconds despite a distant database. One match's state must fit in memory, about 80 MB for the whole process |
| Losing unseen balls in a crash | Writing every ball always | The free database lasts the month. History can jump back to the last batch if a crash happens with nobody watching |
| `ws` | Socket.IO | Any tool can connect with a plain URL, and replay is ours to define |
| Pub/sub with catch-up from the log | Redis Streams | Less to run. A follower needs Postgres to recover from a gap |
| Alerts only for three hours after a visit | Alerts for ever | The match never ends; nobody wants a wicket alert every minute all night |

## What gives first as the crowd grows

1. **Outgoing bandwidth and CPU for fan-out.** Each ball is about 2 KB for every fan. Add servers behind Redis.
2. **The leaderboard broadcast** at the end of each over, about 6 KB for every fan. Send only the top ten and let clients ask for the rest.
3. **Chat.** Every message goes to everyone. Above a few thousand fans it needs sampling or rooms.
4. **The database** comes last: it sees one small write per ball however many fans there are.
