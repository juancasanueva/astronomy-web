import { NOISE } from './glsl';

/** The Sun in the light of hot hydrogen, on a sphere of 10 units. `vO` is the surface direction, `vV` points at the eye. */
export const SUN_SURFACE = /* glsl */ `
  uniform float uTime; varying vec3 vO; varying vec3 vV;
  ${NOISE}
  void main(){
    vec3 o = normalize(vO), v = normalize(vV); float mu = clamp(dot(o, v), 0., 1.);
    float t = uTime*.05;
    vec3 w = vec3(n3(o*9.+t), n3(o*9.+11.-t), n3(o*9.+23.));
    vec3 q = o*34. + w*2.2;
    float big = fbm5(o*6. + w*.5 + t*.3);
    float cells = fbm5(q*1.9 + vec3(0., t*2., 0.));
    float net = 1. - abs(n3(o*52. + w*1.6 + t) + .35*n3(o*121. + w*2.));   // chromospheric network
    float fine = n3(o*260. + w*7. + t*5.)*.55 + n3(o*560. + w*9. - t*8.)*.45;
    // fibrils combed along the field, tighter near the active regions
    vec3 f = vec3(n3(o*4.+3.), n3(o*4.+17.), n3(o*4.+29.));
    vec3 along = normalize(cross(o, f + .001));
    float comb = n3((o - along*dot(o, along)*.9)*170. + w*4.)*.6 + n3((o - along*dot(o, along)*.9)*340. + w*4.)*.4;
    float field = n3(o*3.1 + 41.) + big*.22;
    float spots = smoothstep(.50, .62, field), pen = smoothstep(.40, .52, field);
    float heat = .50 + big*.34 + cells*.34 + (net - .55)*.42 + comb*.36 + fine*.22;
    float line = abs(n3(o*2.3 + 9.) + .30*n3(o*7. + 2.) + .10*n3(o*23.));
    heat -= smoothstep(.055, .0, line) * smoothstep(-.1, .25, n3(o*3.3 + 70.)) * .55;   // dark filaments
    heat += pen * (1. - spots) * .34 - spots * .95;
    heat = max(heat, 0.);
    vec3 c = mix(vec3(.10,.005,.0), vec3(.95,.115,.010), smoothstep(0., .5, heat));
    c = mix(c, vec3(2.3,.62,.075), smoothstep(.42, .90, heat));
    c = mix(c, vec3(5.0,2.9,1.10), smoothstep(.86, 1.45, heat));
    float limb = pow(1. - mu, 3.);
    c *= mix(1., .62, smoothstep(0., .8, 1. - mu));
    c += vec3(1.9,.40,.05) * pow(1. - mu, 5.) * (1. + cells*.8);
    gl_FragColor = vec4(c * .82, 1.);
  }`;

/** Spicules just above the edge, then the corona. `vP` is in solar radii on the disc of the sky, `vScale` turns it into units. */
export const SUN_CORONA = /* glsl */ `
  uniform float uTime; varying vec2 vP; varying float vScale;
  ${NOISE}
  void main(){
    float r = length(vP); if (r < .985) discard;
    float h = (r - 1.) * vScale; vec2 a = vP/r; float t = uTime*.05;
    float spic = n3(vec3(a*130., t*3.))*.5 + n3(vec3(a*300., -t*5.))*.5;
    float fringe = exp(-max(h,0.)*(7. - spic*5.)) * (1.1 + spic);
    float ray = fbm3(vec3(a*7., h*.10 - t)) + .5*fbm3(vec3(a*22., h*.25 - t*2.));
    float cor = exp(-max(h,0.)*.34) * (.40 + ray*.55) + exp(-max(h,0.)*.10)*.07*(1. + ray);
    vec3 c = vec3(2.6,.55,.07)*fringe + vec3(1.1,.34,.09)*max(cor, 0.)*.55;
    gl_FragColor = vec4(c * smoothstep(8., 5., r), 1.);
  }`;
