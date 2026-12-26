import pool from './pool';

const migration = `
-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(10) DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Matches table
CREATE TABLE IF NOT EXISTS matches (
  id VARCHAR(50) PRIMARY KEY,
  team1 VARCHAR(100) NOT NULL,
  team2 VARCHAR(100) NOT NULL,
  venue VARCHAR(200),
  format VARCHAR(20) DEFAULT 'T20',
  status VARCHAR(20) DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'completed', 'abandoned')),
  innings INTEGER DEFAULT 1,
  target INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Balls table (event-sourced, immutable)
CREATE TABLE IF NOT EXISTS balls (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over ON balls(match_id, innings, over_number);

-- Predictions table
CREATE TABLE IF NOT EXISTS predictions (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  bucket VARCHAR(10) NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  score INTEGER DEFAULT 0,
  settled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, user_id, innings, over_number)
);

CREATE INDEX IF NOT EXISTS idx_predictions_match_over ON predictions(match_id, innings, over_number);

-- Chat messages table
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  match_id VARCHAR(50) REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  user_name VARCHAR(100) NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages(match_id, created_at DESC);

-- Push subscriptions table
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  match_id VARCHAR(50) REFERENCES matches(id) ON DELETE CASCADE,
  subscription JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, match_id)
);

-- Seed the demo match
INSERT INTO matches (id, team1, team2, venue, format, status)
VALUES ('demo', 'India', 'Australia', 'Wankhede Stadium, Mumbai', 'T20', 'live')
ON CONFLICT (id) DO NOTHING;
`;

// When run directly (npm run db:migrate), close the pool after migration.
// When imported by the server, just export the SQL string.
async function migrate() {
  console.log('Running migrations...');
  try {
    await pool.query(migration);
    console.log('Migrations complete.');
  } catch (err) {
    console.error('Migration failed:', err);
    throw err;
  }
}

// Only auto-run if this file is the entry point
if (require.main === module) {
  migrate().then(() => pool.end()).catch(() => process.exit(1));
}

export default migration;
