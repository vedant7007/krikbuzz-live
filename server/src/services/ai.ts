import Anthropic from '@anthropic-ai/sdk';
import pool from '../db/pool';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || '',
});

const hasAI = !!process.env.ANTHROPIC_API_KEY;

const CRICKET_SYSTEM_PROMPT = `You are a cricket commentator for Krikbuzz Live. You provide brief, exciting commentary on cricket deliveries.

Rules:
- Keep commentary to exactly 1 sentence, max 30 words
- Be enthusiastic and natural, like a real cricket commentator
- Reference the batsman and bowler by name when available
- Mention specific cricket terms (cover drive, yorker, bouncer, square cut, etc.)
- For boundaries (4s and 6s), be extra excited
- For wickets, be dramatic
- For dot balls, vary between defensive play appreciation and pressure building
- Never invent stats or records. Only describe what happened on this ball.
- Never mention anything outside of cricket`;

const MODERATION_SYSTEM_PROMPT = `You are a chat moderator for a cricket fan chat. Classify the message as SAFE or UNSAFE.

UNSAFE messages include:
- Profanity, slurs, or hate speech
- Personal attacks or harassment
- Spam or repeated messages
- Sexually explicit content
- Threats or incitement to violence
- Match-fixing or illegal gambling discussions

Respond with only "SAFE" or "UNSAFE". Nothing else.`;

const ASK_MATCH_SYSTEM_PROMPT = `You are the "Ask the Match" AI assistant for Krikbuzz Live. You answer questions about the ongoing cricket match using ONLY the provided match data.

Rules:
- Answer ONLY from the provided match data. Never invent or guess stats.
- If the data cannot answer the question, say "I don't have that information from the current match data."
- Keep answers concise (2-3 sentences max)
- Use cricket terminology naturally
- Refuse questions unrelated to cricket or this match. Say: "I can only answer questions about the current match."
- Never discuss betting, match-fixing, or anything inappropriate
- Always ground your answer in specific numbers from the data`;

export async function generateCommentary(ballData: any, scorecard: any): Promise<string | null> {
  if (!hasAI) return getFallbackCommentary(ballData);

  try {
    const ballDescription = describeBall(ballData);
    const context = `Match: ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs. Run rate: ${scorecard.runRate}. ${scorecard.target ? `Target: ${scorecard.target}, need ${scorecard.remaining} more.` : ''}`;

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 60,
      system: CRICKET_SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: `Ball: ${ballDescription}\nContext: ${context}\nCommentary:` },
      ],
    });

    const text = response.content[0]?.type === 'text' ? response.content[0].text.trim() : null;
    return text || getFallbackCommentary(ballData);
  } catch (err) {
    console.error('AI commentary error:', err);
    return getFallbackCommentary(ballData);
  }
}

function describeBall(ball: any): string {
  const parts: string[] = [];
  parts.push(`${ball.bowler} to ${ball.batsman}`);

  if (ball.is_wicket) {
    parts.push(`WICKET! ${ball.wicket_type}`);
  } else if (ball.extra_type === 'wide') {
    parts.push('Wide ball');
  } else if (ball.extra_type === 'noball') {
    parts.push('No ball');
  } else if (ball.runs === 0) {
    parts.push('Dot ball');
  } else if (ball.runs === 4) {
    parts.push('FOUR!');
  } else if (ball.runs === 6) {
    parts.push('SIX!');
  } else {
    parts.push(`${ball.runs} run${ball.runs > 1 ? 's' : ''}`);
  }

  parts.push(`Over ${ball.over_number}.${ball.ball_number}`);
  return parts.join(', ');
}

