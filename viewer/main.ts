import type { CameraSpec, LightingPresetName, PinNote, SceneConfig, WorldWireDelta, WorldWireState } from '../src/core/types.js';
import { createSceneConfig } from '../src/core/presets.js';
import { resolveCameraSpec } from './gl/camera.js';
import { pickVoxel, type PickHit } from './gl/pick.js';
import { VoxelGLRenderer } from './gl/renderer.js';

declare global {
  interface Window {
    __VAG_HEADLESS__?: boolean;
    __VAG_STATIC_STATE__?: WorldWireState;
    __VAG_READY__?: boolean;
    __VAG_REV__?: number;
    __VAG_LOAD__?: (state: WorldWireState) => void;
    __VAG_SET_SCENE__?: (scene: SceneConfig) => void;
    __VAG_CAPTURE__?: (spec?: CameraSpec) => string;
  }
}

const params = new URLSearchParams(location.search);
const isHeadless = Boolean(window.__VAG_HEADLESS__) || params.get('headless') === '1';
const isStaticExport = Boolean(window.__VAG_STATIC_STATE__);
if (isHeadless) document.body.classList.add('headless');

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const worldNameEl = document.getElementById('world-name')!;
const worldStatsEl = document.getElementById('world-stats')!;
const presetSelect = document.getElementById('preset-select') as HTMLSelectElement;
const projBtn = document.getElementById('proj-btn') as HTMLButtonElement;
const turntableBtn = document.getElementById('turntable-btn') as HTMLButtonElement | null;
const followBtn = document.getElementById('follow-btn') as HTMLButtonElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;
const exportGlbBtn = document.getElementById('export-glb-btn') as HTMLButtonElement;
const exportVoxBtn = document.getElementById('export-vox-btn') as HTMLButtonElement;
const exportHtmlBtn = document.getElementById('export-html-btn') as HTMLButtonElement;
const layersPanel = document.getElementById('layers-panel')!;
const pickReadout = document.getElementById('pick-readout')!;
const pinForm = document.getElementById('pin-form') as HTMLFormElement;
const pinNoteInput = document.getElementById('pin-note-input') as HTMLInputElement;
const pinsList = document.getElementById('pins-list')!;
const pinsOverlay = document.getElementById('pins-overlay')!;
const titleCardEl = document.getElementById('title-card');
const titleCardMainEl = document.getElementById('title-card-main');
const titleCardSubEl = document.getElementById('title-card-sub');

const renderer = new VoxelGLRenderer(canvas);
let currentState: WorldWireState | null = null;
let selectedHit: PickHit | null = null;
let activePins: PinNote[] = [];
let followAgent = true;
let turntable = false;
let lastFrameTs = 0;
let needsRedraw = true;

function resize(): void {
  const dpr = isHeadless ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    needsRedraw = true;
  }
}

function updateHud(state: WorldWireState): void {
  if (titleCardEl && titleCardMainEl && titleCardSubEl) {
    if (state.scene.titleCard?.title) {
      titleCardMainEl.textContent = state.scene.titleCard.title;
      titleCardSubEl.textContent = state.scene.titleCard.subtitle ?? '';
      titleCardEl.classList.remove('hidden');
    } else {
      titleCardEl.classList.add('hidden');
    }
  }
  if (isHeadless) return;
  worldNameEl.textContent = state.config.name;
  worldStatsEl.textContent =
    `${state.totalVoxels.toLocaleString()} voxels · ${state.layers.length} layers · rev ${state.rev}`;
  presetSelect.value = state.scene.preset;
  projBtn.textContent = renderer.camera.projection === 'isometric' ? 'Cam: Isometric' : 'Cam: Perspective';
  layersPanel.innerHTML = '';
  for (const layer of state.layers) {
    const row = document.createElement('div');
    row.className = 'layer-row';
    const name = document.createElement('span');
    name.textContent = (layer.visible ? '● ' : '○ ') + layer.name;
    const count = document.createElement('span');
    count.className = 'count';
    const parts: string[] = [];
    if (layer.voxels > 0) parts.push(layer.voxels.toLocaleString());
    if ((layer.microInstances ?? 0) > 0) parts.push(`${layer.microInstances} props`);
    if ((layer.lights ?? 0) > 0) parts.push(`${layer.lights} lights`);
    count.textContent = parts.length > 0 ? parts.join(' · ') : '0';
    row.append(name, count);
    layersPanel.appendChild(row);
  }
}

