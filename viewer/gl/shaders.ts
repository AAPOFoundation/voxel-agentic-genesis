export const SHADOW_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 4) in vec4 aInstCol0;
layout(location = 5) in vec4 aInstCol1;
layout(location = 6) in vec4 aInstCol2;
layout(location = 7) in vec4 aInstCol3;

uniform mat4 uLightViewProj;

void main() {
  mat4 model = mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3);
  gl_Position = uLightViewProj * model * vec4(aPos, 1.0);
}
`;

export const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}
`;

export const MAIN_VS = `#version 300 es
precision highp float;
invariant gl_Position;

layout(location = 0) in vec3 aPos;
layout(location = 1) in float aFaceIdx;
layout(location = 2) in float aMatId;
layout(location = 3) in float aAo;
layout(location = 4) in vec4 aInstCol0;
layout(location = 5) in vec4 aInstCol1;
layout(location = 6) in vec4 aInstCol2;
layout(location = 7) in vec4 aInstCol3;

uniform mat4 uViewProj;
uniform mat4 uLightViewProj;

out vec3 vLocalPos;
out vec3 vLocalNormal;
out vec3 vWorldPos;
out vec3 vNormal;
out float vMatId;
out float vAo;
out vec4 vLightPos;

const vec3 NORMALS[6] = vec3[6](
  vec3( 1.0,  0.0,  0.0),
  vec3(-1.0,  0.0,  0.0),
  vec3( 0.0,  1.0,  0.0),
  vec3( 0.0, -1.0,  0.0),
  vec3( 0.0,  0.0,  1.0),
  vec3( 0.0,  0.0, -1.0)
);

void main() {
  int fi = clamp(int(aFaceIdx + 0.5), 0, 5);
  vec3 ln = NORMALS[fi];
  mat4 model = mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3);
  // Uniform-scale TRS preserves unit direction after normalize(mat3(model) * ln)
  vec3 wn = normalize(mat3(model) * ln);
  vec4 wp = model * vec4(aPos, 1.0);

  vLocalPos = aPos;
  vLocalNormal = ln;
  vWorldPos = wp.xyz;
  vNormal = wn;
  vMatId = aMatId;
  vAo = aAo;
  vLightPos = uLightViewProj * vec4(wp.xyz + wn * 0.055, 1.0);
  gl_Position = uViewProj * wp;
}
`;

