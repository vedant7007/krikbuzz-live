# Krikbuzz Live

[![Checks](https://github.com/vedant7007/krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/vedant7007/krikbuzz-live/actions/workflows/ci.yml)
[![CodeQL](https://github.com/vedant7007/krikbuzz-live/actions/workflows/codeql.yml/badge.svg)](https://github.com/vedant7007/krikbuzz-live/actions/workflows/codeql.yml)

**The cricket match that never stops.** Two made-up teams play T20 all day and night, one ball every three seconds, on a 3D ground. Watch it, guess how many runs the next over will bring, chat, and ask it questions. If your connection drops, you get back every ball you missed.

**Live:** https://krikbuzz-live-033c.onrender.com (website, API and WebSocket on one address)

![The front page: a painted yellow wall and a tin scoreboard with the live score](docs/home.webp)

![The match page: the 3D ground with the score under it](docs/match.webp)

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `fan-demo-2026` |
| Admin | `admin@krikbuzz.test` | `admin-demo-2026` |

The server creates both when it starts. Anyone can also sign up; new accounts are always fans.

## Run it

You need Node 22 and Postgres 15 or newer. Redis and an LLM key are optional.

```bash
git clone https://github.com/vedant7007/krikbuzz-live.git
cd krikbuzz-live

# the website, exported as plain files into client/out
cd client && npm ci && npm run build && cd ..

# the server: API, WebSocket and website on http://localhost:4000
cd server && npm ci
cp .env.example .env        # set DATABASE_URL; the tables are created on first start
npm run build && npm start
```

For work on the website, run `npm run dev` in `client/` too and open http://localhost:3000. It forwards API calls to port 4000.

With Docker, `docker compose up --build` starts Postgres, Redis and **two** servers on ports 4001 and 4002. Open both: they show the same balls and share chat, predictions and limits.

### Environment

All settings are listed with comments in [`server/.env.example`](server/.env.example).

| Variable | Needed | What it does |
|---|---|---|
| `DATABASE_URL` | yes | Postgres |
| `JWT_SECRET` | in production | At least 32 characters; the server refuses to start without it |
| `ANTHROPIC_API_KEY` | no | Turns the LLM on. Without it: template commentary, word-list moderation, answers from data only |
| `AI_MODEL`, `AI_DAILY_BUDGET_USD` | no | Default `claude-haiku-5-5` and 1.00 |
| `REDIS_URL` | no | Set it to run more than one server |
| `CORS_ORIGIN` | no | Other origins that may use the session cookie |

### Deploy (Render and Neon free tiers)

Use the root `Dockerfile`, set `DATABASE_URL`, `JWT_SECRET` and `ANTHROPIC_API_KEY` on the host, and set the health check path to `/api/health`. The server keeps itself awake, and lets the database sleep when nobody is watching.

## API

Errors are JSON: `{ "error": "text for people", "code": "for_programs" }`. Log in with `Authorization: Bearer <token>`; the website uses an httpOnly cookie instead.

| Request | Who | Answer |
|---|---|---|
| `GET /api/health` | all | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email, password, name}` | all | 201 `{ token, user }`, 409 if the email is taken |
| `POST /api/auth/login` `{email, password}` | all | `{ token, user }` or 401 |
| `GET /api/auth/me`, `POST /api/auth/logout` | all | `{ user }`, null when logged out |
| `POST /api/auth/logout-everywhere` | fans | Ends every session of this account. 403 for the shared test logins |
| `GET /api/matches`, `GET /api/matches/demo` | all | The match and its score |
| `GET /api/matches/demo/balls?since=<seq>` | all | `{ balls }`, every ball after `seq` |
| `GET /api/matches/demo/state`, `/scorecard`, `/games` | all | Everything for the first paint, both cards, recent results |
| `WS /ws?matchId=demo&since=<seq>` | all | Missed balls in order, then live ones, each with `"type":"ball"` and `seq` |
| `POST /api/matches/demo/predictions` `{innings, over, bucket}` | fans | 201, or 409 `over_started` / `already_predicted`. `over` counts from 0; `bucket` is `0-5`, `6-10` or `11+` |
| `GET /api/matches/demo/predictions/me` | fans | `{ predictions }` for this game and the last |
| `GET /api/matches/demo/leaderboard?scope=all\|game` | all | `{ leaderboard }` |
| `POST /api/matches/demo/chat` `{text}` | fans | 201, 422 if blocked, 429 after 5 in 10 seconds |
| `POST /api/matches/demo/ask` `{question}` | fans | `{ answer, source }` |
| `POST /api/matches/demo/simulate` `{outcome?}` | admin | Bowls the next ball now. 401 without a login, 403 for fans |
| `GET /api/push/key`, `POST` and `DELETE /api/push/subscribe`, `POST /api/push/test` | all | Wicket alerts |
| `GET /api/status` | all | Connections, fan-out times, storage and LLM budget |

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Accounts, fan and admin roles checked on the server | Done |
| M2 | Every ball stored with `seq`; runs, wickets, overs and run rate correct to the ball | Done |
| M3 | WebSocket fan-out and gap-free reconnect | Done |
| M4 | Over predictions with lock, scoring and live leaderboard | Done |
| M5 | Chat with rate limit and moderation | Done |
| M6 | Commentary for every ball; Ask the Match from stored data only | Done |
| M7 | Works from small phones to desktops, with loading, empty, error and offline states; full keyboard use, named controls and a skip link | Done |
| G1 | Several servers over Redis pub/sub, with failover | Done, tested with two local servers. The live site runs one |
| G2 | Innings summary with exactly three highlights | Done |
| Bonus | Wicket alerts by web push (Account page, with a test button) | Done |
| Bonus | Installable, and the scorecard opens with no network | Done |
| Bonus | Ask the Match by voice, with spoken answers | Done, in browsers with speech recognition |
| Extra | A 3D ground that plays out every delivery, four cameras, replay of any ball | Done |
| Extra | Cheers that move the crowd on every fan's screen, win chance, wagon wheel, pitch map | Done |
| Extra | A front page that explains the site, a practice round without an account, and a short tour on the first visit | Done |
| Extra | "Cut my connection" on the Under the hood page, which shows the replay happening | Done |

## Tests

```bash
cd server
npm test                                      # needs Postgres; TEST_PG_URL if it is not postgresql://krik@127.0.0.1:5544
npm run sim -- 2000                           # plays 2000 matches and prints the averages
npm run load -- http://localhost:4000 50 30   # 50 fans for 30 seconds, then a reconnect check
```

The same checks run on GitHub for every push: tests, website build, two servers in Docker, a scan of every commit for secrets, and CodeQL.

The suite starts real server processes against a real Postgres. It covers the scoring rules, every endpoint and status code, prediction races, gap-free replay over repeated reconnects, crashes, database outages, a deploy with two servers overlapping, the LLM being slow, wrong or refused, and, if `redis-server` is installed, two servers with a Redis failure and a leader failure.

## AI usage log

In the product (model: Anthropic Haiku, `claude-haiku-5-5`):

| Use | What it is given | What is checked before anyone sees it | Without it |
|---|---|---|---|
| Commentary | The facts of one ball | No number, player, wicket or boundary that is not in those facts; at most 30 words | One of 70+ templates driven by shot, line and length |
| Chat moderation | One message, as data | One-word verdict; runs after a word filter for English, Hinglish and disguised spelling | The word filter alone |
| Ask the Match | Scorecards, overs, partnerships, last balls | Every number must exist in the data, otherwise the refusal is sent | Common questions are answered from the data directly; the rest are refused |
| Innings summary | The innings card | Exactly three lines, every number in the card | Three template highlights |

Commentary calls are only made while somebody is watching. All calls stop at a daily budget computed from real token use.

In development: an AI coding assistant was used to write and review code, tests and documentation.

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): the diagram, the data model and the trade-offs
- [SECURITY.md](SECURITY.md): how to report a problem, and what protects what
- [CONTRIBUTING.md](CONTRIBUTING.md): how to change it without breaking it

Typefaces: [Shrikhand](https://github.com/jonpinhorn/shrikhand) by Jonny Pinhorn and [Anek](https://github.com/EkType/Anek) by Ek Type, both under the SIL Open Font License.
