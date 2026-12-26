import pool from '../db/pool';
import { redisPub } from '../utils/redis';
import { generateCommentary } from './ai';

// Cricket player rosters for realistic simulation
const INDIA_BATTERS = [
  'Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav',
  'KL Rahul', 'Hardik Pandya', 'Rishabh Pant', 'Ravindra Jadeja',
  'Axar Patel', 'Jasprit Bumrah', 'Mohammed Siraj'
];

const AUSTRALIA_BATTERS = [
  'David Warner', 'Travis Head', 'Steve Smith', 'Marnus Labuschagne',
  'Glenn Maxwell', 'Mitchell Marsh', 'Alex Carey', 'Pat Cummins',
  'Mitchell Starc', 'Josh Hazlewood', 'Adam Zampa'
];

const INDIA_BOWLERS = ['Jasprit Bumrah', 'Mohammed Siraj', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel'];
const AUSTRALIA_BOWLERS = ['Pat Cummins', 'Mitchell Starc', 'Josh Hazlewood', 'Adam Zampa', 'Glenn Maxwell'];

interface InningsState {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number; // total legal deliveries bowled
  overBalls: number;  // legal balls in current over
  currentOver: number;
  batters: string[];
  bowlers: string[];
  strikerIdx: number;
  nonStrikerIdx: number;
  currentBowlerIdx: number;
  lastBowlerIdx: number;
  overRuns: number; // runs in current over (for prediction settlement)
  partnerships: { batsman1: string; batsman2: string; runs: number; balls: number }[];
}

interface MatchState {
  matchId: string;
  seq: number;
  innings1: InningsState;
  innings2: InningsState | null;
  currentInnings: number;
  target: number | null;
  isComplete: boolean;
}

function createInningsState(innings: number, batters: string[], bowlers: string[]): InningsState {
  return {
    innings,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overBalls: 0,
    currentOver: 0,
    batters: [...batters],
    bowlers: [...bowlers],
    strikerIdx: 0,
    nonStrikerIdx: 1,
    currentBowlerIdx: 0,
    lastBowlerIdx: -1,
    overRuns: 0,
    partnerships: [{ batsman1: batters[0], batsman2: batters[1], runs: 0, balls: 0 }],
  };
}

function getOutcome(): { runs: number; isWicket: boolean; extras: number; extraType: string | null; isLegal: boolean } {
  const rand = Math.random() * 100;

  if (rand < 33) return { runs: 0, isWicket: false, extras: 0, extraType: null, isLegal: true };       // dot ball
  if (rand < 58) return { runs: 1, isWicket: false, extras: 0, extraType: null, isLegal: true };       // single
  if (rand < 68) return { runs: 2, isWicket: false, extras: 0, extraType: null, isLegal: true };       // double
  if (rand < 71) return { runs: 3, isWicket: false, extras: 0, extraType: null, isLegal: true };       // triple
  if (rand < 84) return { runs: 4, isWicket: false, extras: 0, extraType: null, isLegal: true };       // four
  if (rand < 91) return { runs: 6, isWicket: false, extras: 0, extraType: null, isLegal: true };       // six
  if (rand < 95) return { runs: 0, isWicket: true, extras: 0, extraType: null, isLegal: true };        // wicket
  if (rand < 97.5) return { runs: 0, isWicket: false, extras: 1, extraType: 'wide', isLegal: false };  // wide
  return { runs: 0, isWicket: false, extras: 1, extraType: 'noball', isLegal: false };                  // no-ball
}

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'run out', 'stumped', 'caught and bowled'];

function getWicketType(): string {
  return WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
}

export class BallSimulator {
  private state: MatchState;
  private interval: NodeJS.Timeout | null = null;
  private ballIntervalMs: number;

  constructor(matchId: string = 'demo', ballIntervalMs: number = 3000) {
    this.ballIntervalMs = ballIntervalMs;
    this.state = {
      matchId,
      seq: 0,
      innings1: createInningsState(1, INDIA_BATTERS, AUSTRALIA_BOWLERS),
      innings2: null,
      currentInnings: 1,
      target: null,
      isComplete: false,
    };
  }