function applyState(state: WorldWireState, resetCamera: boolean): void {
  currentState = state;
  renderer.loadWorld(state, resetCamera);
  window.__VAG_REV__ = state.rev;
  updateHud(state);
  needsRedraw = true;
}

async function fetchState(resetCamera = false): Promise<void> {
  const res = await fetch('/api/state');
  if (!res.ok) return;
  const data = (await res.json()) as WorldWireState | null;
  if (!data) return;
  applyState(data, resetCamera || !currentState);
}

// Expose deterministic capture API for headless Chromium fallback
window.__VAG_LOAD__ = (state: WorldWireState) => {
  applyState(state, true);
  renderer.render();
};
window.__VAG_SET_SCENE__ = (scene: SceneConfig) => {
  if (!currentState) return;
  currentState = { ...currentState, scene };
  renderer.updateScene(scene);
};
window.__VAG_CAPTURE__ = (spec?: CameraSpec) => {
  if (!currentState) throw new Error('No world loaded in viewer.');
  return renderer.capturePngDataUrl(spec);
};
window.__VAG_READY__ = true;

// Orbit, pan, zoom + click-to-pick controls
let dragging = false;
let panning = false;
let downX = 0;
let downY = 0;
let downButton = 0;
let lastX = 0;
let lastY = 0;

function renderPickReadout(hit: PickHit | null): void {
  if (isHeadless) return;
  selectedHit = hit;
  renderer.selectedVoxel = hit ? [hit.x, hit.y, hit.z] : null;
  needsRedraw = true;
  if (!hit || !currentState) {
    pickReadout.classList.add('hidden');
    pinForm.classList.add('hidden');
    return;
  }
  const mat = currentState.materials.find(m => m.id === hit.matId);
  const rgb = mat ? `rgb(${mat.rgb[0]},${mat.rgb[1]},${mat.rgb[2]})` : '#888';
  pickReadout.innerHTML = '';
  const swatch = document.createElement('span');
  swatch.className = 'pick-swatch';
  swatch.style.background = rgb;
  const info = document.createElement('span');
  info.textContent = `[${hit.x}, ${hit.y}, ${hit.z}] · ${mat?.name ?? `#${hit.matId}`} · n=(${hit.normal.join(',')})`;
  pickReadout.append(swatch, info);
  pickReadout.classList.remove('hidden');
  if (!isStaticExport) {
    pinForm.classList.remove('hidden');
    pinNoteInput.focus();
  }
}

function updatePinOverlayPositions(): void {
  if (isHeadless) return;
  if (!currentState || activePins.length === 0) {
    if (pinsOverlay.childElementCount > 0) pinsOverlay.innerHTML = '';
    return;
  }
  // Ensure one badge DOM node per pin
  while (pinsOverlay.childElementCount > activePins.length) {
    pinsOverlay.lastElementChild?.remove();
  }
  for (let i = 0; i < activePins.length; i++) {
    const pin = activePins[i];
    let el = pinsOverlay.children[i] as HTMLElement | undefined;
    if (!el) {
      el = document.createElement('div');
      el.className = 'pin-marker';
      pinsOverlay.appendChild(el);
    }
    const label = pin.note.length > 26 ? pin.note.slice(0, 25) + '…' : pin.note;
    el.textContent = `#${i + 1} ${label}`;
    const proj = renderer.projectWorldToCss([pin.pos[0] + 0.5, pin.pos[1] + 1.15, pin.pos[2] + 0.5]);
    if (proj.visible) {
      el.style.display = 'block';
      el.style.left = `${proj.x.toFixed(1)}px`;
      el.style.top = `${proj.y.toFixed(1)}px`;
    } else {
      el.style.display = 'none';
    }
  }
}

