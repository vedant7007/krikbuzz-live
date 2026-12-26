import type { Team, TeamId } from '../types';

/** Every player is invented. Batting order is list order; the last six are the bowlers. */
export interface Player {
  name: string;
  bat: number;            // 0 = rabbit, 1 = best batter in the side
  left?: boolean;
  keeper?: boolean;
  bowl?: { kind: 'pace' | 'spin'; skill: number; speed: [number, number] };
}

export const TEAMS: Record<TeamId, Team> = {
  GOL: { id: 'GOL', name: 'Golconda Comets', short: 'GOL' },
  KON: { id: 'KON', name: 'Konkan Tides', short: 'KON' },
};

export const VENUE = 'Deccan Oval, Hyderabad';
export const MATCH_NAME = 'Golconda Comets v Konkan Tides';

const pace = (skill: number, from: number, to: number) => ({ kind: 'pace' as const, skill, speed: [from, to] as [number, number] });
const spin = (skill: number, from: number, to: number) => ({ kind: 'spin' as const, skill, speed: [from, to] as [number, number] });

export const SQUADS: Record<TeamId, Player[]> = {
  GOL: [
    { name: 'Ishaan Varde', bat: 0.86 },
    { name: 'Kabir Malhotra', bat: 0.92, left: true },
    { name: 'Rehan Qureshi', bat: 0.95 },
    { name: 'Vihaan Teja', bat: 0.84 },
    { name: 'Arjun Solanki', bat: 0.78, keeper: true },
    { name: 'Dev Pathania', bat: 0.7, left: true, bowl: spin(0.45, 82, 94) },
    { name: 'Nikhil Barua', bat: 0.52, bowl: pace(0.55, 126, 137) },
    { name: 'Yusuf Lakdawala', bat: 0.36, bowl: spin(0.72, 80, 95) },
    { name: 'Tarun Vemula', bat: 0.26, bowl: pace(0.68, 132, 144) },
    { name: 'Omkar Bhosle', bat: 0.18, bowl: spin(0.6, 78, 90) },
    { name: 'Samar Grewal', bat: 0.1, bowl: pace(0.78, 136, 148) },
  ],
  KON: [
    { name: 'Rudra Kamat', bat: 0.9 },
    { name: "Neel D'Costa", bat: 0.84 },
    { name: 'Advait Parulekar', bat: 0.96, left: true },
    { name: 'Farhan Mukadam', bat: 0.85 },
    { name: 'Joel Pinto', bat: 0.8, keeper: true },
    { name: 'Soham Gawde', bat: 0.68, bowl: pace(0.46, 125, 135) },
    { name: 'Aryan Naik', bat: 0.54, left: true, bowl: spin(0.58, 81, 94) },
    { name: 'Imran Kazi', bat: 0.34, bowl: pace(0.7, 133, 145) },
    { name: 'Tejas Rane', bat: 0.27, bowl: spin(0.68, 79, 92) },
    { name: 'Vikrant Salvi', bat: 0.16, bowl: pace(0.76, 135, 147) },
    { name: 'Ameya Khot', bat: 0.1, bowl: spin(0.55, 83, 98) },
  ],
};

export const otherTeam = (team: TeamId): TeamId => (team === 'GOL' ? 'KON' : 'GOL');
export const findPlayer = (team: TeamId, name: string): Player => {
  const p = SQUADS[team].find((x) => x.name === name);
  if (!p) throw new Error(`${name} does not play for ${team}`);
  return p;
};
export const bowlersOf = (team: TeamId): Player[] => SQUADS[team].filter((p) => p.bowl);
/** The quickest good bowler takes the new ball. */
export const openingBowler = (team: TeamId): Player =>
  bowlersOf(team).filter((p) => p.bowl!.kind === 'pace').sort((a, b) => b.bowl!.skill - a.bowl!.skill)[0];
export const keeperOf = (team: TeamId): Player => SQUADS[team].find((p) => p.keeper)!;
export const ALL_PLAYERS: { team: TeamId; player: Player }[] = (['GOL', 'KON'] as const).flatMap((team) =>
  SQUADS[team].map((player) => ({ team, player })));
