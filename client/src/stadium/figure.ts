/**
 * People. One mannequin (with cap, helmet, hat, pads, gloves and bat attached but
 * hidden when not needed) is drawn once per person with GPU instancing.
 *
 * A pose is a short list of points in the person's own space: pelvis, chest, head,
 * hands and ankles. Elbows and knees follow from two-bone inverse kinematics.
 * Poses can be blended by plain interpolation, which keeps the animation code small.
 * Bone matrices travel to the GPU in a small float texture: 1 row per person.
 */
import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DataTexture, DstColorFactor, FloatType, Group,
  IncrementWrapStencilOp, InstancedBufferGeometry, KeepStencilOp, Mesh, NearestFilter, EqualStencilFunc, RGBAFormat, ZeroFactor,
  AddEquation, DoubleSide,
} from 'three';
import { shareVertices } from './builder';
import { FIG } from './math';
import { OUT, material } from './shading';


/* ---------------------------------------------------------------- pose --- */

export const POSE = {
  pelvis: 0, chest: 3, head: 6, handL: 9, handR: 12, footL: 15, footR: 18,
  hipYaw: 21, shoulderYaw: 22, headYaw: 23, bat: 24, toeL: 27, toeR: 28,
} as const;
export const POSE_SIZE = 29;
export type Pose = Float32Array;

type V = [number, number, number];
export interface PoseSpec { pelvis: V; chest: V; head: V; handL: V; handR: V; footL: V; footR: V; hipYaw?: number; shoulderYaw?: number; headYaw?: number; bat?: V; toeL?: number; toeR?: number }

/** Local axes: +Z is the way the person faces, +Y up, +X the person's left. */
export function pose(s: PoseSpec): Pose {
  const p = new Float32Array(POSE_SIZE);
  p.set(s.pelvis, 0); p.set(s.chest, 3); p.set(s.head, 6); p.set(s.handL, 9); p.set(s.handR, 12); p.set(s.footL, 15); p.set(s.footR, 18);
  p[21] = s.hipYaw ?? 0; p[22] = s.shoulderYaw ?? 0; p[23] = s.headYaw ?? 0;
  p.set(s.bat ?? [0, -1, 0], 24);
  p[27] = s.toeL ?? 0; p[28] = s.toeR ?? 0;
  return p;
}
export function mixPose(out: Pose, target: Pose, w: number): void {
  if (w <= 0) return;
  if (w >= 1) { out.set(target); return; }
  for (let i = 0; i < POSE_SIZE; i++) out[i] += (target[i] - out[i]) * w;
}

/* ------------------------------------------------------------ geometry --- */

const B = {
  torso: 0, hips: 1, head: 2, cap: 3, helmet: 4, hat: 5, uarmL: 6, uarmR: 7, farmL: 8, farmR: 9, thighL: 10, thighR: 11,
  shinL: 12, shinR: 13, shoeL: 14, shoeR: 15, padL: 16, padR: 17, bat: 18, gloveL: 19, gloveR: 20,
} as const;
const BONES = 21, PAL = 8, TEX_W = BONES * 3 + PAL;

// Palette slots.
const SHIRT = 0, TRIM = 1, TROUSER = 2, SKIN = 3, WHITE = 4, HEADWEAR = 5, WOOD = 6, DARK = 7;

const L_UARM = 0.285, L_FARM = 0.255, L_THIGH = 0.428, L_SHIN = 0.425;

interface Ring { y: number; rx: number; rz: number; x?: number; z?: number }

class Parts {
  pos: number[] = []; nor: number[] = []; bone: number[] = []; pal: number[] = [];

