/**
 * Sizes on this page run from metres to billions of kilometres, more than one depth buffer can hold.
 * Every world gets its own slice of it, nearest first. `uSlot` holds near, far, slice start and slice size.
 */
export const SLOT = /* glsl */ `
uniform vec4 uSlot;
vec4 slotted(vec4 v){
  vec4 c = projectionMatrix * v; float d = -v.z;
  c.z = 2.*(uSlot.z*d + uSlot.w*uSlot.y*(d - uSlot.x)/(uSlot.y - uSlot.x)) - d;
  return c;
}`;

export const GLOBE_VERT = /* glsl */ `
${SLOT}
varying vec3 vP;
void main(){ vP = position; gl_Position = slotted(modelViewMatrix * vec4(position, 1.)); }`;

/** Shared by everything that belongs to one globe. Lengths are in its radii, squashed so that the globe is a perfect ball. */
export const LIGHT = /* glsl */ `
uniform vec3 uSun, uEye; uniform float uSunSize; uniform vec4 uShade[4];
/** Share of the Sun's disc that other worlds leave uncovered at p. */
float sunlight(vec3 p){
  float left = 1.;
  for (int i = 0; i < 4; i++) {
    vec4 o = uShade[i]; if (o.w <= 0.) continue;
    vec3 q = o.xyz - p; float along = dot(q, uSun); if (along <= 0.) continue;
    float a = o.w/along, sep = length(q - uSun*along)/along;
    left *= 1. - min(1., a*a/(uSunSize*uSunSize)) * (1. - smoothstep(abs(a - uSunSize), a + uSunSize + 1e-6, sep));
  }
  return left;
}`;

/** Air as a thin shell: `uRay` scatters by colour, `uMie` is haze. Densities fall off with heights `uAir.x` and `uAir.y`; `uAir.z` is the top. */
export const AIR = /* glsl */ `
uniform vec3 uRay, uMie, uMieLoss; uniform vec4 uAir;
/** Air between a point at height h and space, along a direction whose cosine from straight up is c (Schueler's Chapman function). */
float column(float H, float h, float c){
  float X = 1./H, x = h/H, k = sqrt(1.5707963*X);
  if (c >= 0.) return H * k/((k - 1.)*c + 1.) * exp(-x);
  float x0 = sqrt(max(1. - c*c, 0.))*(X + x);
  return H * min(2.*sqrt(1.5707963*x0)*exp(min(X - x0, 60.)) - k/((k - 1.)*-c + 1.)*exp(-x), 1e5);
}
vec3 sunThrough(vec3 p, vec3 sun){
  float r = length(p), c = dot(p, sun)/r;
  return exp(-(uRay*column(uAir.x, r - 1., c) + uMieLoss*column(uAir.y, r - 1., c)));
}`;

export const MAPPING = /* glsl */ `
vec2 lonlat(vec3 d){ return vec2(atan(-d.z, d.x)*.15915494 + .5, asin(clamp(d.y, -1., 1.))*.31830989 + .5); }
vec3 linear(vec3 c){ return pow(c, vec3(2.2)); }
float grey(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
`;
