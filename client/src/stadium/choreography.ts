/**
 * Turns one Delivery from the feed into a plan: what happens where, and when.
 *
 * Everything on screen (ball, players, camera, crowd) reads the same plan and asks
 * "where should I be at time s?". Nothing is simulated step by step, so a ball
 * always ends exactly where the data says, whatever the frame rate.
 * Times are "story" milliseconds; story time runs a little slower around contact.
 */
import { Vector3 } from 'three';
import type { Delivery, TeamId } from '../lib/types';
import { LOWER, TIER_FROM, UPPER, angleOf, rise, standHeight } from './bowl';
import { CREASE_Z, DEG, FIG, ROPE, STUMPS_Z, clamp, lerp, ramp, smooth, toRope } from './math';
import type { Stroke } from './poses';

export type Kind = 'six' | 'four' | 'caught' | 'bowled' | 'lbw' | 'stumped' | 'runout' | 'run' | 'leave';

export const RELEASE = 285;
export const END_REAL = 2600;
const SLOW = 0.55, WIDTH = 120; // depth and half width (ms) of the slow-down around contact

export interface Plan {
  seq: number;
  kind: Kind;
  batting: TeamId;
  mirror: 1 | -1;
  stroke: Stroke;
  hit: boolean;          // bat (or pad) touches the ball
  deg: number;           // shot direction in picture degrees
  off: number;           // same, but positive = off side whatever the hand
  aerial: boolean;
  boundary: boolean;
  runs: number;          // times the batters cross
  speed: number;
  signal: 'four' | 'six' | 'out' | 'wide' | null;
  // Times, story ms.
  tBounce: number; tContact: number; tStop: number; tThrow: number; tBack: number; tEnd: number;
  // Places.
  release: Vector3; bounce: Vector3; contact: Vector3; dir: Vector3; end: Vector3;
  length: number; ropeAt: number; apex: number; touch: number; curve: number;
  throwTo: Vector3; throws: boolean;
  keeperZ: number;
  fielder: number;       // actor who goes to the ball
  fielderFrom: Vector3; fielderTo: Vector3;
  homes: Vector3[];      // 9 outfielders
}

/** Story time for a real time since play() was called, and back. */
const bump = (x: number) => { const c = clamp(x, -1, 1); return c - (2 / 3) * c ** 3 + 0.2 * c ** 5 + 8 / 15; };
const LOST = SLOW * WIDTH * (8 / 15);
export function toStory(real: number, contact: number): number {
  return real - SLOW * WIDTH * bump((real - (contact + LOST)) / WIDTH);
}
export const toReal = (contactStory: number) => contactStory + LOST;

/** Standard T20 field for a right-hander: [degrees, metres from the bat]. */
const FIELD: [number, number][] = [
  [21, 33], [58, 30], [97, 27], [146, 55], [66, 63], [-19, 62], [-52, 29], [-84, 61], [-138, 54],
];
export const FIRST_FIELDER = 4, KEEPER = 3, BOWLER = 2;

const bat = new Vector3(0, 0, CREASE_Z - 0.3);

export function fieldHomes(mirror: 1 | -1): Vector3[] {
  return FIELD.map(([deg, dist]) => {
    const a = deg * mirror * DEG, dx = Math.sin(a), dz = -Math.cos(a);
    const l = dist * (toRope(bat.x, bat.z, dx, dz) / ROPE);
    return new Vector3(bat.x + dx * l, 0, bat.z + dz * l);
  });
}

function strokeFor(d: Delivery, off: number, length: number): Stroke {
  const s = d.shot.toLowerCase();
  if (/sweep/.test(s)) return 'sweep';
  if (/defen|block/.test(s)) return 'defend';
  if (/pull|hook/.test(s)) return 'pull';
  if (/late cut|glance|flick|clip|edge/.test(s) || Math.abs(off) > 132) return 'glance';
  if (/cut|slash/.test(s)) return 'cut';
  if (/drive|straight|loft/.test(s) && Math.abs(off) < 80) return d.aerial ? 'loft' : 'drive';
  if (Math.abs(off) <= 52) return d.runs === 0 && length < 10 && !d.wicket ? 'defend' : d.aerial ? 'loft' : 'drive';
  return off > 0 ? 'cut' : 'pull';
}

