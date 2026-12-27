import { AdditiveBlending, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Points, ShaderMaterial, Vector3 } from 'three';
import { AU_KM } from '../core/ephemeris';
import { binary } from '../core/assets';

/** Real asteroids, each moving on its own catalogued orbit. The graphics card works out where they are. */
export class Swarm {
  points?: Points;
  readonly uniforms = { uDays: { value: 0 }, uCam: { value: new Vector3() }, uShow: { value: 0 }, uPx: { value: 1 }, uSlotEnd: { value: 1 } };

  async load(): Promise<Points> {
    const raw = new Uint16Array(await binary('asteroids.bin'));
    const data = new InterleavedBuffer(raw, 7);
    const g = new BufferGeometry();
    // three.js counts points by this name; it holds the size, stretch and tilt of each orbit
    g.setAttribute('position', new InterleavedBufferAttribute(data, 3, 0, true));
    g.setAttribute('turn', new InterleavedBufferAttribute(data, 4, 3, true));
    const m = new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 turn;
        uniform float uDays, uPx, uShow; uniform vec3 uCam; varying vec3 vCol;
        void main(){
          float a = .5*exp(position.x*${Math.log(220).toFixed(7)}), e = position.y, i = position.z*3.14159265, node = turn.x*6.2831853, w = turn.y*6.2831853;
          float M = 6.2831853*fract(turn.z + fract(uDays*.0027377909/pow(a, 1.5)));
          float E = M + e*sin(M);
          for (int k = 0; k < 5; k++) E -= (E - e*sin(E) - M)/(1. - e*cos(E));
          float x = a*(cos(E) - e), y = a*sqrt(1. - e*e)*sin(E);
          float u = x*cos(w) - y*sin(w), v = x*sin(w) + y*cos(w);
          vec3 p = vec3(u*cos(node) - v*sin(node)*cos(i), v*sin(i), -(u*sin(node) + v*cos(node)*cos(i)));
          vec3 rel = p*${AU_KM.toFixed(1)} - uCam;
          float info = floor(turn.w*65535. + .5), kind = mod(info, 256.), size = floor(info/256.)/255.;
          vec4 c = projectionMatrix*mat4(mat3(viewMatrix))*vec4(rel, 1.);
          gl_Position = vec4(c.xy, c.w*.999999, c.w);
          float d = length(rel)/${AU_KM.toFixed(1)};
          gl_PointSize = uPx*(1.15 + 1.7*size*size + .5*size);
          vCol = kind < .5 ? vec3(1., .80, .58) : kind < 1.5 ? vec3(.62, .86, .60) : kind < 2.5 ? vec3(.50, .70, 1.) : vec3(1., .42, .26);
          vCol *= uShow*(.08 + .85*size*size)*smoothstep(.004, .06, d)*(kind > 1.5 && kind < 2.5 ? 1.5 : 1.);
        }`,
      fragmentShader: 'varying vec3 vCol; void main(){ vec2 p = gl_PointCoord*2. - 1.; float r = dot(p, p); if (r > 1.) discard; gl_FragColor = vec4(vCol*(1. - r), 1.); }',
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
    return this.points;
  }
}
