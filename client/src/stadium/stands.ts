/**
 * The architecture around the turf: seating tiers, thin roof, floodlight towers,
 * sight screens, rope with cushions, and the city in the haze behind. All of it is
 * merged into two meshes. The perimeter boards and the big screens are separate
 * because their pictures change.
 */
import {
  CanvasTexture, DoubleSide, Group, InstancedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshBasicMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, SphereGeometry, BackSide, BufferGeometry,
  Float32BufferAttribute, InstancedBufferGeometry, AdditiveBlending, type ShaderMaterial,
} from 'three';
import { Builder, FACADE, LAMP, LAND, ROOF, SEATS, type P } from './builder';
import { LOWER, LOWER_TOP, TIER_FROM, UPPER, rise, roofInner, roofOuter, roofY } from './bowl';
import { DEG, ROPE, rng } from './math';
import { OUT, material, shared } from './shading';

const CONCRETE = '#CFC8BB';
const CONCRETE_DARK = '#8F897E';
const STEEL = '#F3F0EA';
const NA = 176; // slices around the bowl

const polar = (r: number, a: number, y: number): P => [Math.sin(a) * r, y, -Math.cos(a) * r];

/** Screen and board messages. */
export type Flash = 'idle' | 'four' | 'six' | 'wicket';
const ROWS: Record<Flash, number> = { idle: 0, four: 1, six: 2, wicket: 3 };

export interface Scenery {
  group: Group;
  /** Boards change outwards from the direction the ball went. */
  flash(kind: Flash, angle: number): void;
  screen(top: string, big: string, small: string, colour: string): void;
  update(dt: number): void;
  dispose(): void;
}

