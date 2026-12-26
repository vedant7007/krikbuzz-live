/**
 * The ball and everything it leaves behind: ribbon trail, light curtain under
 * lofted shots, dust where it pitches, and a marker where a six lands.
 *
 * The whole path is known the moment a delivery arrives, so the trail is written to
 * the GPU once and the shader only reveals it. Nothing is rebuilt per frame.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, PlaneGeometry, SphereGeometry, Vector2, Vector3, type ShaderMaterial,
} from 'three';
import { RELEASE, flight, type Plan } from './choreography';
import { angleOf } from './bowl';
import { clamp } from './math';
import { OUT, material } from './shading';

/** Trail colours, also used for the wagon wheel. */
export const OUTCOME = { four: '#FFD21F', six: '#7A3FF2', wicket: '#C8102E', other: '#FFFFFF' } as const;

const N = 150;
const p0 = new Vector3(), p1 = new Vector3(), axis = new Vector3();

class Trail {
  readonly group = new Group();
  private ribbon: BufferGeometry;
  private curtain: BufferGeometry;
  private at = new Float32Array(N * 2 * 3);
  private next = new Float32Array(N * 2 * 3);
  private t = new Float32Array(N * 2);
  private cAt = new Float32Array(N * 2 * 3);
  readonly mat: ShaderMaterial;
  readonly cMat: ShaderMaterial;
  private curtainMesh: Mesh;
  fade = 0; active = false;