export const MAIN_FS = `#version 300 es
precision highp float;

in vec3 vLocalPos;
in vec3 vLocalNormal;
in vec3 vWorldPos;
in vec3 vNormal;
in float vMatId;
in float vAo;
in vec4 vLightPos;

uniform sampler2D uAlbedoTex;
uniform sampler2D uPropsTex;
uniform ivec2 uMatTexSize;
uniform sampler2D uShadowMap;
uniform float uShadowTexelSize;
uniform float uShadowDepthRange;

uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundBounce;
uniform float uAmbientIntensity;
uniform float uAoStrength;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogStart;

uniform int uLightCount;
uniform vec4 uLightPosRad[48];
uniform vec4 uLightColInt[48];

layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oEmissive;

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

const vec2 POISSON[9] = vec2[9](
  vec2( 0.000,  0.000),
  vec2(-0.613,  0.291),
  vec2( 0.592, -0.341),
  vec2(-0.221, -0.712),
  vec2( 0.344,  0.654),
  vec2(-0.831, -0.322),
  vec2( 0.812,  0.318),
  vec2(-0.292,  0.798),
  vec2( 0.219, -0.834)
);

float sampleShadow(vec4 lightClip, float ndotl) {
  vec3 proj = lightClip.xyz / lightClip.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) {
    return 1.0;
  }
  float bias = (0.04 + 0.14 * (1.0 - ndotl)) / max(1.0, uShadowDepthRange);
  float lit = 0.0;
  float spread = 1.35 * uShadowTexelSize;
  for (int i = 0; i < 9; i++) {
    float depth = texture(uShadowMap, proj.xy + POISSON[i] * spread).r;
    lit += (proj.z - bias <= depth) ? 1.0 : 0.0;
  }
  return lit / 9.0;
}

void main() {
  int id = int(vMatId + 0.5);
  ivec2 matUV = ivec2(id % uMatTexSize.x, id / uMatTexSize.x);
  vec4 albedoSample = texelFetch(uAlbedoTex, matUV, 0);
  vec4 propsSample = texelFetch(uPropsTex, matUV, 0);

  vec3 baseColor = pow(albedoSample.rgb, vec3(2.2));
  float opacity = albedoSample.a;
  float roughness = propsSample.r;
  float emissive = propsSample.g * 4.0;
  bool translucent = opacity < 0.985;
  bool isGlass = translucent && propsSample.b > 0.5;
  float jitterAmp = translucent ? 0.0 : propsSample.b * 0.2;
  float bevelAmp = translucent ? 0.0 : propsSample.a;

  // Exact integer voxel coordinate & sub-voxel face UV on BOTH macro chunks & instanced micro-voxels
  vec3 insidePos = vLocalPos - vLocalNormal * 0.002;
  vec3 voxelCoord = floor(insidePos);
  vec3 localFrac = fract(insidePos);

  vec3 absLN = abs(vLocalNormal);
  vec2 faceUV = absLN.y > 0.5 ? localFrac.xz : (absLN.x > 0.5 ? localFrac.zy : localFrac.xy);
  vec2 fw = fwidth(faceUV);
  float pixelWidth = max(fw.x, fw.y);

  // Triple-scale surface craft: macro weathering patches + per-voxel jitter + 4x4 sub-voxel grain
  vec3 rnd = hash33(voxelCoord);
  float macroPatch = (vnoise3(vWorldPos * 0.14) - 0.5) * 1.45;
  float grainFade = 1.0 - smoothstep(0.06, 0.22, pixelWidth);
  vec3 subCoord = floor(insidePos * 4.0);
  float subGrain = (hash31(subCoord) - 0.5) * 0.085 * roughness * grainFade * step(0.005, jitterAmp);
  float lumaShift = ((rnd.x - 0.5) * 1.45 + macroPatch * 0.78) * jitterAmp + subGrain;
  vec3 tintShift = vec3((rnd.y - 0.5) * 0.44, (rnd.z - 0.5) * 0.22, -(rnd.y - 0.5) * 0.42) * jitterAmp;
  vec3 albedo = max(vec3(0.01), baseColor * (1.0 + lumaShift) + tintShift * baseColor);

  // Anti-aliased voxel block edge bevel / masonry joint shading
  vec2 edgeDist = min(faceUV, 1.0 - faceUV);
  float minEdge = min(edgeDist.x, edgeDist.y);
  float bevelFade = 1.0 - smoothstep(0.14, 0.44, pixelWidth);
  float groove = 1.0 - smoothstep(0.0, max(0.08, pixelWidth * 1.3), minEdge);
  float outerCrisp = 1.0 - smoothstep(0.0, max(0.032, pixelWidth * 0.8), minEdge);
  albedo *= 1.0 - (groove * 0.13 + outerCrisp * 0.10) * bevelAmp * bevelFade;

  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 skyLinear = pow(mix(uSkyHorizon, uSkyTop, clamp(N.y, 0.0, 1.0)), vec3(2.2));
  vec3 groundLinear = pow(uGroundBounce, vec3(2.2));
  vec3 sunLinear = pow(uSunColor, vec3(2.2));

  bool isWater = translucent && !isGlass && N.y > 0.5;
  if (isWater) {
    float w1 = sin(vWorldPos.x * 0.35 + vWorldPos.z * 0.24) * 0.045;
    float w2 = cos(vWorldPos.x * 0.20 - vWorldPos.z * 0.48) * 0.032;
    float w3 = sin((vWorldPos.x + vWorldPos.z) * 0.72) * 0.018;
    N = normalize(vec3(w1 + w3, 1.0, w2 - w3 * 0.8));
  }

  float ndotl = max(dot(N, L), 0.0);
  float shadow = ndotl > 0.0 ? sampleShadow(vLightPos, ndotl) : 0.0;

  // Sculptural per-vertex voxel ambient occlusion
  float aoCurve = 0.14 + 0.86 * pow(clamp(vAo, 0.0, 1.0), 1.48);
  float aoAmbient = mix(1.0, aoCurve, uAoStrength);
  float aoDirect = mix(1.0, aoCurve, uAoStrength * 0.34);

  // Luminous multi-bounce hemisphere + warm indirect bounce
  float hemi = N.y * 0.5 + 0.5;
  float backBounce = max(dot(N, -L), 0.0) * 0.22 + (1.0 - abs(N.y)) * 0.12;
  vec3 bounceLight = groundLinear * backBounce * 0.65;
  float faceShade = N.y > 0.5 ? 1.03 : (N.x > 0.5 ? 0.91 : (N.z > 0.5 ? 0.97 : 0.88));
  vec3 ambientLight = (mix(groundLinear, skyLinear, hemi) * uAmbientIntensity * faceShade + bounceLight) * aoAmbient;
  vec3 directLight = sunLinear * uSunIntensity * ndotl * shadow * aoDirect;

  // Warm local point lights (+ specular water shimmer from nearby lanterns & neon!)
  vec3 pointLightAccum = vec3(0.0);
  vec3 waterPointSpec = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    if (i >= uLightCount) break;
    vec3 lPos = uLightPosRad[i].xyz;
    float lRad = uLightPosRad[i].w;
    vec3 toL = lPos - vWorldPos;
    float dist = length(toL);
    if (dist < lRad) {
      float x = dist / lRad;
      float win = clamp(1.0 - x * x * x * x, 0.0, 1.0);
      win *= win;
      float s = 0.4 * lRad;
      float att = win / (1.0 + (dist * dist) / max(0.01, s * s));
      vec3 lDir = toL / max(0.001, dist);
      float wrapDiff = clamp(dot(N, lDir) * 0.72 + 0.28, 0.0, 1.0);
      vec3 lCol = pow(uLightColInt[i].rgb, vec3(2.2));
      float lInt = uLightColInt[i].w;
      pointLightAccum += lCol * lInt * att * wrapDiff;
      if (isWater) {
        vec3 lH = normalize(lDir + V);
        waterPointSpec += lCol * lInt * att * pow(max(dot(N, lH), 0.0), 64.0) * 1.35;
      }
    }
  }

  vec3 H = normalize(L + V);
  float specPower = isWater ? 96.0 : (isGlass ? 80.0 : mix(56.0, 6.0, roughness));
  float specStrength = isWater ? 1.20 : (isGlass ? 0.55 : (1.0 - roughness) * 0.26);
  vec3 specLight = sunLinear * pow(max(dot(N, H), 0.0), specPower) * specStrength * shadow * ndotl + waterPointSpec;

  vec3 diffuse = albedo * (ambientLight + directLight + pointLightAccum * aoAmbient);
  if (isGlass) diffuse *= 0.30;
  vec3 emitColor = baseColor * emissive;
  vec3 lit = diffuse + specLight + emitColor;

  // Schlick Fresnel sky reflection on translucent water & glass surfaces
  float outAlpha = 1.0;
  if (translucent) {
    float F = 0.04 + 0.96 * pow(1.0 - abs(dot(N, V)), 5.0);
    float refl = F * (isGlass ? 0.45 : 0.65);
    vec3 skyRefl = mix(pow(uSkyHorizon, vec3(2.2)), pow(uSkyTop, vec3(2.2)), 0.45);
    lit = mix(lit, skyRefl + specLight, refl);
    outAlpha = clamp(opacity + (1.0 - opacity) * refl, 0.04, 0.96);
  }

  float fogT = 1.0;
  if (uFogDensity > 0.00001) {
    float dist = max(0.0, length(uCameraPos - vWorldPos) - uFogStart);
    float heightAtten = exp(-max(0.0, vWorldPos.y - 12.0) * 0.012);
    float fogFactor = clamp(1.0 - exp(-pow(dist * uFogDensity * (0.65 + 0.35 * heightAtten), 1.3)), 0.0, 0.84);
    float sunAlign = pow(max(dot(-V, L), 0.0), 4.0);
    vec3 fogLinear = pow(uFogColor, vec3(2.2)) + sunLinear * sunAlign * 0.22;
    lit = mix(lit, fogLinear, fogFactor);
    fogT = 1.0 - fogFactor;
  }

  oColor = vec4(lit, outAlpha);
  oEmissive = vec4(emitColor * fogT, outAlpha);
}
`;