function tiers(b: Builder): void {
  const seat = '#5E6E86';
  for (let i = 0; i < NA; i++) {
    const a0 = (i / NA) * Math.PI * 2, a1 = ((i + 1) / NA) * Math.PI * 2;
    const k0 = rise(a0), k1 = rise(a1);
    // Front wall of the lower tier.
    b.quad(polar(78.6, a1, 0), polar(78.6, a0, 0), polar(78.6, a0, LOWER.y0 + 0.75), polar(78.6, a1, LOWER.y0 + 0.75), STEEL);
    b.quad(polar(78.6, a1, LOWER.y0 + 0.75), polar(78.6, a0, LOWER.y0 + 0.75), polar(78.85, a0, LOWER.y0 + 0.75), polar(78.85, a1, LOWER.y0 + 0.75), STEEL);
    b.quad(polar(78.85, a1, LOWER.y0), polar(78.85, a0, LOWER.y0), polar(LOWER.r0, a0, LOWER.y0), polar(LOWER.r0, a1, LOWER.y0), CONCRETE);
    for (let row = 0; row < LOWER.rows; row++) {
      const r = LOWER.r0 + row * LOWER.dr, y = LOWER.y0 + row * LOWER.dy;
      b.quad(polar(r, a1, y), polar(r, a0, y), polar(r + LOWER.dr, a0, y), polar(r + LOWER.dr, a1, y), seat, SEATS);
      b.quad(polar(r + LOWER.dr, a1, y), polar(r + LOWER.dr, a0, y), polar(r + LOWER.dr, a0, y + LOWER.dy), polar(r + LOWER.dr, a1, y + LOWER.dy), seat, SEATS);
    }
    const rb = LOWER.r0 + LOWER.rows * LOWER.dr, yb = LOWER.y0 + LOWER.rows * LOWER.dy;
    b.quad(polar(rb, a1, yb), polar(rb, a0, yb), polar(rb, a0, LOWER_TOP), polar(rb, a1, LOWER_TOP), STEEL);
    b.quad(polar(rb, a1, LOWER_TOP), polar(rb, a0, LOWER_TOP), polar(rb + 4.5, a0, LOWER_TOP), polar(rb + 4.5, a1, LOWER_TOP), CONCRETE);
    b.quad(polar(rb + 4.5, a0, 0), polar(rb + 4.5, a1, 0), polar(rb + 4.5, a1, LOWER_TOP), polar(rb + 4.5, a0, LOWER_TOP), CONCRETE);

    // Upper tier: rows shrink away towards the opening, where a plain wall closes the end.
    if (k0 > TIER_FROM !== k1 > TIER_FROM) endWall(b, k0 > TIER_FROM ? a0 : a1, Math.max(k0, k1));
    if (k0 > TIER_FROM && k1 > TIER_FROM) {
    const fy = UPPER.y0 - 1.3;
    b.quad(polar(93.6, a1, fy), polar(93.6, a0, fy), polar(93.6, a0, UPPER.y0 + 0.8), polar(93.6, a1, UPPER.y0 + 0.8), STEEL);
    b.quad(polar(93.6, a1, UPPER.y0 + 0.8), polar(93.6, a0, UPPER.y0 + 0.8), polar(UPPER.r0, a0, UPPER.y0), polar(UPPER.r0, a1, UPPER.y0), CONCRETE);
    b.quad(polar(93.6, a0, fy), polar(93.6, a1, fy), polar(106, a1, fy), polar(106, a0, fy), CONCRETE_DARK);
    for (let row = 0; row < UPPER.rows; row++) {
      const r = UPPER.r0 + row * UPPER.dr;
      const y0 = UPPER.y0 + Math.min(row, UPPER.rows * k0) * UPPER.dy, y1 = UPPER.y0 + Math.min(row, UPPER.rows * k1) * UPPER.dy;
      const z0 = UPPER.y0 + Math.min(row + 1, UPPER.rows * k0) * UPPER.dy, z1 = UPPER.y0 + Math.min(row + 1, UPPER.rows * k1) * UPPER.dy;
      const kind = row + 1 <= UPPER.rows * Math.min(k0, k1) ? SEATS : 0;
      b.quad(polar(r, a1, y1), polar(r, a0, y0), polar(r + UPPER.dr, a0, y0), polar(r + UPPER.dr, a1, y1), kind ? seat : CONCRETE, kind);
      b.quad(polar(r + UPPER.dr, a1, y1), polar(r + UPPER.dr, a0, y0), polar(r + UPPER.dr, a0, z0), polar(r + UPPER.dr, a1, z1), kind ? seat : CONCRETE, kind);
    }
    const re = UPPER.r0 + UPPER.rows * UPPER.dr;
    const t0 = UPPER.y0 + UPPER.rows * k0 * UPPER.dy, t1 = UPPER.y0 + UPPER.rows * k1 * UPPER.dy;
    b.quad(polar(re, a1, t1), polar(re, a0, t0), polar(re, a0, t0 + 1), polar(re, a1, t1 + 1), STEEL);
    b.quad(polar(re, a0, fy), polar(re, a1, fy), polar(re, a1, t1 + 1), polar(re, a0, t0 + 1), CONCRETE);
    }
    if (k0 < 0.02 && k1 < 0.02) continue;
    // Roof: a thin blade, tapering to nothing at the ends of the horseshoe.
    const ri0 = roofInner(k0), ri1 = roofInner(k1), ro0 = roofOuter(k0), ro1 = roofOuter(k1);
    const y0 = roofY(k0), y1 = roofY(k1), th = 0.42;
    const lift = 1.5; // inner edge tips up slightly
    b.quad(polar(ri0, a0, y0 + lift * k0 + th), polar(ro0, a0, y0 + th), polar(ro1, a1, y1 + th), polar(ri1, a1, y1 + lift * k1 + th), '#F7F3EC', ROOF);
    b.quad(polar(ri1, a1, y1 + lift * k1), polar(ro1, a1, y1), polar(ro0, a0, y0), polar(ri0, a0, y0 + lift * k0), '#EFE8DC', ROOF);
    // A line of lamps under the inner edge.
    if (i % 2 === 0 && k0 > 0.2) {
      const g = 0.35, aa = a0 + (a1 - a0) * 0.2, ab = a0 + (a1 - a0) * 0.8, yl = y0 + lift * k0 - 0.16;
      b.quad(polar(ri0 + 0.1, ab, yl), polar(ri0 + 0.1, aa, yl), polar(ri0 + 0.1, aa, yl + g), polar(ri0 + 0.1, ab, yl + g), '#FFF6DF', LAMP);
    }
    b.quad(polar(ri1, a1, y1 + lift * k1), polar(ri0, a0, y0 + lift * k0), polar(ri0, a0, y0 + lift * k0 + th), polar(ri1, a1, y1 + lift * k1 + th), '#FFFFFF');
    b.quad(polar(ro0, a0, y0), polar(ro1, a1, y1), polar(ro1, a1, y1 + th), polar(ro0, a0, y0 + th), '#FFFFFF');
  }
  // Columns and ribs.
  for (let d = 0; d < 360; d += 7.5) {
    const a = d * DEG, k = rise(a);
    if (k < TIER_FROM) continue;
    const re = UPPER.r0 + UPPER.rows * UPPER.dr + 0.4;
    b.bar(polar(re, a, 0), polar(re, a, roofY(k)), 0.34, 0.22, STEEL, 6);
    b.bar(polar(re - 0.2, a, roofY(k) - 3.4 * k), polar(roofInner(k) + 5 * k, a, roofY(k) + 0.6 * k), 0.13, 0.1, STEEL, 4);
    b.bar(polar(94.4, a, LOWER_TOP), polar(94.4, a, UPPER.y0 - 1.3), 0.2, 0.2, STEEL, 6);
  }
}

