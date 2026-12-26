import type { Delivery } from '../types';
import type { GameState } from '../engine/reducer';
import { describeBall, surname, type BallFacts } from './describe';

/**
 * Commentary without the LLM. Each line is put together from what the ball actually did, and
 * the choice depends only on the ball's number, so every server writes the same line.
 */
interface Words { b: string; s: string; f: string; ball: string; to: string; how: string; k: BallFacts }
type Line = (w: Words) => string;

/** How a batter plays each shot. Read as "Varde <phrase>". */
const PLAYS: Record<string, string[]> = {
  'forward defence': ['gets forward and blocks', 'defends with a straight bat', 'smothers it on the front foot'],
  'back-foot defence': ['goes back and keeps it out', 'defends off the back foot', 'stays in the crease and blocks'],
  'dug out': ['jams the bat down just in time', 'digs it out', 'squeezes it out from under the bat'],
  'straight drive': ['drives straight', 'shows the full face and drives', 'punches it back down the ground'],
  'off drive': ['drives through the off side', 'leans into an off drive', 'plays a crisp off drive'],
  'cover drive': ['leans into a cover drive', 'strides out and drives through the covers', 'opens up with a cover drive'],
  'square cut': ['rocks back and cuts', 'throws the hands at a cut', 'cuts it square'],
  'late cut': ['waits and late cuts', 'opens the face very late', 'plays it as late as you like'],
  'upper cut': ['arches back and ramps it over the slips', 'uses the pace with an upper cut'],
  'dab to third': ['runs it down towards third', 'dabs it fine', 'guides it off the face'],
  'push into the covers': ['pushes into the covers', 'pushes off the front foot', 'works it into the off side'],
  'on drive': ['drives down the ground on the leg side', 'plays an on drive', 'clips it past mid-on'],
  'tuck off the hips': ['tucks it off the hips', 'nudges it to leg', 'turns it away on the leg side'],
  'flick': ['flicks it off the pads', 'rolls the wrists and flicks', 'whips it to leg'],
  'pull': ['swivels and pulls', 'gets on top of a pull', 'rolls into a pull shot'],
  'leg glance': ['glances it fine', 'helps it on its way down leg', 'gets the faintest of glances'],
  'sweep': ['gets down and sweeps', 'sweeps it hard'],
  'reverse sweep': ['switches and reverse sweeps', 'goes for the reverse sweep'],
  'slog sweep': ['drops to one knee and slog sweeps', 'clears the front leg and slog sweeps'],
  'lofted straight drive': ['goes straight and in the air', 'lofts it back over the bowler', 'swings cleanly through the line'],
  'inside-out drive': ['makes room and goes inside-out', 'backs away and lifts it over the off side'],
  'slog over midwicket': ['heaves across the line', 'swings hard to the leg side', 'clears the front leg and swings'],
  'thick edge': ['gets a thick edge', 'chases it and edges'],
};

