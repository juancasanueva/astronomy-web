import { AdditiveBlending, Group, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4 } from 'three';
import { noise } from '../core/assets';
import { SUN_CORONA, SUN_SURFACE } from '../shaders/sun';
import { SLOT } from './glsl';

/** The Sun: a blinding disc from far away, seen through a filter that shows its surface once you are close. */
export class Star {
  readonly group = new Group();
  readonly glare: Mesh;
  readonly uniforms = {
    uSlot: { value: new Vector4(0.1, 10, 0, 1) }, uEye: { value: new Vector3() }, uTime: { value: 0 }, uNoise: { value: null as unknown }, uFilter: { value: 0 }, uLit: { value: 1 },
    uAt: { value: new Vector2() }, uAspect: { value: 1 }, uDisc: { value: 0.01 }, uSeen: { value: 1 }, uTilt: { value: 0 },
  };

  constructor() {
    const surface = new Mesh(
      new SphereGeometry(1, 192, 128),
      new ShaderMaterial({
        uniforms: this.uniforms,
        // One depth for the whole disc, just in front of the corona. Seen from afar its triangles are far smaller than a pixel,
        // and the edge-on ones would otherwise be given wild depths that let the Sun shine through the ground.
        vertexShader: `${SLOT} uniform vec3 uEye; varying vec3 vO; varying vec3 vV; void main(){ vO = position; vV = uEye - position; gl_Position = slotted(modelViewMatrix*vec4(position,1.)); gl_Position.z = (2.*(uSlot.z + .45*uSlot.w) - 1.)*gl_Position.w; }`,
        fragmentShader: SUN_SURFACE.replace('uniform float uTime;', 'uniform float uTime, uFilter;').replace(
          'gl_FragColor = vec4(c * .82, 1.);',
          'vec3 white = vec3(1.,.95,.88)*60.*(.4 + .6*sqrt(mu)); gl_FragColor = vec4(mix(white, c*.82, uFilter), 1.);',
        ),
      }),
    );
    const corona = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          ${SLOT} uniform vec3 uEye; varying vec2 vP; varying float vScale;
          void main(){
            // a disc through the visible edge, always facing the camera; ten units to the solar radius, as the shader expects
            float d = length(uEye); vec3 f = uEye/d; float back = 1./d, rim = sqrt(1. - back*back);
            vec3 r = normalize(cross(vec3(0.,1.,0.), f)), u = cross(f, r);
            vP = position.xy*8.; vScale = rim*10.;
            gl_Position = slotted(modelViewMatrix*vec4(f*back + (r*vP.x + u*vP.y)*rim, 1.));
          }`,
        fragmentShader: SUN_CORONA.replace('uniform float uTime;', 'uniform float uTime, uFilter;').replace('gl_FragColor = vec4(c * smoothstep(8., 5., r), 1.);', 'gl_FragColor = vec4(c * smoothstep(8., 5., r) * uFilter, 1.);'),
      }),
    );
    this.glare = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
        vertexShader: 'uniform vec2 uAt; uniform float uAspect; varying vec2 vQ; void main(){ vQ = (position.xy - uAt)*vec2(uAspect, 1.); gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: /* glsl */ `
          uniform float uDisc, uSeen, uFilter, uTilt; varying vec2 vQ;
          void main(){
            float r = max(length(vQ) - uDisc, 0.), a = atan(vQ.y, vQ.x) + uTilt;
            float core = exp(-r*r/.00010)*22.;
            float veil = .0009/(r*r + .0011)*.62 + .010/(r + .10)*.30;
            float rays = pow(abs(sin(a*3.)), 90.)*.7 + pow(abs(sin(a*7. + 1.3)), 40.)*.25 + pow(abs(sin(a*17. + .4)), 30.)*.12;
            veil += rays*.0024/(r + .012)*exp(-r*5.);
            gl_FragColor = vec4(vec3(1., .93, .82)*core + mix(vec3(1., .72, .45), vec3(.75, .86, 1.), exp(-r*6.))*veil, 1.)*uSeen*(1. - uFilter);
          }`,
      }),
    );
    for (const o of [surface, corona, this.glare]) o.frustumCulled = false;
    this.group.add(surface, corona);
  }

  async load() {
    this.uniforms.uNoise.value = await noise();
  }
}
