import type { Delivery, TeamId } from '../lib/types';

export type CameraMode = 'broadcast' | 'bowler' | 'top' | 'drone';

export interface StadiumOptions {
  reducedMotion?: boolean;
  colors: { GOL: string; KON: string };
}

export interface Insets { top: number; right: number; bottom: number; left: number }

export interface Stadium {
  /** Starts now. contactMs = time until the ball reaches bat, stumps or keeper (550 to 750). */
  play(d: Delivery): { contactMs: number; endMs: number };
  setBatting(team: TeamId): void;
  /** Shot traces drawn on the turf. */
  setWagon(ds: Delivery[], visible: boolean): void;
  setCamera(mode: CameraMode, animate?: boolean): void;
  /** Real fans pressing Cheer: that team's part of the crowd reacts in proportion. */
  cheer(team: TeamId, count: number): void;
  resize(w: number, h: number, dpr: number): void;
  /** Page UI overlaps these pixels; the action stays framed in what is left. */
  setInsets(i: Insets): void;
  setPaused(p: boolean): void;
  dispose(): void;
}