  /** Stack of elliptical rings along Y, closed at both ends, with smooth normals. */
  loft(bone: number, rings: Ring[], sides: number, colour: number | ((band: number, side: number) => number), square = 0): void {
    const at = (i: number, j: number): V => {
      const q = rings[i], t = ((j + 0.5) / sides) * Math.PI * 2;
      let c = Math.sin(t), s = Math.cos(t);
      if (square) { const m = Math.max(Math.abs(c), Math.abs(s)); c = c * (1 - square) + (c / m) * square; s = s * (1 - square) + (s / m) * square; }
      return [(q.x ?? 0) + c * q.rx, q.y, (q.z ?? 0) + s * q.rz];
    };
    const normal = (i: number, j: number): V => {
      const a = at(i, j - 1), b = at(i, j + 1), c = at(Math.max(0, i - 1), j), d = at(Math.min(rings.length - 1, i + 1), j);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n: V = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
      const l = Math.hypot(...n) || 1;
      return [-n[0] / l, -n[1] / l, -n[2] / l];
    };
    const push = (p: V, n: V, c: number) => { this.pos.push(...p); this.nor.push(...n); this.bone.push(bone); this.pal.push(c); };
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
      const c = typeof colour === 'number' ? colour : colour(i, j);
      const a = at(i, j), b = at(i, j + 1), d = at(i + 1, j), e = at(i + 1, j + 1);
      const na = normal(i, j), nb = normal(i, j + 1), nd = normal(i + 1, j), ne = normal(i + 1, j + 1);
      push(a, na, c); push(b, nb, c); push(e, ne, c);
      push(a, na, c); push(e, ne, c); push(d, nd, c);
    }
    for (const [i, s] of [[0, -1], [rings.length - 1, 1]] as const) {
      const q = rings[i], c = typeof colour === 'number' ? colour : colour(i === 0 ? 0 : i - 1, 0);
      const m: V = [q.x ?? 0, q.y, q.z ?? 0], n: V = [0, s, 0];
      for (let j = 0; j < sides; j++) {
        push(m, n, c);
        if (s > 0) { push(at(i, j), n, c); push(at(i, j + 1), n, c); } else { push(at(i, j + 1), n, c); push(at(i, j), n, c); }
      }
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aBone', new BufferAttribute(new Float32Array(this.bone), 1));
    g.setAttribute('aPal', new BufferAttribute(new Float32Array(this.pal), 1));
    return shareVertices(g);
  }
}