function endWall(b: Builder, a: number, k: number): void {
  const lo = UPPER.y0 - 1.3, d = UPPER.r0 + UPPER.rows * UPPER.dr - 93.6, top = UPPER.y0 + UPPER.rows * k * UPPER.dy + 1.6;
  const y = (t: number) => UPPER.y0 + 1.2 + (top - UPPER.y0 - 1.2) * Math.min(1, t * 1.15);
  for (let i = 0; i < 9; i++) {
    const u = i / 9, v = (i + 1) / 9;
    b.quad(polar(93.6 + d * u, a, lo), polar(93.6 + d * v, a, lo), polar(93.6 + d * v, a, y(v)), polar(93.6 + d * u, a, y(u)), STEEL);
  }
}

function rope(b: Builder): void {
  // Triangular cushions along the rope, in blocks of white with a coloured one in between.
  const n = 252, w = 0.62, h = 0.62;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + 0.0008, a1 = ((i + 1) / n) * Math.PI * 2 - 0.0008;
    const block = Math.floor(i / 6) % 4;
    const colour = i % 6 === 5 ? '#FFFFFF' : block === 1 ? '#F5A300' : block === 3 ? '#2340E8' : '#F8F6F1';
    const inner = ROPE + 0.15, outer = inner + w, mid = inner + w * 0.45;
    b.quad(polar(inner, a1, 0.02), polar(inner, a0, 0.02), polar(mid, a0, h), polar(mid, a1, h), colour);
    b.quad(polar(mid, a1, h), polar(mid, a0, h), polar(outer, a0, 0.02), polar(outer, a1, 0.02), colour);
    b.tri(polar(inner, a0, 0.02), polar(outer, a0, 0.02), polar(mid, a0, h), colour);
    b.tri(polar(outer, a1, 0.02), polar(inner, a1, 0.02), polar(mid, a1, h), colour);
  }
}

const TOWERS = [82, 120, 160, -160, -116, -64];

