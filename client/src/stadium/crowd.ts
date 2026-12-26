/**
 * Several thousand spectators.
 *
 * Every person is the same 38-triangle figure, drawn with GPU instancing. The
 * CPU only sets a few numbers per frame (how excited each team's fans are, where
 * the wave is); the vertex shader does all the jumping, waving and torches.
 * The bowl is cut into sectors so that the part behind the camera is skipped.
 */
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, Sphere, Vector3, type ShaderMaterial,
} from 'three';
import type { TeamId } from '../lib/types';
import { shareVertices } from './builder';
import { LOWER, TIER_FROM, UPPER, rise } from './bowl';
import { clamp, rng, wrapAngle } from './math';
import { OUT, material, shared } from './shading';

const SECTORS = 10;

/** One spectator, about a metre tall above the seat, facing +Z. part: 0 clothes, 1 head, 2 arm, 3 phone. */
function person(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [];
  const tri = (a: number[], b: number[], c: number[], p: number, n?: number[]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let m = n ?? [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(m[0], m[1], m[2]); m = m.map((x) => x / l);
    for (const q of [a, b, c]) { pos.push(...q); nor.push(...m); part.push(p); }
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], p: number) => { tri(a, b, c, p); tri(a, c, d, p); };
  // Torso: narrower at the waist, with sloping shoulders.
  const w0 = 0.20, w1 = 0.29, d0 = 0.15, d1 = 0.15, h = 0.70;
  quad([-w0, 0, d0], [w0, 0, d0], [w1, h * 0.86, d1], [-w1, h * 0.86, d1], 0);
  quad([w0, 0, d0], [w0, 0, -d0], [w1, h * 0.86, -d1], [w1, h * 0.86, d1], 0);
  quad([-w0, 0, -d0], [-w0, 0, d0], [-w1, h * 0.86, d1], [-w1, h * 0.86, -d1], 0);
  quad([-w1, h * 0.86, d1], [w1, h * 0.86, d1], [0.1, h, 0], [-0.1, h, 0], 0);
  // Head: five sides, wide at the brow and narrow at the chin, with a flat crown.
  const ring = (y: number, r: number) => Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r]; });
  // Smooth normals, pointing away from the middle of the head.
  const rounded = (a: number[], b: number[], c: number[], d: number[]) => {
    for (const q of [a, b, c, a, c, d]) { const l = Math.hypot(q[0], q[1] - 0.94, q[2]); pos.push(...q); nor.push(q[0] / l, (q[1] - 0.94) / l, q[2] / l); part.push(1); }
  };
  const chin = ring(0.74, 0.115), brow = ring(1.02, 0.165), crown = ring(1.13, 0.10);
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; rounded(chin[i], chin[j], brow[j], brow[i]); rounded(brow[i], brow[j], crown[j], crown[i]); }
  // Arms, straight down; the shader lifts them.
  for (const s of [-1, 1]) {
    const x = s * 0.34;
    quad([x - 0.055, 0.12, 0.05], [x + 0.055, 0.12, 0.05], [x + 0.055, 0.6, 0.02], [x - 0.055, 0.6, 0.02], 2);
  }
  // Phone, only shown when that fan holds up a torch.
  quad([0, -0.14, 0], [0.12, 0, 0], [0, 0.14, 0], [-0.12, 0, 0], 3);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new Float32BufferAttribute(part, 1));
  return shareVertices(g);
}

export interface Crowd {
  group: Group;
  /** Share of seats drawn, for slower devices. */
  setDensity(share: number): void;
  /** Everyone near this picture angle jumps, and a wave runs round the ground from it. */
  wave(angle: number, team: TeamId | null, strength: number): void;
  cheer(team: TeamId, count: number): void;
  update(dt: number): void;
  dispose(): void;
}