const DOT: Line[] = [
  (w) => `${w.ball}, and ${w.s} ${w.how}. No run.`,
  (w) => `${w.s} ${w.how}. ${w.to} has it covered.`,
  (w) => `Tight from ${w.b}, ${w.k.line}. ${w.s} ${w.how} and there is nothing on offer.`,
  (w) => `${w.b} keeps it ${w.k.line}, ${w.s} ${w.how}. Dot ball.`,
  (w) => `${w.s} ${w.how}, straight to ${w.to}.`,
  (w) => `Good ball from ${w.b}. ${w.s} ${w.how} and stays put.`,
  (w) => `${w.ball}. ${w.s} ${w.how}, no single there.`,
  (w) => `No way through ${w.to} this time as ${w.s} ${w.how}.`,
];
const BEATEN: Line[] = [
  (w) => `Beaten! ${w.ball}, and it whistles past the outside edge.`,
  (w) => `${w.s} feels for it and misses. ${w.b} has a wry smile.`,
  (w) => `Past the bat. ${w.b} gets it to do just enough ${w.k.line}.`,
  (w) => `${w.s} has a poke and hits nothing but air. Close.`,
  (w) => `Lovely from ${w.b}, too good for ${w.s} and through to the keeper.`,
];
const LEFT: Line[] = [
  (w) => `${w.k.line.replace(/^./, (c) => c.toUpperCase())}, and ${w.s} lets it go.`,
  (w) => `Nothing to hit there. ${w.s} shoulders arms.`,
  (w) => `${w.s} watches it all the way through to the keeper.`,
  (w) => `${w.b} offers some width, ${w.s} is not interested.`,
];
const ONE: Line[] = [
  (w) => `${w.s} ${w.how} to ${w.to} for a single.`,
  (w) => `${w.ball}. ${w.s} ${w.how} and jogs through for one.`,
  (w) => `Easy single as ${w.s} ${w.how} towards ${w.to}.`,
  (w) => `${w.s} ${w.how}, one to ${w.to}.`,
  (w) => `Strike turned over. ${w.s} ${w.how}, and they cross for one.`,
  (w) => `${w.b} bowls ${w.k.line}, ${w.s} ${w.how} and picks up one.`,
  (w) => `Into the gap near ${w.to}, and ${w.s} takes the run on offer.`,
];
const TWO: Line[] = [
  (w) => `${w.s} ${w.how} wide of ${w.to}, and they hustle back for two.`,
  (w) => `Good running. ${w.s} ${w.how} and calls for the second straight away.`,
  (w) => `Two more as ${w.s} ${w.how} into the space by ${w.to}.`,
  (w) => `${w.to} has some ground to cover and they come back for a second.`,
];
const THREE: Line[] = [
  (w) => `${w.s} ${w.how} and it pulls up just short of the rope. Three.`,
  (w) => `Hauled in by ${w.to} right on the boundary, but they have run three.`,
];
const FOUR: Line[] = [
  (w) => `FOUR! ${w.s} ${w.how} and it races away past ${w.to}.`,
  (w) => `${w.ball}, and ${w.s} ${w.how}. Four all the way.`,
  (w) => `That is a cracking shot. ${w.s} ${w.how} and beats ${w.to} to the rope.`,
  (w) => `Four more. ${w.b} drops it ${w.k.line} and ${w.s} ${w.how}.`,
  (w) => `${w.s} ${w.how}, and nobody is stopping that. Four.`,
  (w) => `Found the gap! ${w.s} ${w.how} and the ropes do the rest.`,
  (w) => `Too much on offer from ${w.b}. ${w.s} ${w.how} for four.`,
];
const EDGED_FOUR: Line[] = [
  (w) => `${w.s} edges it, but it is safe! It flies past the slips and runs away for four.`,
  (w) => `Off a thick edge from ${w.s}, and it beats the diving man at third. Four.`,
];
const SIX: Line[] = [
  (w) => `SIX! ${w.s} ${w.how} and it sails over ${w.to}.`,
  (w) => `Huge. ${w.s} ${w.how}, and that is deep into the crowd.`,
  (w) => `${w.ball}, and ${w.s} ${w.how}. Six from the moment it left the bat.`,
  (w) => `Up, up and gone! ${w.s} ${w.how} for six.`,
  (w) => `${w.b} misses the length and pays for it. ${w.s} ${w.how}, six.`,
  (w) => `${w.to} can only look up and watch as ${w.s} ${w.how}. Six.`,
];
const WIDE: Line[] = [
  (w) => `${w.b} strays ${w.k.line} and the umpire stretches the arms. Wide.`,
  (w) => `Too far ${w.k.line.replace('wide ', '')} from ${w.b}. Wide called.`,
  (w) => `Wide. ${w.b} loses the radar and will have to bowl that again.`,
];
const NOBALL: Line[] = [
  (w) => `${w.b} oversteps. No-ball, and the crowd likes that.`,
  (w) => `No-ball from ${w.b}, that front foot was well over.`,
];
const BYE: Line[] = [
  (w) => `Past ${w.s} and past the keeper too. They steal ${w.k.result}.`,
  (w) => `Nothing off the bat, but it slips by the keeper for ${w.k.result}.`,
];
const LEGBYE: Line[] = [
  (w) => `Off the pads of ${w.s} and away. ${cap(w.k.result)}.`,
  (w) => `${w.s} misses the flick, it deflects off the pad for ${w.k.result}.`,
];
const OUT: Record<string, Line[]> = {
  bowled: [
    (w) => `Bowled! ${w.b} beats ${w.s} all ends up and knocks back the stumps.`,
    (w) => `Timber! ${w.ball}, and it crashes into the stumps. ${w.s} has to go.`,
    (w) => `Through the gate! ${w.b} beats ${w.s} and hits the stumps.`,
    (w) => `${w.s} misses, ${w.b} hits. The stumps are a mess.`,
  ],
  lbw: [
    (w) => `Trapped in front! ${w.b} goes up, and so does the finger. ${w.s} is lbw.`,
    (w) => `${w.s} plays around it and is hit in line. Up goes the finger.`,
    (w) => `Plumb. ${w.ball}, pad first, and ${w.s} does not wait long.`,
  ],
  stumped: [
    (w) => `Down the track, beaten in the flight, and ${w.f} does the rest. ${w.s} is stumped.`,
    (w) => `${w.b} draws ${w.s} out and ${w.f} whips off the bails in a flash.`,
  ],
  behind: [
    (w) => `Edged and taken! ${w.s} nicks ${w.b} through to ${w.f}.`,
    (w) => `There is the nick. ${w.s} pushes at it and ${w.f} makes no mistake behind the stumps.`,
    (w) => `${w.b} finds the edge at last, and ${w.f} holds on. ${w.s} is gone.`,
  ],
  return: [
    (w) => `Caught and bowled! ${w.s} chips it straight back to ${w.b}.`,
    (w) => `${w.b} does it alone, holding a sharp return catch off ${w.s}.`,
  ],
  caught: [
    (w) => `In the air, and taken! ${w.s} ${w.how} but picks out ${w.f} at ${w.to}.`,
    (w) => `${w.s} ${w.how} and does not get enough of it. ${w.f} settles under the catch at ${w.to}.`,
    (w) => `Gone! ${w.b} gets the big moment as ${w.f} pouches it at ${w.to}. ${w.s} departs.`,
    (w) => `${w.s} takes it on and loses. Straight to ${w.f} at ${w.to}.`,
  ],
  'run out': [
    (w) => `Run out! ${w.f} fires it in and ${surname(w.k.wicket!.batter)} is short of the crease.`,
    (w) => `A mix-up in the middle, ${w.f} is on to it quickly, and ${surname(w.k.wicket!.batter)} is run out.`,
  ],
};
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

