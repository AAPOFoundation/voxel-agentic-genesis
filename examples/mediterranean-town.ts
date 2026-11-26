import type { Session } from '../src/mcp/session.js';

export const MEDITERRANEAN_TOWN_LAYERS: { layer: string; seed: number; script: string }[] = [
  {
    layer: 'terrain-and-bay',
    seed: 1001,
    script: `
      // Rich Mediterranean coastal landscape palette
      ctx.mat('earth-sub',   { rgb: '#7d6245', roughness: 0.96, jitter: 0.06, bevel: 0.12 });
      ctx.mat('grass-warm',  { rgb: '#6b7e38', roughness: 0.94, jitter: 0.075, bevel: 0.15 });
      ctx.mat('cliff-stone', { rgb: '#9e8d76', roughness: 0.92, jitter: 0.07, bevel: 0.28 });
      ctx.mat('seabed-sand', { rgb: '#8b7e62', roughness: 0.94, jitter: 0.05, bevel: 0.10 });
      ctx.mat('harbor-water',{ rgb: '#21485c', roughness: 0.10, opacity: 0.72, jitter: 0.015, bevel: 0.0 });

      const WATER_Y = 7;

      ctx.terrain.sculptHillside({
        x1: 0, z1: 0, x2: 191, z2: 191,
        waterY: WATER_Y,
        fillMat: 'earth-sub',
        topMat: 'grass-warm',
        slopeMat: 'cliff-stone',
        waterMat: 'harbor-water',
        seabedMat: 'seabed-sand',
        heightFn: (x, z) => {
          // Gentle rolling FBM base
          const n = ctx.fbm2D(x * 0.018, z * 0.018, 4) * 5.0;

          // Coastal harbor bay curving across southeast corner (z > 144 or x > 152 near south)
          const bayDist = Math.hypot((x - 166) * 0.85, (z - 170) * 1.15);
          if (bayDist < 54) {
            const t = Math.max(0, 1 - bayDist / 54);
            const drop = t * t * 14;
            return Math.max(2, 11 - drop + n * 0.25);
          }

          // Smooth hillside rising toward the north (small z)
          let h = 11 + Math.max(0, (140 - z) * 0.12) + n * 0.55;

          // Dramatic Acropolis summit dome around (84, 38) rising cleanly to y=34
          const acroDist = Math.hypot((x - 84) * 0.9, (z - 38) * 1.05);
          if (acroDist < 42) {
            const u = Math.cos((acroDist / 42) * Math.PI * 0.5);
            h += u * u * 15;
          }

          // Far northern forested background ridge (z < 28)
          if (z < 30) {
            const r = (30 - z) / 30;
            h += r * r * 11 + ctx.fbm2D(x * 0.04, z * 0.04, 3) * 3.5;
          }

          // Flatten town central avenue zone slightly around z=96..132 for clean walkable streets
          if (z >= 94 && z <= 138 && x >= 20 && x <= 146) {
            const blend = 1 - Math.abs(z - 116) / 24;
            const target = 12 + (136 - z) * 0.08;
            h = h * (1 - blend * 0.65) + target * (blend * 0.65);
          }

          return Math.max(WATER_Y + 2, h);
        }
      });
    `
  },
  {
    layer: 'waterfront-and-roads',
    seed: 2002,
    script: `
      ctx.mat('cobble-main',  { rgb: '#c8b89d', roughness: 0.90, jitter: 0.08, bevel: 0.48 });
      ctx.mat('cobble-alt',   { rgb: '#b4a286', roughness: 0.90, jitter: 0.08, bevel: 0.48 });
      ctx.mat('curb-stone',   { rgb: '#dfd3be', roughness: 0.88, jitter: 0.05, bevel: 0.42 });
      ctx.mat('quay-stone',   { rgb: '#a6967f', roughness: 0.92, jitter: 0.06, bevel: 0.45 });
      ctx.mat('plaza-tile',   { rgb: '#d4c5aa', roughness: 0.90, jitter: 0.06, bevel: 0.45 });

      // 1. Curved stone harbor waterfront promenade hugging the southeast bay (Image 1!)
      ctx.terrain.splineRoad({
        points: [
          [18, 152, 11],
          [58, 148, 11],
          [100, 142, 11],
          [128, 128, 11],
          [148, 108, 11],
          [162, 82, 12],
          [172, 48, 16]
        ],
        width: 5.5,
        mat: 'cobble-main',
        cobbleAltMat: 'cobble-alt',
        borderMat: 'curb-stone',
        wallMat: 'quay-stone',
        samplesPerSeg: 32,
        carveAbove: 8
      });

      // 2. Main village boulevard ("Bellemont Row" — Image 4 showcase!)
      ctx.terrain.splineRoad({
        points: [
          [12, 126, 13],
          [44, 121, 13],
          [78, 116, 14],
          [110, 112, 13],
          [138, 104, 12],
          [156, 94, 12]
        ],
        width: 6.5,
        mat: 'cobble-main',
        cobbleAltMat: 'cobble-alt',
        borderMat: 'curb-stone',
        wallMat: 'quay-stone',
        samplesPerSeg: 32,
        carveAbove: 8
      });

      // 3. Central market plaza connecting the boulevard and Acropolis ramp
      ctx.terrain.terrace({
        cx: 84, cz: 108, rx: 14, rz: 10, y: 14,
        wallMat: 'quay-stone', fillMat: 'quay-stone', topMat: 'plaza-tile',
        shape: 'ellipse', carveAbove: 10
      });

      // 4. Grand sweeping cobblestone Acropolis ramp climbing to the summit temple (Image 2 showcase!)
      ctx.terrain.splineRoad({
        points: [
          [84, 104, 14],
          [81, 90, 19],
          [80, 76, 25],
          [83, 62, 31],
          [84, 52, 34]
        ],
        width: 6.2,
        mat: 'cobble-main',
        cobbleAltMat: 'cobble-alt',
        borderMat: 'curb-stone',
        wallMat: 'quay-stone',
        samplesPerSeg: 30,
        carveAbove: 10
      });

      // 5. Flat stone Acropolis summit terrace at y=34
      ctx.terrain.terrace({
        cx: 84, cz: 36, rx: 18, rz: 17, y: 34,
        wallMat: 'quay-stone', fillMat: 'quay-stone', topMat: 'plaza-tile',
        copingMat: 'curb-stone', shape: 'rect', carveAbove: 22
      });
    `
  },
  {
    layer: 'hilltop-acropolis',
    seed: 3003,
    script: `
      // Classical marble & lavender hillside palette (Image 2!)
      ctx.mat('marble-warm',   { rgb: '#ede3d1', roughness: 0.86, jitter: 0.045, bevel: 0.45 });
      ctx.mat('marble-trim',   { rgb: '#f7f1e3', roughness: 0.82, jitter: 0.032, bevel: 0.40 });
      ctx.mat('marble-relief', { rgb: '#d5c6ac', roughness: 0.90, jitter: 0.055, bevel: 0.50 });
      ctx.mat('hedge-dark',    { rgb: '#3d5224', roughness: 0.95, jitter: 0.06, bevel: 0.18 });
      ctx.mat('lav-deep',      { rgb: '#6b4298', roughness: 0.88, jitter: 0.06, bevel: 0.15 });
      ctx.mat('lav-mid',       { rgb: '#8a5bc0', roughness: 0.86, jitter: 0.06, bevel: 0.15 });
      ctx.mat('lav-light',     { rgb: '#ab7ce0', roughness: 0.84, jitter: 0.05, bevel: 0.15 });

      // 1. Ruined Classical Greek Temple crowning the summit plateau!
      ctx.arch.templeRuin({
        cx: 84, y: 35, cz: 35,
        width: 24, depth: 26, colHeight: 16,
        mat: 'marble-warm', trimMat: 'marble-trim', reliefMat: 'marble-relief'
      });

      // Lone broken sentinel column beside the temple approach (Image 2 left accent!)
      ctx.arch.column({ cx: 68, y: 35, cz: 46, height: 9, radius: 1, mat: 'marble-warm', trimMat: 'marble-trim' });
      ctx.arch.column({ cx: 63, y: 35, cz: 42, height: 6, radius: 1, mat: 'marble-warm', trimMat: 'marble-trim' });

      // 2. Curved sweeping purple lavender beds hugging BOTH sides of the Acropolis ramp (Image 2!)
      const rampFrames = ctx.terrain.splineRoad({
        points: [
          [84, 104, 14],
          [81, 90, 19],
          [80, 76, 25],
          [83, 62, 31],
          [84, 52, 34]
        ],
        width: 0.1, mat: 'cobble-main', samplesPerSeg: 30, carveAbove: 0
      });
      const lavs = ['lav-deep', 'lav-mid', 'lav-light'];
      ctx.terrain.lavenderBed({
        frames: rampFrames, side: 1, offsetMin: 4.5, offsetMax: 11.5,
        startFrac: 0.14, endFrac: 0.88,
        hedgeMat: 'hedge-dark', flowerMats: lavs, wallMat: 'quay-stone'
      });
      ctx.terrain.lavenderBed({
        frames: rampFrames, side: -1, offsetMin: 4.5, offsetMax: 12.0,
        startFrac: 0.14, endFrac: 0.86,
        hedgeMat: 'hedge-dark', flowerMats: lavs, wallMat: 'quay-stone'
      });
    `
  },
  {
    layer: 'village-townhouses',
    seed: 4004,
    script: `
      // Rich Mediterranean architectural palette (Images 1, 2 & 4!)
      ctx.mat('stucco-white', { rgb: '#f2ece1', roughness: 0.91, jitter: 0.04, bevel: 0.42 });
      ctx.mat('stucco-ochre', { rgb: '#dfb263', roughness: 0.90, jitter: 0.055, bevel: 0.40 });
      ctx.mat('stucco-coral', { rgb: '#d4604a', roughness: 0.89, jitter: 0.055, bevel: 0.40 });
      ctx.mat('stucco-peach', { rgb: '#e49f73', roughness: 0.90, jitter: 0.05, bevel: 0.40 });
      ctx.mat('stucco-teal',  { rgb: '#5698a8', roughness: 0.88, jitter: 0.05, bevel: 0.40 });
      ctx.mat('stucco-sand',  { rgb: '#d8c3a2', roughness: 0.91, jitter: 0.05, bevel: 0.40 });

      ctx.mat('roof-terra',   { rgb: '#b84e2c', roughness: 0.86, jitter: 0.065, bevel: 0.48 });
      ctx.mat('roof-ridge',   { rgb: '#cf643c', roughness: 0.85, jitter: 0.055, bevel: 0.45 });
      ctx.mat('roof-dark',    { rgb: '#783424', roughness: 0.88, jitter: 0.055, bevel: 0.48 });
      ctx.mat('roof-slate',   { rgb: '#425563', roughness: 0.86, jitter: 0.05, bevel: 0.45 });

      ctx.mat('shutter-green',{ rgb: '#34683b', roughness: 0.82, jitter: 0.04, bevel: 0.25 });
      ctx.mat('shutter-wood', { rgb: '#5a3a26', roughness: 0.86, jitter: 0.045, bevel: 0.25 });
      ctx.mat('trim-cream',   { rgb: '#efe5d2', roughness: 0.88, jitter: 0.035, bevel: 0.35 });
      ctx.mat('plinth-stone', { rgb: '#988874', roughness: 0.93, jitter: 0.06, bevel: 0.45 });
      ctx.mat('win-dark',     { rgb: '#1f2329', roughness: 0.30, jitter: 0.02, bevel: 0.10 });
      ctx.mat('win-glow',     { rgb: '#ffd98a', roughness: 0.20, emissive: 1.9, jitter: 0.02, bevel: 0.0 });
      ctx.mat('awning-red',   { rgb: '#bd3b30', roughness: 0.86, jitter: 0.035, bevel: 0.20 });
      ctx.mat('awning-cream', { rgb: '#f4ebd8', roughness: 0.88, jitter: 0.03, bevel: 0.20 });

      const gFn = (x, z) => ctx.query.groundY(x, z);
      const placeHouse = (cfg) => {
        const cx = cfg.x + Math.floor(cfg.width / 2);
        const cz = cfg.z + Math.floor(cfg.depth / 2);
        const y = cfg.y ?? Math.max(11, gFn(cx, cz) + 1);
        ctx.arch.townhouse({
          ...cfg,
          y,
          trimMat: cfg.trimMat ?? 'trim-cream',
          plinthMat: 'plinth-stone',
          frameMat: cfg.frameMat ?? 'shutter-wood',
          glassMat: 'win-dark',
          glowGlassMat: 'win-glow',
          groundFn: gFn
        });
      };

      // === 1. "BELLEMONT ROW" — Iconic terraced ochre, coral, white & shopfront row along main street (Image 4!) ===
      placeHouse({
        x: 20, z: 103, width: 13, depth: 11, floors: 2, face: '+z', y: 14,
        wallMat: 'stucco-ochre', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green', terraceTop: true
      });
      placeHouse({
        x: 34, z: 102, width: 13, depth: 11, floors: 2, face: '+z', y: 14,
        wallMat: 'stucco-coral', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green', terraceTop: true
      });
      placeHouse({
        x: 48, z: 101, width: 13, depth: 11, floors: 2, face: '+z', y: 14,
        wallMat: 'stucco-white', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green', terraceTop: true
      });
      // Corner boutique shopfront with red/cream striped awning (kept clear of the Acropolis ramp sightline!)
      placeHouse({
        x: 62, z: 100, width: 12, depth: 11, floors: 2, face: '+z', y: 14,
        wallMat: 'stucco-coral', roofMat: 'roof-dark', roofTrimMat: 'roof-terra',
        shutterMat: 'shutter-green', shopAwningA: 'awning-red', shopAwningB: 'awning-cream'
      });

      // === 2. Whitewashed Mediterranean hillside villas flanking the Acropolis ramp (Image 2 right side!) ===
      placeHouse({
        x: 98, z: 79, width: 13, depth: 11, floors: 2, face: '-x', y: 21,
        wallMat: 'stucco-white', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood', terraceTop: true
      });
      placeHouse({
        x: 101, z: 65, width: 13, depth: 11, floors: 2, face: '-x', y: 26,
        wallMat: 'stucco-white', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });
      placeHouse({
        x: 106, z: 52, width: 12, depth: 10, floors: 2, face: '+z', y: 30,
        wallMat: 'stucco-white', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });
      placeHouse({
        x: 116, z: 72, width: 14, depth: 11, floors: 2, face: '+z', y: 22,
        wallMat: 'stucco-white', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green', terraceTop: true
      });

      // === 3. Western hillside colorful Tuscan neighborhood (Image 1 panorama!) ===
      placeHouse({
        x: 24, z: 80, width: 14, depth: 12, floors: 3, face: '+z', y: 18,
        wallMat: 'stucco-teal', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });
      placeHouse({
        x: 41, z: 76, width: 15, depth: 12, floors: 3, face: '+z', y: 19,
        wallMat: 'stucco-sand', roofMat: 'roof-slate', roofTrimMat: 'roof-dark',
        shutterMat: 'shutter-green'
      });
      placeHouse({
        x: 28, z: 58, width: 14, depth: 11, floors: 2, face: '+z', y: 24,
        wallMat: 'stucco-ochre', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green'
      });
      placeHouse({
        x: 47, z: 56, width: 13, depth: 11, floors: 2, face: '+x', y: 26,
        wallMat: 'stucco-peach', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });

      // === 4. Eastern & waterfront pastel quarter (Image 1 right side!) ===
      placeHouse({
        x: 102, z: 95, width: 14, depth: 11, floors: 2, face: '+z', y: 14,
        wallMat: 'stucco-ochre', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green', shopAwningA: 'awning-red', shopAwningB: 'awning-cream'
      });
      placeHouse({
        x: 119, z: 91, width: 13, depth: 11, floors: 3, face: '+z', y: 14,
        wallMat: 'stucco-teal', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });
      placeHouse({
        x: 124, z: 56, width: 14, depth: 11, floors: 2, face: '+z', y: 25,
        wallMat: 'stucco-coral', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green'
      });
      placeHouse({
        x: 139, z: 80, width: 13, depth: 11, floors: 2, face: '+x', y: 15,
        wallMat: 'stucco-sand', roofMat: 'roof-dark', roofTrimMat: 'roof-terra',
        shutterMat: 'shutter-green'
      });
      // Keep the south side of Bellemont Row (x=20..76, z=124..144) as a lush open waterfront park + market strip (Image 4!)
      placeHouse({
        x: 96, z: 121, width: 14, depth: 11, floors: 2, face: '+z', y: 12,
        wallMat: 'stucco-coral', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-wood'
      });
      placeHouse({
        x: 113, z: 116, width: 13, depth: 11, floors: 2, face: '+z', y: 12,
        wallMat: 'stucco-sand', roofMat: 'roof-terra', roofTrimMat: 'roof-ridge',
        shutterMat: 'shutter-green'
      });
    `
  },
  {
    layer: 'landmarks-and-stalls',
    seed: 5005,
    script: `
      ctx.mat('mill-stone',  { rgb: '#ccb89c', roughness: 0.92, jitter: 0.06, bevel: 0.42 });
      ctx.mat('timber-dark', { rgb: '#543824', roughness: 0.88, jitter: 0.05, bevel: 0.25 });
      ctx.mat('sail-canvas', { rgb: '#f0e4cd', roughness: 0.90, jitter: 0.035, bevel: 0.20 });
      ctx.mat('tower-brick', { rgb: '#a65336', roughness: 0.90, jitter: 0.065, bevel: 0.45 });
      ctx.mat('bronze-bell', { rgb: '#9c7d3c', roughness: 0.42, jitter: 0.03, bevel: 0.20 });
      ctx.mat('iron-lamp',   { rgb: '#26292e', roughness: 0.55, jitter: 0.02, bevel: 0.10 });
      ctx.mat('lamp-glow',   { rgb: '#ffe094', roughness: 0.15, emissive: 2.8, jitter: 0.01, bevel: 0.0 });
      ctx.mat('goods-gold',  { rgb: '#e3a734', roughness: 0.85, jitter: 0.05, bevel: 0.15 });
      ctx.mat('goods-berry', { rgb: '#b83c4c', roughness: 0.85, jitter: 0.05, bevel: 0.15 });
      ctx.mat('goods-teal',  { rgb: '#3d8794', roughness: 0.85, jitter: 0.05, bevel: 0.15 });

      const gY = (x, z) => Math.max(10, ctx.query.groundY(x, z));

      // 1. Iconic Mediterranean Stone Windmill overlooking the town plaza (Image 1 center!)
      const millY = gY(66, 82) + 1;
      ctx.arch.windmill({
        cx: 66, y: millY, cz: 82, radius: 5.5, height: 18,
        wallMat: 'mill-stone', trimMat: 'plinth-stone', roofMat: 'roof-terra',
        woodMat: 'timber-dark', sailMat: 'sail-canvas'
      });

      // 2. Tall Tuscan Brick Bell / Clock Tower anchoring the eastern skyline (Image 1 right!)
      const towerY = gY(144, 68) + 1;
      ctx.arch.bellTower({
        x: 140, y: towerY, z: 64, width: 9, height: 29,
        wallMat: 'tower-brick', trimMat: 'trim-cream', roofMat: 'roof-terra',
        bellMat: 'bronze-bell', glowMat: 'lamp-glow'
      });

      // 3. Charming market stalls & roadside park wooden fences along Bellemont Row & town square (Images 1 & 4!)
      ctx.arch.marketStall({
        x: 34, y: gY(36, 128) + 1, z: 127, face: '-z',
        woodMat: 'timber-dark', awningA: 'awning-red', awningB: 'awning-cream',
        goodsMats: ['goods-gold', 'goods-berry', 'goods-teal'], width: 6, depth: 4
      });
      // Rustic wooden garden fencing in the roadside Bellemont park
      for (let x = 44; x <= 60; x++) {
        const fy = gY(x, 129) + 1;
        if (x % 3 === 0) {
          ctx.set(x, fy, 129, 'timber-dark');
          ctx.set(x, fy + 1, 129, 'timber-dark');
        }
        ctx.set(x, fy + 1, 129, 'timber-dark');
      }
      ctx.arch.marketStall({
        x: 84, y: 15, z: 111, face: '+z',
        woodMat: 'timber-dark', awningA: 'awning-red', awningB: 'awning-cream',
        goodsMats: ['goods-berry', 'goods-gold', 'goods-teal'], width: 6, depth: 4
      });
      ctx.arch.marketStall({
        x: 73, y: 15, z: 112, face: '+z',
        woodMat: 'timber-dark', awningA: 'goods-teal', awningB: 'awning-cream',
        goodsMats: ['goods-gold', 'goods-teal', 'goods-berry'], width: 5, depth: 4
      });

      // 4. Warm glowing wrought-iron streetlamps lining Bellemont Row, waterfront & Acropolis ramp!
      const lampSpots = [
        [20, 117], [34, 115], [48, 114], [62, 113], [96, 114], [114, 110], [134, 102],
        [44, 146], [82, 142], [116, 134], [142, 116], [156, 94],
        [75, 92], [89, 86], [74, 72], [89, 64], [76, 53], [91, 53]
      ];
      for (const [lx, lz] of lampSpots) {
        const y = gY(lx, lz) + 1;
        ctx.arch.streetLamp({ x: lx, y, z: lz, postMat: 'iron-lamp', glowMat: 'lamp-glow', height: 7 });
      }
    `
  },
  {
    layer: 'foliage-and-lighting',
    seed: 6006,
    script: `
      ctx.mat('tree-trunk',   { rgb: '#5a4028', roughness: 0.94, jitter: 0.05, bevel: 0.18 });
      ctx.mat('olive-dark',   { rgb: '#495b24', roughness: 0.92, jitter: 0.06, bevel: 0.16 });
      ctx.mat('olive-mid',    { rgb: '#6a7e32', roughness: 0.90, jitter: 0.06, bevel: 0.16 });
      ctx.mat('olive-gold',   { rgb: '#98a142', roughness: 0.88, jitter: 0.06, bevel: 0.15 });
      ctx.mat('pine-dark',    { rgb: '#2d4726', roughness: 0.93, jitter: 0.055, bevel: 0.15 });
      ctx.mat('pine-mid',     { rgb: '#3e5e2e', roughness: 0.92, jitter: 0.055, bevel: 0.15 });
      ctx.mat('cyp-dark',     { rgb: '#384c20', roughness: 0.93, jitter: 0.05, bevel: 0.16 });
      ctx.mat('cyp-mid',      { rgb: '#4d6529', roughness: 0.91, jitter: 0.05, bevel: 0.16 });
      ctx.mat('vine-red',     { rgb: '#c23640', roughness: 0.84, jitter: 0.05, bevel: 0.15 });

      const olives = ['olive-dark', 'olive-mid', 'olive-gold'];
      const pines  = ['pine-dark', 'pine-mid', 'olive-dark'];
      const cyps   = ['cyp-dark', 'cyp-mid', 'olive-mid'];
      const gY = (x, z) => ctx.query.groundY(x, z);

      // 1. Lush golden-lit broadleaf trees lining Bellemont Row & waterfront parks (Image 4!)
      const broadleafSpots = [
        [17, 134, 13], [28, 134, 12], [58, 141, 12], [86, 134, 14], [134, 132, 13],
        [152, 118, 12], [18, 108, 14], [19, 92, 13], [60, 72, 12], [100, 44, 13],
        [64, 46, 12], [134, 46, 14], [156, 62, 14], [160, 78, 13]
      ];
      for (const [tx, tz, th] of broadleafSpots) {
        const y = gY(tx, tz);
        if (y >= 9) {
          ctx.flora.broadleaf({ x: tx, y: y + 1, z: tz, height: th, trunkMat: 'tree-trunk', leafMats: olives });
        }
      }

      // 2. Slender Mediterranean cypresses framing the Acropolis, Bellemont Row & squares (Images 1, 2, 4!)
      const cypressSpots = [
        [22, 131, 14], [32, 131, 12], [44, 126, 13], [72, 122, 14], [94, 118, 15],
        [114, 70, 15], [102, 50, 16], [118, 54, 14], [64, 58, 15], [56, 86, 14],
        [136, 94, 14], [148, 86, 15], [150, 56, 16], [36, 52, 15]
      ];
      for (const [cx, cz, ch] of cypressSpots) {
        const y = gY(cx, cz);
        if (y >= 9) {
          ctx.flora.cypress({ x: cx, y: y + 1, z: cz, height: ch, radius: 1.9, leafMats: cyps, trunkMat: 'tree-trunk' });
        }
      }

      // 3. Dense sunlit pine & broadleaf forest across the northern background ridge (Image 1 horizon!)
      for (let i = 0; i < 65; i++) {
        const fx = 6 + Math.floor(ctx.rng() * 180);
        const fz = 4 + Math.floor(ctx.rng() * 24);
        // Keep a small clear breathing pocket right behind the temple pediment so its silhouette pops cleanly!
        if (fx > 64 && fx < 104 && fz > 16) continue;
        const y = gY(fx, fz);
        if (y < 14) continue;
        if (ctx.rng() < 0.62) {
          ctx.flora.pine({ x: fx, y: y + 1, z: fz, height: 11 + Math.floor(ctx.rng() * 8), trunkMat: 'tree-trunk', leafMats: pines });
        } else {
          ctx.flora.broadleaf({ x: fx, y: y + 1, z: fz, height: 10 + Math.floor(ctx.rng() * 6), trunkMat: 'tree-trunk', leafMats: olives });
        }
      }

      // 4. Roadside bushes & climbing vines on the whitewashed Acropolis hillside villas (Image 2!)
      const bushSpots = [
        [27, 127], [38, 128], [50, 128], [76, 124], [92, 126], [108, 120], [126, 114], [142, 108]
      ];
      for (const [bx, bz] of bushSpots) {
        const y = gY(bx, bz);
        if (y >= 9) ctx.flora.bush({ x: bx, y: y + 1, z: bz, radius: 2.1, leafMats: olives });
      }
      ctx.flora.vine({
        points: [[98, 22, 82], [98, 27, 84], [98, 30, 88]],
        leafMats: cyps, flowerMats: ['vine-red'], spread: 1.1, flowerChance: 0.45
      });
      ctx.flora.vine({
        points: [[101, 27, 68], [101, 32, 70], [101, 35, 74]],
        leafMats: cyps, flowerMats: ['vine-red'], spread: 1.1, flowerChance: 0.48
      });
    `
  }
];

export async function buildMediterraneanTown(session: Session) {
  const opened = await session.openWorld({
    name: 'mediterranean-town',
    size: [192, 192, 96],
    seed: 42,
    fresh: true,
    scene: {
      preset: 'golden-hour',
      projection: 'perspective',
      sunAzimuth: -38,
      sunElevation: 21,
      fogDensity: 0.0024,
      bloomStrength: 0.72,
      aoStrength: 0.84,
      exposure: 1.04
    }
  });
  for (const item of MEDITERRANEAN_TOWN_LAYERS) {
    session.execLayer(item);
  }
  return opened;
}