function getFallbackCommentary(ball: any): string {
  if (ball.is_wicket) {
    const wicketLines = [
      `Gone! ${ball.batsman} is ${ball.wicket_type} by ${ball.bowler}, the crowd erupts!`,
      `What a delivery! ${ball.bowler} gets ${ball.batsman}, ${ball.wicket_type}!`,
      `Timber! ${ball.batsman} has to walk back, brilliant from ${ball.bowler}!`,
    ];
    return wicketLines[Math.floor(Math.random() * wicketLines.length)];
  }
  if (ball.runs === 6) {
    const sixLines = [
      `Massive SIX by ${ball.batsman}! That's sailed over the boundary!`,
      `${ball.batsman} launches it into the stands, what a shot!`,
      `That's out of the ground! ${ball.batsman} with a towering six!`,
    ];
    return sixLines[Math.floor(Math.random() * sixLines.length)];
  }
  if (ball.runs === 4) {
    const fourLines = [
      `Beautiful boundary by ${ball.batsman}, perfectly timed!`,
      `FOUR! ${ball.batsman} finds the gap, races to the fence!`,
      `Cracking shot! ${ball.batsman} pierces the field for four!`,
    ];
    return fourLines[Math.floor(Math.random() * fourLines.length)];
  }
  if (ball.runs === 0) {
    const dotLines = [
      `Good delivery from ${ball.bowler}, ${ball.batsman} defends solidly.`,
      `Dot ball! ${ball.bowler} keeps it tight outside off.`,
      `No run. ${ball.batsman} plays and misses, pressure building.`,
    ];
    return dotLines[Math.floor(Math.random() * dotLines.length)];
  }
  return `${ball.runs} run${ball.runs > 1 ? 's' : ''} taken by ${ball.batsman} off ${ball.bowler}.`;
}

export async function moderateChat(text: string): Promise<boolean> {
  // Rule-based first pass (fast)
  const lowerText = text.toLowerCase();
  if (text.length > 500) return false;
  if (/(.)\1{10,}/.test(text)) return false;
  if (/(http|www\.)/i.test(text) && text.split(/https?:\/\//).length > 2) return false;

  if (!hasAI) return true;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 5,
      system: MODERATION_SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: text },
      ],
    });

    const result = response.content[0]?.type === 'text' ? response.content[0].text.trim().toUpperCase() : 'SAFE';
    return result === 'SAFE';
  } catch {
    return true;
  }
}

export async function askTheMatch(matchId: string, question: string): Promise<string> {
  // Fetch match data for grounding
  const [ballsResult, matchResult, predictionsResult] = await Promise.all([
    pool.query(
      `SELECT innings, over_number, ball_number, runs, extras, extra_type,
              is_wicket, wicket_type, batsman, bowler, is_legal
       FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 200`,
      [matchId]
    ),
    pool.query('SELECT * FROM matches WHERE id = $1', [matchId]),
    pool.query(
      `SELECT u.name, SUM(p.score) as total_score
       FROM predictions p JOIN users u ON p.user_id = u.id
       WHERE p.match_id = $1 AND p.settled = TRUE
       GROUP BY u.name ORDER BY total_score DESC LIMIT 10`,
      [matchId]
    ),
  ]);

  const balls = ballsResult.rows;
  const match = matchResult.rows[0];

  if (!match) return "No match data found.";

  const stats = computeMatchStats(balls);

  const matchData = `
Match: ${match.team1} vs ${match.team2} at ${match.venue} (${match.format})
Status: ${match.status}

Innings 1 Stats:
${stats.innings1 ? `Score: ${stats.innings1.runs}/${stats.innings1.wickets} in ${stats.innings1.overs} overs
Run Rate: ${stats.innings1.runRate}
Top Scorers: ${stats.innings1.topBatsmen.map((b: any) => `${b.name}: ${b.runs} runs`).join(', ')}
Wicket Takers: ${stats.innings1.topBowlers.map((b: any) => `${b.name}: ${b.wickets} wickets`).join(', ')}
Boundaries: ${stats.innings1.fours} fours, ${stats.innings1.sixes} sixes` : 'Not started'}

${stats.innings2 ? `Innings 2 Stats:
Score: ${stats.innings2.runs}/${stats.innings2.wickets} in ${stats.innings2.overs} overs
Target: ${match.target || 'N/A'}
Run Rate: ${stats.innings2.runRate}
Top Scorers: ${stats.innings2.topBatsmen.map((b: any) => `${b.name}: ${b.runs} runs`).join(', ')}` : ''}

Prediction Leaderboard Top 10: ${predictionsResult.rows.map((r: any) => `${r.name}: ${r.total_score} pts`).join(', ') || 'No predictions yet'}
`.trim();

  if (!hasAI) {
    return getBasicAnswer(question, stats);
  }

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 150,
      system: ASK_MATCH_SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: `Match Data:\n${matchData}\n\nQuestion: ${question}` },
      ],
    });

    const text = response.content[0]?.type === 'text' ? response.content[0].text.trim() : null;
    return text || "I couldn't process that question.";
  } catch (err) {
    console.error('Ask the match error:', err);
    return getBasicAnswer(question, stats);
  }
}