function mannequin(): BufferGeometry {
  const m = new Parts();
  // Torso, from hips to neck. Contrast panels down the sides, collar at the top.
  m.loft(B.torso, [
    { y: -0.03, rx: 0.150, rz: 0.106 }, { y: 0.10, rx: 0.146, rz: 0.102 }, { y: 0.27, rx: 0.176, rz: 0.118 },
    { y: 0.41, rx: 0.196, rz: 0.118 }, { y: 0.475, rx: 0.176, rz: 0.100 }, { y: 0.515, rx: 0.098, rz: 0.078 },
    { y: 0.545, rx: 0.062, rz: 0.066 }, { y: 0.62, rx: 0.054, rz: 0.058, z: 0.012 },
  ], 12, (band, side) => (band === 6 ? SKIN : band === 5 ? TRIM : band < 3 && (side === 2 || side === 3 || side === 8 || side === 9) ? TRIM : SHIRT));
  m.loft(B.hips, [{ y: -0.115, rx: 0.125, rz: 0.075 }, { y: -0.04, rx: 0.154, rz: 0.108 }, { y: 0.05, rx: 0.152, rz: 0.108 }], 10, TROUSER);
  // Head.
  m.loft(B.head, [
    { y: -0.125, rx: 0.038, rz: 0.044, z: 0.02 }, { y: -0.095, rx: 0.066, rz: 0.078, z: 0.014 }, { y: -0.03, rx: 0.086, rz: 0.100 },
    { y: 0.04, rx: 0.090, rz: 0.106 }, { y: 0.095, rx: 0.070, rz: 0.084 }, { y: 0.125, rx: 0.030, rz: 0.036 },
  ], 10, (band) => (band >= 3 ? DARK : SKIN));
  m.loft(B.head, [{ y: -0.045, rx: 0.014, rz: 0.026, z: 0.10 }, { y: 0.02, rx: 0.007, rz: 0.012, z: 0.10 }], 4, SKIN);
  // Cap with peak.
  m.loft(B.cap, [{ y: 0.018, rx: 0.100, rz: 0.116 }, { y: 0.075, rx: 0.095, rz: 0.110 }, { y: 0.120, rx: 0.062, rz: 0.074 }, { y: 0.136, rx: 0.018, rz: 0.02 }], 10, HEADWEAR);
  m.loft(B.cap, [{ y: 0.020, rx: 0.076, rz: 0.076, z: 0.125 }, { y: 0.034, rx: 0.072, rz: 0.070, z: 0.120 }], 8, HEADWEAR, 0.35);
  // Helmet: a larger shell, a peak and three bars of the grille.
  m.loft(B.helmet, [{ y: -0.07, rx: 0.112, rz: 0.086, z: -0.034 }, { y: 0.0, rx: 0.122, rz: 0.130, z: -0.004 }, { y: 0.07, rx: 0.117, rz: 0.130 }, { y: 0.128, rx: 0.078, rz: 0.092 }, { y: 0.150, rx: 0.02, rz: 0.03 }], 10, HEADWEAR);
  m.loft(B.helmet, [{ y: 0.022, rx: 0.098, rz: 0.070, z: 0.135 }, { y: 0.040, rx: 0.092, rz: 0.062, z: 0.128 }], 8, HEADWEAR, 0.3);
  for (const y of [-0.100, -0.062, -0.024]) m.loft(B.helmet, [{ y, rx: 0.100, rz: 0.066, z: 0.078 }, { y: y + 0.012, rx: 0.100, rz: 0.066, z: 0.078 }], 8, DARK);
  // Umpire's wide hat.
  m.loft(B.hat, [{ y: 0.040, rx: 0.200, rz: 0.215 }, { y: 0.056, rx: 0.195, rz: 0.210 }], 14, HEADWEAR);
  m.loft(B.hat, [{ y: 0.050, rx: 0.106, rz: 0.120 }, { y: 0.130, rx: 0.094, rz: 0.108 }, { y: 0.158, rx: 0.060, rz: 0.070 }], 10, (b) => (b === 0 ? HEADWEAR : HEADWEAR));
  for (const [up, low, thigh, shin, shoe, pad, glove] of [
    [B.uarmL, B.farmL, B.thighL, B.shinL, B.shoeL, B.padL, B.gloveL], [B.uarmR, B.farmR, B.thighR, B.shinR, B.shoeR, B.padR, B.gloveR],
  ]) {
    m.loft(up, [{ y: -0.045, rx: 0.038, rz: 0.042 }, { y: 0.0, rx: 0.062, rz: 0.062 }, { y: 0.09, rx: 0.060, rz: 0.060 }, { y: 0.20, rx: 0.058, rz: 0.058 }, { y: 0.222, rx: 0.059, rz: 0.059 }, { y: 0.223, rx: 0.043, rz: 0.043 }, { y: L_UARM + 0.02, rx: 0.038, rz: 0.038 }], 8,
      (b) => (b < 3 ? SHIRT : b === 3 ? TRIM : SKIN));
    m.loft(low, [{ y: -0.03, rx: 0.026, rz: 0.026 }, { y: 0.0, rx: 0.041, rz: 0.041 }, { y: 0.08, rx: 0.041, rz: 0.040 }, { y: L_FARM - 0.02, rx: 0.028, rz: 0.028 }, { y: L_FARM + 0.02, rx: 0.044, rz: 0.028 }, { y: L_FARM + 0.085, rx: 0.036, rz: 0.024 }, { y: L_FARM + 0.115, rx: 0.014, rz: 0.012 }], 7, SKIN);
    m.loft(thigh, [{ y: -0.06, rx: 0.060, rz: 0.070 }, { y: 0.02, rx: 0.090, rz: 0.100 }, { y: 0.20, rx: 0.080, rz: 0.088 }, { y: L_THIGH, rx: 0.062, rz: 0.068 }, { y: L_THIGH + 0.05, rx: 0.036, rz: 0.040 }], 9, TROUSER);
    m.loft(shin, [{ y: -0.045, rx: 0.040, rz: 0.044 }, { y: 0.01, rx: 0.062, rz: 0.066 }, { y: 0.15, rx: 0.062, rz: 0.066 }, { y: 0.36, rx: 0.054, rz: 0.058 }, { y: L_SHIN - 0.01, rx: 0.056, rz: 0.062 }], 8, TROUSER);
    m.loft(shoe, [{ y: -0.082, rx: 0.046, rz: 0.140, z: 0.058 }, { y: -0.058, rx: 0.049, rz: 0.142, z: 0.058 }, { y: -0.030, rx: 0.045, rz: 0.120, z: 0.044 }, { y: 0.020, rx: 0.038, rz: 0.052, z: 0.0 }], 8, (b) => (b === 0 ? TRIM : WHITE), 0.25);
    // Leg guard, along the shin but reaching over the knee.
    m.loft(pad, [{ y: -0.19, rx: 0.072, rz: 0.034, z: 0.070 }, { y: -0.10, rx: 0.092, rz: 0.048, z: 0.072 }, { y: 0.05, rx: 0.094, rz: 0.062, z: 0.066 }, { y: 0.30, rx: 0.088, rz: 0.062, z: 0.050 }, { y: 0.43, rx: 0.082, rz: 0.066, z: 0.050 }], 8, (b) => (b === 1 ? TRIM : WHITE), 0.35);
    m.loft(glove, [{ y: -0.05, rx: 0.044, rz: 0.040 }, { y: 0.02, rx: 0.056, rz: 0.044 }, { y: 0.10, rx: 0.060, rz: 0.044 }, { y: 0.145, rx: 0.036, rz: 0.028 }], 7, (b) => (b === 0 ? TRIM : WHITE), 0.3);
  }
  // Bat: grip, shoulders, blade with a swell, and a sticker band.
  m.loft(B.bat, [{ y: -0.09, rx: 0.018, rz: 0.018 }, { y: 0.20, rx: 0.018, rz: 0.018 }], 6, DARK);
  m.loft(B.bat, [{ y: 0.19, rx: 0.020, rz: 0.018 }, { y: 0.25, rx: 0.062, rz: 0.024 }, { y: 0.36, rx: 0.064, rz: 0.028 }, { y: 0.47, rx: 0.064, rz: 0.034 }, { y: 0.66, rx: 0.064, rz: 0.040 }, { y: 0.77, rx: 0.060, rz: 0.026 }], 8, (b) => (b === 2 ? TRIM : WOOD), 0.8);
  return m.build();
}

