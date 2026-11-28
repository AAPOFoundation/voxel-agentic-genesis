import { MAX_MATERIAL_ID, type MaterialDef, type MaterialRecord } from './types.js';

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function parseColor(input: string | [number, number, number]): [number, number, number] {
  if (Array.isArray(input)) {
    return [clampByte(input[0]), clampByte(input[1]), clampByte(input[2])];
  }
  const hex = input.trim().replace(/^#/, '');
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16)
    ];
  }
  if (hex.length === 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16)
    ];
  }
  throw new Error(`Invalid color: ${input}`);
}

export class MaterialRegistry {
  private byId: (MaterialRecord | null)[] = [null];
  private byName = new Map<string, number>();

  define(
    name: string,
    def: Omit<MaterialDef, 'name' | 'rgb'> & { rgb: string | [number, number, number] }
  ): number {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Material name must be non-empty');
    const rgb = parseColor(def.rgb);
    const existing = this.byName.get(cleanName);
    const id = existing ?? this.byId.length;
    if (id > MAX_MATERIAL_ID) {
      throw new Error(`Material palette exceeded ${MAX_MATERIAL_ID} entries`);
    }
    const opacity = clamp01(def.opacity ?? 1);
    const surface =
      def.surface ??
      (opacity < 0.99
        ? /water|river|sea|canal|pond|lake|brook|stream|cove|ocean|pool|lagoon/i.test(cleanName)
          ? 'water'
          : 'glass'
        : undefined);
    const record: MaterialRecord = {
      id,
      name: cleanName,
      rgb,
      roughness: clamp01(def.roughness ?? 0.85),
      emissive: Math.max(0, Math.min(4, def.emissive ?? 0)),
      opacity,
      jitter: Math.max(0, Math.min(0.2, def.jitter ?? (opacity < 0.99 ? 0 : 0.035))),
      bevel: clamp01(def.bevel ?? (opacity < 0.99 ? 0 : 0.25)),
      ...(surface ? { surface } : {})
    };
    this.byId[id] = record;
    this.byName.set(cleanName, id);
    return id;
  }

  get(id: number): MaterialRecord | undefined {
    return this.byId[id] ?? undefined;
  }

  idOf(name: string): number {
    const id = this.byName.get(name);
    if (id === undefined) {
      throw new Error(`Unknown material "${name}". Register it first with ctx.mat(name, { rgb, ... }).`);
    }
    return id;
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  list(): MaterialRecord[] {
    const out: MaterialRecord[] = [];
    for (let i = 1; i < this.byId.length; i++) {
      const m = this.byId[i];
      if (m) out.push({ ...m, rgb: [...m.rgb] });
    }
    return out;
  }

  count(): number {
    return this.byId.length - 1;
  }

  clone(): MaterialRegistry {
    const copy = new MaterialRegistry();
    for (const m of this.list()) {
      copy.byId[m.id] = { ...m, rgb: [...m.rgb] };
      copy.byName.set(m.name, m.id);
    }
    return copy;
  }

  static fromRecords(records: MaterialRecord[]): MaterialRegistry {
    const reg = new MaterialRegistry();
    for (const m of records) {
      reg.byId[m.id] = { ...m, rgb: [...m.rgb] };
      reg.byName.set(m.name, m.id);
    }
    return reg;
  }
}

/**
 * Pack up to 65,535 materials into two 256x256 RGBA8 lookup textures for WebGL2.
 * - albedo: [r, g, b, opacity*255]
 * - props:  [roughness*255, (emissive/4)*255, (jitter/0.2)*255, bevel*255]
 */
export function packMaterialTextures(materials: MaterialRecord[]): {
  width: number;
  height: number;
  albedo: Uint8Array;
  props: Uint8Array;
} {
  const width = 256;
  const maxId = materials.reduce((m, r) => Math.max(m, r.id), 1);
  const height = Math.max(1, Math.ceil((maxId + 1) / width));
  const albedo = new Uint8Array(width * height * 4);
  const props = new Uint8Array(width * height * 4);
  for (const m of materials) {
    const base = m.id * 4;
    albedo[base] = clampByte(m.rgb[0]);
    albedo[base + 1] = clampByte(m.rgb[1]);
    albedo[base + 2] = clampByte(m.rgb[2]);
    albedo[base + 3] = clampByte(m.opacity * 255);

    props[base] = clampByte(m.roughness * 255);
    props[base + 1] = clampByte((m.emissive / 4) * 255);
    // For translucent materials (opacity < 0.99), shader skips jitter; pack glass=255 vs water=0 in B channel
    const isGlass =
      m.opacity < 0.99 &&
      (m.surface === 'glass' ||
        (m.surface !== 'water' && !/water|river|sea|canal|pond|lake|brook|stream|cove|ocean|pool|lagoon/i.test(m.name)));
    props[base + 2] = m.opacity < 0.99 ? (isGlass ? 255 : 0) : clampByte((m.jitter / 0.2) * 255);
    props[base + 3] = clampByte(m.bevel * 255);
  }
  return { width, height, albedo, props };
}
