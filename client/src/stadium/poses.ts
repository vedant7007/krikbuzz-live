/**
 * The pose library. Metres in the person's own space: +Z ahead, +Y up, +X to the left.
 * Batting poses are written for a right-hander facing the bowler, so the off side is -X;
 * left-handers are mirrored when drawn.
 */
import { DEG, clamp } from './math';
import { type Pose, pose, POSE, POSE_SIZE } from './figure';

export const stand = pose({
  pelvis: [0, 0.94, 0], chest: [0, 1.46, 0.0], head: [0, 1.655, 0.03], handL: [0.27, 0.90, 0.06], handR: [-0.27, 0.90, 0.06], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02],
});
export const handsOnHips = pose({
  pelvis: [0.02, 0.94, 0], chest: [0, 1.46, 0.0], head: [0, 1.655, 0.03], handL: [0.17, 1.00, 0.05], handR: [-0.17, 1.00, 0.05], footL: [0.17, 0.085, 0.03], footR: [-0.15, 0.085, -0.03],
});
/** Fielder walking in with the bowler: low, hands out. */
export const ready = pose({
  pelvis: [0, 0.76, -0.14], chest: [0, 1.18, 0.16], head: [0, 1.36, 0.27], handL: [0.20, 0.64, 0.36], handR: [-0.20, 0.64, 0.36], footL: [0.25, 0.085, 0.05], footR: [-0.25, 0.085, -0.03],
});
export const keeperCrouch = pose({
  pelvis: [0, 0.46, -0.16], chest: [0, 0.92, 0.10], head: [0, 1.11, 0.20], handL: [0.09, 0.42, 0.40], handR: [-0.09, 0.42, 0.40], footL: [0.24, 0.085, 0.02], footR: [-0.24, 0.085, 0.02],
});
export const collect = pose({
  pelvis: [0, 0.72, -0.12], chest: [0, 1.18, 0.10], head: [0, 1.37, 0.19], handL: [0.07, 0.92, 0.42], handR: [-0.07, 0.92, 0.42], footL: [0.26, 0.085, 0.06], footR: [-0.22, 0.085, -0.08],
});
export const pickUp = pose({
  pelvis: [0, 0.52, -0.10], chest: [0.02, 0.86, 0.28], head: [0.02, 1.02, 0.42], handL: [0.08, 0.20, 0.50], handR: [-0.08, 0.16, 0.48], footL: [0.18, 0.085, 0.30], footR: [-0.16, 0.12, -0.34], toeR: 0.6,
});
export const throwBack = pose({
  pelvis: [0, 0.90, -0.06], chest: [-0.04, 1.40, -0.12], head: [0, 1.59, -0.04], handL: [0.36, 1.42, 0.38], handR: [-0.38, 1.44, -0.36], footL: [0.10, 0.085, 0.42], footR: [-0.12, 0.085, -0.28], shoulderYaw: -65 * DEG, hipYaw: -40 * DEG,
});
export const throwRelease = pose({
  pelvis: [0, 0.88, 0.14], chest: [0.05, 1.36, 0.36], head: [0.06, 1.53, 0.48], handL: [0.28, 0.94, 0.12], handR: [-0.10, 1.58, 0.82], footL: [0.10, 0.085, 0.44], footR: [-0.12, 0.16, -0.40], shoulderYaw: 30 * DEG, toeR: 0.8,
});
export const catchHigh = pose({
  pelvis: [0, 0.88, 0], chest: [0, 1.38, 0.02], head: [0, 1.57, -0.02], handL: [0.07, 1.62, 0.26], handR: [-0.07, 1.62, 0.26], footL: [0.20, 0.085, 0.08], footR: [-0.20, 0.085, -0.08],
});
export const armsUp = pose({
  pelvis: [0, 0.96, 0.02], chest: [0, 1.48, -0.04], head: [0, 1.67, -0.04], handL: [0.36, 2.0, 0.06], handR: [-0.36, 2.0, 0.06], footL: [0.18, 0.085, 0.02], footR: [-0.18, 0.085, -0.02],
});
/** Bowler wheeling away with arms spread. */
export const aeroplane = pose({
  pelvis: [0, 0.94, 0.02], chest: [0, 1.45, 0.06], head: [0, 1.64, 0.06], handL: [0.70, 1.56, -0.06], handR: [-0.70, 1.56, -0.06], footL: [0.14, 0.085, 0.05], footR: [-0.14, 0.085, -0.05],
});
export const headDown = pose({
  pelvis: [0, 0.93, 0], chest: [0, 1.43, 0.06], head: [0, 1.60, 0.14], handL: [0.24, 0.86, 0.10], handR: [-0.24, 0.86, 0.12], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02], bat: [-0.15, -0.95, 0.30],
});

