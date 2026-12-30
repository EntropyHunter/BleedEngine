// The picture of an old console on an old television: 15-bit colours with a pattern of points between them, grain, dark
// corners, lines of the tube and a bulging glass. Draw a low picture (about 270 rows) and let the page stretch it.
//
//   Draw.lens(crt)                                            // this file as text; Draw.lens() takes it away
//   Draw.end(brightness, tint, [grain, corners, lines, bulge])   // each from 0; try [0.05, 0.75, 0.12, 0.06]

float random(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }

const float PATTERN[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);

void main() {
  float grain = uFirst.x, corners = uFirst.y, lines = uFirst.z, bulge = uFirst.w;
  vec2 size = vec2(textureSize(uPicture, 0));
  ivec2 p = ivec2(gl_FragCoord.xy);

  // the glass: farther from the middle the picture is seen from farther away
  vec2 q = v - .5;
  float far = dot(q, q);
  vec2 at = q * (1. + bulge * (far * 4. - .5)) + .5;
  if (at != clamp(at, 0., 1.)) { o = vec4(0., 0., 0., 1.); return; }

  vec3 c = texelFetch(uPicture, ivec2(at * size), 0).rgb * uTint;
  c *= 1. - far * corners;
  c *= 1. - lines * float(p.y & 1);
  c += (random(vec2(p) + fract(uTime) * 97.) - .5) * grain;
  c *= uBrightness;

  // 32 steps of every colour
  float step = (PATTERN[(p.x & 3) + (p.y & 3) * 4] + .5) / 16. - .5;
  o = vec4(floor(clamp(c, 0., 1.) * 31. + .5 + step) / 31., 1.);
}