export function createCrowd(colours: { GOL: string; KON: string }): Crowd {
  const r = rng(42);
  const gol = new Color(colours.GOL), kon = new Color(colours.KON);
  const neutrals = ['#F4F0E6', '#FFFFFF', '#D9D3C6', '#C9574A', '#7FA8C9', '#39435A', '#B9C7A0', '#E9C9B0', '#8E5B6B', '#5C8C86', '#F0D9A8', '#A7B4C4'].map((c) => new Color(c));
  const seats: { p: Vector3; c: Color; team: number; h: number }[][] = Array.from({ length: SECTORS }, () => []);

  const add = (radius: number, a: number, y: number) => {
    // 28 stairways, matching the stand shader.
    const g = Math.abs(((((a * 28) / (Math.PI * 2)) % 1) + 1) % 1 - 0.5) * ((Math.PI * 2) / 28) * radius;
    if (g < 0.95) return;
    if (r() > 0.965) return; // a few empty seats
    // Sight screens and players' tunnel stay clear in the front rows.
    const sector = Math.floor((((a / (Math.PI * 2)) % 1 + 1) % 1) * SECTORS) % SECTORS;
    // Left half of the far stand is Golconda, right half Konark, with mixed blocks between.
    const block = Math.floor(((((a / (Math.PI * 2)) % 1) + 1) % 1) * 28);
    const mid = ((block + 0.5) / 28) * Math.PI * 2;
    const side = Math.sin(mid);
    const home = Math.abs(side) < 0.16 ? 0.22 : [0.9, 0.62, 0.84, 0.42][block % 4];
    const q = r();
    let team = 0;
    const c = new Color();
    if (q < home) {
      team = side > 0 ? 1 : 2;
    } else if (q < home + 0.10) {
      team = side > 0 ? 2 : 1;
    }
    if (team === 1) c.copy(gol); else if (team === 2) c.copy(kon); else c.copy(neutrals[Math.floor(r() * neutrals.length)]);
    const v = 0.82 + r() * 0.34;
    c.multiplyScalar(v);
    if (team && r() < 0.16) c.lerp(neutrals[1], 0.75);
    const jr = radius + (r() - 0.5) * 0.18;
    seats[sector].push({ p: new Vector3(Math.sin(a) * jr, y, -Math.cos(a) * jr), c, team, h: r() });
  };

  for (let row = 0; row < LOWER.rows; row++) {
    const radius = LOWER.r0 + row * LOWER.dr + 0.5, n = Math.floor((radius * Math.PI * 2) / 0.92);
    for (let i = 0; i < n; i++) add(radius, ((i + (row % 2) * 0.5 + (r() - 0.5) * 0.3) / n) * Math.PI * 2, LOWER.y0 + row * LOWER.dy);
  }
  for (let row = 0; row < UPPER.rows; row++) {
    const radius = UPPER.r0 + row * UPPER.dr + 0.5, n = Math.floor((radius * Math.PI * 2) / 0.96);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5 + (r() - 0.5) * 0.3) / n) * Math.PI * 2;
      if (rise(a) > TIER_FROM && row + 1 <= UPPER.rows * rise(a)) add(radius, a, UPPER.y0 + row * UPPER.dy);
    }
  }

  const uniforms = {
    uTime: shared.uTime,
    uTeam: { value: new Vector3() },   // excitement: neutral, GOL, KON
    uTorch: { value: new Vector3() },  // share of fans with a torch up
    uWave: { value: new Vector3(0, 9, 0) }, // angle it started at, how far it has travelled, strength
  };
  const mat = material({
    side: DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aPart; attribute vec3 aAt; attribute vec3 aCol; attribute vec2 aWho;
      uniform float uTime; uniform vec3 uTeam, uTorch, uWave;
      varying vec3 vC;
      void main(){
        float id = aWho.y, team = aWho.x;
        vec3 pick = vec3(step(team, 0.5), step(0.5, team) * step(team, 1.5), step(1.5, team));
        float ang = atan(aAt.x, -aAt.z);
        float away = ang - uWave.x; away = abs(atan(sin(away), cos(away)));
        float front = exp(-pow((away - uWave.y) / 0.34, 2.0));
        float near = exp(-pow(away / 0.30, 2.0)) * exp(-uWave.y * 0.55);
        // Proportional: at level 0.3, about 30% of that team's fans are on their feet.
        float level = dot(pick, uTeam);
        float up = smoothstep(id - 0.12, id + 0.12, level * 1.24 - 0.12);
        float ex = clamp(max(up, max(front, near) * uWave.z), 0.0, 1.0);
        float ph = id * 43.0;
        float beat = abs(sin(uTime * (6.4 + fract(id * 17.0) * 2.2) + ph));
        float yaw = atan(-aAt.x, -aAt.z) + (fract(id * 91.0) - 0.5) * 0.5 + sin(uTime * 0.6 + ph) * 0.10;
        float size = 0.98 + fract(id * 57.0) * 0.26;
        vec3 p = position;
        vec3 col = aCol;
        if (aPart > 2.5) {
          float torch = step(fract(id * 7.31), dot(pick, uTorch));
          p = p * torch * (0.8 + 0.35 * sin(uTime * 5.0 + ph)) + vec3(0.30, 1.42, 0.12);
          if (torch < 0.5) p = vec3(0.0, 0.5, 0.0);
          col = vec3(3.2);
        } else if (aPart > 1.5) {
          // Arms swing up around the shoulder and wave.
          float s = sign(p.x);
          float torch = step(fract(id * 7.31), dot(pick, uTorch)) * step(0.0, s);
          float lift = max(ex, torch) * (2.75 + 0.35 * sin(uTime * 8.0 + ph + s)) + 0.12;
          vec2 q = vec2((p.x - s * 0.30), p.y - 0.6);
          float c = cos(lift * s), n = sin(lift * s);
          p.xy = vec2(q.x * c - q.y * n + s * 0.30, q.x * n + q.y * c + 0.6);
          col = mix(aCol, vec3(0.36, 0.20, 0.12), step(position.y, 0.3));
        } else if (aPart > 0.5) {
          vec3 skin = mix(vec3(0.80, 0.46, 0.28), vec3(0.42, 0.20, 0.11), fract(id * 33.0));
          col = mix(skin, vec3(0.025, 0.02, 0.02), smoothstep(0.90, 1.04, position.y - position.z * 0.75));
        }
        p.x += sin(uTime * 0.9 + ph) * 0.03 * p.y;
        p *= size;
        p.y += ex * (0.12 + 0.42 * beat);
        float c = cos(yaw), s = sin(yaw);
        vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aAt;
        vec3 n = vec3(normal.x * c + normal.z * s, normal.y, -normal.x * s + normal.z * c);
        // Lower bodies sit in the shade of the row in front.
        float occ = mix(0.50, 1.0, smoothstep(0.0, 0.62, position.y));
        if (aPart > 2.5) { vC = col; }
        else vC = daylight(col, normalize(n + vec3(0.0, 0.25, 0.0)), sunlight(w)) * occ;
        vC = withHaze(vC, w);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main(){ gl_FragColor = vec4(vC, 1.0); ${OUT} }`,
  });

  const base = person();
  const group = new Group();
  const parts: { g: InstancedBufferGeometry; n: number }[] = [];
  for (const list of seats) {
    // Shuffled, so that drawing fewer of them thins the crowd evenly.
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const at = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3), who = new Float32Array(list.length * 2);
    const centre = new Vector3();
    list.forEach((s, i) => {
      s.p.toArray(at, i * 3); s.c.toArray(col, i * 3);
      who[i * 2] = s.team; who[i * 2 + 1] = s.h;
      centre.add(s.p);
    });
    centre.divideScalar(list.length);
    let radius = 0;
    for (const s of list) radius = Math.max(radius, s.p.distanceTo(centre));
    const g = new InstancedBufferGeometry();
    g.setIndex(base.getIndex());
    for (const k of ['position', 'normal', 'aPart']) g.setAttribute(k, base.getAttribute(k));
    g.setAttribute('aAt', new InstancedBufferAttribute(at, 3));
    g.setAttribute('aCol', new InstancedBufferAttribute(col, 3));
    g.setAttribute('aWho', new InstancedBufferAttribute(who, 2));
    g.instanceCount = list.length;
    g.boundingSphere = new Sphere(centre, radius + 3);
    const m = new Mesh(g, mat);
    m.matrixAutoUpdate = false;
    group.add(m);
    parts.push({ g, n: list.length });
  }

  const level = [0, 0, 0], torch = [0, 0, 0];
  const w = uniforms.uWave.value;
  return {
    group,
    setDensity(share) { for (const p of parts) p.g.instanceCount = Math.floor(p.n * share); },
    wave(angle, team, strength) {
      w.set(wrapAngle(angle), 0, strength);
      const t = team === 'GOL' ? 1 : team === 'KON' ? 2 : 0;
      if (t) level[t] = Math.max(level[t], 0.85 * strength);
      level[0] = Math.max(level[0], 0.35 * strength);
    },
    cheer(team, count) {
      const t = team === 'GOL' ? 1 : 2;
      // One fan moves a few people, twenty fans move most of the block.
      const add = 1 - Math.exp(-count / 9);
      level[t] = clamp(Math.max(level[t], 0.18 + add * 0.8), 0, 1);
      torch[t] = clamp(Math.max(torch[t], 0.05 + add * 0.5), 0, 0.6);
    },
    update(dt) {
      w.y += dt * 1.9;
      if (w.y > 3.6) w.z *= Math.exp(-dt * 3);
      for (let i = 0; i < 3; i++) { level[i] *= Math.exp(-dt * 0.62); torch[i] *= Math.exp(-dt * 0.30); }
      uniforms.uTeam.value.set(level[0], level[1], level[2]);
      uniforms.uTorch.value.set(torch[0], torch[1], torch[2]);
    },
    dispose() { for (const p of parts) p.g.dispose(); base.dispose(); (mat as ShaderMaterial).dispose(); },
  };
}