export const WIREFRAME_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
uniform vec3 uBoxPos;
void main() {
  gl_Position = uViewProj * vec4(aPos + uBoxPos, 1.0);
}
`;

export const WIREFRAME_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 oColor;
void main() {
  oColor = uColor;
}
`;

export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelStep;
out vec4 oColor;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uTexelStep * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uTexelStep * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uTexelStep * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uTexelStep * 3.230769).rgb * 0.070270;
  oColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform sampler2D uDepthTex;
uniform mat4 uInvViewProj;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec2 uInvRes;
uniform float uBloomStrength;
uniform float uDofStrength;
uniform float uSsaoStrength;
uniform float uExposure;
uniform vec3 uBgColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uUseSkyDome;
out vec4 oColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float cloudFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return s;
}

vec3 worldPosFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 wp = uInvViewProj * clip;
  return wp.xyz / max(0.0001, wp.w);
}

// 8-tap rotated depth-buffer SSAO for crisp cross-scale contact shadows (0.25x/0.5x micro-assets on 1x macro geometry!)
const vec2 SSAO_DIRS[8] = vec2[8](
  vec2( 1.000,  0.000),
  vec2(-1.000,  0.000),
  vec2( 0.000,  1.000),
  vec2( 0.000, -1.000),
  vec2( 0.707,  0.707),
  vec2(-0.707,  0.707),
  vec2( 0.707, -0.707),
  vec2(-0.707, -0.707)
);