export const TEMPLATE_COUNT = [DOT, BEATEN, LEFT, ONE, TWO, THREE, FOUR, EDGED_FOUR, SIX, WIDE, NOBALL, BYE, LEGBYE, ...Object.values(OUT)]
  .reduce((n, l) => n + l.length, 0);

/** Spreads neighbouring balls over different lines. */
const pick = <T>(list: T[], seq: number, salt: number): T => list[(Math.imul(seq + salt * 7919, 2654435761) >>> 9) % list.length];

export function templateLine(after: GameState, d: Delivery): string {
  const k = describeBall(after, d);
  const plays = PLAYS[d.shot] ?? ['plays it'];
  const pace = k.bowlerType === 'pace' && d.seq % 3 === 0 && d.speedKph >= 138;
  const w: Words = {
    b: surname(d.bowler), s: surname(d.striker), f: d.fielder ? surname(d.fielder) : 'the fielder', k,
    ball: cap(`${k.length}${pace ? ` at ${k.speedKph} kph` : ''}, ${k.line}`), to: k.wentTo, how: pick(plays, d.seq, 3),
  };
  const lines = d.wicket
    ? OUT[d.wicketType !== 'caught' ? d.wicketType! : d.fielder === d.bowler ? 'return' : d.shot === 'edged behind' ? 'behind' : 'caught']
    : d.extraType === 'wide' ? WIDE : d.extraType === 'noball' ? NOBALL : d.extraType === 'bye' ? BYE : d.extraType === 'legbye' ? LEGBYE
      : d.runs === 6 ? SIX : d.runs === 4 ? (d.shot === 'thick edge' ? EDGED_FOUR : FOUR) : d.runs === 3 ? THREE : d.runs === 2 ? TWO : d.runs === 1 ? ONE
        : d.shot === 'left alone' ? LEFT : d.shot === 'beaten' ? BEATEN : DOT;

  // A line may open a new sentence with a position ("mid-off has it covered"), so capitals are fixed at the end.
  let text = pick(lines, d.seq, 1)(w).replace(/(^|[.!] )([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
  if (d.wicket) text += k.wicket!.runs === 0 ? ' That is a duck.' : d.seq % 2 ? ` ${surname(k.wicket!.batter)} made ${k.wicket!.runs}.` : ` Gone for ${k.wicket!.runs}.`;
  if (d.extraType === 'noball' && d.runs) text += ` ${d.runs === 4 || d.runs === 6 ? `And it goes for ${d.runs === 4 ? 'four' : 'six'} as well!` : `They run ${d.runs} too.`}`;
  if (d.extraType === 'wide' && d.extras > 1) text += d.extras === 5 ? ' And it runs all the way to the rope.' : ` They run ${d.extras - 1} more.`;
  if (k.milestone) text += ` ${k.milestone === 'fifty' ? 'Fifty' : 'A hundred'} for ${surname(d.striker)}, off ${k.batterNow.balls} balls!`;
  else if (k.chase?.need === 0) text += ' And that wins it!';
  return text;
}