function towers(b: Builder, lamps: number[]): void {
  for (const d of TOWERS) {
    const a = d * DEG, r = 121, H = 41;
    const right: P = [Math.cos(a), 0, Math.sin(a)];
    const side = (p: P, s: number): P => [p[0] + right[0] * s, p[1], p[2] + right[2] * s];
    b.bar(side(polar(r + 1.5, a, 0), -2.1), side(polar(r, a, H), -1.1), 0.5, 0.26, STEEL, 6);
    b.bar(side(polar(r + 1.5, a, 0), 2.1), side(polar(r, a, H), 1.1), 0.5, 0.26, STEEL, 6);
    for (let i = 1; i < 7; i++) {
      const y = i * 6.6, s = 2.1 - (i * 6.6 / H), s2 = 2.1 - ((i + 1) * 6.6 / H);
      b.bar(side(polar(r + 1.5 * (1 - y / H), a, y), -s), side(polar(r + 1.5 * (1 - y / H), a, y), s), 0.12, 0.12, STEEL, 4);
      b.bar(side(polar(r + 1.5 * (1 - y / H), a, y), -s), side(polar(r + 1.5 * (1 - (y + 6.6) / H), a, Math.min(H, y + 6.6)), s2), 0.09, 0.09, STEEL, 4);
    }
    // Head: a panel leaning towards the pitch, with a grid of lamps.
    const W = 11, HH = 6.2, lean = 0.32;
    const at = (u: number, v: number, off: number): P => {
      const p = polar(r - 0.8 - v * HH * lean - off, a, H - 1.6 + v * HH + 0.0 - off * lean);
      return side(p, (u - 0.5) * W);
    };
    b.quad(at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0), '#5B6270');
    b.quad(at(0, 0, -0.6), at(1, 0, -0.6), at(1, 1, -0.6), at(0, 1, -0.6), STEEL);
    b.quad(at(0, 1, 0), at(0, 1, -0.6), at(1, 1, -0.6), at(1, 1, 0), STEEL);
    b.quad(at(0, 0, 0), at(0, 0, -0.6), at(0, 1, -0.6), at(0, 1, 0), STEEL);
    b.quad(at(1, 0, -0.6), at(1, 0, 0), at(1, 1, 0), at(1, 1, -0.6), STEEL);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      const u0 = (i + 0.16) / 7, u1 = (i + 0.84) / 7, v0 = (j + 0.14) / 4, v1 = (j + 0.86) / 4;
      b.quad(at(u1, v0, 0.08), at(u0, v0, 0.08), at(u0, v1, 0.08), at(u1, v1, 0.08), '#FFF6DF', LAMP);
    }
    const c = at(0.5, 0.5, 0.6);
    lamps.push(c[0], c[1], c[2]);
  }
}

function furniture(b: Builder): void {
  // Sight screens behind both ends.
  for (const s of [-1, 1]) {
    const z = 76.6 * s;
    for (let i = 0; i < 6; i++) b.box((i - 2.5) * 1.86, 0.5, z, 1.86, 4.6, 0.16, '#FDFBF6');
    b.box(0, 0.3, z + 0.12 * s, 11.4, 0.2, 0.3, '#59606B');
    b.box(0, 5.1, z + 0.12 * s, 11.4, 0.14, 0.24, '#59606B');
    for (const x of [-5, -1.7, 1.7, 5]) b.box(x, 0, z + 0.5 * s, 0.14, 4.2, 0.14, '#59606B');
  }
  // Dugouts in the two team colours.
  for (const [d, colour] of [[-24, '#F5A300'], [32, '#2340E8']] as const) {
    const a = d * DEG;
    const p = polar(76.4, a, 0);
    b.box(p[0], 0, p[2], 9, 0.5, 1.5, STEEL, -a);
    b.box(p[0], 2.2, p[2], 9.4, 0.16, 2, colour, -a);
    for (const u of [-4.5, 0, 4.5]) b.box(p[0] + Math.cos(a) * u, 0, p[2] + Math.sin(a) * u, 0.12, 2.2, 0.12, STEEL, -a);
  }
}

