# Krikbuzz Live

A real-time cricket match centre with AI-powered commentary, predictions, and fan engagement.

**Live Demo**: [https://krikbuzz-live-tawny-one.vercel.app](https://krikbuzz-live-tawny-one.vercel.app)

**Backend API**: [https://krikbuzz-live-033c.onrender.com/api/health](https://krikbuzz-live-033c.onrender.com/api/health)

## What it does

Krikbuzz Live delivers sub-second cricket score updates to thousands of concurrent fans via WebSockets. It features:

- **Live scoreboard** with ball-by-ball feed and AI commentary
- **WebSocket real-time fan-out** with zero-gap reconnect replay (no missed balls, ever)
- **Over-by-over predictions** with live leaderboard and scoring
- **Fan chat** with rate limiting and AI moderation
- **"Ask the Match" AI** that answers questions grounded in actual match data (never invents stats)
- **Always-live demo match** (India vs Australia T20) that simulates a ball every 3 seconds, looping forever

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, TypeScript, Tailwind CSS |
| Backend | Node.js, Express, TypeScript, `ws` |
| Database | PostgreSQL |
| Cache/PubSub | Redis (optional, for horizontal scaling) |
| AI | Groq (Llama 3) for commentary, Q&A, and moderation |
| Auth | JWT + bcrypt |

## Setup

### Prerequisites

- Node.js 18+
- PostgreSQL 15+
- Redis (optional)
- Groq API key (free at [console.groq.com](https://console.groq.com))

### 1. Clone and install

```bash
git clone https://github.com/vedant7007/krikbuzz-live.git
cd krikbuzz-live

# Backend
cd server
cp .env.example .env
# Edit .env with your database URL and Groq API key
npm install

# Frontend
cd ../client
cp .env.example .env.local
npm install
```

### 2. Configure environment

**server/.env**:
```
DATABASE_URL=postgresql://user:password@localhost:5432/krikbuzz
REDIS_URL=redis://localhost:6379
JWT_SECRET=your-secret-key
GROQ_API_KEY=gsk_your_key
PORT=4000
CORS_ORIGIN=http://localhost:3000
```

**client/.env.local**:
```
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_WS_URL=ws://localhost:4000
```

### 3. Create database and run migrations

```bash
createdb krikbuzz
cd server && npm run db:migrate
```

### 4. Start

```bash
# Terminal 1: Backend
cd server && npm run dev

# Terminal 2: Frontend
cd client && npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### Test logins

After signup, the first user gets `fan` role. To create an admin, run:
```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

## API Contract

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Health check |
| `/api/auth/signup` | POST | Register (email, password, name) |
| `/api/auth/login` | POST | Login (email, password) |
| `/api/matches` | GET | List matches |
| `/api/matches/:id/balls?since=<seq>` | GET | Get balls after seq |
| `/ws?matchId=<id>&since=<seq>` | WS | Real-time ball feed |
| `/api/matches/:id/predictions` | POST | Make prediction (innings, over, bucket) |
| `/api/matches/:id/leaderboard` | GET | Prediction leaderboard |
| `/api/matches/:id/chat` | POST | Send chat message |
| `/api/matches/:id/ask` | POST | Ask AI about the match |
| `/api/matches/:id/simulate` | POST | Admin only |

## Feature Status

| Feature | Status | Notes |
|---------|--------|-------|
| M1: Auth and roles | Done | JWT, fan/admin roles |
| M2: Live feed | Done | Sequenced balls, correct scorecard |
| M3: Realtime WebSocket | Done | Sub-1s fan-out, reconnect replay |
| M4: Predictions | Done | Per-over locking, scoring, leaderboard |
| M5: Fan chat | Done | Rate limit, AI moderation |
| M6: AI commentary + Q&A | Done | Groq Llama 3, grounded answers |
| M7: Product quality | Done | Mobile-first, loading/error states |
| G1: Redis pub/sub scaling | Done | Multi-instance fan-out |
| G2: AI innings summary | Done | 3 highlights per innings |

## AI Usage Log

| Feature | Model | Purpose |
|---------|-------|---------|
| Ball commentary | Groq Llama 3.1 8B | 1-line commentary per delivery |
| Chat moderation | Groq Llama 3.1 8B | SAFE/UNSAFE classification |
| Ask the Match | Groq Llama 3.1 8B | Grounded Q&A from match data |
| Innings summary | Groq Llama 3.1 8B | 3 highlights at innings end |

All AI outputs are grounded in actual match data. The system prompt prevents hallucination by restricting answers to provided data only.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system design, data model, scaling strategy, and trade-offs.
