/** Both sets of stumps and bails. When the wicket is broken they light up, and fly on simple ballistic paths. */
import {
  AddEquation, CustomBlending, CylinderGeometry, DstColorFactor, Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3, ZeroFactor,
  type ShaderMaterial,
} from 'three';
import { STUMPS_Z } from './math';
import { OUT, material } from './shading';
import type { Plan } from './choreography';

const H = 0.72 * 1.28, GAP = 0.135;
const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3(), up = new Vector3();

export class Wicket {
  readonly group = new Group();
  private mesh: InstancedMesh;
  private shade: InstancedMesh;
  private brokenAt = Infinity;
  private end: 1 | -1 = 1;
  private leg = 0;       // which stump is hit
  private through = true; // hit by the ball, not by the keeper's gloves
  private dirty = true;

  constructor() {
    const g = new CylinderGeometry(1, 1, 1, 8);
    g.translate(0, 0.5, 0);
    this.mesh = new InstancedMesh(g, material({
      uniforms: { uGlow: { value: 0 }, uEnd: { value: 1 } },
      vertexShader: /* glsl */ `
        uniform float uEnd; varying vec3 vN, vP; varying float vY, vG;
        void main(){
          vec4 w = instanceMatrix * vec4(position, 1.0);
          vP = w.xyz; vN = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0], instanceMatrix[0]), dot(instanceMatrix[1], instanceMatrix[1]), dot(instanceMatrix[2], instanceMatrix[2]))));
          vY = position.y; vG = step(0.0, instanceMatrix[3].z * uEnd);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGlow; varying vec3 vN, vP; varying float vY, vG;
        void main(){
          vec3 c = mix(vec3(0.94, 0.78, 0.50), vec3(0.95), smoothstep(0.55, 0.56, vY) * (1.0 - smoothstep(0.80, 0.81, vY)));
          vec3 col = daylight(c, normalize(vN), 1.0);
          col = mix(col, vec3(2.6, 0.10, 0.10), uGlow * vG);
          gl_FragColor = vec4(col, 1.0);
          ${OUT}
        }`,
    }), 10);
    this.shade = new InstancedMesh(g, material({
      transparent: true, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: ZeroFactor, side: 2,
      vertexShader: /* glsl */ `
        void main(){
          vec4 w = instanceMatrix * vec4(position, 1.0);
          w.xz -= SUN.xz / SUN.y * max(w.y, 0.0); w.y = 0.028;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `void main(){ gl_FragColor = vec4(0.52, 0.60, 0.64, 1.0); }`,
    }), 10);
    this.shade.instanceMatrix = this.mesh.instanceMatrix;
    this.shade.renderOrder = 1; this.mesh.renderOrder = 2;
    for (const x of [this.mesh, this.shade]) { x.frustumCulled = false; x.matrixAutoUpdate = false; this.group.add(x); }
    this.update(0);
  }

  start(plan: Plan): void {
    this.dirty = true;
    this.brokenAt = plan.kind === 'bowled' ? plan.tContact : plan.kind === 'stumped' ? plan.tStop + 90 : plan.kind === 'runout' ? plan.tBack : Infinity;
    this.through = plan.kind === 'bowled';
    this.end = 1;
    this.leg = plan.contact.x > 0.045 ? 1 : plan.contact.x < -0.045 ? -1 : 0;
  }

  update(story: number): void {
    const t = (story - this.brokenAt) / 1000;
    if (t < 0 && !this.dirty) return;
    this.dirty = t >= 0;
    const u = (this.mesh.material as ShaderMaterial).uniforms;
    u.uEnd.value = this.end;
    u.uGlow.value = t < 0 ? 0 : 0.55 + 0.45 * Math.cos(t * 22);
    let i = 0;
    for (const end of [1, -1]) {
      const z = STUMPS_Z * end, broken = t >= 0 && end === this.end;
      for (const k of [-1, 0, 1]) {
        p.set(k * GAP, 0, z); e.set(0, 0, 0);
        if (broken) {
          if (this.through && k === this.leg) {
            // Hit stump cartwheels back towards the keeper.
            const f = Math.min(t, 0.80);
            p.y = Math.max(0.03, 3.0 * f - 5.0 * f * f); p.z += end * f * 5.2; p.x += k * f * 0.9 + f * 0.25;
            e.x = end * Math.min(f * 9.5, Math.PI * 2.5);
          } else {
            const lean = Math.min(1, t * 9) * (this.through ? 0.30 : 0.14);
            e.x = end * lean; e.z = -k * lean * 0.8;
          }
        }
        s.set(0.030, H, 0.030);
        this.put(i++);
      }
      for (const k of [-1, 1]) {
        p.set(k * GAP * 0.5 - 0.07, H + 0.012, z); e.set(0, 0, -Math.PI / 2);
        if (broken) {
          const y = H + 3.3 * t + k * 0.35 * t - 4.6 * t * t;
          p.y = Math.max(0.03, y);
          const f = y > 0.03 ? t : Math.min(t, 0.95);
          p.z += end * f * (this.through ? 2.3 : 1.0); p.x += k * f * 1.5;
          e.set(f * 13 * k, f * 9, -Math.PI / 2 + f * 15);
        }
        s.set(0.026, 0.14, 0.026);
        this.put(i++);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private put(i: number): void { up.copy(s); m.compose(p, q.setFromEuler(e), up); this.mesh.setMatrixAt(i, m); }

  dispose(): void {
    this.mesh.geometry.dispose(); (this.mesh.material as ShaderMaterial).dispose(); (this.shade.material as ShaderMaterial).dispose();
    this.mesh.dispose(); this.shade.dispose();
  }
}
