/**
 * Wire contract between the match server and the web client.
 * The server keeps an identical copy in server/src/types.ts.
 */
export type TeamId = 'GOL' | 'KON';
export type Bucket = '0-5' | '6-10' | '11+';
export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye' | null;
export type WicketType = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped' | null;

export interface Team { id: TeamId; name: string; short: string }

/** One stored delivery. Immutable once written. */
export interface Delivery {
  seq: number;            // strictly increasing for ever, never reset between games
  matchId: string;
  game: number;           // which game of the endless demo series
  innings: 1 | 2;
  over: number;           // 0-based over index
  ball: number;           // 1..6, the legal ball this delivery is (or would have been)
  battingTeam: TeamId;
  striker: string;
  nonStriker: string;
  bowler: string;
  runs: number;           // off the bat
  extras: number;
  extraType: ExtraType;
  totalRuns: number;      // runs + extras
  legal: boolean;
  wicket: boolean;
  wicketType: WicketType;
  dismissed: string | null;
  fielder: string | null;
  shot: string;           // "cover drive", "forward defence", "left alone" ...
  leftHanded: boolean;    // striker's hand
  speedKph: number;
  pitchX: number;         // metres off the middle-stump line where it pitched, + is the striker's off side
  pitchY: number;         // metres in front of the striker's stumps where it pitched (0 = yorker, 10 = short)
  angle: number;          // direction the ball went, degrees seen from above, 0 = straight back over the bowler, + clockwise, -180..180
  distance: number;       // metres from the bat where it stopped / was fielded / crossed the rope (rope is ~70)
  aerial: boolean;        // true when it was hit in the air (sixes, catches, lofted fours)
  commentary: string | null;
  commentarySource: 'ai' | 'template' | null;
  at: string;             // ISO time bowled
}

export interface BatterLine { name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; out: string | null; batting: boolean }
export interface BowlerLine { name: string; balls: number; overs: string; maidens: number; runs: number; wickets: number; economy: number; bowling: boolean }

/** Score after a given delivery. Travels with every ball message. */
export interface Score {
  game: number;
  innings: 1 | 2;
  battingTeam: TeamId;
  bowlingTeam: TeamId;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;          // "14.3"
  runRate: number;
  target: number | null;
  need: number | null;
  ballsLeft: number;
  requiredRate: number | null;
  striker: BatterLine;
  nonStriker: BatterLine;
  bowler: BowlerLine;
  partnership: { runs: number; balls: number };
  thisOver: { label: string; kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra' }[];
  winProbability: number; // 0..100 for the batting team
  first: { team: TeamId; runs: number; wickets: number; overs: string } | null; // innings 1 total, during innings 2
}

export interface InningsCard {
  innings: 1 | 2;
  team: TeamId;
  runs: number; wickets: number; overs: string; runRate: number;
  extras: { total: number; wides: number; noballs: number; byes: number; legbyes: number };
  batting: BatterLine[];
  yetToBat: string[];
  bowling: BowlerLine[];
  fallOfWickets: { wicket: number; runs: number; over: string; batter: string }[];
  partnerships: { a: string; b: string; runs: number; balls: number; unbroken: boolean }[];
  overs_: { over: number; runs: number; wickets: number }[];
}

export interface GameResult { game: number; winner: TeamId | null; text: string; first: { team: TeamId; score: string }; second: { team: TeamId; score: string }; endedAt: string; topScorer?: string; topBowler?: string }
export interface ChatMessage { id: number; userId: string; name: string; text: string; at: string }
export interface LeaderRow { rank: number; userId: string; name: string; points: number; predictions: number; exact: number }
export interface Prediction { innings: 1 | 2; over: number; bucket: Bucket; game: number; settled: boolean; points: number | null; overRuns: number | null }
export interface User { id: string; email: string; name: string; role: 'fan' | 'admin' }
export interface InningsSummary { game: number; innings: 1 | 2; highlights: string[]; source: 'ai' | 'template' }

/** GET /api/matches/:id/state, and embedded in the HTML as <script id="kb-state" type="application/json"> */
export interface MatchState {
  match: { id: string; name: string; venue: string; format: 'T20'; status: 'live'; teams: [Team, Team] };
  game: number;
  seq: number;
  score: Score;
  innings: InningsCard[];
  deliveries: Delivery[];   // every delivery of the current game, oldest first
  chat: ChatMessage[];
  leaderboard: LeaderRow[];
  summaries: InningsSummary[];
  lastResult: GameResult | null;
  viewers: number;
  serverTime: string;
}

export type ServerMessage =
  | { type: 'hello'; matchId: string; seq: number; viewers: number; serverTime: string }
  | ({ type: 'ball'; score: Score; replay?: true; sentAt: number } & Delivery)
  | { type: 'replayed'; count: number; upTo: number }
  | { type: 'commentary'; ballSeq: number; text: string; source: 'ai' | 'template' }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'over_settled'; game: number; innings: 1 | 2; over: number; runs: number; bucket: Bucket; leaderboard: LeaderRow[] }
  | { type: 'innings_end'; game: number; innings: 1 | 2; target: number | null }
  | ({ type: 'innings_summary' } & InningsSummary)
  | { type: 'game_end'; result: GameResult }
  | { type: 'game_start'; game: number; battingFirst: TeamId }
  | { type: 'viewers'; count: number }
  | { type: 'cheer'; GOL: number; KON: number };   // cheers in the last second, all fans together

export type ClientMessage = { type: 'cheer'; team: TeamId } | { type: 'ping' };

export interface EngineStatus {
  uptimeSec: number; connections: number; seq: number;
  fanoutMs: { p50: number; p95: number; max: number };
  storage: { mode: 'live' | 'idle'; pendingWrites: number; lastFlushAt: string | null };
  bus: 'redis' | 'memory';
  ai: { enabled: boolean; model: string | null; callsToday: number; budgetUsedPct: number; aiCommentaryPct: number };
}