/** Low blocks, trees, the Charminar and Golconda hill, all far away in the haze. */
function city(b: Builder): void {
  const r = rng(11);
  const ground = '#B9A97F';
  const n = 64;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    b.quad(polar(79, a0, -0.15), polar(150, a0, -0.15), polar(150, a1, -0.15), polar(79, a1, -0.15), '#C2B394', LAND);
    b.quad(polar(150, a0, -0.15), polar(1500, a0, -0.15), polar(1500, a1, -0.15), polar(150, a1, -0.15), ground, LAND);
  }
  const paints = ['#E9DCC3', '#DDC6A2', '#F1E8D8', '#D8B48E', '#C9CFD3', '#E7CFC0'];
  for (let i = 0; i < 520; i++) {
    const a = r() * Math.PI * 2, d = 175 + Math.pow(r(), 0.8) * 620;
    const p = polar(d, a, -0.2);
    const h = 5 + r() * r() * 26;
    b.box(p[0], -0.2, p[2], 10 + r() * 20, h, 10 + r() * 18, paints[Math.floor(r() * paints.length)], r() * 3, FACADE);
  }
  for (let i = 0; i < 420; i++) {
    const a = r() * Math.PI * 2, d = 128 + Math.pow(r(), 1.4) * 420;
    const p = polar(d, a, -0.2);
    const s = 2.4 + r() * 3.4;
    const green = ['#6E8A4A', '#7E9650', '#5C7D48'][Math.floor(r() * 3)];
    blob(b, p[0], s * 1.0, p[2], s, green, r);
  }
  charminar(b, polar(300, -157 * DEG, 0));
  // Golconda: a boulder hill with a wall and a pavilion on top.
  const g = polar(860, 171 * DEG, 0);
  const rings = 7, spokes = 22;
  const hill: P[][] = Array.from({ length: rings + 1 }, (_, i) => Array.from({ length: spokes }, (_, j) => {
    const u = i / rings, t = (j / spokes) * Math.PI * 2, wide = 1 + (r() - 0.5) * 0.22;
    return [g[0] + Math.cos(t) * u * 270 * wide, 104 * Math.pow(1 - u, 1.25) + (i > 0 && i < rings ? (r() - 0.5) * 20 : 0) - 4, g[2] + Math.sin(t) * u * 120 * wide] as P;
  }));
  for (let i = 0; i < rings; i++) for (let j = 0; j < spokes; j++) {
    const k = (j + 1) % spokes;
    b.quad(hill[i][j], hill[i][k], hill[i + 1][k], hill[i + 1][j], ['#B79E7C', '#A88F70', '#9C9468', '#B39A78'][Math.floor(r() * 4)]);
  }
  for (let i = 0; i < 26; i++) {
    const u = r() * 2 - 1;
    blob(b, g[0] + u * 190, 84 * Math.pow(1 - Math.abs(u) * 0.9, 1.1) + 2, g[2] - 26 - r() * 40, 7 + r() * 13, ['#BFA885', '#AD9576', '#CBB592'][i % 3], r);
  }
  b.box(g[0] - 6, 88, g[2], 74, 18, 26, '#C9B08C');
  b.box(g[0] - 16, 106, g[2], 26, 12, 18, '#D3BC98');
  for (let i = -4; i < 5; i++) b.box(g[0] - 6 + i * 8.4, 106, g[2] - 12, 4, 3, 3, '#C9B08C');
}

function blob(b: Builder, x: number, y: number, z: number, s: number, colour: string, r: () => number): void {
  // Squashed low-poly ball.
  const ring = (lat: number, i: number): P => {
    const t = (i / 6) * Math.PI * 2 + lat;
    const c = Math.cos(lat) * s * (0.9 + 0.12 * Math.sin(i * 5 + x));
    return [x + Math.cos(t) * c, y + Math.sin(lat) * s * 0.8, z + Math.sin(t) * c];
  };
  void r;
  const lats = [-1.0, 0.1, 0.85];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) b.quad(ring(lats[j], i + 1), ring(lats[j], i), ring(lats[j + 1], i), ring(lats[j + 1], i + 1), colour);
    b.tri(ring(lats[2], i + 1), ring(lats[2], i), [x, y + s * 0.85, z], colour);
  }
}

function charminar(b: Builder, p: P): void {
  const c = '#E7CDA0', d = '#CBAE80';
  const [x, , z] = p, s = 1.15;
  b.box(x, 0, z, 20 * s, 24 * s, 20 * s, c);
  b.box(x, 24 * s, z, 22 * s, 1.4 * s, 22 * s, d);
  b.box(x, 25.4 * s, z, 15 * s, 6 * s, 15 * s, c);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const mx = x + i * 10 * s, mz = z + j * 10 * s;
    b.bar([mx, 0, mz], [mx, 50 * s, mz], 2.5 * s, 1.9 * s, c, 8);
    for (const y of [20, 31, 41]) b.bar([mx, y * s, mz], [mx, (y + 1.3) * s, mz], 3.4 * s, 3.4 * s, d, 8);
    b.bar([mx, 50 * s, mz], [mx, 52.5 * s, mz], 2.6 * s, 2.0 * s, d, 8);
    b.bar([mx, 52.5 * s, mz], [mx, 58 * s, mz], 2.0 * s, 0.1, c, 8);
  }
}