  constructor(size: { value: Vector2 }) {
    const side = new Float32Array(N * 2), idx: number[] = [];
    for (let i = 0; i < N; i++) {
      side[i * 2] = -1; side[i * 2 + 1] = 1;
      if (i < N - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const dyn = (a: Float32Array, n: number) => { const b = new BufferAttribute(a, n); b.setUsage(DynamicDrawUsage); return b; };
    this.ribbon = new BufferGeometry();
    this.ribbon.setAttribute('position', dyn(this.at, 3));
    this.ribbon.setAttribute('aNext', dyn(this.next, 3));
    this.ribbon.setAttribute('aT', dyn(this.t, 1));
    this.ribbon.setAttribute('aSide', new BufferAttribute(side, 1));
    this.ribbon.setIndex(idx);
    this.curtain = new BufferGeometry();
    this.curtain.setAttribute('position', dyn(this.cAt, 3));
    this.curtain.setAttribute('aT', this.ribbon.getAttribute('aT'));
    this.curtain.setAttribute('aSide', this.ribbon.getAttribute('aSide'));
    this.curtain.setIndex(idx);
    const uniforms = {
      uHead: { value: 0 }, uContact: { value: 0 }, uFade: { value: 1 }, uSize: size,
      uColour: { value: new Color() }, uWide: { value: 1 },
    };
    this.mat = material({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aNext; attribute float aT, aSide;
        uniform vec2 uSize; uniform float uHead, uContact, uWide;
        varying float vT, vS;
        void main(){
          vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(aNext, 1.0);
          vec2 d = b.xy / max(b.w, 0.01) - a.xy / max(a.w, 0.01);
          d.x *= uSize.x / uSize.y;
          float l = length(d);
          vec2 n = l > 1e-6 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0);
          n.x *= uSize.y / uSize.x;
          // Width in pixels: real width up close, never thinner than a clear line far away.
          float hit = step(uContact, aT);
          float world = 0.15 * projectionMatrix[1][1] / a.w * uSize.y * 0.5;
          float px = clamp(world, 2.3 * uWide, 8.0 * uWide) * mix(0.45, 1.0, hit);
          float age = clamp((uHead - aT) / 900.0, 0.0, 1.0);
          px *= mix(1.0, 0.62, age);
          a.xy += n * aSide * px / uSize.y * 2.0 * a.w;
          vT = aT; vS = aSide;
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uHead, uContact, uFade; uniform vec3 uColour;
        varying float vT, vS;
        void main(){
          if (vT > uHead) discard;
          float hit = step(uContact, vT);
          vec3 c = mix(vec3(1.0), uColour, hit);
          c = mix(c, vec3(1.0), smoothstep(90.0, 0.0, uHead - vT) * 0.7);
          float a = mix(0.80, 0.96, hit);
          a *= mix(1.0, mix(0.38, 0.82, hit), smoothstep(200.0, 1100.0, uHead - vT));
          a *= 1.0 - smoothstep(0.72, 1.0, abs(vS));
          gl_FragColor = vec4(c, a * uFade);
          #include <colorspace_fragment>
        }`,
    });
    this.cMat = material({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms,
      vertexShader: /* glsl */ `
        attribute float aT, aSide; varying float vT, vS;
        void main(){ vT = aT; vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uHead, uContact, uFade; uniform vec3 uColour; varying float vT, vS;
        void main(){
          if (vT > uHead || vT < uContact) discard;
          float h = vS * 0.5 + 0.5;
          gl_FragColor = vec4(mix(uColour, vec3(1.0), 0.25), (0.03 + 0.24 * h * h) * uFade);
          #include <colorspace_fragment>
        }`,
    });
    const r = new Mesh(this.ribbon, this.mat);
    this.curtainMesh = new Mesh(this.curtain, this.cMat);
    r.renderOrder = 8; this.curtainMesh.renderOrder = 7;
    for (const m of [r, this.curtainMesh]) { m.frustumCulled = false; m.matrixAutoUpdate = false; this.group.add(m); }
    this.group.visible = false;
  }

  /** Sample the path once. More samples after contact, where the curve is. */
  write(p: Plan, colour: string): void {
    const pre = 40;
    for (let i = 0; i < N; i++) {
      const s = i < pre ? RELEASE + ((p.tContact - RELEASE) * i) / (pre - 1) : p.tContact + 0.01 + ((p.tStop - p.tContact) * (i - pre)) / (N - 1 - pre);
      flight(p, s, p0); flight(p, s + 3, p1);
      if (p1.distanceToSquared(p0) < 1e-8) { flight(p, s - 3, p1); p1.subVectors(p0, p1).add(p0); }
      for (let k = 0; k < 2; k++) {
        const o = (i * 2 + k) * 3;
        this.at[o] = p0.x; this.at[o + 1] = p0.y; this.at[o + 2] = p0.z;
        this.next[o] = p1.x; this.next[o + 1] = p1.y; this.next[o + 2] = p1.z;
        this.t[i * 2 + k] = s;
        this.cAt[o] = p0.x; this.cAt[o + 1] = k ? p0.y : 0.05; this.cAt[o + 2] = p0.z;
      }
    }
    for (const k of ['position', 'aNext', 'aT']) this.ribbon.getAttribute(k).needsUpdate = true;
    this.curtain.getAttribute('position').needsUpdate = true;
    this.mat.uniforms.uContact.value = p.tContact;
    (this.mat.uniforms.uColour.value as Color).set(colour);
    this.curtainMesh.visible = p.apex >= 3;
    this.fade = 1; this.active = true; this.group.visible = true;
  }

  dispose(): void { this.ribbon.dispose(); this.curtain.dispose(); this.mat.dispose(); this.cMat.dispose(); }
}

export class Ball {
  readonly group = new Group();
  readonly position = new Vector3();
  private trails: [Trail, Trail];
  private current = 0;
  private mesh: Mesh;
  private shadow: Mesh;
  private dust: Mesh;
  private ring: Mesh;
  private spin = 0;
  private ringAt = -1;
  private size = { value: new Vector2(1, 1) };

  constructor() {
    this.trails = [new Trail(this.size), new Trail(this.size)];
    // Leather, with a raised white seam and its stitches.
    this.mesh = new Mesh(new SphereGeometry(1, 24, 16), material({
      vertexShader: /* glsl */ `
        varying vec3 vO, vN, vP;
        void main(){
          vO = position; vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vO, vN, vP;
        void main(){
          float seam = abs(vO.y);
          float a = atan(vO.z, vO.x);
          float stitch = step(0.35, fract(a * 9.0));
          vec3 c = mix(vec3(0.50, 0.012, 0.018), vec3(0.36, 0.008, 0.012), smoothstep(0.2, 0.9, seam));
          c = mix(c, vec3(0.92, 0.88, 0.78), smoothstep(0.15, 0.10, seam) * mix(1.0, stitch, smoothstep(0.04, 0.07, seam)));
          vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
          vec3 col = daylight(c, n, 1.0) + c * 0.25;
          col += SUN_C * pow(max(dot(n, normalize(SUN + v)), 0.0), 40.0) * 0.5;
          gl_FragColor = vec4(col, 1.0);
          ${OUT}
        }`,
    }));
    this.mesh.renderOrder = 9;
    const quad = new PlaneGeometry(2, 2); quad.rotateX(-Math.PI / 2);
    this.shadow = new Mesh(quad, material({
      transparent: true, depthWrite: false,
      uniforms: { uA: { value: 1 } },
      vertexShader: /* glsl */ `varying vec2 vQ; void main(){ vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform float uA; varying vec2 vQ; void main(){ gl_FragColor = vec4(0.01, 0.05, 0.05, uA * smoothstep(1.0, 0.45, length(vQ))); }`,
    }));
    this.shadow.renderOrder = 3;
    this.dust = this.makeDust();
    this.ring = this.makeRing(quad);
    this.group.add(this.trails[0].group, this.trails[1].group, this.mesh, this.shadow, this.dust, this.ring);
    this.mesh.visible = this.shadow.visible = false;
  }

  private makeDust(): Mesh {
    const n = 22, a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const t = i * 2.399; a.set([Math.cos(t), Math.sin(t), ((i * 7) % n) / n, ((i * 13) % n) / n], i * 4); }
    const q = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry();
    g.setIndex(q.getIndex()); g.setAttribute('position', q.getAttribute('position'));
    g.setAttribute('aR', new InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const m = new Mesh(g, material({
      transparent: true, depthWrite: false,
      uniforms: { uAt: { value: new Vector3() }, uAge: { value: 9 }, uPower: { value: 1 }, uTint: { value: new Color('#E8D3AC') } },
      vertexShader: /* glsl */ `
        attribute vec4 aR; uniform vec3 uAt; uniform float uAge, uPower; varying vec2 vQ; varying float vA;
        void main(){
          vQ = position.xy;
          float t = clamp(uAge / (0.35 + 0.5 * aR.z), 0.0, 1.0), e = 1.0 - pow(1.0 - t, 3.0);
          vec3 c = uAt + vec3(aR.x * (0.25 + aR.w) * 0.8, (0.25 + aR.z) * 0.85 * e - 0.3 * t * t, aR.y * (0.25 + aR.w) * 0.8 + 0.6) * e * uPower;
          float s = (0.10 + 0.30 * e) * (0.6 + aR.w) * uPower;
          vec4 p = viewMatrix * vec4(c, 1.0);
          p.xy += position.xy * s;
          vA = (1.0 - t) * step(0.0, uAge) * 0.75;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint; varying vec2 vQ; varying float vA;
        void main(){ float d = length(vQ); if (vA <= 0.0 || d > 1.0) discard; gl_FragColor = vec4(uTint * 1.15, vA * (1.0 - d * d)); ${OUT} }`,
    }));
    m.frustumCulled = false; m.renderOrder = 7; m.visible = false;
    return m;
  }

  private makeRing(quad: BufferGeometry): Mesh {
    const m = new Mesh(quad, material({
      transparent: true, depthWrite: false, depthTest: false, side: DoubleSide,
      uniforms: { uAge: { value: 0 }, uColour: { value: new Color() }, uFade: { value: 1 } },
      vertexShader: /* glsl */ `varying vec2 vQ; void main(){ vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uAge, uFade; uniform vec3 uColour; varying vec2 vQ;
        float hoop(float d, float r, float w){ return smoothstep(w, w * 0.4, abs(d - r)); }
        void main(){
          float d = length(vQ);
          float e = 1.0 - pow(1.0 - clamp(uAge / 0.55, 0.0, 1.0), 3.0);
          float a = hoop(d, 0.90 * e, 0.075) * (1.0 - smoothstep(0.5, 1.4, uAge));
          float e2 = 1.0 - pow(1.0 - clamp((uAge - 0.12) / 0.5, 0.0, 1.0), 3.0);
          a = max(a, hoop(d, 0.48 * e2, 0.065));
          a = max(a, smoothstep(0.10, 0.07, d));
          gl_FragColor = vec4(mix(uColour, vec3(1.0), step(d, 0.12)), a * uFade);
          #include <colorspace_fragment>
        }`,
    }));
    m.renderOrder = 10; m.visible = false;
    return m;
  }

  setSize(w: number, h: number): void { this.size.value.set(w, h); }

  start(p: Plan): void {
    this.current ^= 1;
    const colour = p.kind === 'six' ? OUTCOME.six : p.kind === 'four' ? OUTCOME.four : p.signal === 'out' ? OUTCOME.wicket : OUTCOME.other;
    this.trails[this.current].write(p, colour);
    this.ringAt = -1;
    (this.dust.material as ShaderMaterial).uniforms.uAt.value.copy(p.bounce).setY(0.06);
    if (p.boundary || p.kind === 'caught') {
      flight(p, p.kind === 'four' ? p.tContact + (p.tStop - p.tContact) * 0.8 : p.tStop, p0);
      this.ring.position.copy(p.end);
      if (p.kind === 'four') this.ring.position.copy(p.contact).addScaledVector(p.dir, p.ropeAt).setY(0.12);
      if (p.kind === 'caught') this.ring.position.setY(0.12);
      this.ring.rotation.set(0, 0, 0);
      if (p.kind === 'six') {
        // Lie on the slope of the seats, facing the middle.
        const a = angleOf(p.end.x, p.end.z);
        axis.set(Math.cos(a), 0, Math.sin(a));
        this.ring.quaternion.setFromAxisAngle(axis, 0.62);
      }
      this.ring.scale.setScalar(p.kind === 'six' ? 7 : p.kind === 'four' ? 3.6 : 2.4);
      const u = (this.ring.material as ShaderMaterial).uniforms;
      (u.uColour.value as Color).set(colour);
      this.ringAt = p.kind === 'four' ? p.tContact + (p.tStop - p.tContact) * (1 - Math.pow(1 - p.ropeAt / p.length, 1 / p.curve)) : p.tStop;
    }
  }

  /** Shows the finished path at once (reduced motion). */
  finish(p: Plan): void {
    const t = this.trails[this.current];
    t.mat.uniforms.uHead.value = p.tStop + 2; t.mat.uniforms.uFade.value = 1;
    this.trails[this.current ^ 1].group.visible = false;
  }

  /** `s` is story time; `at` is where the ball is now; `cam` sets its smallest size on screen. */
  update(p: Plan | null, s: number, dt: number, at: Vector3 | null, cam: Vector3, pixel: number): void {
    const now = this.trails[this.current], old = this.trails[this.current ^ 1];
    if (old.active) {
      old.fade -= dt * 4.5;
      old.mat.uniforms.uFade.value = Math.max(0, old.fade);
      if (old.fade <= 0) { old.active = false; old.group.visible = false; }
    }
    if (p) {
      now.mat.uniforms.uHead.value = Math.min(s, p.tStop + 2);
      // If no new ball comes, the drawing fades away by itself.
      now.mat.uniforms.uFade.value = 1 - clamp((s - p.tEnd - 1600) / 1200, 0, 1);
      const d = this.dust.material as ShaderMaterial;
      d.uniforms.uAge.value = (s - p.tBounce) / 1000;
      this.dust.visible = s > p.tBounce && s < p.tBounce + 900;
      if (this.ringAt > 0) {
        const u = (this.ring.material as ShaderMaterial).uniforms;
        u.uAge.value = (s - this.ringAt) / 1000;
        u.uFade.value = 1 - clamp((s - p.tEnd - 500) / 700, 0, 1);
        this.ring.visible = s > this.ringAt && u.uFade.value > 0;
      } else this.ring.visible = false;
    }
    this.mesh.visible = this.shadow.visible = !!at;
    if (!at) return;
    const moved = at.distanceTo(this.position);
    this.position.copy(at);
    const r = Math.max(0.075, cam.distanceTo(at) * pixel * 4.2);
    this.mesh.position.copy(at); this.mesh.scale.setScalar(r);
    this.spin += Math.min(moved * 2.2, 0.9);
    this.mesh.rotation.set(this.spin, 0.5, 1.25);
    this.shadow.position.set(at.x, 0.035, at.z);
    const spread = 1 + at.y * 0.05;
    this.shadow.scale.setScalar(Math.max(r, 0.12) * 1.15 * spread);
    (this.shadow.material as ShaderMaterial).uniforms.uA.value = 0.55 / spread;
    if (Math.hypot(at.x, at.z) > 77) this.shadow.visible = false;
  }

  dispose(): void {
    for (const t of this.trails) t.dispose();
    for (const m of [this.mesh, this.shadow, this.dust, this.ring]) { m.geometry.dispose(); (m.material as ShaderMaterial).dispose(); }
  }
}