/* Umpire's signals. */
export const signalSix = pose({
  pelvis: [0, 0.94, 0], chest: [0, 1.47, 0], head: [0, 1.665, 0.02], handL: [0.17, 2.0, 0.04], handR: [-0.17, 2.0, 0.04], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02],
});
export const signalOut = pose({
  pelvis: [0, 0.94, 0], chest: [0, 1.46, 0], head: [0, 1.655, 0.02], handL: [0.27, 0.90, 0.04], handR: [-0.20, 2.0, 0.10], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02],
});
export const signalWide = pose({
  pelvis: [0, 0.94, 0], chest: [0, 1.46, 0], head: [0, 1.655, 0.02], handL: [0.74, 1.42, 0.04], handR: [-0.74, 1.42, 0.04], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02],
});
export function signalFour(out: Pose, seconds: number): void {
  out.set(stand);
  out[POSE.handR] = -0.06 + 0.32 * Math.sin(seconds * 13); out[POSE.handR + 1] = 1.20; out[POSE.handR + 2] = 0.44;
}

/* Batting, right-handed. */
const SIDE = -82 * DEG;
export const stance = pose({
  pelvis: [0.05, 0.84, 0.0], chest: [-0.10, 1.32, 0.03], head: [-0.16, 1.50, 0.10], handL: [-0.25, 0.86, 0.0], handR: [-0.27, 0.80, -0.06], footL: [0.03, 0.085, 0.22], footR: [0.03, 0.085, -0.20], hipYaw: SIDE, shoulderYaw: SIDE, headYaw: -12 * DEG, bat: [-0.10, -0.92, -0.36],
});
export const backlift = pose({
  pelvis: [0.04, 0.84, 0.03], chest: [-0.08, 1.33, 0.10], head: [-0.14, 1.51, 0.20], handL: [-0.18, 1.10, -0.18], handR: [-0.16, 1.10, -0.28], footL: [0.0, 0.10, 0.40], footR: [0.03, 0.085, -0.22], hipYaw: SIDE, shoulderYaw: -96 * DEG, headYaw: -6 * DEG, bat: [-0.05, 0.62, -0.78],
});
export const leave = pose({
  pelvis: [0.06, 0.86, 0.08], chest: [0.0, 1.36, 0.16], head: [-0.06, 1.54, 0.24], handL: [0.0, 1.30, 0.20], handR: [0.02, 1.36, 0.10], footL: [0.0, 0.085, 0.46], footR: [0.03, 0.085, -0.22], hipYaw: SIDE, shoulderYaw: -86 * DEG, headYaw: -20 * DEG, bat: [0.10, 0.86, -0.46],
});
/** Batter leaning on the bat between balls. */
export const atEase = pose({
  pelvis: [0, 0.94, 0], chest: [0, 1.45, 0.02], head: [0, 1.645, 0.04], handL: [-0.22, 0.98, 0.16], handR: [-0.26, 0.94, 0.16], footL: [0.12, 0.085, 0.02], footR: [-0.12, 0.085, -0.02], bat: [-0.02, -1, 0.10],
});

export type Stroke = 'drive' | 'loft' | 'pull' | 'cut' | 'glance' | 'defend' | 'sweep';