  async initialize() {
    // Load existing sequence from DB
    const result = await pool.query(
      'SELECT MAX(seq) as max_seq FROM balls WHERE match_id = $1',
      [this.state.matchId]
    );
    this.state.seq = result.rows[0]?.max_seq || 0;

    // If there are existing balls, reconstruct state from DB
    if (this.state.seq > 0) {
      await this.reconstructState();
    }

    console.log(`Simulator initialized for match ${this.state.matchId}, starting from seq ${this.state.seq}`);
  }

  private async reconstructState() {
    const balls = await pool.query(
      'SELECT * FROM balls WHERE match_id = $1 ORDER BY seq ASC',
      [this.state.matchId]
    );

    // Reset state
    this.state.innings1 = createInningsState(1, INDIA_BATTERS, AUSTRALIA_BOWLERS);
    this.state.innings2 = null;
    this.state.currentInnings = 1;
    this.state.target = null;
    this.state.isComplete = false;

    for (const ball of balls.rows) {
      const inn = ball.innings === 1 ? this.state.innings1 : this.state.innings2;
      if (!inn) continue;

      inn.runs += ball.runs + ball.extras;
      inn.overRuns += ball.runs + ball.extras;
      if (ball.is_legal) {
        inn.legalBalls++;
        inn.overBalls++;
      }
      if (ball.is_wicket) {
        inn.wickets++;
        if (inn.strikerIdx + 2 < inn.batters.length) {
          inn.strikerIdx = inn.wickets + 1;
        }
      }
      if (ball.is_legal && inn.overBalls >= 6) {
        inn.currentOver++;
        inn.overBalls = 0;
        inn.overRuns = 0;
        // Rotate strike at end of over
        [inn.strikerIdx, inn.nonStrikerIdx] = [inn.nonStrikerIdx, inn.strikerIdx];
      }

      // Check innings transition
      if (ball.innings === 1 && (inn.wickets >= 10 || inn.currentOver >= 20)) {
        this.state.currentInnings = 2;
        this.state.target = inn.runs + 1;
        if (!this.state.innings2) {
          this.state.innings2 = createInningsState(2, AUSTRALIA_BATTERS, INDIA_BOWLERS);
        }
      }
    }
  }

  private getCurrentInnings(): InningsState {
    if (this.state.currentInnings === 1) return this.state.innings1;
    if (!this.state.innings2) {
      this.state.innings2 = createInningsState(2, AUSTRALIA_BATTERS, INDIA_BOWLERS);
    }
    return this.state.innings2;
  }