function computeMatchStats(balls: any[]) {
  const innings1Balls = balls.filter(b => b.innings === 1);
  const innings2Balls = balls.filter(b => b.innings === 2);

  function computeInningsStats(inningsBalls: any[]) {
    if (inningsBalls.length === 0) return null;

    let runs = 0, wickets = 0, legalBalls = 0, fours = 0, sixes = 0;
    const batsmanRuns: Record<string, number> = {};
    const bowlerWickets: Record<string, number> = {};

    for (const b of inningsBalls) {
      runs += b.runs + b.extras;
      if (b.is_legal) legalBalls++;
      if (b.is_wicket) {
        wickets++;
        bowlerWickets[b.bowler] = (bowlerWickets[b.bowler] || 0) + 1;
      }
      if (b.runs === 4) fours++;
      if (b.runs === 6) sixes++;
      batsmanRuns[b.batsman] = (batsmanRuns[b.batsman] || 0) + b.runs;
    }

    const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    const runRate = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00';

    const topBatsmen = Object.entries(batsmanRuns)
      .map(([name, r]) => ({ name, runs: r }))
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 5);

    const topBowlers = Object.entries(bowlerWickets)
      .map(([name, w]) => ({ name, wickets: w }))
      .sort((a, b) => b.wickets - a.wickets)
      .slice(0, 5);

    return { runs, wickets, legalBalls, overs, runRate, fours, sixes, topBatsmen, topBowlers };
  }

  return {
    innings1: computeInningsStats(innings1Balls),
    innings2: computeInningsStats(innings2Balls),
  };
}

function getBasicAnswer(question: string, stats: any): string {
  const q = question.toLowerCase();

  if (q.includes('score') || q.includes('how many runs')) {
    const inn = stats.innings2 || stats.innings1;
    if (inn) return `The current score is ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}.`;
  }
  if (q.includes('top scorer') || q.includes('highest')) {
    const inn = stats.innings2 || stats.innings1;
    if (inn?.topBatsmen.length > 0) return `The top scorer is ${inn.topBatsmen[0].name} with ${inn.topBatsmen[0].runs} runs.`;
  }
  if (q.includes('wicket')) {
    const inn = stats.innings2 || stats.innings1;
    if (inn?.topBowlers.length > 0) return `Leading wicket-taker is ${inn.topBowlers[0].name} with ${inn.topBowlers[0].wickets} wickets.`;
  }

  return "I don't have enough data to answer that question from the current match.";
}

export async function generateInningsSummary(balls: any[], innings: number): Promise<string | null> {
  const stats = computeMatchStats(balls);
  const innStats = innings === 1 ? stats.innings1 : stats.innings2;
  if (!innStats) return null;

  const summaryData = `Innings ${innings} complete: ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs.
Top batsmen: ${innStats.topBatsmen.map((b: any) => `${b.name} (${b.runs})`).join(', ')}
Top bowlers: ${innStats.topBowlers.map((b: any) => `${b.name} (${b.wickets}w)`).join(', ')}
Boundaries: ${innStats.fours} fours, ${innStats.sixes} sixes
Run rate: ${innStats.runRate}`;

  if (!hasAI) {
    return `Innings ${innings} summary: ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs. ${innStats.topBatsmen[0]?.name || 'N/A'} top scored with ${innStats.topBatsmen[0]?.runs || 0} runs. ${innStats.fours} fours and ${innStats.sixes} sixes were hit.`;
  }

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 150,
      system: 'You are a cricket analyst. Provide a brief innings summary with exactly 3 highlights. Use only the provided data. Never invent stats. Keep it under 100 words.',
      messages: [
        { role: 'user', content: summaryData },
      ],
    });

    const text = response.content[0]?.type === 'text' ? response.content[0].text.trim() : null;
    return text || null;
  } catch {
    return `Innings ${innings}: ${innStats.runs}/${innStats.wickets} in ${innStats.overs} overs. Top scorer: ${innStats.topBatsmen[0]?.name || 'N/A'} (${innStats.topBatsmen[0]?.runs || 0}).`;
  }
}