/** Reach from the grip to the middle of the bat. */
const SWEET = 0.60;

/**
 * Impact pose for a stroke, built around the point (bx, by, bz) where the ball is,
 * in the batter's own space, so that the middle of the bat always meets the ball.
 */
export function impact(out: Pose, stroke: Stroke, bx: number, by: number, bz: number): void {
  const flat = stroke === 'pull' || stroke === 'cut' || stroke === 'sweep';
  out.set(backlift);
  let dx: number, dy: number, dz: number;
  if (stroke === 'pull') { dx = -0.80; dy = -0.22; dz = 0.56; } else if (stroke === 'sweep') { dx = -0.82; dy = -0.42; dz = 0.38; } else if (stroke === 'cut') { dx = -0.88; dy = -0.34; dz = 0.10; } else { dx = -0.10; dy = -0.95; dz = stroke === 'defend' ? -0.30 : -0.12; }
  const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  const gx = clamp(bx - dx * SWEET, -0.62, 0.2), gy = clamp(by - dy * SWEET, 0.55, 1.5), gz = clamp(bz - dz * SWEET, 0.0, 0.85);
  out[POSE.handL] = gx; out[POSE.handL + 1] = gy + 0.05; out[POSE.handL + 2] = gz;
  out[POSE.handR] = gx + dx * 0.08; out[POSE.handR + 1] = gy + dy * 0.08 + 0.02; out[POSE.handR + 2] = gz + dz * 0.08;
  out[POSE.bat] = dx; out[POSE.bat + 1] = dy; out[POSE.bat + 2] = dz;
  if (flat) {
    // Back foot: weight stays behind the crease, chest opens to the ball.
    const low = stroke === 'sweep' ? 0.42 : 0;
    out[POSE.pelvis] = 0.10; out[POSE.pelvis + 1] = 0.86 - low; out[POSE.pelvis + 2] = -0.02;
    out[POSE.chest] = 0.0; out[POSE.chest + 1] = 1.36 - low; out[POSE.chest + 2] = 0.10;
    out[POSE.head] = -0.05; out[POSE.head + 1] = 1.54 - low; out[POSE.head + 2] = 0.18;
    out[POSE.footL] = 0.0; out[POSE.footL + 2] = stroke === 'sweep' ? 0.60 : 0.30; out[POSE.footL + 1] = 0.085;
    out[POSE.footR + 2] = stroke === 'sweep' ? -0.42 : -0.24;
    out[POSE.hipYaw] = (stroke === 'cut' ? -88 : -45) * DEG;
    out[POSE.shoulderYaw] = (stroke === 'cut' ? -80 : -30) * DEG;
  } else {
    // Front foot towards the pitch of the ball, head over it.
    out[POSE.pelvis] = -0.02; out[POSE.pelvis + 1] = 0.78; out[POSE.pelvis + 2] = 0.18;
    out[POSE.chest] = -0.12; out[POSE.chest + 1] = 1.25; out[POSE.chest + 2] = 0.36;
    out[POSE.head] = -0.17; out[POSE.head + 1] = 1.41; out[POSE.head + 2] = 0.48;
    out[POSE.footL] = -0.12; out[POSE.footL + 1] = 0.085; out[POSE.footL + 2] = 0.72;
    out[POSE.footR + 1] = 0.11; out[POSE.toeR] = 0.5;
    out[POSE.hipYaw] = -66 * DEG; out[POSE.shoulderYaw] = -72 * DEG;
  }
}