float computeContactSSAO(vec2 uv, float centerDepth) {
  if (uSsaoStrength <= 0.001) return 1.0;
  vec3 cPos = worldPosFromDepth(uv, centerDepth);
  vec3 dx = dFdx(cPos);
  vec3 dy = dFdy(cPos);
  vec3 nRaw = cross(dx, dy);
  float nLen = length(nRaw);
  if (nLen < 1e-6) return 1.0;
  vec3 N = nRaw / nLen;
  // Flip screen-derivative normal toward camera if needed
  if (dot(N, uCameraPos - cPos) < 0.0) N = -N;

  float pxPerUnit = 1.0 / max(1e-4, min(length(dx), length(dy)));
  float ang = hash21(gl_FragCoord.xy) * 6.2831853;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));

  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float rPx = clamp((i < 4 ? 0.65 : 1.5) * pxPerUnit, 2.0, 40.0);
    vec2 sUv = uv + (rot * SSAO_DIRS[i]) * uInvRes * rPx;
    float sDepth = texture(uDepthTex, sUv).r;
    if (sDepth >= 0.99995) continue;
    vec3 sPos = worldPosFromDepth(sUv, sDepth);
    vec3 diff = sPos - cPos;
    float dist = length(diff);
    if (dist < 0.08 || dist > 2.6) continue;
    float rangeW = 1.0 - smoothstep(0.25, 2.6, dist);
    float nDot = dot(N, diff / dist);
    occ += smoothstep(0.18, 0.65, nDot) * rangeW;
  }
  return 1.0 - clamp((occ / 8.0) * uSsaoStrength, 0.0, 0.45);
}

vec3 sampleSceneDof(vec2 uv, float blurPx) {
  if (blurPx <= 0.15) return texture(uSceneTex, uv).rgb;
  vec3 acc = texture(uSceneTex, uv).rgb * 0.28;
  vec2 o = uInvRes * blurPx;
  acc += texture(uSceneTex, uv + vec2( o.x,  0.0)).rgb * 0.12;
  acc += texture(uSceneTex, uv + vec2(-o.x,  0.0)).rgb * 0.12;
  acc += texture(uSceneTex, uv + vec2( 0.0,  o.y)).rgb * 0.12;
  acc += texture(uSceneTex, uv + vec2( 0.0, -o.y)).rgb * 0.12;
  acc += texture(uSceneTex, uv + vec2( o.x,  o.y) * 0.72).rgb * 0.06;
  acc += texture(uSceneTex, uv + vec2(-o.x,  o.y) * 0.72).rgb * 0.06;
  acc += texture(uSceneTex, uv + vec2( o.x, -o.y) * 0.72).rgb * 0.06;
  acc += texture(uSceneTex, uv + vec2(-o.x, -o.y) * 0.72).rgb * 0.06;
  return acc;
}