export function makePlan(d: Delivery): Plan {
  const mirror: 1 | -1 = d.leftHanded ? -1 : 1;
  const shot = d.shot.toLowerCase();
  const off = d.angle * mirror;
  const extrasRun = d.extraType === 'bye' || d.extraType === 'legbye' ? d.extras : d.extraType === 'wide' ? Math.max(0, d.extras - 1) : 0;

  let kind: Kind = 'run';
  if (d.wicket && d.wicketType) {
    kind = d.wicketType === 'run out' ? 'runout' : d.wicketType === 'caught' ? 'caught' : d.wicketType;
  } else if (d.runs >= 6) kind = 'six';
  else if (d.runs === 4 || extrasRun >= 4) kind = 'four';
  else if ((d.extraType === 'wide' || d.extraType === 'bye') && extrasRun === 0) kind = 'leave';
  else if (d.runs === 0 && extrasRun === 0 && (/left|leave|beaten|miss|no shot|shoulders/.test(shot) || (Math.abs(off) > 150 && d.distance <= 22 && d.extraType !== 'legbye'))) kind = 'leave';

  // Ball in flight, bowler to batter.
  const release = new Vector3(0.64, 2.66, -10.1);
  const pitchX = d.pitchX * mirror;
  const contactZ = kind === 'bowled' ? STUMPS_Z : kind === 'stumped' || kind === 'leave' ? STUMPS_Z : CREASE_Z - 0.55;
  const bounceZ = Math.min(STUMPS_Z - d.pitchY, contactZ - 0.45);
  const bounce = new Vector3(pitchX, 0.09, Math.max(-4, bounceZ));
  const k = (contactZ - bounce.z) / (bounce.z - release.z);
  let cx = bounce.x + (bounce.x - release.x) * k * 0.8;
  const slow = d.speedKph < 105;
  const shortness = STUMPS_Z - bounce.z;
  let cy = clamp(0.30 + shortness * 0.135, 0.32, 1.45) * 1.12;
  if (kind === 'bowled') { cx = clamp(cx, -0.09, 0.09); cy = clamp(cy, 0.35, 0.74); }
  if (kind === 'lbw') { cx = clamp(cx, -0.12, 0.12); cy = 0.52; }
  if (kind !== 'leave') cx = clamp(cx, -0.55, 0.55);
  if (d.extraType === 'wide') cx = (d.pitchX >= 0 ? 1.35 : -1.1) * mirror;
  const contact = new Vector3(cx, cy, contactZ);

  const pace = clamp((d.speedKph - 80) / 70, 0, 1);
  const keeperZ = slow || kind === 'stumped' ? STUMPS_Z + 1.7 : STUMPS_Z + 9;
  let tContact = RELEASE + lerp(400, 330, pace);

  // Direction and length of the hit. Distances are stretched so that 70 m is exactly the rope.
  const hit = kind !== 'leave' && kind !== 'bowled' && kind !== 'stumped';
  const a = d.angle * DEG;
  const dir = new Vector3(Math.sin(a), 0, -Math.cos(a));
  const ropeAt = toRope(contact.x, contact.z, dir.x, dir.z);
  let length = Math.max(0.8, d.distance * (ropeAt / ROPE));
  let aerial = d.aerial, apex = 0, endY = 0.09;
  const end = new Vector3();
  if (kind === 'six') {
    aerial = true;
    length = Math.max(length, toRope(contact.x, contact.z, dir.x, dir.z, 80.6));
    length = Math.min(length, toRope(contact.x, contact.z, dir.x, dir.z, 101));
    end.copy(contact).addScaledVector(dir, length);
    // Land among people: not on the walkway between the tiers, nor behind the last row.
    let r = Math.hypot(end.x, end.z);
    const upper = rise(angleOf(end.x, end.z)) > TIER_FROM + 0.25;
    const lowTop = LOWER.r0 + (LOWER.rows - 1.2) * LOWER.dr;
    const row = r <= lowTop || !upper ? Math.min(r, lowTop) : Math.max(r, UPPER.r0 + 1.4);
    if (row !== r) { length = toRope(contact.x, contact.z, dir.x, dir.z, row); end.copy(contact).addScaledVector(dir, length); r = row; }
    endY = standHeight(r, angleOf(end.x, end.z)) + 0.75;
    apex = r > 93 ? 19 : 17 + clamp(d.distance - 72, 0, 30) * 0.35;
  } else if (kind === 'four') {
    length = ropeAt + 3.9;
    apex = aerial ? 9 : 0;
  } else if (kind === 'caught') {
    aerial = true;
    length = clamp(length, 3, ropeAt - 1.6);
    endY = length > 14 ? 1.62 * FIG : 1.05 * FIG;
    apex = length < 14 ? 0.5 : clamp(length * 0.24, 3, 15);
  } else {
    length = Math.min(length, ropeAt - 2.2);
    apex = aerial ? clamp(length * 0.13, 1.5, 7) : 0;
  }
  if (kind === 'lbw') length = 0.9;
  end.copy(contact).addScaledVector(dir, length);
  end.y = endY;

  // Who fields it.
  const homes = fieldHomes(mirror);
  let fielder = -1, best = Infinity;
  homes.forEach((h, i) => { const q = Math.hypot(h.x - end.x, h.z - end.z); if (q < best) { best = q; fielder = FIRST_FIELDER + i; } });
  const toKeeper = Math.hypot(end.x, end.z - keeperZ), toBowler = Math.hypot(end.x - 0.4, end.z + 5.5);
  if (kind !== 'four' && kind !== 'six') {
    if (toKeeper < 12 && toKeeper < best) { fielder = KEEPER; best = toKeeper; }
    if (toBowler < 11 && toBowler < best) { fielder = BOWLER; best = toBowler; }
  }

  let tStop: number;
  if (kind === 'leave' || kind === 'stumped') {
    end.set(contact.x * 1.1, kind === 'stumped' ? 0.8 : clamp(cy, 0.6, 1.3), keeperZ - 0.55);
    fielder = KEEPER;
    // contactMs is when the keeper takes it, and must stay under 750.
    if (keeperZ > STUMPS_Z + 5) tContact = Math.min(tContact, RELEASE + 285);
    tStop = tContact + (end.z - contact.z) * 13;
  } else if (kind === 'bowled') {
    end.set(contact.x * 3, 0.3, STUMPS_Z + 6); tStop = tContact + 420;
  } else if (kind === 'six') tStop = tContact + 1420;
  else if (kind === 'four') tStop = tContact + 1330;
  else if (kind === 'caught') tStop = tContact + clamp(330 + length * 17, 330, 1230);
  else tStop = tContact + clamp(300 + length * 14, 260, 1060);

  // Meeting point, a stride short of the ball so the hands reach it.
  const fielderTo = new Vector3(end.x, 0, end.z);
  const from = new Vector3();
  if (fielder >= FIRST_FIELDER) from.copy(homes[fielder - FIRST_FIELDER]);
  else if (fielder === KEEPER) from.set(0, 0, keeperZ); else from.set(0.6, 0, -6);
  if (kind === 'four' || kind === 'six') {
    // Chases it in vain and pulls up inside the rope.
    const r = Math.hypot(end.x, end.z);
    fielderTo.multiplyScalar((ROPE - 2.2) / r);
  }
  const back = new Vector3().subVectors(from, fielderTo).setY(0);
  const gap = back.length();
  if (kind !== 'four' && kind !== 'six' && gap > 0.6) fielderTo.addScaledVector(back.normalize(), 0.62);
  // Captains move people before the ball: start close enough that the run is believable.
  const reach = kind === 'caught' ? 7 : 10.5;
  const fielderFrom = from.clone();
  if (gap > reach && fielder >= FIRST_FIELDER) fielderFrom.copy(fielderTo).addScaledVector(new Vector3().subVectors(from, fielderTo).normalize(), reach);

  const throws = (kind === 'run' && length > 5 && fielder !== KEEPER) || kind === 'runout';
  const tThrow = tStop + 260;
  const throwTo = kind === 'runout' ? new Vector3(0.02, 0.62, STUMPS_Z - 0.05) : new Vector3(0.2, 1.1, STUMPS_Z + 1.2);
  const tBack = throws ? tThrow + clamp(end.distanceTo(throwTo) * 7.2, 160, 470) : tStop;

  const shotAngle = off;
  const stroke = kind === 'lbw' || kind === 'bowled' ? (d.speedKph < 105 ? 'defend' : 'drive') : strokeFor(d, shotAngle, d.distance);
  const runs = kind === 'four' || kind === 'six' || kind === 'caught' ? 0 : Math.min(3, d.runs + extrasRun);

  return {
    seq: d.seq, kind, batting: d.battingTeam, mirror, stroke, hit, deg: d.angle, off, aerial,
    boundary: kind === 'four' || kind === 'six', runs, speed: d.speedKph,
    signal: kind === 'four' ? 'four' : kind === 'six' ? 'six' : d.wicket ? 'out' : d.extraType === 'wide' ? 'wide' : null,
    tBounce: lerp(RELEASE, tContact, clamp((bounce.z - release.z) / (contact.z - release.z) * 0.97, 0.3, 0.96)),
    tContact, tStop, tThrow, tBack, tEnd: toStory(END_REAL, tContact),
    release, bounce, contact, dir, end, length, ropeAt, apex,
    touch: kind === 'four' ? (aerial ? ropeAt * 0.74 : clamp(ropeAt * 0.13, 3, 9)) : aerial ? length * 0.82 : clamp(length * 0.24, 0.5, 8),
    curve: kind === 'six' ? 1.05 : kind === 'four' ? 1.55 : kind === 'caught' ? 1.18 : 1.9,
    throwTo, throws, keeperZ, fielder, fielderFrom, fielderTo, homes,
  };
}