/** End of the swing. `a` is the direction of the shot in degrees, positive to the off side. */
export function followThrough(out: Pose, stroke: Stroke, a: number): void {
  if (stroke === 'defend') { out[POSE.bat + 2] = -0.24; return; }
  const turn = -a * DEG; // off side is -X
  if (stroke === 'glance') {
    out[POSE.handL] = -0.12; out[POSE.handL + 1] = 1.02; out[POSE.handL + 2] = 0.42; out[POSE.handR] = -0.14; out[POSE.handR + 1] = 0.95; out[POSE.handR + 2] = 0.42;
    out[POSE.bat] = a > 0 ? -0.55 : 0.62; out[POSE.bat + 1] = -0.70; out[POSE.bat + 2] = -0.30;
    return;
  }
  if (stroke === 'pull' || stroke === 'sweep') {
    const low = stroke === 'sweep' ? 0.40 : 0;
    out[POSE.handL] = 0.34; out[POSE.handL + 1] = 1.42 - low; out[POSE.handL + 2] = 0.02; out[POSE.handR] = 0.30; out[POSE.handR + 1] = 1.36 - low; out[POSE.handR + 2] = 0.08;
    out[POSE.bat] = 0.45; out[POSE.bat + 1] = 0.30; out[POSE.bat + 2] = -0.84;
    out[POSE.shoulderYaw] = 48 * DEG; out[POSE.hipYaw] = 20 * DEG; out[POSE.headYaw] = clamp(turn, -1.4, 1.4);
    return;
  }
  if (stroke === 'cut') {
    out[POSE.handL] = -0.42; out[POSE.handL + 1] = 1.36; out[POSE.handL + 2] = 0.10; out[POSE.handR] = -0.36; out[POSE.handR + 1] = 1.36; out[POSE.handR + 2] = 0.04;
    out[POSE.bat] = -0.10; out[POSE.bat + 1] = 0.55; out[POSE.bat + 2] = -0.82;
    out[POSE.shoulderYaw] = -88 * DEG; out[POSE.headYaw] = clamp(turn, -1.4, 0);
    return;
  }
  // Drive and loft: high hands, bat over the front shoulder, chest following the ball.
  const high = stroke === 'loft' ? 0.10 : 0;
  out[POSE.pelvis + 1] = 0.86 + high * 0.4; out[POSE.pelvis + 2] = 0.24;
  out[POSE.chest] = -0.04; out[POSE.chest + 1] = 1.36 + high * 0.4; out[POSE.chest + 2] = 0.34;
  out[POSE.head] = -0.06; out[POSE.head + 1] = 1.54 + high * 0.4; out[POSE.head + 2] = 0.42;
  out[POSE.handL] = 0.16; out[POSE.handL + 1] = 1.50 + high; out[POSE.handL + 2] = 0.58; out[POSE.handR] = 0.10; out[POSE.handR + 1] = 1.52 + high; out[POSE.handR + 2] = 0.52;
  out[POSE.bat] = 0.42; out[POSE.bat + 1] = 0.42; out[POSE.bat + 2] = -0.80;
  out[POSE.shoulderYaw] = clamp(-20 * DEG + turn * 0.7, -80 * DEG, 40 * DEG); out[POSE.hipYaw] = -35 * DEG; out[POSE.headYaw] = clamp(turn, -1.3, 1.3);
  out[POSE.toeR] = 0.9; out[POSE.footR + 1] = 0.14;
}

