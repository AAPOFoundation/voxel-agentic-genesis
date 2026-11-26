import type { Session } from '../src/mcp/session.js';

export const BELLEMONT_STREET_LAYERS: { layer: string; seed: number; script: string }[] = [
  {
    layer: 'terrain-canal-street',
    seed: 701,
    script: `
      // Authentic sun-baked Mediterranean street & riverbank palette (dusty, natural, low-saturation!)
      ctx.mat('earth-bank',    { rgb: '#6f5c43', roughness: 0.96, jitter: 0.06, bevel: 0.14 });
      ctx.mat('grass-olive',   { rgb: '#6c7738', roughness: 0.94, jitter: 0.075, bevel: 0.16 });
      ctx.mat('grass-sun',     { rgb: '#848d44', roughness: 0.93, jitter: 0.07, bevel: 0.16 });
      ctx.mat('quay-stone',    { rgb: '#8f8474', roughness: 0.92, jitter: 0.065, bevel: 0.45 });
      ctx.mat('canal-water',   { rgb: '#293f47', roughness: 0.10, opacity: 0.72, jitter: 0.015, bevel: 0.0 });
      ctx.mat('street-paver',  { rgb: '#d2c5ae', roughness: 0.90, jitter: 0.055, bevel: 0.35 });
      ctx.mat('street-alt',    { rgb: '#c3b49b', roughness: 0.90, jitter: 0.06, bevel: 0.35 });
      ctx.mat('sidewalk',      { rgb: '#e0d5c1', roughness: 0.88, jitter: 0.04, bevel: 0.40 });
      ctx.mat('dirt-path',     { rgb: '#8a6c4b', roughness: 0.95, jitter: 0.07, bevel: 0.22 });
      ctx.mat('dirt-edge',     { rgb: '#785e41', roughness: 0.96, jitter: 0.06, bevel: 0.20 });

      const WATER_Y = 5;

      // 1. Gently sculpted hillside town shelf (y=11) stepping down to a curving canal on bottom-left (Image 4!)
      ctx.terrain.sculptHillside({
        x1: 0, z1: 0, x2: 167, z2: 143,
        waterY: WATER_Y,
        fillMat: 'earth-bank',
        topMat: 'grass-olive',
        slopeMat: 'quay-stone',
        waterMat: 'canal-water',
        seabedMat: 'earth-bank',
        heightFn: (x, z) => {
          // Curving riverbank cutting across lower-left quadrant
          const riverEdgeZ = 104 + (x - 20) * 0.42 + Math.sin(x * 0.04) * 5;
          if (z > riverEdgeZ) {
            const d = z - riverEdgeZ;
            if (d > 10) return 2;
            return Math.max(2, Math.round(10 - d * 0.85));
          }
          // Gentle grass slope rising from riverbank (y=9..10) up to main town street shelf (y=11)
          if (z > 84) {
            const t = (z - 84) / Math.max(1, riverEdgeZ - 84);
            return Math.round(11 - t * 2.2 + ctx.noise2D(x * 0.06, z * 0.06) * 0.6);
          }
          // Slight terraced rise behind Bellemont Row for lush background garden depth
          if (z < 36) {
            return Math.round(12 + (36 - z) * 0.14 + ctx.noise2D(x * 0.04, z * 0.04) * 1.2);
          }
          return 11;
        }
      });

      // 2. Curved stone embankment wall along the canal edge
      for (let x = 0; x < 168; x++) {
        const riverEdgeZ = Math.round(104 + (x - 20) * 0.42 + Math.sin(x * 0.04) * 5);
        for (let dz = -1; dz <= 1; dz++) {
          const z = riverEdgeZ + dz;
          if (z < 0 || z >= 144) continue;
          for (let y = 3; y <= 9; y++) ctx.set(x, y, z, 'quay-stone');
        }
      }

      // 3. Wide pale sandstone cobblestone boulevard curving cleanly past Bellemont Row (Image 4!)
      ctx.terrain.splineRoad({
        points: [
          [6, 30, 12],
          [11, 56, 11],
          [24, 72, 11],
          [56, 75, 11],
          [94, 76, 11],
          [134, 80, 11],
          [165, 84, 11]
        ],
        width: 13.5,
        mat: 'street-paver',
        cobbleAltMat: 'street-alt',
        borderMat: 'sidewalk',
        wallMat: 'quay-stone',
        samplesPerSeg: 36,
        carveAbove: 10
      });

      // 4. Raised pale limestone sidewalk shelf right along the fronts of Bellemont Row (z=62..68, y=12)
      ctx.prim.box(18, 12, 62, 132, 12, 67, 'sidewalk');

      // 5. Secondary curved warm dirt park footpath winding along the grassy embankment (Image 4 bottom-left!)
      ctx.terrain.splineRoad({
        points: [
          [4, 72, 10],
          [16, 86, 10],
          [34, 102, 10],
          [58, 114, 10],
          [88, 124, 9],
          [124, 134, 9]
        ],
        width: 4.5,
        mat: 'dirt-path',
        cobbleAltMat: 'dirt-edge',
        wallMat: 'earth-bank',
        samplesPerSeg: 30,
        carveAbove: 4
      });
    `
  },
  {
    layer: 'bellemont-architecture',
    seed: 702,
    script: `
      // Authentic sun-baked dusty Mediterranean architectural palette (calibrated directly to Image 4!)
      ctx.mat('stucco-ochre',  { rgb: '#d7a85b', roughness: 0.92, jitter: 0.055, bevel: 0.30 });
      ctx.mat('stucco-coral',  { rgb: '#ce614b', roughness: 0.91, jitter: 0.055, bevel: 0.30 });
      ctx.mat('stucco-white',  { rgb: '#ece4d5', roughness: 0.92, jitter: 0.042, bevel: 0.32 });
      ctx.mat('stucco-shop',   { rgb: '#c55741', roughness: 0.91, jitter: 0.055, bevel: 0.30 });
      ctx.mat('stucco-sand',   { rgb: '#d8cbb4', roughness: 0.92, jitter: 0.05, bevel: 0.32 });
      ctx.mat('coping-cream',  { rgb: '#e3d5be', roughness: 0.90, jitter: 0.04, bevel: 0.35 });
      ctx.mat('plinth-stone',  { rgb: '#9d907c', roughness: 0.93, jitter: 0.06, bevel: 0.42 });

      // Mottled terracotta barrel-tile roofs (warm dusty clay, NEVER flat neon orange!)
      ctx.mat('tile-clay',     { rgb: '#b85637', roughness: 0.86, jitter: 0.06, bevel: 0.42 });
      ctx.mat('tile-sun',      { rgb: '#cc6c48', roughness: 0.85, jitter: 0.055, bevel: 0.40 });
      ctx.mat('tile-aged',     { rgb: '#984229', roughness: 0.88, jitter: 0.06, bevel: 0.42 });

      // Deep espresso/chocolate barrel-tile roof for the corner boutique shopfront (Image 4!)
      ctx.mat('tile-choco-a',  { rgb: '#543121', roughness: 0.86, jitter: 0.06, bevel: 0.44 });
      ctx.mat('tile-choco-b',  { rgb: '#6b402c', roughness: 0.85, jitter: 0.055, bevel: 0.42 });
      ctx.mat('tile-choco-c',  { rgb: '#3f2418', roughness: 0.88, jitter: 0.05, bevel: 0.44 });

      // Olive-green shutters, deep forest boutique trim, warm cedar doors, dark glass, warm amber glow
      ctx.mat('shutter-olive', { rgb: '#3f693b', roughness: 0.84, jitter: 0.04, bevel: 0.24 });
      ctx.mat('shop-green',    { rgb: '#2d4d32', roughness: 0.86, jitter: 0.04, bevel: 0.26 });
      ctx.mat('wood-cedar',    { rgb: '#7d4d2d', roughness: 0.88, jitter: 0.05, bevel: 0.26 });
      ctx.mat('wood-dark',     { rgb: '#4d3221', roughness: 0.90, jitter: 0.05, bevel: 0.22 });
      ctx.mat('win-interior',  { rgb: '#242220', roughness: 0.30, jitter: 0.02, bevel: 0.08 });
      ctx.mat('iron-charcoal', { rgb: '#242322', roughness: 0.55, jitter: 0.02, bevel: 0.12 });
      ctx.mat('amber-glow',    { rgb: '#ffbe55', roughness: 0.15, emissive: 2.2, jitter: 0.01, bevel: 0.0 });
      ctx.mat('sign-teal',     { rgb: '#5ca3a1', roughness: 0.78, jitter: 0.03, bevel: 0.20 });
      ctx.mat('cloth-plum',    { rgb: '#783c52', roughness: 0.88, jitter: 0.04, bevel: 0.15 });
      ctx.mat('cloth-cream',   { rgb: '#e8dcc8', roughness: 0.90, jitter: 0.04, bevel: 0.15 });
      ctx.mat('cloth-ochre',   { rgb: '#cfa04e', roughness: 0.88, jitter: 0.04, bevel: 0.15 });

      const gFn = (x, z) => ctx.query.groundY(x, z);

      // 1. Warm Honey-Ochre Terraced Townhouse (left of Bellemont Row, 20 wide x 22 deep x 27 tall!)
      ctx.arch.mediterraneanHouse({
        x: 21, y: 12, z: 41, width: 20, depth: 22, face: '+z', variant: 'terrace-row',
        wallMat: 'stucco-ochre', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-clay', roofB: 'tile-sun', roofC: 'tile-aged',
        shutterMat: 'shutter-olive', woodMat: 'wood-cedar', glassMat: 'win-interior',
        glowMat: 'amber-glow', ironMat: 'iron-charcoal', macroSconce: false, groundFn: gFn
      });

      // 2. Dusty Coral-Terracotta Terraced Townhouse (center of Bellemont Row)
      ctx.arch.mediterraneanHouse({
        x: 42, y: 12, z: 41, width: 20, depth: 22, face: '+z', variant: 'terrace-row',
        wallMat: 'stucco-coral', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-clay', roofB: 'tile-sun', roofC: 'tile-aged',
        shutterMat: 'shutter-olive', woodMat: 'wood-cedar', glassMat: 'win-interior',
        glowMat: 'amber-glow', ironMat: 'iron-charcoal', macroSconce: false, groundFn: gFn
      });

      // 3. Sunlit Warm Chalky White Terraced Townhouse (right-center of Bellemont Row, crisp vast sunlit side wall!)
      ctx.arch.mediterraneanHouse({
        x: 63, y: 12, z: 41, width: 20, depth: 22, face: '+z', variant: 'terrace-row',
        wallMat: 'stucco-white', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-clay', roofB: 'tile-sun', roofC: 'tile-aged',
        shutterMat: 'shutter-olive', woodMat: 'wood-cedar', glassMat: 'win-interior',
        glowMat: 'amber-glow', ironMat: 'iron-charcoal', macroSconce: false, groundFn: gFn
      });

      // 4. Corner Boutique Shopfront with Dark Chocolate Barrel-Tile Roof, Green Storefront & Teal Sign (Image 4 right!)
      ctx.arch.mediterraneanHouse({
        x: 91, y: 12, z: 45, width: 22, depth: 20, face: '+z', variant: 'shopfront',
        wallMat: 'stucco-shop', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-choco-a', roofB: 'tile-choco-b', roofC: 'tile-choco-c',
        shutterMat: 'shutter-olive', shopTrimMat: 'shop-green', woodMat: 'wood-dark',
        glassMat: 'win-interior', glowMat: 'amber-glow', ironMat: 'iron-charcoal',
        signMat: 'sign-teal', rackMats: ['cloth-plum', 'cloth-cream', 'cloth-ochre'],
        groundFn: gFn
      });

      // 5. Partial tall background sandstone townhouse framing the far-right & rear edges cleanly
      ctx.arch.mediterraneanHouse({
        x: 124, y: 13, z: 26, width: 22, depth: 20, face: '+z', variant: 'full-villa',
        wallMat: 'stucco-sand', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-clay', roofB: 'tile-sun', roofC: 'tile-aged',
        shutterMat: 'shutter-olive', woodMat: 'wood-cedar', glassMat: 'win-interior',
        glowMat: 'amber-glow', ironMat: 'iron-charcoal', groundFn: gFn
      });
      ctx.arch.mediterraneanHouse({
        x: 34, y: 14, z: 12, width: 22, depth: 18, face: '+z', variant: 'full-villa',
        wallMat: 'stucco-sand', copingMat: 'coping-cream', plinthMat: 'plinth-stone',
        roofA: 'tile-clay', roofB: 'tile-sun', roofC: 'tile-aged',
        shutterMat: 'shutter-olive', woodMat: 'wood-cedar', glassMat: 'win-interior',
        glowMat: 'amber-glow', ironMat: 'iron-charcoal', groundFn: gFn
      });
    `
  },
  {
    layer: 'streetlife-and-props',
    seed: 703,
    script: `
      ctx.mat('awning-red',   { rgb: '#9e3528', roughness: 0.88, jitter: 0.04, bevel: 0.22 });
      ctx.mat('awning-cream', { rgb: '#ebe1cc', roughness: 0.90, jitter: 0.035, bevel: 0.22 });
      ctx.mat('crate-wood',   { rgb: '#754c2e', roughness: 0.92, jitter: 0.05, bevel: 0.24 });
      ctx.mat('pot-clay',     { rgb: '#b55e34', roughness: 0.88, jitter: 0.05, bevel: 0.25 });
      ctx.mat('box-leaf',     { rgb: '#47692c', roughness: 0.92, jitter: 0.06, bevel: 0.15 });
      ctx.mat('box-leaf2',    { rgb: '#66873a', roughness: 0.90, jitter: 0.06, bevel: 0.15 });
      ctx.mat('box-bloom',    { rgb: '#d95472', roughness: 0.84, jitter: 0.05, bevel: 0.14 });
      ctx.mat('box-bloom2',   { rgb: '#f0a64d', roughness: 0.84, jitter: 0.05, bevel: 0.14 });

      const gY = (x, z) => Math.max(9, ctx.query.groundY(x, z));

      // Register crisp 4x-resolution micro-voxel architectural props (~6-8cm per micro-voxel!)
      ctx.micro.presets.ornateStreetLamp('micro-lamp', { postMat: 'iron-charcoal', glowMat: 'amber-glow' });
      ctx.micro.presets.wallSconce('micro-sconce', { postMat: 'iron-charcoal', glowMat: 'amber-glow' });
      ctx.micro.presets.parkBench('micro-bench', { woodMat: 'crate-wood', ironMat: 'iron-charcoal' });
      ctx.micro.presets.clothingRack('micro-rack', {
        woodMat: 'wood-dark',
        garmentMats: ['cloth-plum', 'cloth-cream', 'cloth-ochre', 'sign-teal']
      });
      ctx.micro.presets.flowerBox('micro-flowerbox', {
        potMat: 'pot-clay', leafMats: ['box-leaf', 'box-leaf2'], flowerMats: ['box-bloom', 'box-bloom2']
      });
      ctx.micro.presets.pottedUrn('micro-urn', {
        potMat: 'pot-clay', leafMats: ['box-leaf', 'box-leaf2'], flowerMats: ['box-bloom']
      });
      ctx.micro.presets.splitRailFence('micro-fence', { woodMat: 'crate-wood' });

      // 1. Ornate 0.28x-scale wrought-iron streetlamps + warm local point lights casting golden pools on cobblestones!
      for (const [lx, lz] of [[21.5, 66.5], [42.5, 66.5], [63.5, 66.5], [85.5, 66.5], [114.5, 67.5], [13.5, 52.5]]) {
        const y = gY(lx, lz) + 1;
        ctx.micro.place('micro-lamp', lx, y, lz, { scale: 0.28, yawDeg: 0 });
        ctx.light(lx, y + 8.6, lz, { color: '#ffb95c', intensity: 1.75, radius: 17 });
      }

      // 2. Delicate curved iron wall sconces + warm doorway pools + terracotta urns beside each Bellemont Row door
      for (const houseX of [21, 42, 63]) {
        const doorX = houseX + 12;
        ctx.micro.place('micro-sconce', doorX - 0.5, 16.0, 63.0, { scale: 0.28, yawDeg: 0, pivot: [3, 0, 0] });
        ctx.light(doorX - 0.5, 17.2, 64.2, { color: '#ffbe66', intensity: 1.15, radius: 10 });
        // Terracotta olive urns framing doorway
        ctx.micro.place('micro-urn', houseX + 16.5, 13, 64.2, { scale: 0.27, yawDeg: houseX * 7 });
        // Fine micro-voxel flower boxes tucked cleanly beneath upper windows!
        ctx.micro.place('micro-flowerbox', houseX + 5.0, 20.6, 63.5, { scale: 0.26, yawDeg: 0 });
        ctx.micro.place('micro-flowerbox', houseX + 14.0, 20.6, 63.5, { scale: 0.26, yawDeg: 0 });
      }

      // 3. Warm boutique storefront interior pools + angled outdoor micro-voxel clothing racks (Image 4!)
      ctx.light(98, 17, 67, { color: '#ffc26e', intensity: 1.65, radius: 15 });
      ctx.light(108, 17, 67, { color: '#ffc26e', intensity: 1.65, radius: 15 });
      ctx.micro.place('micro-rack', 87.5, 13, 62.5, { scale: 0.30, yawDeg: 18 });
      ctx.micro.place('micro-rack', 95.5, 13, 66.2, { scale: 0.28, yawDeg: -8 });
      ctx.micro.place('micro-urn', 112.2, 13, 65.5, { scale: 0.28, yawDeg: 35 });

      // 4. Charming red-and-cream striped park market kiosk (Image 4 lower-left park!)
      ctx.arch.marketStall({
        x: 42, y: gY(45, 93) + 1, z: 91, face: '+z',
        woodMat: 'crate-wood', awningA: 'awning-red', awningB: 'awning-cream',
        goodsMats: ['cloth-ochre', 'cloth-plum', 'cloth-cream'], width: 8, depth: 5
      });

      // 5. Smoothly angled micro-voxel split-rail wooden fencing curving naturally through the park!
      for (let i = 0; i < 5; i++) {
        const fx = 55 + i * 5.0;
        const fz = 92 + i * 1.15;
        ctx.micro.place('micro-fence', fx, gY(fx, fz) + 1, fz, { scale: 0.32, yawDeg: -13 });
      }

      // 6. Rotated timber & iron park benches hugging the curving riverbank footpath (Image 4!)
      ctx.micro.place('micro-bench', 24.5, gY(24, 87) + 1, 87.0, { scale: 0.30, yawDeg: -32 });
      ctx.micro.place('micro-bench', 74.0, gY(74, 108) + 1, 108.0, { scale: 0.30, yawDeg: -18 });
    `
  },
  {
    layer: 'mediterranean-foliage',
    seed: 704,
    script: `
      // Sun-drenched olive, cypress, and warm poplar foliage palette at seamless 0.5x octave scale!
      ctx.mat('bark',       { rgb: '#5a432c', roughness: 0.94, jitter: 0.055, bevel: 0.20 });
      ctx.mat('leaf-deep',  { rgb: '#3e4d23', roughness: 0.93, jitter: 0.06, bevel: 0.16 });
      ctx.mat('leaf-olive', { rgb: '#5f7031', roughness: 0.91, jitter: 0.065, bevel: 0.16 });
      ctx.mat('leaf-sun',   { rgb: '#8b9944', roughness: 0.90, jitter: 0.06, bevel: 0.14 });
      ctx.mat('leaf-gold',  { rgb: '#b4b856', roughness: 0.88, jitter: 0.055, bevel: 0.14 });

      const parkGreens = ['leaf-deep', 'leaf-olive', 'leaf-sun'];
      const tallCanopy = ['leaf-olive', 'leaf-sun', 'leaf-gold'];
      const gY = (x, z) => ctx.query.groundY(x, z);

      // Define 0.5x-octave fine GPU-instanced Mediterranean trees & shrubs (zero mixel clash with 0.28x lamps!)
      ctx.micro.presets.cypressTree('micro-cypress-a', { trunkMat: 'bark', leafMats: parkGreens, height: 36, radius: 4.6 });
      ctx.micro.presets.cypressTree('micro-cypress-b', { trunkMat: 'bark', leafMats: parkGreens, height: 32, radius: 4.2 });
      ctx.micro.presets.oliveTree('micro-olive-a', { trunkMat: 'bark', leafMats: tallCanopy, height: 42, canopyRadius: 11.5 });
      ctx.micro.presets.oliveTree('micro-olive-b', { trunkMat: 'bark', leafMats: parkGreens, height: 34, canopyRadius: 9.5 });
      ctx.micro.presets.bushCluster('micro-bush', { leafMats: parkGreens });

      // 1. Sculpted 0.5x-scale Mediterranean cypresses lining the riverbank & curved roadside park (Image 4!)
      const parkCypress = [
        [24, 96, 0.52, 12, 'micro-cypress-a'],
        [34, 88, 0.48, 74, 'micro-cypress-b'],
        [52, 86, 0.54, 145, 'micro-cypress-a'],
        [61, 96, 0.48, 220, 'micro-cypress-b'],
        [78, 102, 0.52, 305, 'micro-cypress-a'],
        [98, 96, 0.48, 40, 'micro-cypress-b'],
        [15, 76, 0.50, 190, 'micro-cypress-a']
      ];
      for (const [cx, cz, sc, yaw, name] of parkCypress) {
        const y = gY(cx, cz);
        if (y >= 8) {
          ctx.micro.place(name, cx, y + 0.8, cz, { scale: sc, yawDeg: yaw });
        }
      }

      // 2. Lush tall 0.55x-0.68x sunlit olive/poplar canopy rising cleanly behind Bellemont Row (Image 4!)
      const backTrees = [
        [6, 12, 0.62, 25, 'micro-olive-a'], [14, 24, 0.64, 95, 'micro-olive-a'],
        [26, 28, 0.58, 170, 'micro-olive-b'], [44, 18, 0.64, 240, 'micro-olive-a'],
        [58, 24, 0.66, 310, 'micro-olive-a'], [76, 22, 0.68, 55, 'micro-olive-a'],
        [96, 24, 0.72, 130, 'micro-olive-a'], [112, 22, 0.68, 215, 'micro-olive-a'],
        [136, 16, 0.66, 285, 'micro-olive-a'], [150, 44, 0.62, 40, 'micro-olive-a'],
        [148, 62, 0.58, 160, 'micro-olive-b'], [6, 42, 0.54, 210, 'micro-olive-b'],
        [8, 62, 0.50, 80, 'micro-olive-b']
      ];
      for (const [tx, tz, sc, yaw, name] of backTrees) {
        const y = gY(tx, tz);
        if (y >= 10) {
          ctx.micro.place(name, tx, y + 0.8, tz, { scale: sc, yawDeg: yaw });
        }
      }

      // 3. Fine 0.5x roadside bushes & garden shrubs (instanced in 1 GPU draw call!)
      const bushes = [
        [36, 98, 0.50, 15], [48, 97, 0.54, 85], [66, 91, 0.48, 155], [72, 95, 0.56, 230],
        [86, 90, 0.50, 300], [93, 92, 0.52, 45], [108, 92, 0.56, 120], [122, 96, 0.52, 200],
        [18, 92, 0.50, 270], [28, 104, 0.48, 330], [87, 56, 0.45, 60]
      ];
      for (const [bx, bz, sc, yaw] of bushes) {
        const y = gY(bx, bz);
        if (y >= 8) {
          ctx.micro.place('micro-bush', bx, y + 0.8, bz, { scale: sc, yawDeg: yaw });
        }
      }
    `
  }
];

export async function buildBellemontStreet(session: Session) {
  const opened = await session.openWorld({
    name: 'bellemont-street',
    size: [168, 144, 84],
    seed: 19,
    fresh: true,
    scene: {
      preset: 'mediterranean-gold',
      projection: 'perspective',
      sunAzimuth: -54,
      sunElevation: 27,
      fogDensity: 0.0011,
      bloomStrength: 0.40,
      aoStrength: 0.82,
      dofStrength: 0.28,
      exposure: 1.02
    }
  });
  for (const item of BELLEMONT_STREET_LAYERS) {
    session.execLayer(item);
  }
  return opened;
}
