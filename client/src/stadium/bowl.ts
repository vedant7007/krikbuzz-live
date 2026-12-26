/**
 * The shape of the stands, as plain formulas.
 *
 * The bowl is a horseshoe: one tier all the way round, a second tier and a roof
 * that rise out of the open end behind the bowler. The low sun comes in through
 * that opening. The same formulas drive the geometry, the seats and the shadow
 * the stands throw on the grass (see shading.ts), so they always agree.
 */
import { DEG, smooth, wrapAngle } from './math';

export const OPEN_CENTRE = 16 * DEG;  // middle of the opening, in picture angle (0 = behind the bowler)
export const OPEN_FROM = 50 * DEG;    // the upper tier starts to rise here
export const OPEN_TO = 92 * DEG;      // and is at full height here

export const LOWER = { rows: 11, r0: 79.4, dr: 1.16, y0: 1.7, dy: 0.74 };
export const UPPER = { rows: 8, r0: 94.2, dr: 1.12, y0: 13.6, dy: 0.98 };
export const LOWER_TOP = LOWER.y0 + LOWER.rows * LOWER.dy + 0.9;

/** Picture angle of a point: 0 behind the bowler, clockwise. */
export const angleOf = (x: number, z: number) => Math.atan2(x, -z);

/** The upper tier ends in a clean wall where it has risen this far; only the roof blade reaches further. */
export const TIER_FROM = 0.3;

/** 0 in the opening, 1 where the stand is at full height. */
export const rise = (a: number) => smooth(OPEN_FROM, OPEN_TO, Math.abs(wrapAngle(a - OPEN_CENTRE)));

export const roofY = (k: number) => ROOF_LOW + ROOF_RISE * k;
export const ROOF_LOW = 14.5, ROOF_RISE = 11.5;
export const roofInner = (k: number) => 108 - 13 * k;
export const roofOuter = (k: number) => 108.6 + 4 * k;

/** Height of the seating at radius r and angle a, used to land sixes in the crowd. */
export function standHeight(r: number, a: number): number {
  if (r < LOWER.r0) return 0;
  const lowerEnd = LOWER.r0 + LOWER.rows * LOWER.dr;
  if (r <= lowerEnd) return LOWER.y0 + ((r - LOWER.r0) / LOWER.dr) * LOWER.dy;
  const k = rise(a);
  if (k > TIER_FROM && r >= UPPER.r0 - 1) {
    const row = Math.min((r - UPPER.r0) / UPPER.dr, UPPER.rows * k);
    return UPPER.y0 + Math.max(0, row) * UPPER.dy;
  }
  return LOWER_TOP;
}