function renderPinsList(pins: PinNote[]): void {
  if (isHeadless) return;
  activePins = pins;
  pinsList.innerHTML = '';
  for (let i = 0; i < pins.length; i++) {
    const p = pins[i];
    const item = document.createElement('div');
    item.className = 'pin-item';
    const meta = document.createElement('div');
    meta.className = 'pin-meta';
    meta.textContent = `#${i + 1} [${p.pos.join(', ')}] ${p.layer ?? 'world'} · ${p.material ?? 'air'}`;
    const note = document.createElement('div');
    note.textContent = p.note;
    item.append(meta, note);
    pinsList.appendChild(item);
  }
  if (pins.length > 0) {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'pins-clear-btn';
    clearBtn.textContent = `Clear pins (${pins.length})`;
    clearBtn.addEventListener('click', async () => {
      await fetch('/api/pins', { method: 'DELETE' });
      renderPinsList([]);
    });
    pinsList.appendChild(clearBtn);
  }
  updatePinOverlayPositions();
}

async function fetchPins(): Promise<void> {
  try {
    const res = await fetch('/api/pins');
    if (!res.ok) return;
    const data = (await res.json()) as { pins: PinNote[] };
    renderPinsList(data.pins ?? []);
  } catch {
    // Ignore when server has no pins endpoint
  }
}

canvas.addEventListener('pointerdown', e => {
  if (turntable) {
    turntable = false;
    turntableBtn?.classList.remove('active');
    if (turntableBtn) turntableBtn.textContent = 'Turntable';
  }
  dragging = true;
  panning = e.button === 2 || e.shiftKey;
  downX = e.clientX;
  downY = e.clientY;
  downButton = e.button;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  const cam = renderer.camera;
  if (panning) {
    const scale = cam.projection === 'isometric' ? (cam.orthoHalfHeight * 2) / Math.max(1, window.innerHeight) : cam.distance * 0.0018;
    const rx = Math.cos(cam.yaw);
    const rz = -Math.sin(cam.yaw);
    cam.target[0] -= dx * scale * rx;
    cam.target[2] -= dx * scale * rz;
    cam.target[1] += dy * scale;
  } else {
    cam.yaw -= dx * 0.007;
    cam.pitch = Math.max(-1.45, Math.min(1.48, cam.pitch + dy * 0.007));
  }
  needsRedraw = true;
});

canvas.addEventListener('pointerup', e => {
  const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
  dragging = false;
  if (!isHeadless && downButton === 0 && !e.shiftKey && moved < 5 && renderer.store) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const hit = pickVoxel(
      renderer.store,
      renderer.camera,
      canvas.width,
      canvas.height,
      (e.clientX - rect.left) * scaleX,
      (e.clientY - rect.top) * scaleY
    );
    renderPickReadout(hit);
  }
});

pinForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (!selectedHit) return;
  const note = pinNoteInput.value.trim() || 'Inspect this voxel';
  const res = await fetch('/api/pins', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      pos: [selectedHit.x, selectedHit.y, selectedHit.z],
      normal: selectedHit.normal,
      note
    })
  });
  if (res.ok) {
    const data = (await res.json()) as { pins: PinNote[] };
    pinNoteInput.value = '';
    renderPinsList(data.pins ?? activePins);
  }
});

exportGlbBtn.addEventListener('click', () => {
  window.location.href = '/api/export?format=glb';
});
exportVoxBtn.addEventListener('click', () => {
  window.location.href = '/api/export?format=vox';
});
exportHtmlBtn.addEventListener('click', () => {
  window.location.href = '/api/export?format=html';
});

canvas.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    renderer.camera.distance = Math.max(8, Math.min(1200, renderer.camera.distance * factor));
    renderer.camera.orthoHalfHeight = Math.max(4, Math.min(400, renderer.camera.orthoHalfHeight * factor));
    needsRedraw = true;
  },
  { passive: false }
);

presetSelect.addEventListener('change', () => {
  if (!currentState) return;
  const preset = presetSelect.value as LightingPresetName;
  renderer.scene = createSceneConfig(preset, { projection: renderer.camera.projection });
  needsRedraw = true;
});