/** Share of the hit distance covered, 0 to 1. Fast off the bat, then losing speed. */
export function travelled(p: Plan, s: number): number {
  return 1 - Math.pow(1 - ramp(p.tContact, p.tStop, s), p.curve);
}

/** Ball position at story time s, from release until it is stopped. */
export function flight(p: Plan, s: number, out: Vector3): Vector3 {
  const R = 0.09;
  if (s <= p.tBounce) {
    const u = ramp(RELEASE, p.tBounce, s);
    out.lerpVectors(p.release, p.bounce, u);
    out.y += (p.speed < 105 ? 0.75 : 0.30) * 4 * u * (1 - u) * 0.8;
    return out;
  }
  if (s <= p.tContact) {
    const u = ramp(p.tBounce, p.tContact, s);
    out.lerpVectors(p.bounce, p.contact, u);
    out.y += 0.22 * u * (1 - u) * Math.min(1, (p.contact.z - p.bounce.z) / 4);
    return out;
  }
  if (!p.hit) {
    // Through to the keeper, or on past the broken stumps.
    const u = ramp(p.tContact, p.tStop, s);
    out.lerpVectors(p.contact, p.end, p.kind === 'bowled' ? 1 - (1 - u) * (1 - u) : u);
    if (p.kind === 'bowled') out.y = R + Math.abs(Math.cos(u * 7)) * p.contact.y * (1 - u) * 0.9;
    return out;
  }
  const u = travelled(p, s), l = u * p.length;
  out.copy(p.contact).addScaledVector(p.dir, l);
  if (p.kind === 'six' || p.kind === 'caught') {
    out.y = lerp(p.contact.y, p.end.y, u) + 4 * p.apex * u * (1 - u);
    return out;
  }
  if (l < p.touch) {
    const q = l / p.touch;
    out.y = p.contact.y * (1 - q * q) + R * q * q + 4 * p.apex * q * (1 - q);
  } else {
    // Skips and rolls: each hop lower and shorter than the last.
    const w = (l - p.touch) / (p.touch * (p.apex > 0 ? 0.35 : 1.3) + 0.6);
    out.y = R + (p.apex > 0 ? 1.5 : 0.36) * Math.exp(-w * 0.9) * Math.abs(Math.sin(w * Math.PI));
  }
  return out;
}

/** How far a batter has run, 0 = own end, 1 = other end. Two runs turn back in the middle. */
export function running(p: Plan, s: number): number {
  const t0 = p.tContact + 190, t1 = p.tEnd - 120;
  const u = ramp(t0, t1, s);
  if (p.kind === 'runout') return 0.84 * (1 - Math.pow(1 - ramp(t0, p.tBack, s), 1.25));
  if (p.runs === 1) return smooth(0, 1, u) * 0.4 + u * 0.6;
  if (p.runs === 2) return u < 0.5 ? smooth(0, 1, u * 2) * 0.66 : 0.66 * (1 - smooth(0, 1, u * 2 - 1));
  if (p.runs === 3) return u < 0.4 ? smooth(0, 0.4, u) * 0.75 : u < 0.62 ? lerp(0.75, 0.45, smooth(0.4, 0.62, u)) : lerp(0.45, 1, smooth(0.62, 1, u));
  return 0;
}