/** Running cycle. `ph` goes up by 2 PI every two strides. */
export function run(out: Pose, ph: number, speed: number, withBat: boolean): void {
  const k = clamp(speed / 7, 0.25, 1), s = Math.sin(ph), c = Math.cos(ph);
  out.fill(0, 0, POSE_SIZE);
  const bob = Math.abs(Math.sin(ph)) * 0.05 * k;
  out[POSE.pelvis + 1] = 0.89 + bob; out[POSE.pelvis + 2] = 0;
  out[POSE.chest + 1] = 1.38 + bob; out[POSE.chest + 2] = 0.16 * k; out[POSE.head + 1] = 1.565 + bob; out[POSE.head + 2] = 0.25 * k;
  const foot = (o: number, side: number, sn: number, cs: number, toe: number) => {
    // cs forward and back, sn > 0 while the leg swings through.
    out[o] = side * 0.09; out[o + 1] = 0.10 + Math.max(0, sn) * 0.46 * k + Math.max(0, -cs) * 0.10 * k; out[o + 2] = cs * 0.52 * k - 0.02;
    out[toe] = cs < 0 ? 0.9 * k : -0.2 * k;
  };
  foot(POSE.footL, 1, -s, c, POSE.toeL); foot(POSE.footR, -1, s, -c, POSE.toeR);
  out[POSE.handL] = 0.24; out[POSE.handL + 1] = 1.08 + bob - c * 0.12 * k; out[POSE.handL + 2] = 0.12 - c * 0.36 * k;
  out[POSE.handR] = -0.24; out[POSE.handR + 1] = 1.08 + bob + c * 0.12 * k; out[POSE.handR + 2] = 0.12 + c * 0.36 * k;
  out[POSE.shoulderYaw] = c * 0.28 * k; out[POSE.hipYaw] = -c * 0.12 * k;
  if (withBat) {
    // Both hands on the bat, carried across the body.
    out[POSE.handL] = 0.02; out[POSE.handL + 1] = 1.04 + bob; out[POSE.handL + 2] = 0.34;
    out[POSE.handR] = -0.14; out[POSE.handR + 1] = 1.00 + bob; out[POSE.handR + 2] = 0.34;
    out[POSE.bat] = 0.80; out[POSE.bat + 1] = 0.36 + c * 0.1; out[POSE.bat + 2] = 0.42;
  } else { out[POSE.bat + 1] = -1; }
}

/**
 * Bowling action, right arm over. t = 0 is the release: the arm comes from behind,
 * passes the ear, and swings down across the body.
 */
export function bowling(out: Pose, ms: number): void {
  const load = clamp((ms + 170) / 170, 0, 1), after = clamp(ms / 200, 0, 1);
  // Angle of the bowling arm, 0 straight up, positive forward.
  const arm = ms < 0 ? -205 + 213 * Math.pow(load, 1.25) : 8 + 150 * (1 - Math.pow(1 - after, 1.6));
  const a = arm * DEG;
  const lean = load * 0.16 + after * 0.34;
  out.fill(0);
  out[POSE.pelvis + 1] = 0.90 - after * 0.10; out[POSE.pelvis + 2] = 0.02 + after * 0.18;
  out[POSE.chest] = 0.07 * load; out[POSE.chest + 1] = 1.40 - after * 0.18; out[POSE.chest + 2] = lean;
  out[POSE.head] = 0.13 * load * (1 - after); out[POSE.head + 1] = 1.58 - after * 0.24; out[POSE.head + 2] = lean + 0.06 + after * 0.10;
  const sx = -0.16 + 0.04 * load, sy = 1.36 - after * 0.16, sz = lean;
  out[POSE.handR] = sx - 0.04 + after * 0.34; out[POSE.handR + 1] = sy + Math.cos(a) * 0.54; out[POSE.handR + 2] = sz + Math.sin(a) * 0.54;
  // Front arm climbs, then pulls down hard past the hip.
  const f = (150 - 330 * clamp((ms + 60) / 200, 0, 1)) * DEG;
  out[POSE.handL] = 0.22; out[POSE.handL + 1] = 1.36 - after * 0.14 + Math.sin(f) * 0.48; out[POSE.handL + 2] = lean + 0.10 - Math.cos(f) * 0.30;
  // Braced front leg, back leg swinging through.
  out[POSE.footL] = 0.06; out[POSE.footL + 1] = 0.085 + (1 - load) * 0.30; out[POSE.footL + 2] = 0.20 + 0.40 * load - after * 0.50;
  out[POSE.footR] = -0.08; out[POSE.footR + 1] = 0.12 + (1 - load) * 0.12 + Math.sin(after * Math.PI) * 0.36; out[POSE.footR + 2] = -0.34 - 0.12 * load + after * 0.95;
  out[POSE.toeR] = 0.8 * (1 - after);
  out[POSE.shoulderYaw] = (-70 + 75 * load + 45 * after) * DEG; out[POSE.hipYaw] = (-40 + 40 * load + 15 * after) * DEG;
  out[POSE.bat + 1] = -1;
}