function skyDome(): Mesh {
  const mat = material({
    side: BackSide, depthWrite: false, depthTest: true,
    uniforms: { uTime: shared.uTime },
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main(){
        vD = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vD;
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x), mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
      }
      void main(){
        vec3 d = normalize(vD);
        float h = max(d.y, 0.0);
        // Peach at the horizon, cream, then clear blue overhead.
        vec3 c = mix(vec3(0.99, 0.66, 0.38), vec3(0.98, 0.84, 0.66), smoothstep(0.0, 0.11, h));
        c = mix(c, vec3(0.50, 0.74, 0.93), smoothstep(0.08, 0.27, h));
        c = mix(c, vec3(0.13, 0.38, 0.78), smoothstep(0.22, 0.75, h));
        float s = max(dot(d, SUN), 0.0);
        c += vec3(1.0, 0.62, 0.28) * (0.35 * pow(s, 6.0) + 0.6 * pow(s, 60.0)) + vec3(1.0, 0.9, 0.7) * 6.0 * smoothstep(0.9993, 0.9997, s);
        // Thin high cloud, stretched along the wind.
        vec2 q = d.xz / (d.y + 0.12) * vec2(1.1, 3.0) + uTime * 0.004;
        float cl = vnoise(q) * 0.5 + vnoise(q * 2.3) * 0.3 + vnoise(q * 5.1) * 0.2;
        cl = smoothstep(0.46, 0.80, cl) * smoothstep(0.03, 0.20, h);
        c = mix(c, vec3(1.0, 0.93, 0.86), cl * 0.75);
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
      }`,
  });
  const m = new Mesh(new SphereGeometry(100, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}

const FONT = '"Archivo Black", "Archivo", "Inter Tight", "Inter", "Helvetica Neue", Arial, sans-serif';

/** Four rows of artwork for the perimeter boards: advert row, FOUR, SIX, WICKET. */
function boardTexture(gol: string, kon: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 256;
  const g = c.getContext('2d');
  if (g) {
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const idle: [string, string, string][] = [
      ['KRIKBUZZ LIVE', '#FFFFFF', '#14213D'], ['HYDERABAD', gol, '#1B1B1B'],
      ['EVERY BALL, LIVE', '#FFFFFF', '#14213D'], ['KRIKBUZZ', kon, '#FFFFFF'],
    ];
    idle.forEach(([t, bg, fg], i) => {
      g.fillStyle = bg; g.fillRect(i * 512, 0, 512, 64);
      g.fillStyle = fg; g.font = `900 42px ${FONT}`; g.fillText(t, i * 512 + 256, 35, 470);
    });
    const big: [string, string, string][] = [['FOUR', '#FFD21F', '#14213D'], ['SIX', '#5B2BE0', '#FFFFFF'], ['WICKET', '#C8102E', '#FFFFFF']];
    big.forEach(([t, bg, fg], row) => {
      g.fillStyle = bg; g.fillRect(0, (row + 1) * 64, 2048, 64);
      g.fillStyle = fg; g.font = `900 56px ${FONT}`;
      for (let i = 0; i < 8; i++) g.fillText(t, i * 256 + 128, (row + 1) * 64 + 36, 240);
    });
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.anisotropy = 4;
  return t;
}

function boards(tex: CanvasTexture): Mesh {
  const n = 160, r = 75.0, h = 1.15;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pos.push(...polar(r, a, 0.08), ...polar(r + 0.25, a, h));
    uv.push(i / n, 0, i / n, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mat = material({
    side: DoubleSide,
    uniforms: { uMap: { value: tex }, uTime: shared.uTime, uRow: { value: 0 }, uAngle: { value: 0 }, uSweep: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vP;
      void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime, uRow, uAngle, uSweep;
      varying vec2 vUv; varying vec3 vP;
      void main(){
        if (!gl_FrontFacing) { gl_FragColor = vec4(daylight(vec3(0.16), vec3(0,1,0), 0.0), 1.0); ${OUT} return; }
        float d = vUv.x * 6.2831853 - uAngle;
        d = abs(atan(sin(d), cos(d)));
        float on = step(d, uSweep);
        float row = mix(0.0, uRow, on);
        // The strip repeats 12 times around the ground; events scroll faster.
        float u = vUv.x * 12.0 - uTime * mix(0.012, 0.10, on);
        float v = 1.0 - (row + 1.0 - clamp(vUv.y, 0.02, 0.98)) / 4.0;
        vec3 c = texture2D(uMap, vec2(u, v)).rgb;
        gl_FragColor = vec4(withHaze(c * 1.05, vP), 1.0);
        ${OUT}
      }`,
  });
  return new Mesh(g, mat);
}

