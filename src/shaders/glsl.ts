/** Shared GLSL. `uNoise` is a tiling 32³ noise volume, so every octave costs a single fetch. */
export const NOISE = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
float n3(vec3 p){ return texture(uNoise, p * 0.03125).r * 2.0 - 1.0; }
float fbm3(vec3 p){ return n3(p)*.55 + n3(p*2.03+7.1)*.28 + n3(p*4.11+3.7)*.14; }
float fbm5(vec3 p){ return n3(p)*.5 + n3(p*2.03+7.1)*.26 + n3(p*4.11+3.7)*.14 + n3(p*8.3+1.9)*.075 + n3(p*16.7+5.3)*.04; }
`;

export const HASH = /* glsl */ `
uvec3 pcg3(uvec3 v){
  v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v;
}
vec3 hash33(vec3 p){ return vec3(pcg3(uvec3(ivec3(floor(p)) + 65536))) * (1.0/4294967295.0); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Equatorial direction (y = north) to the NASA map: RA 0h in the centre, increasing to the left. */
export const SKY = /* glsl */ `
vec2 skyUv(vec3 d){ return vec2(fract(0.5 - atan(-d.z, d.x)/6.2831853), 0.5 + asin(clamp(d.y,-1.,1.))/3.14159265); }
vec3 blackbody(float ci){
  float t = clamp((ci + 0.4)/2.4, 0., 1.);
  vec3 hot = vec3(.62,.74,1.), mid = vec3(1.,.96,.92), cool = vec3(1.,.58,.30);
  return t < .38 ? mix(hot, mid, t/.38) : mix(mid, cool, (t-.38)/.62);
}
`;

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;

/** Ray for a fullscreen pass. */
export const RAY = /* glsl */ `
uniform mat3 uCam; uniform vec3 uPos; uniform vec2 uTan;
vec3 rayDir(vec2 uv){ vec2 p = (uv*2.-1.)*uTan; return normalize(uCam * vec3(p, -1.)); }
`;
