/**
 * One light for the whole scene: late golden hour in Hyderabad.
 *
 * All materials share this small lighting model instead of three.js lights.
 * It is cheaper on phones, and it lets the stands throw a correct long shadow
 * over the turf with a formula instead of a shadow map.
 */
import {
  Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping,
  ShaderMaterial, type ShaderMaterialParameters, UnsignedByteType, Vector3,
} from 'three';
import { DEG, rng } from './math';
import { LOWER_TOP, OPEN_CENTRE, OPEN_FROM, OPEN_TO, ROOF_LOW, ROOF_RISE, UPPER } from './bowl';

const SUN_AZ = 50 * DEG;   // picture angle the sun stands at
const SUN_EL = 20 * DEG;

export const SUN = new Vector3(
  Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL),
);

/** Values that change every frame and are read by several materials. */
export const shared = {
  uTime: { value: 0 },
};

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : n.toFixed(5));
const v3 = (c: Color | Vector3) => (c instanceof Color ? `vec3(${f(c.r)},${f(c.g)},${f(c.b)})` : `vec3(${f(c.x)},${f(c.y)},${f(c.z)})`);

const sun = new Color('#FFE0B4').multiplyScalar(2.05);
const sky = new Color('#A9CBF2').multiplyScalar(0.92);
const bounce = new Color('#A79B6B').multiplyScalar(0.62);
const haze = new Color('#F6D9B4');

/** GLSL shared by every material. */
export const LIGHT = /* glsl */ `
const vec3 SUN = ${v3(SUN)};
const vec3 SUN_C = ${v3(sun)};
const vec3 SKY_C = ${v3(sky)};
const vec3 BOUNCE_C = ${v3(bounce)};
const vec3 HAZE_C = ${v3(haze)};

float bowlRise(float a){
  float d = a - ${f(OPEN_CENTRE)};
  d = abs(atan(sin(d), cos(d)));
  return smoothstep(${f(OPEN_FROM)}, ${f(OPEN_TO)}, d);
}

// 1 in sunlight, 0 in the shadow of the stands. Follows the sun ray from p to
// the ring of the stands and compares its height there with the architecture.
float sunlight(vec3 p){
  vec2 s = normalize(SUN.xz);
  float slope = SUN.y / length(SUN.xz);
  float b = dot(p.xz, s);
  float disc = b * b - dot(p.xz, p.xz) + 95.0 * 95.0;
  float t = -b + sqrt(max(disc, 0.0));
  if (disc < 0.0 || t <= 0.0) return 1.0;
  vec2 q = p.xz + s * t;
  float k = bowlRise(atan(q.x, -q.y));
  float h = p.y + t * slope;
  float w = 0.15 + t * 0.014;
  float lit = smoothstep(${f(LOWER_TOP)} - w, ${f(LOWER_TOP)} + w, h);
  float up = smoothstep(${f(UPPER.y0 - 1)} - w, ${f(UPPER.y0 - 1)} + w, h)
           * (1.0 - smoothstep(-w, w, h - (${f(UPPER.y0 + 1)} + ${f(UPPER.rows * UPPER.dy)} * k)));
  float ry = ${f(ROOF_LOW)} + ${f(ROOF_RISE)} * k;
  float roof = smoothstep(-w, w, h - (ry - 2.2 * k)) * (1.0 - smoothstep(-w, w, h - (ry + 3.6 * k)));
  return lit * (1.0 - max(up * smoothstep(0.27, 0.33, k), roof * smoothstep(0.02, 0.10, k)));
}

vec3 daylight(vec3 albedo, vec3 n, float lit){
  float ndl = max(dot(n, SUN), 0.0);
  vec3 amb = mix(BOUNCE_C, SKY_C, n.y * 0.5 + 0.5);
  return albedo * (amb + SUN_C * ndl * lit);
}

// Warm haze that builds with distance, so the far side of the bowl sits back.
vec3 withHaze(vec3 c, vec3 wp){
  // Looking straight down there is little air in the way.
  vec3 w = cameraPosition - wp;
  float d = length(w);
  float down = w.y / d;
  float a = 1.0 - exp(-max(d - 60.0, 0.0) * 0.0011 * (1.0 - 0.85 * smoothstep(0.35, 0.95, down)));
  return mix(c, HAZE_C, a);
}

float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

export const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export function material(p: ShaderMaterialParameters & { vertexShader: string; fragmentShader: string }): ShaderMaterial {
  return new ShaderMaterial({
    ...p,
    vertexShader: LIGHT + p.vertexShader,
    fragmentShader: LIGHT + p.fragmentShader,
  });
}

/** Tiling smooth noise, 4 independent channels, made once in memory. */
export function noiseTexture(size = 256): DataTexture {
  const r = rng(7);
  const out = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(size * size);
    let amp = 1, total = 0;
    for (let cells = 8 << c; cells <= size / 2; cells *= 2) {
      const grid = Float32Array.from({ length: cells * cells }, r);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells, gy = (y / size) * cells;
        const x0 = Math.floor(gx), y0 = Math.floor(gy);
        let fx = gx - x0, fy = gy - y0;
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        const a = grid[y0 * cells + x0] * (1 - fx) + grid[y0 * cells + x1] * fx;
        const b = grid[y1 * cells + x0] * (1 - fx) + grid[y1 * cells + x1] * fx;
        acc[y * size + x] += (a * (1 - fy) + b * fy) * amp;
      }
      total += amp; amp *= 0.55;
    }
    for (let i = 0; i < acc.length; i++) out[i * 4 + c] = Math.max(0, Math.min(255, ((acc[i] / total - 0.5) * 1.7 + 0.5) * 255));
  }
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
