import type { World } from '../core/world.js';

export type ExportFormat = 'vox' | 'glb' | 'html';

export interface ExportResult {
  format: ExportFormat;
  bytes: Uint8Array;
  vertices?: number;
  voxels?: number;
}

export interface WorldExporter {
  exportVox(world: World): ExportResult;
  exportGlb(world: World): ExportResult;
  exportHtml(world: World): ExportResult;
}
