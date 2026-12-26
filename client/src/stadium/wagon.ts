/** Wagon wheel: every scoring shot of the innings as a line drawn on the turf. One instanced draw call. */
import {
  Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Vector2, type ShaderMaterial,
} from 'three';
import type { Delivery } from '../lib/types';
import { OUTCOME } from './ball';
import { CREASE_Z, DEG, ROPE, toRope } from './math';
import { angleOf, standHeight } from './bowl';
import { material } from './shading';

const MAX = 360;
const c = new Color();

export class Wagon {
  readonly mesh: Mesh;
  private g: InstancedBufferGeometry;
  private line = new Float32Array(MAX * 4);  // direction x, z, length, height at the end
  private tint = new Float32Array(MAX * 4);  // colour, width
  private look = new Float32Array(MAX * 3);  // birth time, arc height, strength
  private births = new Map<number, number>();
  private uniforms = { uTime: { value: 0 }, uShow: { value: 0 }, uSize: { value: new Vector2(1, 1) } };
  private want = 0;

  constructor() {
    const strip = new PlaneGeometry(1, 2, 28, 1);
    strip.translate(0.5, 0, 0);
    this.g = new InstancedBufferGeometry();
    this.g.setIndex(strip.getIndex());
    this.g.setAttribute('position', strip.getAttribute('position'));
    for (const [k, a, n] of [['aLine', this.line, 4], ['aTint', this.tint, 4], ['aLook', this.look, 3]] as const) {
      const b = new InstancedBufferAttribute(a, n); b.setUsage(DynamicDrawUsage); this.g.setAttribute(k, b);
    }
    this.g.instanceCount = 0;
    this.mesh = new Mesh(this.g, material({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aLine, aTint; attribute vec3 aLook;
        uniform float uTime, uShow; uniform vec2 uSize;
        varying vec4 vC; varying float vS, vU, vG;
        vec3 at(float u, float g){
          float l = u * aLine.z;
          return vec3(aLine.x * l, 0.07 + aLine.w * u * u + aLook.y * 4.0 * u * (1.0 - u), ${CREASE_Z.toFixed(2)} + aLine.y * l);
        }
        void main(){
          float g = clamp((uTime - aLook.x) / 0.75, 0.0, 1.0);
          g = 1.0 - pow(1.0 - g, 3.0);
          float u = position.x * g;
          vec4 a = projectionMatrix * viewMatrix * vec4(at(u, g), 1.0);
          vec4 b = projectionMatrix * viewMatrix * vec4(at(u + 0.02, g), 1.0);
          vec2 d = b.xy / max(b.w, 0.01) - a.xy / max(a.w, 0.01);
          d.x *= uSize.x / uSize.y;
          vec2 n = vec2(-d.y, d.x) / max(length(d), 1e-6);
          n.x *= uSize.y / uSize.x;
          float world = 0.34 * projectionMatrix[1][1] / a.w * uSize.y * 0.5;
          float px = clamp(world, 1.0, 3.2) * aTint.w * mix(0.55, 1.0, position.x);
          a.xy += n * position.y * px / uSize.y * 2.0 * a.w;
          vC = vec4(aTint.rgb, aLook.z * uShow); vS = position.y; vU = position.x; vG = g;
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vC; varying float vS, vU, vG;
        void main(){
          float edge = 1.0 - smoothstep(0.55, 1.0, abs(vS));
          vec3 c = mix(vC.rgb, vec3(1.0), smoothstep(0.90, 1.0, vU) * (1.0 - vG));
          gl_FragColor = vec4(c, vC.a * edge * mix(0.45, 1.0, vU));
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false;
  }

  setSize(w: number, h: number): void { this.uniforms.uSize.value.set(w, h); }

  set(ds: Delivery[], visible: boolean, now: number, instant: boolean): void {
    this.want = visible ? 1 : 0;
    if (!visible) { this.births.clear(); return; }
    // Only balls that were hit somewhere: smaller scores first, so fours and sixes lie on top.
    const rank = (d: Delivery) => (d.runs >= 6 ? 3 : d.runs === 4 ? 2 : d.wicket ? 1 : 0);
    const list = ds.filter((d) => d.distance > 3 && d.extraType !== 'wide' && (d.runs > 0 || (d.wicket && d.wicketType === 'caught') || d.distance > 12) && !(d.runs === 0 && Math.abs(d.angle) > 150)).slice(-MAX).sort((a, b) => rank(a) - rank(b) || a.seq - b.seq);
    let fresh = 0;
    list.forEach((d, i) => {
      const a = d.angle * DEG, dx = Math.sin(a), dz = -Math.cos(a), k = rank(d);
      const ropeAt = toRope(0, CREASE_Z, dx, dz);
      let len = d.distance * (ropeAt / ROPE), high = 0, arc = 0;
      if (k === 3) {
        len = Math.min(Math.max(len, toRope(0, CREASE_Z, dx, dz, 81)), toRope(0, CREASE_Z, dx, dz, 103));
        const x = dx * len, z = CREASE_Z + dz * len;
        high = standHeight(Math.hypot(x, z), angleOf(x, z)) + 0.8; arc = 15;
      } else if (k === 2) len = ropeAt; else len = Math.min(len, ropeAt - 1);
      this.line.set([dx, dz, len, high], i * 4);
      c.set(k === 3 ? OUTCOME.six : k === 2 ? OUTCOME.four : k === 1 ? OUTCOME.wicket : OUTCOME.other);
      this.tint.set([c.r, c.g, c.b, k === 3 ? 1.35 : k === 2 ? 1.25 : k === 1 ? 1.1 : 0.72], i * 4);
      let born = this.births.get(d.seq);
      if (born === undefined) { born = instant ? now - 9 : now + Math.min(fresh++ * 0.012, 0.9); this.births.set(d.seq, born); }
      this.look.set([born, arc, k === 0 ? 0.62 : 0.96], i * 3);
    });
    this.g.instanceCount = list.length;
    for (const k of ['aLine', 'aTint', 'aLook']) this.g.getAttribute(k).needsUpdate = true;
  }

  update(now: number, dt: number): void {
    const u = this.uniforms;
    u.uTime.value = now;
    u.uShow.value += (this.want - u.uShow.value) * (1 - Math.exp(-dt * 8));
    this.mesh.visible = u.uShow.value > 0.01;
  }
  settle(): void { this.uniforms.uShow.value = this.want; this.mesh.visible = this.want > 0; }

  dispose(): void { this.g.dispose(); (this.mesh.material as ShaderMaterial).dispose(); }
}