projBtn.addEventListener('click', () => {
  renderer.camera.projection = renderer.camera.projection === 'isometric' ? 'perspective' : 'isometric';
  projBtn.textContent = renderer.camera.projection === 'isometric' ? 'Cam: Isometric' : 'Cam: Perspective';
  needsRedraw = true;
});

followBtn.addEventListener('click', () => {
  followAgent = !followAgent;
  followBtn.classList.toggle('active', followAgent);
});

resetBtn.addEventListener('click', () => {
  if (!currentState) return;
  const aspect = Math.max(1, canvas.width) / Math.max(1, canvas.height);
  const hero = currentState.scene.heroCamera;
  renderer.camera = resolveCameraSpec(
    currentState.bounds,
    currentState.config.size,
    hero?.projection ?? renderer.camera.projection,
    aspect,
    hero ? { eye: hero.eye, target: hero.target, fov: hero.fov, projection: hero.projection } : undefined
  );
  projBtn.textContent = renderer.camera.projection === 'isometric' ? 'Cam: Isometric' : 'Cam: Perspective';
  needsRedraw = true;
});

window.addEventListener('resize', resize);
resize();

async function fetchDeltaOrState(targetRev: number): Promise<void> {
  if (!currentState || targetRev !== currentState.rev + 1) {
    await fetchState(false);
    return;
  }
  const res = await fetch('/api/delta');
  if (!res.ok) {
    await fetchState(false);
    return;
  }
  const delta = (await res.json()) as WorldWireDelta | null;
  if (!delta || delta.rev !== targetRev) {
    await fetchState(false);
    return;
  }
  renderer.patchDelta(delta);
  currentState = {
    ...currentState,
    rev: delta.rev,
    scene: delta.scene,
    materials: delta.materials,
    layers: delta.layers,
    bounds: delta.bounds,
    totalVoxels: delta.totalVoxels,
    microAssets: delta.microAssets,
    microInstances: delta.microInstances,
    lights: delta.lights
  };
  window.__VAG_REV__ = delta.rev;
  updateHud(currentState);
  needsRedraw = true;
}

// Static self-contained HTML export mode OR live SSE stream (skip in headless mode)
if (isStaticExport && window.__VAG_STATIC_STATE__) {
  followBtn.classList.add('hidden');
  exportGlbBtn.classList.add('hidden');
  exportVoxBtn.classList.add('hidden');
  exportHtmlBtn.classList.add('hidden');
  applyState(window.__VAG_STATIC_STATE__, true);
} else if (!isHeadless) {
  fetchState(true);
  fetchPins();
  const sse = new EventSource('/api/events');
  let sseChain = Promise.resolve();
  sse.onmessage = ev => {
    sseChain = sseChain
      .then(async () => {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'state') {
          await fetchDeltaOrState(Number(msg.rev));
        } else if (msg.type === 'camera' && followAgent && currentState) {
          renderer.applyCameraSpec(msg.spec);
          projBtn.textContent = renderer.camera.projection === 'isometric' ? 'Cam: Isometric' : 'Cam: Perspective';
          needsRedraw = true;
        } else if (msg.type === 'capture' && currentState) {
          const prevScene = renderer.scene;
          renderer.scene = currentState.scene;
          const dataUrl = renderer.capturePngDataUrl(msg.spec);
          renderer.scene = prevScene;
          await fetch(`/api/capture/${encodeURIComponent(msg.id)}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ dataUrl })
          });
        }
      })
      .catch(() => {
        // Ignore transient parse/network glitches
      });
  };
}

turntableBtn?.addEventListener('click', () => {
  turntable = !turntable;
  turntableBtn.classList.toggle('active', turntable);
  turntableBtn.textContent = turntable ? 'Turntable: On' : 'Turntable';
  lastFrameTs = performance.now();
  needsRedraw = true;
});

function frame(ts: number): void {
  if (turntable && !dragging && !isHeadless && currentState) {
    const dt = lastFrameTs > 0 ? Math.min(0.1, (ts - lastFrameTs) / 1000) : 0;
    renderer.camera.yaw += dt * 0.24;
    needsRedraw = true;
  }
  lastFrameTs = ts;
  if (needsRedraw && currentState) {
    renderer.render();
    updatePinOverlayPositions();
    needsRedraw = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