  async simulateBall(): Promise<void> {
    if (this.state.isComplete) {
      // Reset for a new match (loop forever)
      await this.resetMatch();
      return;
    }

    const inn = this.getCurrentInnings();
    const outcome = getOutcome();

    // Increment sequence
    this.state.seq++;

    const batsman = inn.batters[inn.strikerIdx] || 'Unknown Batsman';
    const nonStriker = inn.batters[inn.nonStrikerIdx] || 'Unknown Batsman';
    const bowler = inn.bowlers[inn.currentBowlerIdx] || 'Unknown Bowler';

    const ballData = {
      match_id: this.state.matchId,
      seq: this.state.seq,
      innings: inn.innings,
      over_number: inn.currentOver,
      ball_number: inn.overBalls + 1,
      is_legal: outcome.isLegal,
      runs: outcome.runs,
      extras: outcome.extras,
      extra_type: outcome.extraType,
      is_wicket: outcome.isWicket,
      wicket_type: outcome.isWicket ? getWicketType() : null,
      batsman,
      bowler,
      non_striker: nonStriker,
    };

    // 1. INSERT ball into DB first (source of truth)
    await pool.query(
      `INSERT INTO balls (match_id, seq, innings, over_number, ball_number, is_legal, runs, extras, extra_type, is_wicket, wicket_type, batsman, bowler, non_striker)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        ballData.match_id, ballData.seq, ballData.innings, ballData.over_number,
        ballData.ball_number, ballData.is_legal, ballData.runs, ballData.extras,
        ballData.extra_type, ballData.is_wicket, ballData.wicket_type,
        ballData.batsman, ballData.bowler, ballData.non_striker,
      ]
    );

    // Update innings state
    const totalRuns = outcome.runs + outcome.extras;
    inn.runs += totalRuns;
    inn.overRuns += totalRuns;

    if (outcome.isLegal) {
      inn.legalBalls++;
      inn.overBalls++;
    }

    // Update partnership
    const currentPartnership = inn.partnerships[inn.partnerships.length - 1];
    if (currentPartnership) {
      currentPartnership.runs += totalRuns;
      if (outcome.isLegal) currentPartnership.balls++;
    }

    // Handle wicket
    if (outcome.isWicket) {
      inn.wickets++;
      if (inn.wickets < 10 && inn.strikerIdx + 1 < inn.batters.length) {
        const newBatterIdx = inn.wickets + 1;
        inn.strikerIdx = newBatterIdx;
        // Start new partnership
        inn.partnerships.push({
          batsman1: inn.batters[inn.strikerIdx] || 'Unknown',
          batsman2: nonStriker,
          runs: 0,
          balls: 0,
        });
      }
    }

    // Rotate strike on odd runs
    if (outcome.runs % 2 === 1) {
      [inn.strikerIdx, inn.nonStrikerIdx] = [inn.nonStrikerIdx, inn.strikerIdx];
    }

    let overComplete = false;

    // Check if over is complete (6 legal balls)
    if (outcome.isLegal && inn.overBalls >= 6) {
      overComplete = true;
      // Settle predictions for this over
      await this.settlePredictions(inn);

      inn.currentOver++;
      inn.overBalls = 0;
      inn.overRuns = 0;

      // Rotate strike at end of over
      [inn.strikerIdx, inn.nonStrikerIdx] = [inn.nonStrikerIdx, inn.strikerIdx];

      // Change bowler
      inn.lastBowlerIdx = inn.currentBowlerIdx;
      let nextBowler = (inn.currentBowlerIdx + 1) % inn.bowlers.length;
      if (nextBowler === inn.lastBowlerIdx) nextBowler = (nextBowler + 1) % inn.bowlers.length;
      inn.currentBowlerIdx = nextBowler;
    }

    // Build scorecard snapshot for the WebSocket message
    const scorecard = this.getScorecard();

    // 2. Publish to Redis for multi-instance fan-out
    const wsMessage = JSON.stringify({
      type: 'ball',
      seq: ballData.seq,
      ball: {
        ...ballData,
        scorecard,
        overComplete,
      },
    });

    try {
      await redisPub.publish(`match:${this.state.matchId}:balls`, wsMessage);
    } catch {
      // Redis might not be available, hub will handle local broadcast
    }

    // Also emit locally for single-instance mode
    this.onBall?.(wsMessage);

    // 3. Async AI commentary (non-blocking)
    this.generateCommentaryAsync(ballData, scorecard);

    // Check innings/match completion
    this.checkInningsComplete(inn);
  }

  private async settlePredictions(inn: InningsState) {
    const overRuns = inn.overRuns;
    let correctBucket: string;

    if (overRuns <= 5) correctBucket = '0-5';
    else if (overRuns <= 10) correctBucket = '6-10';
    else correctBucket = '11+';

    const buckets = ['0-5', '6-10', '11+'];
    const correctIdx = buckets.indexOf(correctBucket);

    // Update predictions for this over
    const predictions = await pool.query(
      `SELECT id, bucket FROM predictions
       WHERE match_id = $1 AND innings = $2 AND over_number = $3 AND settled = FALSE`,
      [this.state.matchId, inn.innings, inn.currentOver]
    );

    for (const pred of predictions.rows) {
      const predIdx = buckets.indexOf(pred.bucket);
      let score = 0;

      if (pred.bucket === correctBucket) {
        score = 10; // exact match
      } else if (Math.abs(predIdx - correctIdx) === 1) {
        score = 3; // adjacent bucket
      }

      await pool.query(
        'UPDATE predictions SET score = $1, settled = TRUE WHERE id = $2',
        [score, pred.id]
      );

      // Update Redis leaderboard
      try {
        const userResult = await pool.query('SELECT user_id FROM predictions WHERE id = $1', [pred.id]);
        if (userResult.rows[0]) {
          await redisPub.zincrby(
            `leaderboard:${this.state.matchId}`,
            score,
            userResult.rows[0].user_id
          );
        }
      } catch {
        // Redis might not be available
      }
    }

    // Broadcast prediction settlement
    const settlementMsg = JSON.stringify({
      type: 'prediction_settled',
      innings: inn.innings,
      over: inn.currentOver,
      actualRuns: overRuns,
      correctBucket,
    });

    try {
      await redisPub.publish(`match:${this.state.matchId}:balls`, settlementMsg);
    } catch {}
    this.onBall?.(settlementMsg);
  }

  private checkInningsComplete(inn: InningsState) {
    const maxOvers = 20;
    const isAllOut = inn.wickets >= 10;
    const isOversComplete = inn.currentOver >= maxOvers;
    const isChaseComplete = this.state.currentInnings === 2 &&
                            this.state.target !== null &&
                            inn.runs >= this.state.target;

    if (isAllOut || isOversComplete || isChaseComplete) {
      if (this.state.currentInnings === 1) {
        // Switch to second innings
        this.state.currentInnings = 2;
        this.state.target = inn.runs + 1;
        this.state.innings2 = createInningsState(2, AUSTRALIA_BATTERS, INDIA_BOWLERS);

        // Update match target in DB
        pool.query('UPDATE matches SET target = $1, innings = 2 WHERE id = $2', [this.state.target, this.state.matchId]);

        // Broadcast innings break + AI summary
        const inningsBreakMsg = JSON.stringify({
          type: 'innings_break',
          innings: 1,
          score: `${this.state.innings1.runs}/${this.state.innings1.wickets}`,
          overs: `${this.state.innings1.currentOver}.${this.state.innings1.overBalls}`,
          target: this.state.target,
        });

        try { redisPub.publish(`match:${this.state.matchId}:balls`, inningsBreakMsg); } catch {}
        this.onBall?.(inningsBreakMsg);

        // Generate AI innings summary (async)
        this.generateInningsSummaryAsync(1);
      } else {
        // Match complete
        this.state.isComplete = true;
        const inn1 = this.state.innings1;
        const inn2 = this.state.innings2!;

        let result: string;
        if (inn2.runs >= (this.state.target || 0)) {
          result = `${inn2.batters[0].split(' ').pop()} team wins by ${10 - inn2.wickets} wickets`;
        } else {
          result = `${inn1.batters[0].split(' ').pop()} team wins by ${(this.state.target || 0) - 1 - inn2.runs} runs`;
        }

        const matchCompleteMsg = JSON.stringify({
          type: 'match_complete',
          result,
          innings1: `${inn1.runs}/${inn1.wickets}`,
          innings2: `${inn2.runs}/${inn2.wickets}`,
        });

        try { redisPub.publish(`match:${this.state.matchId}:balls`, matchCompleteMsg); } catch {}
        this.onBall?.(matchCompleteMsg);

        this.generateInningsSummaryAsync(2);
      }
    }
  }

  private async resetMatch() {
    console.log(`Match ${this.state.matchId} complete. Resetting for new match...`);

    // Clear old data
    await pool.query('DELETE FROM balls WHERE match_id = $1', [this.state.matchId]);
    await pool.query('DELETE FROM predictions WHERE match_id = $1', [this.state.matchId]);
    await pool.query('DELETE FROM chat_messages WHERE match_id = $1', [this.state.matchId]);

    try {
      await redisPub.del(`leaderboard:${this.state.matchId}`);
    } catch {}

    // Reset state
    this.state.seq = 0;
    this.state.innings1 = createInningsState(1, INDIA_BATTERS, AUSTRALIA_BOWLERS);
    this.state.innings2 = null;
    this.state.currentInnings = 1;
    this.state.target = null;
    this.state.isComplete = false;

    await pool.query("UPDATE matches SET status = 'live', innings = 1, target = NULL WHERE id = $1", [this.state.matchId]);

    const resetMsg = JSON.stringify({ type: 'match_reset', matchId: this.state.matchId });
    try { await redisPub.publish(`match:${this.state.matchId}:balls`, resetMsg); } catch {}
    this.onBall?.(resetMsg);

    console.log(`Match ${this.state.matchId} reset. New match starting...`);
  }

  getScorecard() {
    const inn = this.getCurrentInnings();
    const overs = `${inn.currentOver}.${inn.overBalls}`;
    const legalBalls = inn.legalBalls;
    const runRate = legalBalls > 0 ? ((inn.runs / legalBalls) * 6).toFixed(2) : '0.00';

    const scorecard: any = {
      innings: inn.innings,
      runs: inn.runs,
      wickets: inn.wickets,
      overs,
      runRate,
      batsman: inn.batters[inn.strikerIdx] || 'N/A',
      nonStriker: inn.batters[inn.nonStrikerIdx] || 'N/A',
      bowler: inn.bowlers[inn.currentBowlerIdx] || 'N/A',
      currentOver: inn.currentOver,
    };

    if (this.state.currentInnings === 2 && this.state.target) {
      scorecard.target = this.state.target;
      scorecard.remaining = this.state.target - inn.runs;
      const ballsLeft = 120 - legalBalls;
      scorecard.requiredRunRate = ballsLeft > 0
        ? ((scorecard.remaining / ballsLeft) * 6).toFixed(2)
        : 'N/A';
    }

    return scorecard;
  }

  // Callback for local (non-Redis) broadcasting
  onBall?: (message: string) => void;

  private async generateCommentaryAsync(ballData: any, scorecard: any) {
    try {
      const commentary = await generateCommentary(ballData, scorecard);
      if (commentary) {
        // Update DB
        await pool.query(
          'UPDATE balls SET commentary = $1 WHERE match_id = $2 AND seq = $3',
          [commentary, ballData.match_id, ballData.seq]
        );

        // Broadcast commentary
        const commentaryMsg = JSON.stringify({
          type: 'commentary',
          seq: ballData.seq,
          text: commentary,
        });

        try { await redisPub.publish(`match:${ballData.match_id}:balls`, commentaryMsg); } catch {}
        this.onBall?.(commentaryMsg);
      }
    } catch (err) {
      console.error('Commentary generation failed:', err);
    }
  }

  private async generateInningsSummaryAsync(innings: number) {
    try {
      const { generateInningsSummary } = await import('./ai');
      const balls = await pool.query(
        'SELECT * FROM balls WHERE match_id = $1 AND innings = $2 ORDER BY seq',
        [this.state.matchId, innings]
      );

      const summary = await generateInningsSummary(balls.rows, innings);
      if (summary) {
        const summaryMsg = JSON.stringify({
          type: 'innings_summary',
          innings,
          summary,
        });
        try { await redisPub.publish(`match:${this.state.matchId}:balls`, summaryMsg); } catch {}
        this.onBall?.(summaryMsg);
      }
    } catch (err) {
      console.error('Innings summary generation failed:', err);
    }
  }

  start() {
    if (this.interval) return;
    console.log(`Simulator started for match ${this.state.matchId}, ball every ${this.ballIntervalMs}ms`);
    this.interval = setInterval(() => this.simulateBall().catch(console.error), this.ballIntervalMs);
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      console.log(`Simulator stopped for match ${this.state.matchId}`);
    }
  }
}
