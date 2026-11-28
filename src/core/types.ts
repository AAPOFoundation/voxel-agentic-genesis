export const CHUNK_SIZE = 16;
export const CHUNK_SHIFT = 4;
export const CHUNK_MASK = 15;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE;

export const AIR = 0;
export const CARVE = 0xffff;
export const MAX_MATERIAL_ID = 0xfffe;

export const MAX_WORLD_SIZE: [number, number, number] = [512, 512, 256];
export const DEFAULT_WORLD_SIZE: [number, number, number] = [64, 64, 48];

export type Vec3 = [number, number, number];

export interface Bounds3 {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface MaterialDef {
  name: string;
  rgb: [number, number, number];
  roughness?: number;
  emissive?: number;
  opacity?: number;
  jitter?: number;
  bevel?: number;
  surface?: 'water' | 'glass';
}

export interface MaterialRecord {
  id: number;
  name: string;
  rgb: [number, number, number];
  roughness: number;
  emissive: number;
  opacity: number;
  jitter: number;
  bevel: number;
  surface?: 'water' | 'glass';
}

export type LightingPresetName = 'cycladic-noon' | 'golden-hour' | 'mediterranean-gold' | 'dusk' | 'twilight' | 'overcast';
export type ProjectionMode = 'isometric' | 'perspective';

export interface SceneConfig {
  preset: LightingPresetName;
  projection: ProjectionMode;
  sunAzimuth: number;       // degrees
  sunElevation: number;     // degrees
  sunColor: [number, number, number];
  sunIntensity: number;
  skyTop: [number, number, number];
  skyHorizon: [number, number, number];
  groundBounce: [number, number, number];
  ambientIntensity: number;
  fogColor: [number, number, number];
  fogDensity: number;
  bloomStrength: number;
  aoStrength: number;
  dofStrength?: number;
  bgColor: [number, number, number];
  useSkyDome: boolean;
  exposure: number;
  heroCamera?: {
    eye: Vec3;
    target: Vec3;
    fov?: number;
    projection?: ProjectionMode;
  };
  titleCard?: {
    title: string;
    subtitle?: string;
  };
}

export type CameraPresetName =
  | 'hero'
  | 'isometric'
  | 'iso-back'
  | 'iso-left'
  | 'iso-right'
  | 'street'
  | 'top'
  | 'closeup';

export interface CameraSpec {
  preset?: CameraPresetName;
  eye?: Vec3;
  target?: Vec3;
  fov?: number;
  orthoMargin?: number;
  fit?: 'none' | 'contain';
  width?: number;
  height?: number;
  layer?: string;
  box?: [number, number, number, number, number, number];
  projection?: ProjectionMode;
}

export interface WorldConfig {
  name: string;
  size: [number, number, number]; // [width (x), depth (z), height (y)]
  seed: number;
}

export interface LayerInfo {
  name: string;
  seed: number;
  visible: boolean;
  order: number;
  voxels: number;
  microInstances?: number;
  lights?: number;
  bounds: Bounds3 | null;
}

export interface ExecResult {
  rev: number;
  layer: string;
  seed: number;
  layerVoxels: number;
  totalVoxels: number;
  microAssets: number;
  microInstances: number;
  lights: number;
  dirtyChunks: number;
  bounds: Bounds3 | null;
  materialsRegistered: string[];
  warnings: string[];
  logs?: string[];
  returned?: unknown;
  ms: number;
}

export type WorldLogRecord =
  | { op: 'open'; config: WorldConfig; scene?: Partial<SceneConfig> }
  | { op: 'exec'; layer: string; script: string; seed: number; order?: number }
  | { op: 'layer'; action: 'show' | 'hide' | 'delete' | 'reorder'; layer: string; order?: number }
  | { op: 'scene'; patch: Partial<SceneConfig> }
  | { op: 'undo'; steps: number };

export interface SerializedChunk {
  cx: number;
  cy: number;
  cz: number;
  rle: number[]; // alternating [materialId, count, ...]
}

export interface MicroAssetDef {
  name: string;
  size: [number, number, number]; // local micro-voxel grid [w, d, h]
  chunks: SerializedChunk[];
}

export interface MicroInstance {
  asset: string;
  pos: Vec3;
  scale: number;
  yawDeg: number;
  pitchDeg?: number;
  rollDeg?: number;
  pivot?: Vec3;
  paletteMap?: Record<number, number>;
}

export interface PointLightDef {
  pos: Vec3;
  color: [number, number, number];
  intensity: number;
  radius: number;
}

export interface PinNote {
  id: string;
  pos: Vec3;
  normal: Vec3;
  material: string | null;
  layer: string | null;
  note: string;
  createdAt: string;
}

export interface WorldWireState {
  config: WorldConfig;
  rev: number;
  scene: SceneConfig;
  materials: MaterialRecord[];
  layers: LayerInfo[];
  bounds: Bounds3 | null;
  totalVoxels: number;
  chunks: SerializedChunk[];
  microAssets: MicroAssetDef[];
  microInstances: MicroInstance[];
  lights: PointLightDef[];
}

export interface WorldWireDelta {
  rev: number;
  scene: SceneConfig;
  materials: MaterialRecord[];
  layers: LayerInfo[];
  bounds: Bounds3 | null;
  totalVoxels: number;
  chunks: SerializedChunk[];
  removedKeys: number[];
  microAssets: MicroAssetDef[];
  microInstances: MicroInstance[];
  lights: PointLightDef[];
}
