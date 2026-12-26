/**
 * The playing surface. Everything painted on it (mowing bands, pitch, creases,
 * 30-yard circle) is computed per pixel, so lines stay sharp at any zoom.
 */
import { CircleGeometry, Color, Mesh, type Texture } from 'three';
import { OUT, material } from './shading';
import { ROPE } from './math';

const lin = (hex: string) => {
  const c = new Color(hex);
  return `vec3(${c.r.toFixed(5)},${c.g.toFixed(5)},${c.b.toFixed(5)})`;
};

export function createGround(noise: Texture): Mesh {
  const geometry = new CircleGeometry(80, 128);
  geometry.rotateX(-Math.PI / 2);
  const mat = material({
    uniforms: { uNoise: { value: noise }, uDetail: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main(){
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uDetail;
      varying vec3 vP;

      // Alternating bands with one soft pixel at each edge.
      float band(float x){
        float f = max(fwidth(x), 0.0001);
        return clamp((abs(fract(x) - 0.5) - 0.25) / f + 0.5, 0.0, 1.0);
      }
      // 1 inside, using the signed distance d (negative inside).
      float fill(float d){ return clamp(0.5 - d / max(fwidth(d), 0.0001), 0.0, 1.0); }
      float box(vec2 p, vec2 c, vec2 h){ vec2 q = abs(p - c) - h; return max(q.x, q.y); }

      void main(){
        vec2 p = vP.xz;
        float r = length(p);
        vec4 n = texture2D(uNoise, p / 46.0);
        vec4 fine = texture2D(uNoise, p / 5.5);

        // Mown outfield: long bands up and down the ground, crossed by fainter ones.
        vec3 dark = ${lin('#3E8E41')};
        vec3 pale = ${lin('#58AC57')};
        float lengthways = band(p.x / 13.0 + 0.25);
        float across = band(p.y / 13.0 + 0.25);
        float mow = mix(lengthways, abs(lengthways - across), 0.30);
        vec3 c = mix(dark, pale, mow);
        c *= 0.93 + 0.16 * n.r;
        c = mix(c, c * vec3(1.16, 1.03, 0.72), smoothstep(0.52, 0.85, n.g) * 0.45);
        c *= 1.0 + (fine.b - 0.5) * 0.22 * uDetail;

        // The square: closer cut turf with neighbouring strips.
        float square = fill(box(p, vec2(0.0), vec2(12.2, 13.4)));
        float strips = band(p.x / 6.1 + 0.25);
        vec3 sq = mix(${lin('#6BAE57')}, ${lin('#7DBB63')}, strips) * (0.94 + 0.14 * n.b);
        c = mix(c, sq, square * 0.85);

        // 30-yard circle: two half circles joined by straight lines.
        vec2 qz = vec2(p.x, max(abs(p.y) - 10.06, 0.0));
        float ring = abs(length(qz) - 27.43) - 0.11;
        c = mix(c, vec3(0.93), fill(ring) * 0.85);

        // The pitch.
        float pitch = box(p, vec2(0.0), vec2(1.62, 11.6));
        // Frayed edge: a little grass creeps over the clay.
        float onPitch = 1.0 - smoothstep(-0.16, 0.05, pitch + (fine.r - 0.5) * 0.14);
        vec3 clay = mix(${lin('#CDB48A')}, ${lin('#E2D0AC')}, n.a);
        clay *= 0.93 + 0.16 * fine.g;
        // Wear: a good-length patch, bowlers' footmarks at both ends, a scuffed batting crease.
        float az = abs(p.y);
        float good = exp(-pow((az - 4.6) / 1.9, 2.0)) * exp(-pow(p.x / 0.75, 2.0));
        float foot = exp(-pow((az - 8.0) / 1.0, 2.0)) * exp(-pow((abs(p.x) - 0.75) / 0.34, 2.0));
        float stance = exp(-pow((az - 9.0) / 0.55, 2.0)) * exp(-pow(p.x / 0.8, 2.0));
        float worn = clamp(good * 0.55 + foot * 0.8 + stance * 0.5, 0.0, 1.0) * (0.55 + 0.75 * fine.r);
        clay = mix(clay, ${lin('#A98A5E')}, clamp(worn, 0.0, 0.85) * 0.75);
        c = mix(c, c * vec3(1.0, 0.92, 0.7), (1.0 - onPitch) * (1.0 - smoothstep(0.0, 0.5, pitch)) * 0.6);
        c = mix(c, clay, onPitch);

        // Creases, mirrored at both ends.
        vec2 e = vec2(p.x, az);
        float bowling = box(e, vec2(0.0, 10.06), vec2(1.32, 0.045));
        float popping = box(e, vec2(0.0, 8.84), vec2(1.95, 0.045));
        float returns = box(vec2(abs(p.x), az), vec2(1.32, 10.05), vec2(0.045, 1.24));
        float lines = fill(min(bowling, min(popping, returns)));
        c = mix(c, vec3(0.95, 0.94, 0.90), lines * (0.80 + 0.2 * fine.g));

        // Outside the rope: a darker verge, then the concrete run-off.
        float verge = fill(${ROPE.toFixed(1)} + 0.2 - r);
        c = mix(c, c * vec3(0.72, 0.80, 0.74), verge);
        float apron = fill(75.4 - r);
        c = mix(c, ${lin('#A9A79C')} * (0.9 + 0.2 * n.r), apron);

        float lit = sunlight(vec3(p.x, 0.02, p.y));
        // Short grass catches low light on its blades, so it is lit more than a flat plane would be.
        vec3 light = mix(BOUNCE_C, SKY_C, 0.72) * 0.86 + SUN_C * 0.50 * lit;
        vec3 v = normalize(cameraPosition - vP);
        float sheen = pow(max(dot(normalize(v.xz + 1e-4), -normalize(SUN.xz)), 0.0), 2.0) * (1.0 - v.y) * lit * (1.0 - onPitch);
        c = c * light * (1.0 + 0.20 * sheen);
        c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(1.05, 1.0, 0.72), 0.13 * (1.0 - onPitch));
        gl_FragColor = vec4(withHaze(c, vP), 1.0);
        ${OUT}
      }`,
  });
  const mesh = new Mesh(geometry, mat);
  mesh.renderOrder = 0;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
