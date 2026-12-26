# Krikbuzz Live - Architecture Document

## System Overview

Krikbuzz Live is a real-time cricket match centre built for sub-second score delivery to thousands of concurrent fans. The system uses an event-sourced architecture where every ball is an immutable record with a monotonic sequence number, enabling gapless WebSocket reconnect replay.

```
                        ┌─────────────────────────────┐
                        │     Mobile-First PWA        │
                        │  Next.js + React + Tailwind │
                        │  IndexedDB offline cache    │
                        │  Web Push + Voice ASK       │
                        └──────┬──────────┬───────────┘
                               │ REST     │ WebSocket
                               │          │ /ws?matchId&since
                 ┌─────────────▼──────────▼────────────────┐
                 │         API Server (Node.js)             │
                 │                                          │
                 │  ┌─────────┐  ┌───────────────────────┐  │
                 │  │  Auth   │  │   WebSocket Hub       │  │
                 │  │  JWT    │  │   Fan-out + Replay    │  │
                 │  └─────────┘  │   Per-match rooms     │  │
                 │               │   Replaying → Live    │  │
                 │  ┌─────────┐  └───────────────────────┘  │
                 │  │  Ball   │                             │
                 │  │ Simul.  │──► DB INSERT (seq) ──► Redis│
                 │  └─────────┘       │             pub/sub │
                 │                    │                     │
                 │  ┌─────────────────▼──────────────────┐  │
                 │  │         AI Pipeline (async)        │  │
                 │  │  Commentary │ Q&A │ Moderation     │  │
                 │  │  Groq API  │ Grounded │ Guardrails │  │
                 │  └────────────────────────────────────┘  │
                 └──────┬─────────────────────┬─────────────┘
                        │                     │
              ┌─────────▼─────────┐  ┌────────▼────────────┐
              │   PostgreSQL      │  │   Redis              │
              │  - users          │  │  - pub/sub channels  │
              │  - matches        │  │  - rate limiting     │
              │  - balls (seq)    │  │  - leaderboard ZSET  │
              │  - predictions    │  │  - scorecard cache   │
              │  - chat_messages  │  │  - session tokens    │
              └───────────────────┘  └──────────────────────┘
```

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Frontend | Next.js 14 (App Router) + TypeScript | SSR, mobile-first, PWA-ready |
| Styling | Tailwind CSS + shadcn/ui | Rapid, consistent, accessible |
| Backend | Node.js + Express + TypeScript | Non-blocking I/O, WebSocket native |
| WebSocket | `ws` library (native) | Lighter than Socket.IO, raw control over frames |
| Database | PostgreSQL (Neon) | ACID for sequences, complex queries for leaderboard |
| Cache/PubSub | Redis (Upstash) | Horizontal scale, sorted sets for leaderboard, rate limiting |
| AI | Groq (primary, Llama 3) + Gemini (fallback) | Groq: fastest inference (<200ms). Gemini: free tier backup |
| Auth | JWT (jose) + bcrypt | Stateless, scalable |
| Deploy | Vercel (frontend) + Railway (backend+DB+Redis) | Free tiers, WebSocket support on Railway |

## Data Model

### Users
```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(10) DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Matches
```sql
CREATE TABLE matches (
  id VARCHAR(50) PRIMARY KEY,
  team1 VARCHAR(100) NOT NULL,
  team2 VARCHAR(100) NOT NULL,
  venue VARCHAR(200),
  format VARCHAR(20) DEFAULT 'T20',
  status VARCHAR(20) DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'completed', 'abandoned')),
  innings INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Balls (Event-Sourced, Immutable)
```sql
CREATE TABLE balls (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id),
  seq INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  ball_number INTEGER NOT NULL,
  is_legal BOOLEAN DEFAULT TRUE,
  runs INTEGER DEFAULT 0,
  extras INTEGER DEFAULT 0,
  extra_type VARCHAR(20),
  is_wicket BOOLEAN DEFAULT FALSE,
  wicket_type VARCHAR(30),
  batsman VARCHAR(100),
  bowler VARCHAR(100),
  non_striker VARCHAR(100),
  commentary TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, seq)
);
CREATE INDEX idx_balls_match_seq ON balls(match_id, seq);
CREATE INDEX idx_balls_match_innings_over ON balls(match_id, innings, over_number);
```

### Predictions
```sql
CREATE TABLE predictions (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id),
  user_id UUID REFERENCES users(id),
  innings INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  bucket VARCHAR(10) NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  score INTEGER DEFAULT 0,
  settled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, user_id, innings, over_number)
);
```

### Chat Messages
```sql
CREATE TABLE chat_messages (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id),
  user_id UUID REFERENCES users(id),
  user_name VARCHAR(100),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_chat_match_time ON chat_messages(match_id, created_at DESC);
```

## Core Algorithms

### 1. WebSocket Reconnect Replay (Zero-Gap)

The reconnect replay ensures no fan misses a single ball, even on flaky mobile networks.

```
Client connects: /ws?matchId=demo&since=45

1. Hub adds client to match room in REPLAYING mode
2. Live balls arriving while replaying are QUEUED (not sent)
3. Hub queries: SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq
4. Sends each missed ball in sequence order
5. Switches client to LIVE mode
6. Flushes queued live balls (deduped by seq)
7. Client is now fully caught up

Client-side dedup: track lastSeq, ignore any ball with seq <= lastSeq
```