/** Soft warm glow over each floodlight head. */
function glows(points: number[]): Mesh {
  const g = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  g.setIndex(quad.getIndex());
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(points), 3));
  g.instanceCount = points.length / 3;
  const mat = material({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aAt; varying vec2 vQ; varying float vFace;
      void main(){
        vQ = position.xy * 2.0;
        vec4 p = modelViewMatrix * vec4(aAt, 1.0);
        vec3 toCam = normalize(cameraPosition - aAt);
        vFace = max(dot(toCam, normalize(vec3(-aAt.x, -18.0, -aAt.z))), 0.0);
        p.xy += position.xy * vec2(34.0, 22.0);
        p.z += 3.0;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vFace;
      void main(){
        float d = length(vQ);
        float a = pow(max(1.0 - d, 0.0), 2.6) * 0.75 * smoothstep(0.05, 0.6, vFace);
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * a, 1.0);
      }`,
  });
  const m = new Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 6;
  return m;
}

export function createScenery(colours: { GOL: string; KON: string }): Scenery {
  const group = new Group();
  const near = new Builder(), far = new Builder();
  const lamps: number[] = [];
  tiers(near); rope(near); towers(near, lamps); furniture(near);
  city(far);

  const wall = material({
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute float aKind;
      varying vec3 vC, vN, vP; varying float vK;
      void main(){
        vC = color; vN = normal; vP = position; vK = aKind;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC, vN, vP; varying float vK;
      void main(){
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 c = vC;
        float occ = 1.0;
        if (vK > 1.5 && vK < 2.5) { gl_FragColor = vec4(1.0, 0.98, 0.92, 1.0); ${OUT} return; }
        if (vK > 4.5) {
          // Outside the ground: plaza, ring road, streets, and patches of green.
          float r = length(vP.xz);
          float patch_ = sin(vP.x * 0.021 + sin(vP.z * 0.017) * 2.0) * sin(vP.z * 0.024 + sin(vP.x * 0.013) * 2.0);
          c = mix(c, vec3(0.20, 0.27, 0.09), smoothstep(-0.10, 0.10, patch_) * step(150.0, r) * 0.75);
          vec2 g = abs(fract(vP.xz / vec2(120.0, 96.0)) - 0.5) * vec2(120.0, 96.0);
          float street = step(160.0, r) * step(min(g.x, g.y), 4.0);
          float ring = step(136.0, r) * step(r, 148.0);
          c = mix(c, vec3(0.21, 0.20, 0.19), max(street, ring) * 0.85);
          c = mix(c, vec3(0.70, 0.66, 0.58), step(abs(r - 142.0), 0.25) * step(0.5, fract(atan(vP.x, vP.z) * 70.0)));
          float tiles = step(r, 136.0) * step(0.94, fract(r / 4.0));
          c *= 1.0 - 0.16 * tiles;
        } else if (vK > 3.5) {
          // Windows: floors every 3.2 m, bays every 2.6 m along the wall.
          float along = abs(n.x) > abs(n.z) ? vP.z : vP.x;
          vec2 g = vec2(along / 2.6, vP.y / 3.2);
          vec2 cell = abs(fract(g) - 0.5);
          float pane = step(cell.x, 0.26) * step(cell.y, 0.24) * step(abs(n.y), 0.5);
          float far = smoothstep(420.0, 160.0, distance(vP, cameraPosition));
          c = mix(c, hash21(floor(g)) > 0.86 ? vec3(1.6, 1.1, 0.5) : c * vec3(0.42, 0.46, 0.55), pane * far * 0.8);
        } else if (vK > 2.5) {
          // Roof panels with fine seams.
          float a = atan(vP.x, -vP.z);
          float seam = abs(fract(a * 72.0 / 6.2831853) - 0.5) * 6.2831853 / 72.0 * length(vP.xz);
          float rib = abs(fract(a * 24.0 / 6.2831853) - 0.5) * 6.2831853 / 24.0 * length(vP.xz);
          c *= mix(0.80, 1.0, smoothstep(0.10, 0.24, seam));
          if (n.y < 0.0) c *= mix(0.62, 1.0, smoothstep(0.35, 0.55, rib)) * mix(0.82, 1.08, smoothstep(107.0, 95.0, length(vP.xz)));
        } else if (vK > 0.5) {
          float a = atan(vP.x, -vP.z);
          float r = length(vP.xz);
          // Stairways between the blocks.
          float g = abs(fract(a * 28.0 / 6.2831853) - 0.5) * 6.2831853 / 28.0 * r;
          float stair = 1.0 - smoothstep(0.55, 0.7, g);
          float seat = hash21(floor(vec2(a * r / 0.62, vP.y / 0.7)));
          c = mix(c, vP.x > 0.0 ? vec3(0.42, 0.22, 0.03) : vec3(0.035, 0.06, 0.34), 0.55) * (0.6 + 0.6 * seat);
          c = mix(c, vec3(0.62, 0.58, 0.50), stair);
          occ = 0.62;
        }
        float lit = vK > 2.5 && vK < 3.5 ? 1.0 : sunlight(vP + n * 0.4);
        vec3 col = daylight(c, n, lit) * occ;
        // Underside of the roof picks up the glow of the turf.
        col += vC * vec3(0.42, 0.37, 0.27) * max(-n.y, 0.0);
        gl_FragColor = vec4(withHaze(col, vP), 1.0);
        ${OUT}
      }`,
  });
  const stand = new Mesh(near.build(), wall);
  const town = new Mesh(far.build(), wall);
  for (const m of [stand, town]) m.matrixAutoUpdate = false;

  const tex = boardTexture(colours.GOL, colours.KON);
  const ring = boards(tex);
  const ringU = (ring.material as ShaderMaterial).uniforms;

  // Big screens hung from the roof, either side of the far stand.
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const screenTex = new CanvasTexture(canvas);
  screenTex.colorSpace = SRGBColorSpace;
  screenTex.minFilter = LinearMipmapLinearFilter;
  const screenMat = new MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const frame = new Builder();
  const screens: Mesh[] = [];
  for (const d of [151, -151]) {
    const a = d * DEG, p = polar(94.1, a, 21.6);
    const m = new Mesh(new PlaneGeometry(16.4, 8.2), screenMat);
    m.position.set(p[0], p[1], p[2]);
    m.rotation.y = -a;
    m.updateMatrix(); m.matrixAutoUpdate = false;
    screens.push(m);
    const q = polar(94.6, a, 17.2);
    frame.box(q[0], q[1], q[2], 17.0, 8.8, 0.8, '#2B313D', -a);
  }
  const frames = new Mesh(frame.build(), wall);

  const drawScreen = (top: string, big: string, small: string, colour: string) => {
    if (!ctx) return;
    ctx.fillStyle = '#0F1830'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = colour; ctx.fillRect(0, 0, 512, 12); ctx.fillRect(0, 244, 512, 12);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#C9D3EA'; ctx.font = `700 30px ${FONT}`; ctx.fillText(top, 256, 46, 470);
    ctx.fillStyle = colour === '#0F1830' ? '#FFFFFF' : colour; ctx.font = `900 118px ${FONT}`; ctx.fillText(big, 256, 134, 470);
    ctx.fillStyle = '#FFFFFF'; ctx.font = `700 32px ${FONT}`; ctx.fillText(small, 256, 214, 470);
    screenTex.needsUpdate = true;
  };
  drawScreen('GOLCONDA v KONKAN', 'LIVE', 'HYDERABAD', '#FFD21F');

  const glow = glows(lamps);
  const dome = skyDome();
  group.add(dome, town, stand, frames, ring, ...screens, glow);

  let sweep = 0, since = 99, active = false;
  return {
    group,
    flash(kind, angle) {
      if (kind === 'idle') { active = false; return; }
      ringU.uRow.value = ROWS[kind]; ringU.uAngle.value = angle;
      sweep = 0; since = 0; active = true;
    },
    screen: drawScreen,
    update(dt) {
      since += dt;
      if (since > 3.4) active = false;
      sweep = active ? Math.min(3.2, sweep + dt * 5.5) : Math.max(0, sweep - dt * 5.5);
      ringU.uSweep.value = sweep;
    },
    dispose() {
      group.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as ShaderMaterial).dispose(); } });
      tex.dispose(); screenTex.dispose();
    },
  };
}
