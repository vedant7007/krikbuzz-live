/**
 * Live 3D cricket ground. Framework-free: give it a canvas and the deliveries from
 * the feed, and it plays each one out. See choreography.ts for how a delivery
 * becomes movement, and shading.ts for the light.
 */
import { StadiumEngine } from './engine';
import type { Stadium, StadiumOptions } from './types';

export type { CameraMode, Insets, Stadium, StadiumOptions } from './types';
export { OUTCOME } from './ball';

/** Throws if WebGL is unavailable, so the page can fall back to a flat view. */
export function createStadium(canvas: HTMLCanvasElement, opts: StadiumOptions): Stadium {
  const engine = new StadiumEngine(canvas, opts);
  engine.start();
  return engine;
}
