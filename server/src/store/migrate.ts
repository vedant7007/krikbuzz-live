import type { Db } from './db';
import { log } from '../log';

/**
 * Numbered migrations, each applied once and recorded in schema_migrations.
 * The whole run is one transaction under a lock, so two servers starting together are safe
 * and a failure leaves the database as it was.
 */
const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'move the first version of the app aside',
    // Only the users table is worth keeping. The rest is renamed, not dropped.
    sql: `
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['matches','balls','predictions','chat_messages','push_subscriptions'] LOOP
          IF to_regclass('public.' || t) IS NOT NULL AND to_regclass('public.legacy_' || t) IS NULL THEN
            EXECUTE format('ALTER TABLE public.%I RENAME TO %I', t, 'legacy_' || t);
          END IF;
        END LOOP;
      END $$;

      CREATE TABLE IF NOT EXISTS users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(255) UNIQUE NOT NULL,
        password_hash varchar(255) NOT NULL,
        name varchar(100) NOT NULL,
        role varchar(10) DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
        created_at timestamptz DEFAULT now()
      );`,
  },
  {
    id: 2,
    name: 'match log, predictions, chat, push and settings',
    sql: `
      -- One row per ball, never changed except to add its commentary line.
      CREATE TABLE deliveries (
        match_id text NOT NULL,
        seq integer NOT NULL,
        game integer NOT NULL,
        innings smallint NOT NULL CHECK (innings IN (1, 2)),
        over smallint NOT NULL,
        ball smallint NOT NULL,
        batting_team text NOT NULL,
        striker text NOT NULL,
        non_striker text NOT NULL,
        bowler text NOT NULL,
        runs smallint NOT NULL,
        extras smallint NOT NULL,
        extra_type text,
        total_runs smallint NOT NULL,
        legal boolean NOT NULL,
        wicket boolean NOT NULL,
        wicket_type text,
        dismissed text,
        fielder text,
        shot text NOT NULL,
        left_handed boolean NOT NULL,
        speed_kph real NOT NULL,
        pitch_x real NOT NULL,
        pitch_y real NOT NULL,
        angle real NOT NULL,
        distance real NOT NULL,
        aerial boolean NOT NULL,
        commentary text,
        commentary_source text,
        at timestamptz NOT NULL,
        PRIMARY KEY (match_id, seq)
      );
      CREATE INDEX deliveries_by_over ON deliveries (match_id, game, innings, over);

      -- Which server may write the feed, and how far ahead sequence numbers are reserved.
      CREATE TABLE feed_state (
        match_id text PRIMARY KEY,
        writer text NOT NULL,
        reserved_seq integer NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE games (
        match_id text NOT NULL,
        game integer NOT NULL,
        result jsonb NOT NULL,
        PRIMARY KEY (match_id, game)
      );
      CREATE TABLE summaries (
        match_id text NOT NULL,
        game integer NOT NULL,
        innings smallint NOT NULL,
        highlights jsonb NOT NULL,
        source text NOT NULL,
        PRIMARY KEY (match_id, game, innings)
      );

      CREATE TABLE predictions (
        id bigserial PRIMARY KEY,
        match_id text NOT NULL,
        game integer NOT NULL,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        innings smallint NOT NULL CHECK (innings IN (1, 2)),
        over smallint NOT NULL CHECK (over BETWEEN 0 AND 19),
        bucket text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        settled boolean NOT NULL DEFAULT false,
        points smallint,
        over_runs smallint,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (match_id, game, user_id, innings, over)
      );
      CREATE INDEX predictions_open ON predictions (match_id, game, innings, over) WHERE NOT settled;

      CREATE TABLE chat_messages (
        id bigserial PRIMARY KEY,
        match_id text NOT NULL,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name text NOT NULL,
        text text NOT NULL,
        at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX chat_latest ON chat_messages (match_id, id DESC);

      CREATE TABLE push_subscriptions (
        endpoint text PRIMARY KEY,
        subscription jsonb NOT NULL,
        refreshed_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);
      CREATE TABLE ai_usage (day date PRIMARY KEY, calls integer NOT NULL DEFAULT 0, usd double precision NOT NULL DEFAULT 0);`,
  },
  {
    id: 3, name: 'sessions can be ended',
    sql: 'ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 0;',
  },
];

export async function migrate(db: Db): Promise<void> {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(724001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await client.query<{ id: number }>('SELECT id FROM schema_migrations')).rows.map((r) => r.id));
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await client.query(m.sql);
      await client.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [m.id, m.name]);
      log.info('db', `migration ${m.id} applied: ${m.name}`);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
