/** Collects plain triangles into one merged geometry, so static scenery costs one draw call. */
import { BufferGeometry, Color, Float32BufferAttribute, Uint8BufferAttribute } from 'three';

export type P = readonly [number, number, number];

/** How the shader treats a surface. */
export const PLAIN = 0;
export const SEATS = 1;
export const LAMP = 2;
export const ROOF = 3;
export const FACADE = 4;
export const LAND = 5;

const tmp = new Color();

/** Shares identical corners between triangles, so the vertex shader runs far fewer times. */
export function shareVertices(g: BufferGeometry): BufferGeometry {
  const names = Object.keys(g.attributes), n = g.getAttribute('position').count;
  const seen = new Map<string, number>(), index: number[] = [], keep: number[] = [];
  for (let i = 0; i < n; i++) {
    let key = '';
    for (const k of names) { const a = g.getAttribute(k); for (let c = 0; c < a.itemSize; c++) key += `${Math.round(a.getComponent(i, c) * 5000)},`; }
    let j = seen.get(key);
    if (j === undefined) { j = keep.length; keep.push(i); seen.set(key, j); }
    index.push(j);
  }
  const out = new BufferGeometry();
  for (const k of names) {
    const a = g.getAttribute(k), v = new Float32Array(keep.length * a.itemSize);
    keep.forEach((from, to) => { for (let c = 0; c < a.itemSize; c++) v[to * a.itemSize + c] = a.getComponent(from, c); });
    out.setAttribute(k, new Float32BufferAttribute(v, a.itemSize));
  }
  out.setIndex(index);
  return out;
}

export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private kind: number[] = [];

  /** Triangle, counter-clockwise seen from its front. */
  tri(a: P, b: P, c: P, colour: string, kind = PLAIN): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    tmp.set(colour);
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(tmp.r, tmp.g, tmp.b);
      this.kind.push(kind);
    }
  }

  quad(a: P, b: P, c: P, d: P, colour: string, kind = PLAIN): void {
    this.tri(a, b, c, colour, kind);
    this.tri(a, c, d, colour, kind);
  }

  /** Box with its base centre at (x, y, z), turned by yaw around Y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: string, yaw = 0, kind = PLAIN): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (lx: number, ly: number, lz: number): P => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const a = w / 2, b = d / 2;
    const p = [at(-a, 0, b), at(a, 0, b), at(a, h, b), at(-a, h, b), at(-a, 0, -b), at(a, 0, -b), at(a, h, -b), at(-a, h, -b)];
    this.quad(p[0], p[1], p[2], p[3], colour, kind);
    this.quad(p[5], p[4], p[7], p[6], colour, kind);
    this.quad(p[1], p[5], p[6], p[2], colour, kind);
    this.quad(p[4], p[0], p[3], p[7], colour, kind);
    this.quad(p[3], p[2], p[6], p[7], colour, kind);
  }

  /** Straight tapered bar between two points. */
  bar(a: P, b: P, r0: number, r1: number, colour: string, sides = 6): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    const n = [dx / l, dy / l, dz / l];
    const ref = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = ref[1] * n[2] - ref[2] * n[1], uy = ref[2] * n[0] - ref[0] * n[2], uz = ref[0] * n[1] - ref[1] * n[0];
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const wx = n[1] * uz - n[2] * uy, wy = n[2] * ux - n[0] * uz, wz = n[0] * uy - n[1] * ux;
    const at = (p: P, r: number, i: number): P => {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
      return [p[0] + ux * c + wx * s, p[1] + uy * c + wy * s, p[2] + uz * c + wz * s];
    };
    for (let i = 0; i < sides; i++) this.quad(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), at(b, r1, i), colour);
  }

  get triangles(): number { return this.pos.length / 9; }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('aKind', new Uint8BufferAttribute(this.kind, 1));
    return g;
  }
}