### 2. Ball Simulator

The simulator runs continuously, generating realistic cricket balls:

```
Every 3 seconds:
1. Determine ball outcome (weighted random):
   - Dot ball: 35%
   - 1 run: 25%
   - 2 runs: 10%
   - 3 runs: 3%
   - 4 runs: 15%
   - 6 runs: 7%
   - Wicket: 4%
   - Wide: 3%
   - No-ball: 2%
   
2. Update innings state (legal balls count toward overs)
3. INSERT ball into DB with next seq number
4. Publish to Redis channel match:{matchId}:balls
5. Queue async AI commentary generation
6. Check if over complete -> settle predictions
7. Check if innings complete -> generate AI summary
8. If match complete (20 overs or all out), loop to new match
```

### 3. Prediction Scoring

```
Before each over: fans predict runs bucket (0-5, 6-10, 11+)
Lock: when first ball of that over is bowled
After over: calculate actual runs in that over
Score: 10 points for exact bucket, 3 for adjacent bucket
Leaderboard: Redis SORTED SET, ZINCRBY for atomic updates
```

### 4. AI Pipeline

```
Commentary (async, non-blocking):
  - After ball INSERT, enqueue commentary job
  - System prompt constrains to cricket context
  - Input: ball data (runs, wicket, batsman, over context)
  - Output: 1-line natural commentary
  - Store back in balls.commentary column
  - Broadcast via WebSocket as type: "commentary"

Q&A ("Ask the Match"):
  - Fan asks a question
  - Query relevant match data from DB (scorecard, partnerships, ball history)
  - Inject data into LLM prompt as context
  - System prompt: "Answer ONLY from the provided data. If the data cannot answer the question, say so. Never invent stats."
  - Return grounded answer

Moderation:
  - On chat message, check for abuse/spam
  - Rule-based first pass (profanity list, spam patterns)
  - AI second pass for subtle abuse
  - Block with HTTP 422 if flagged
```

### 5. Rate Limiting

```
Fan chat: 5 messages per 10 seconds per user
Implementation: Redis sliding window
  Key: ratelimit:chat:{userId}
  MULTI: ZADD with timestamp, ZREMRANGEBYSCORE (remove old), ZCARD (count)
  If count > 5: reject with 429
```

## Scaling Strategy (G1: Redis Pub/Sub)

```
Instance 1                    Instance 2
┌──────────┐                 ┌──────────┐
│ WS Hub   │                 │ WS Hub   │
│ Fans A-M │                 │ Fans N-Z │
└────┬─────┘                 └────┬─────┘
     │                            │
     └──────────┬─────────────────┘
                │
         ┌──────▼──────┐
         │ Redis       │
         │ Pub/Sub     │
         │ match:*     │
         └─────────────┘

Ball simulator publishes once to Redis.
Both instances receive it and fan out to their local clients.
```

## Bonus Features

1. **Web Push Notifications** for wickets (Service Worker + VAPID keys)
2. **PWA Offline Scorecard** (IndexedDB caches last known scorecard, Service Worker)
3. **Voice "Ask the Match"** (Web Speech API for speech-to-text, text-to-speech for answer)
4. **AI Innings Summary** with 3 highlights when innings ends
5. **Wagon Wheel** visualization (shot direction chart)
6. **Manhattan Chart** (runs per over bar chart, live updating)
7. **Partnership Tracker** (current and past partnerships)
8. **Fall of Wickets Timeline**
9. **Required Run Rate** calculator for chase innings
10. **Share Scorecard** as image to social media
11. **Sound Effects** for boundaries (4s, 6s) and wickets
12. **Dark Mode** toggle
13. **Admin Dashboard** to control matches and monitor connections

## Security

- Passwords hashed with bcrypt (12 rounds)
- JWT tokens with 24h expiry, signed with RS256
- Admin-only routes protected by role middleware
- CORS whitelist for production domains
- Rate limiting on all endpoints
- SQL injection prevention via parameterized queries
- XSS prevention via input sanitization
- WebSocket authentication via token query param
- AI prompt injection protection via strict system prompts

## Trade-offs

| Decision | Alternative | Why This |
|----------|------------|----------|
| `ws` over Socket.IO | Socket.IO | Lower overhead, full control over reconnect logic, smaller bundle |
| PostgreSQL over MongoDB | MongoDB | ACID for sequences, complex JOIN for leaderboard, strong schema |
| Groq over OpenAI | OpenAI/Gemini | Fastest inference (~200ms), free tier sufficient |
| Redis sorted sets for leaderboard | DB query | O(log N) updates, sub-ms rank queries at any scale |
| Event-sourced balls | Mutable scorecard | Natural audit trail, trivial reconnect replay, correct by construction |

## What Breaks First at 100K+ Fans

1. **WebSocket memory** - Each connection ~50KB. 100K fans = ~5GB RAM. Solution: horizontal scaling with Redis pub/sub, drop slow consumers.
2. **DB write contention** - Ball INSERT is single-writer (simulator). No contention. Reads scale with replicas.
3. **AI latency** - Commentary is async, never blocks the live feed. Q&A uses Groq (<200ms p95).
4. **Redis pub/sub** - Single Redis can handle millions of messages/sec. Bottleneck is network, not Redis.
5. **Leaderboard calculation** - Redis ZINCRBY is O(log N). Even 1M users is <1ms.