/* ---------------------------------------------------------------- rig --- */

export type Gear = 'field' | 'bat' | 'keep' | 'umpire';
export interface Kit { shirt: string; trim: string; trouser: string; skin: string; headwear: string; number: number }

const J = new Float64Array(14 * 3); // joints in world space
const jHipL = 0, jHipR = 1, jShL = 2, jShR = 3, jKneeL = 4, jKneeR = 5, jElbL = 6, jElbR = 7, jAnkL = 8, jAnkR = 9, jHandL = 10, jHandR = 11;
const colour = new Color();

export class Figures {
  readonly group = new Group();
  private data: Float32Array;
  private tex: DataTexture;
  private gear: Gear[];
  // Root of the person being solved.
  private rx = 0; private rz = 0; private ry = 0; private c = 1; private s = 0; private m = 1;

  constructor(readonly count: number) {
    this.data = new Float32Array(TEX_W * count * 4);
    this.gear = Array.from({ length: count }, () => 'field');
    this.tex = new DataTexture(this.data, TEX_W, count, RGBAFormat, FloatType);
    this.tex.minFilter = this.tex.magFilter = NearestFilter;
    const src = mannequin();
    const g = new InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'aBone', 'aPal']) g.setAttribute(k, src.getAttribute(k));
    g.setIndex(src.getIndex());
    g.instanceCount = count;
    const bones = { value: this.tex };
    const fetch = /* glsl */ `
      uniform highp sampler2D uBones;
      attribute float aBone;
      vec4 row(int i){ return texelFetch(uBones, ivec2(int(aBone) * 3 + i, gl_InstanceID), 0); }`;
    const body = material({
      uniforms: { uBones: bones },
      vertexShader: /* glsl */ `${fetch}
        attribute float aPal;
        varying vec3 vC, vN, vP; varying float vLit; varying vec3 vB; varying float vNum;
        void main(){
          vec4 a = row(0), b = row(1), c = row(2);
          vec4 p = vec4(position, 1.0);
          vP = vec3(dot(a, p), dot(b, p), dot(c, p));
          vN = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal));
          vC = texelFetch(uBones, ivec2(${BONES * 3} + int(aPal), gl_InstanceID), 0).rgb;
          vLit = sunlight(vP);
          // Shirt number: carried on the back of the torso only.
          vB = position;
          vNum = aBone < 0.5 && normal.z < 0.05 ? texelFetch(uBones, ivec2(${BONES * 3 + SHIRT}, gl_InstanceID), 0).a : 0.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC, vN, vP; varying float vLit; varying vec3 vB; varying float vNum;
        // One digit from seven strokes, in a 1 x 1.7 cell around p.
        float bar(vec2 p, vec2 h){ vec2 q = abs(p) - h; return 1.0 - smoothstep(-0.03, 0.05, max(q.x, q.y)); }
        float digit(vec2 p, int d){
          int m = d==0?63:d==1?6:d==2?91:d==3?79:d==4?102:d==5?109:d==6?125:d==7?7:d==8?127:111;
          float a = 0.0; vec2 H = vec2(0.50, 0.13), V = vec2(0.13, 0.48);
          if ((m & 1) != 0) a = max(a, bar(p - vec2(0.0, 0.72), H));
          if ((m & 2) != 0) a = max(a, bar(p - vec2(0.37, 0.37), V));
          if ((m & 4) != 0) a = max(a, bar(p - vec2(0.37, -0.37), V));
          if ((m & 8) != 0) a = max(a, bar(p - vec2(0.0, -0.72), H));
          if ((m & 16) != 0) a = max(a, bar(p - vec2(-0.37, -0.37), V));
          if ((m & 32) != 0) a = max(a, bar(p - vec2(-0.37, 0.37), V));
          if ((m & 64) != 0) a = max(a, bar(p, H));
          return a;
        }
        void main(){
          vec3 n = normalize(vN);
          vec3 v = normalize(cameraPosition - vP);
          vec3 base = vC;
          if (vNum > 0.5 && vB.z < -0.02) {
            vec2 p = vec2(-vB.x, vB.y - 0.285) / 0.078;
            int num = int(vNum + 0.5);
            float a = num > 9 ? max(digit(p + vec2(0.62, 0.0), num / 10), digit(p - vec2(0.62, 0.0), num % 10)) : digit(p, num);
            base = mix(base, vec3(0.95), a);
          }
          vec3 c = daylight(base, n, vLit);
          // Warm rim on the sunny side keeps people readable against the grass.
          float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          c += (0.25 + 0.75 * base) * SUN_C * rim * vLit * max(dot(n, SUN) * 0.6 + 0.4, 0.0) * 0.30;
          c *= mix(0.72, 1.0, smoothstep(0.0, 1.1, vP.y));
          gl_FragColor = vec4(withHaze(c, vP), 1.0);
          ${OUT}
        }`,
    });
    // Long evening shadow: the same people pressed flat onto the turf along the sun ray.
    // The stencil makes overlapping limbs darken the grass only once.
    const shadow = material({
      uniforms: { uBones: bones },
      transparent: true, depthWrite: false, side: DoubleSide,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: ZeroFactor,
      stencilWrite: true, stencilFunc: EqualStencilFunc, stencilRef: 0, stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: IncrementWrapStencilOp,
      vertexShader: /* glsl */ `${fetch}
        varying vec3 vP; varying float vH;
        void main(){
          vec4 a = row(0), b = row(1), c = row(2);
          vec4 p = vec4(position, 1.0);
          vec3 w = vec3(dot(a, p), dot(b, p), dot(c, p));
          vH = max(w.y, 0.0);
          w.xz -= SUN.xz / SUN.y * vH;
          w.y = 0.03;
          vP = w;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vP; varying float vH;
        void main(){
          float a = (0.62 - 0.12 * vH) * sunlight(vP);
          gl_FragColor = vec4(mix(vec3(1.0), vec3(0.20, 0.34, 0.42), clamp(a, 0.0, 1.0)), 1.0);
        }`,
    });
    const shade = new Mesh(g, shadow), people = new Mesh(g, body);
    shade.renderOrder = 1; people.renderOrder = 2;
    for (const x of [shade, people]) { x.frustumCulled = false; x.matrixAutoUpdate = false; }
    this.group.add(shade, people);
  }

  dress(i: number, gear: Gear, kit: Kit): void {
    this.gear[i] = gear;
    const set = (slot: number, hex: string) => {
      colour.set(hex);
      const o = (i * TEX_W + BONES * 3 + slot) * 4;
      this.data[o] = colour.r; this.data[o + 1] = colour.g; this.data[o + 2] = colour.b; this.data[o + 3] = 1;
    };
    set(SHIRT, kit.shirt); set(TRIM, kit.trim); set(TROUSER, kit.trouser); set(SKIN, kit.skin);
    this.data[(i * TEX_W + BONES * 3 + SHIRT) * 4 + 3] = kit.number;
    set(WHITE, '#F7F5EF'); set(HEADWEAR, kit.headwear); set(WOOD, '#E3C08A'); set(DARK, '#20242C');
  }

  private joint(j: number, x: number, y: number, z: number): void {
    const mx = x * this.m;
    J[j * 3] = this.rx + (mx * this.c + z * this.s) * FIG;
    J[j * 3 + 1] = this.ry + y * FIG;
    J[j * 3 + 2] = this.rz + (-mx * this.s + z * this.c) * FIG;
  }

  /** Bone at a joint. (d*) is the direction of its Y axis, (f*) roughly its front, both in world space. */
  private bone(i: number, b: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, fx: number, fy: number, fz: number, scale = FIG): void {
    let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let xx = dy * fz - dz * fy, xy = dz * fx - dx * fz, xz = dx * fy - dy * fx;
    l = Math.hypot(xx, xy, xz);
    if (l < 1e-5) { xx = 1; xy = 0; xz = 0; l = 1; }
    xx /= l; xy /= l; xz /= l;
    const zx = xy * dz - xz * dy, zy = xz * dx - xx * dz, zz = xx * dy - xy * dx;
    const o = (i * TEX_W + b * 3) * 4, d = this.data, s = scale;
    d[o] = xx * s; d[o + 1] = dx * s; d[o + 2] = zx * s; d[o + 3] = ox;
    d[o + 4] = xy * s; d[o + 5] = dy * s; d[o + 6] = zy * s; d[o + 7] = oy;
    d[o + 8] = xz * s; d[o + 9] = dz * s; d[o + 10] = zz * s; d[o + 11] = oz;
  }

  private hide(i: number, b: number): void { this.data.fill(0, (i * TEX_W + b * 3) * 4, (i * TEX_W + b * 3 + 3) * 4); }

  /** Two-bone inverse kinematics from joint a towards joint c, bending towards the pole. Writes joint b and pulls c into reach. */
  private ik(a: number, b: number, c: number, l1: number, l2: number, px: number, py: number, pz: number): void {
    l1 *= FIG; l2 *= FIG;
    const ax = J[a * 3], ay = J[a * 3 + 1], az = J[a * 3 + 2];
    let dx = J[c * 3] - ax, dy = J[c * 3 + 1] - ay, dz = J[c * 3 + 2] - az;
    const full = Math.hypot(dx, dy, dz) || 1;
    dx /= full; dy /= full; dz /= full;
    const d = Math.min(full, (l1 + l2) * 0.998);
    const q = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - q * q));
    const k = px * dx + py * dy + pz * dz;
    px -= k * dx; py -= k * dy; pz -= k * dz;
    const pl = Math.hypot(px, py, pz) || 1;
    J[b * 3] = ax + dx * q + (px / pl) * h; J[b * 3 + 1] = ay + dy * q + (py / pl) * h; J[b * 3 + 2] = az + dz * q + (pz / pl) * h;
    J[c * 3] = ax + dx * d; J[c * 3 + 1] = ay + dy * d; J[c * 3 + 2] = az + dz * d;
  }

  /** Writes all bones of person i. mirror = -1 turns a right-hander into a left-hander. */
  solve(i: number, p: Pose, x: number, y: number, z: number, yaw: number, mirror: 1 | -1): void {
    const m = mirror;
    this.rx = x; this.ry = y; this.rz = z; this.c = Math.cos(yaw); this.s = Math.sin(yaw); this.m = m;
    const { c, s } = this;
    // Directions of hips, shoulders and head in world space.
    const hy = p[21] * m + yaw, sy = p[22] * m + yaw, ny = p[23] * m + yaw;
    const hfx = Math.sin(hy), hfz = Math.cos(hy), sfx = Math.sin(sy), sfz = Math.cos(sy);
    const px = x + (p[0] * m * c + p[2] * s) * FIG, py = y + p[1] * FIG, pz = z + (-p[0] * m * s + p[2] * c) * FIG;
    const cx = x + (p[3] * m * c + p[5] * s) * FIG, cy = y + p[4] * FIG, cz = z + (-p[3] * m * s + p[5] * c) * FIG;
    const ux = cx - px, uy = cy - py, uz = cz - pz, ul = Math.hypot(ux, uy, uz) || 1;
    // Left-hand side of the body after mirroring is still called L.
    const hw = 0.092 * FIG * m, sw = 0.198 * FIG * m;
    J[0] = px + hfz * hw; J[1] = py - 0.03 * FIG; J[2] = pz - hfx * hw;
    J[3] = px - hfz * hw; J[4] = py - 0.03 * FIG; J[5] = pz + hfx * hw;
    const drop = (0.075 * FIG) / ul;
    // Shoulder line, kept at right angles to the spine.
    let lx = sfz, ly = 0, lz = -sfx;
    const k = (lx * ux + ly * uy + lz * uz) / (ul * ul);
    lx -= k * ux; ly -= k * uy; lz -= k * uz;
    const ll = Math.hypot(lx, ly, lz) || 1; lx /= ll; ly /= ll; lz /= ll;
    J[6] = cx - ux * drop + lx * sw; J[7] = cy - uy * drop + ly * sw; J[8] = cz - uz * drop + lz * sw;
    J[9] = cx - ux * drop - lx * sw; J[10] = cy - uy * drop - ly * sw; J[11] = cz - uz * drop - lz * sw;
    this.joint(jHandL, p[9], p[10], p[11]); this.joint(jHandR, p[12], p[13], p[14]);
    this.joint(jAnkL, p[15], p[16], p[17]); this.joint(jAnkR, p[18], p[19], p[20]);
    this.ik(jHipL, jKneeL, jAnkL, L_THIGH, L_SHIN, hfx + hfz * 0.25 * m, 0.1, hfz - hfx * 0.25 * m);
    this.ik(jHipR, jKneeR, jAnkR, L_THIGH, L_SHIN, hfx - hfz * 0.25 * m, 0.1, hfz + hfx * 0.25 * m);
    this.ik(jShL, jElbL, jHandL, L_UARM, L_FARM, -sfx * 0.6 + lx * 0.5 * m, -0.6, -sfz * 0.6 + lz * 0.5 * m);
    this.ik(jShR, jElbR, jHandR, L_UARM, L_FARM, -sfx * 0.6 - lx * 0.5 * m, -0.6, -sfz * 0.6 - lz * 0.5 * m);

    this.bone(i, B.torso, px, py, pz, ux, uy, uz, sfx, 0, sfz);
    this.bone(i, B.hips, px, py, pz, ux * 0.35, 1, uz * 0.35, hfx, 0, hfz);
    const hx = x + (p[6] * m * c + p[8] * s) * FIG, hyy = y + p[7] * FIG, hz = z + (-p[6] * m * s + p[8] * c) * FIG;
    const nfx = Math.sin(ny), nfz = Math.cos(ny);
    const tx = hx - cx, ty = Math.max(0.05, hyy - cy), tz = hz - cz;
    const gear = this.gear[i];
    for (const [b, on] of [[B.head, true], [B.cap, gear === 'field'], [B.helmet, gear === 'bat' || gear === 'keep'], [B.hat, gear === 'umpire']] as const) {
      if (on) this.bone(i, b, hx, hyy, hz, tx * 0.5, ty + 0.12, tz * 0.5, nfx, 0, nfz, FIG * 1.08); else this.hide(i, b);
    }
    this.limb(i, B.uarmL, jShL, jElbL, sfx, sfz); this.limb(i, B.uarmR, jShR, jElbR, sfx, sfz);
    this.limb(i, B.farmL, jElbL, jHandL, sfx, sfz); this.limb(i, B.farmR, jElbR, jHandR, sfx, sfz);
    this.limb(i, B.thighL, jHipL, jKneeL, hfx, hfz); this.limb(i, B.thighR, jHipR, jKneeR, hfx, hfz);
    this.limb(i, B.shinL, jKneeL, jAnkL, hfx, hfz); this.limb(i, B.shinR, jKneeR, jAnkR, hfx, hfz);
    this.shoe(i, B.shoeL, jAnkL, hy + 0.25 * m, p[27]); this.shoe(i, B.shoeR, jAnkR, hy - 0.25 * m, p[28]);
    const padded = gear === 'bat' || gear === 'keep';
    if (padded) {
      this.limb(i, B.padL, jKneeL, jAnkL, hfx, hfz); this.limb(i, B.padR, jKneeR, jAnkR, hfx, hfz);
      this.glove(i, B.gloveL, jElbL, jHandL, sfx, sfz, gear === 'keep' ? 1.35 : 1.1);
      this.glove(i, B.gloveR, jElbR, jHandR, sfx, sfz, gear === 'keep' ? 1.35 : 1.1);
    } else { this.hide(i, B.padL); this.hide(i, B.padR); this.hide(i, B.gloveL); this.hide(i, B.gloveR); }
    if (gear === 'bat') {
      const bx = p[24] * m, by = p[25], bz = p[26];
      const wx = bx * c + bz * s, wz = -bx * s + bz * c;
      const gx = (J[jHandL * 3] + J[jHandR * 3]) / 2, gy = (J[jHandL * 3 + 1] + J[jHandR * 3 + 1]) / 2, gz = (J[jHandL * 3 + 2] + J[jHandR * 3 + 2]) / 2;
      this.bone(i, B.bat, gx, gy, gz, wx, by, wz, s, 0.2, c, FIG * 1.06);
    } else this.hide(i, B.bat);
  }

  private limb(i: number, b: number, from: number, to: number, fx: number, fz: number): void {
    const a = from * 3, t = to * 3;
    this.bone(i, b, J[a], J[a + 1], J[a + 2], J[t] - J[a], J[t + 1] - J[a + 1], J[t + 2] - J[a + 2], fx, 0.02, fz);
  }
  private glove(i: number, b: number, elbow: number, hand: number, fx: number, fz: number, k: number): void {
    const a = elbow * 3, t = hand * 3;
    this.bone(i, b, J[t], J[t + 1], J[t + 2], J[t] - J[a], J[t + 1] - J[a + 1], J[t + 2] - J[a + 2], fx, 0.02, fz, FIG * k);
  }
  private shoe(i: number, b: number, ankle: number, yaw: number, pitch: number): void {
    const a = ankle * 3, fx = Math.sin(yaw), fz = Math.cos(yaw), t = Math.sin(pitch), u = Math.cos(pitch);
    this.bone(i, b, J[a], J[a + 1], J[a + 2], fx * t, u, fz * t, fx * u, -t, fz * u);
  }

  /** World position of a hand of the person solved last. */
  hand(side: 'L' | 'R', out: { x: number; y: number; z: number }): void {
    const h = (side === 'L' ? jHandL : jHandR) * 3, e = (side === 'L' ? jElbL : jElbR) * 3;
    const k = 0.24; // a little past the wrist
    out.x = J[h] + (J[h] - J[e]) * k; out.y = J[h + 1] + (J[h + 1] - J[e + 1]) * k; out.z = J[h + 2] + (J[h + 2] - J[e + 2]) * k;
  }

  upload(): void { this.tex.needsUpdate = true; }
  dispose(): void {
    this.tex.dispose();
    for (const m of this.group.children as Mesh[]) { m.geometry.dispose(); (m.material as { dispose(): void }).dispose(); }
  }
}
