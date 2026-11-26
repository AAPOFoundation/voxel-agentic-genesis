import type { LightingPresetName, SceneConfig } from './types.js';

export const SCENE_PRESETS: Record<LightingPresetName, SceneConfig> = {
  'cycladic-noon': {
    preset: 'cycladic-noon',
    projection: 'isometric',
    sunAzimuth: -22,
    sunElevation: 50,
    sunColor: [255, 246, 230],
    sunIntensity: 1.18,
    skyTop: [176, 206, 235],
    skyHorizon: [232, 238, 244],
    groundBounce: [198, 184, 166],
    ambientIntensity: 0.52,
    fogColor: [255, 255, 255],
    fogDensity: 0,
    bloomStrength: 0.26,
    aoStrength: 0.80,
    dofStrength: 0,
    bgColor: [255, 255, 255],
    useSkyDome: false,
    exposure: 0.96
  },
  'mediterranean-gold': {
    preset: 'mediterranean-gold',
    projection: 'perspective',
    sunAzimuth: -54,
    sunElevation: 27,
    // Crisp warm afternoon sun that preserves creamy sunlit whitewash without turning everything orange
    sunColor: [255, 224, 176],
    sunIntensity: 1.85,
    skyTop: [148, 134, 146],
    skyHorizon: [242, 194, 150],
    // Luminous warm limestone bounce light so shadows stay rich, soft, and readable (never pitch black!)
    groundBounce: [158, 122, 92],
    ambientIntensity: 0.48,
    fogColor: [236, 186, 142],
    fogDensity: 0.0014,
    bloomStrength: 0.42,
    aoStrength: 0.82,
    dofStrength: 0.35,
    bgColor: [236, 186, 142],
    useSkyDome: true,
    exposure: 1.02
  },
  'golden-hour': {
    preset: 'golden-hour',
    projection: 'perspective',
    sunAzimuth: -44,
    sunElevation: 21,
    sunColor: [255, 204, 142],
    sunIntensity: 1.95,
    skyTop: [164, 96, 84],
    skyHorizon: [248, 176, 114],
    groundBounce: [138, 98, 76],
    ambientIntensity: 0.42,
    fogColor: [238, 168, 116],
    fogDensity: 0.0020,
    bloomStrength: 0.50,
    aoStrength: 0.82,
    dofStrength: 0.25,
    bgColor: [238, 168, 116],
    useSkyDome: true,
    exposure: 1.04
  },
  dusk: {
    preset: 'dusk',
    projection: 'perspective',
    sunAzimuth: -52,
    sunElevation: 15,
    sunColor: [255, 182, 136],
    sunIntensity: 1.55,
    skyTop: [96, 78, 122],
    skyHorizon: [232, 154, 146],
    groundBounce: [108, 82, 96],
    ambientIntensity: 0.44,
    fogColor: [204, 142, 142],
    fogDensity: 0.0022,
    bloomStrength: 0.58,
    aoStrength: 0.84,
    dofStrength: 0.25,
    bgColor: [204, 142, 142],
    useSkyDome: true,
    exposure: 1.06
  },
  overcast: {
    preset: 'overcast',
    projection: 'isometric',
    sunAzimuth: -18,
    sunElevation: 60,
    sunColor: [240, 244, 250],
    sunIntensity: 0.82,
    skyTop: [188, 198, 212],
    skyHorizon: [228, 232, 238],
    groundBounce: [182, 178, 172],
    ambientIntensity: 0.68,
    fogColor: [232, 236, 240],
    fogDensity: 0.001,
    bloomStrength: 0.22,
    aoStrength: 0.82,
    dofStrength: 0,
    bgColor: [244, 246, 248],
    useSkyDome: false,
    exposure: 0.98
  }
};

export function createSceneConfig(preset: LightingPresetName = 'cycladic-noon', patch?: Partial<SceneConfig>): SceneConfig {
  const base = SCENE_PRESETS[preset] ?? SCENE_PRESETS['cycladic-noon'];
  return {
    ...base,
    sunColor: [...base.sunColor],
    skyTop: [...base.skyTop],
    skyHorizon: [...base.skyHorizon],
    groundBounce: [...base.groundBounce],
    fogColor: [...base.fogColor],
    bgColor: [...base.bgColor],
    ...(patch ?? {})
  };
}