void main() {
  float depth = texture(uDepthTex, vUv).r;
  vec3 bloom = (
    texture(uBloom0, vUv).rgb * 0.40 +
    texture(uBloom1, vUv).rgb * 0.30 +
    texture(uBloom2, vUv).rgb * 0.20 +
    texture(uBloom3, vUv).rgb * 0.10
  ) * uBloomStrength;
  vec3 finalRgb;

  if (depth >= 0.99995) {
    if (uUseSkyDome > 0.5) {
      vec4 clip = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec4 worldFar = uInvViewProj * clip;
      vec3 rayDir = normalize(worldFar.xyz / max(0.0001, worldFar.w) - uCameraPos);

      float elev = clamp(rayDir.y * 1.65 + 0.12, 0.0, 1.0);
      vec3 topLin = pow(uSkyTop, vec3(2.2));
      vec3 horLin = pow(uSkyHorizon, vec3(2.2));
      vec3 sunLin = pow(uSunColor, vec3(2.2));
      vec3 sky = mix(horLin, topLin, pow(elev, 0.62));

      float sunDot = max(dot(rayDir, normalize(uSunDir)), 0.0);
      float horGlow = pow(1.0 - clamp(abs(rayDir.y), 0.0, 1.0), 4.0) * (0.25 + 0.75 * pow(sunDot, 2.0));
      sky += sunLin * (pow(sunDot, 5.0) * 0.14 + pow(sunDot, 12.0) * 0.34 + pow(sunDot, 120.0) * 1.05 + horGlow * 0.10);

      // Subtle atmospheric distant horizon ridge silhouette for depth framing
      float az = atan(rayDir.z, rayDir.x);
      float ridgeH = 0.025 + 0.032 * vnoise(vec2(az * 2.4 + 3.1, 1.7)) + 0.016 * vnoise(vec2(az * 6.5 - 1.2, 4.3));
      float ridgeMask = (1.0 - smoothstep(ridgeH - 0.006, ridgeH + 0.008, rayDir.y)) * smoothstep(-0.04, 0.01, rayDir.y);
      vec3 ridgeCol = mix(horLin * 0.76, topLin * 0.62, 0.35);
      sky = mix(sky, ridgeCol, ridgeMask * 0.32);

      if (rayDir.y > 0.04) {
        vec2 cloudUv = rayDir.xz / (rayDir.y + 0.28) * 1.45;
        float c = cloudFbm(cloudUv + vec2(1.7, -0.9));
        float cloudMask = smoothstep(0.50, 0.78, c) * smoothstep(0.04, 0.22, rayDir.y) * 0.36;
        vec3 cloudCol = mix(horLin * 1.15, sunLin * 1.22, pow(sunDot, 2.5));
        sky = mix(sky, cloudCol, cloudMask);
      }

      vec3 mapped = acesToneMap((sky + bloom) * uExposure);
      finalRgb = pow(mapped, vec3(1.0 / 2.2));
    } else {
      vec3 bgLinear = pow(uBgColor, vec3(2.2)) + acesToneMap(bloom * uExposure);
      finalRgb = pow(clamp(bgLinear, 0.0, 1.0), vec3(1.0 / 2.2));
    }
  } else {
    float ssao = computeContactSSAO(vUv, depth);
    float tilt = smoothstep(0.24, 0.50, abs(vUv.y - 0.50));
    vec3 hdr = sampleSceneDof(vUv, tilt * uDofStrength * 3.2) * ssao + bloom;
    vec3 mapped = acesToneMap(hdr * uExposure);
    finalRgb = pow(mapped, vec3(1.0 / 2.2));
  }

  if (uUseSkyDome > 0.5) {
    float vig = 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.26;
    finalRgb *= clamp(vig, 0.85, 1.0);
  }

  float luma = dot(finalRgb, vec3(0.299, 0.587, 0.114));
  oColor = vec4(finalRgb, luma);
}
`;

export const FXAA_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uInvRes;
out vec4 oColor;

// Fast luminance-guided FXAA post-pass: eliminates aliasing & shimmer on 0.125x cables and glass mullions
void main() {
  vec4 cM  = texture(uTex, vUv);
  float lM  = cM.a;
  float lNW = texture(uTex, vUv + vec2(-1.0, -1.0) * uInvRes).a;
  float lNE = texture(uTex, vUv + vec2( 1.0, -1.0) * uInvRes).a;
  float lSW = texture(uTex, vUv + vec2(-1.0,  1.0) * uInvRes).a;
  float lSE = texture(uTex, vUv + vec2( 1.0,  1.0) * uInvRes).a;

  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  float range = lMax - lMin;
  if (range < max(0.0312, lMax * 0.125)) {
    oColor = vec4(cM.rgb, 1.0);
    return;
  }

  vec2 dir;
  dir.x = -((lNW + lNE) - (lSW + lSE));
  dir.y =  ((lNW + lSW) - (lNE + lSE));

  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uInvRes;

  vec3 rgbA = 0.5 * (
    texture(uTex, vUv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(uTex, vUv + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(uTex, vUv + dir * -0.5).rgb +
    texture(uTex, vUv + dir *  0.5).rgb
  );
  float lB = dot(rgbB, vec3(0.299, 0.587, 0.114));
  vec3 outRgb = (lB < lMin || lB > lMax) ? rgbA : rgbB;
  oColor = vec4(outRgb, 1.0);
}
`;
