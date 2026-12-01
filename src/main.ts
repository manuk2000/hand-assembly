import { loadModel } from './scene/modelLoader';
import { Exploder } from './scene/explode';
import { disposeModel } from './scene/parts';
import type { LoadedModel } from './scene/types';
import { createViewer } from './scene/viewer';
import type { ModelEntry } from './types/model';
import { GestureTracker } from './gestures/gestureTracker';
import { startHandTracker } from './tracking/handTracker';
import type { GestureEvent, HandFrame } from './tracking/types';
import * as THREE from 'three';
import type { Part } from './scene/types';
import { InteractionController } from './interaction/controller';
import { attachMouseInput } from './interaction/mouseInput';
import { Assembly } from './interaction/assembly';
import { flashPart } from './scene/flash';
import type { HandSnapshot } from './gestures/gestureTracker';
import { imageToNdc, ndcToPixels } from './interaction/mapping';
import { createHud } from './ui/hud';
import { createHighlighter, HELD_COLOR, HOVER_COLOR } from './scene/highlight';

function gestureLabel(h: HandSnapshot | undefined): string {
  if (!h) return '—';
  if (h.pinching) return 'Pinch';
  const hold = h.holdProgress > 0 && h.holdProgress < 1 ? ` ${Math.round(h.holdProgress * 100)}%` : '';
  if (h.fist) return `Fist${hold}`;
  if (h.openPalm) return `Open palm${hold}`;
  return '—';
}

const ERROR_TEXTS: Record<string, string> = {
  'camera-denied': 'Camera blocked — allow it in the browser, or use the mouse (drag, wheel, E/C)',
  'no-camera': 'No camera found — mouse controls still work',
  'camera-busy': 'Camera is in use by another tab or app — close it, then reload this page',
};
const ERROR_FALLBACK = 'Hand tracking unavailable — mouse controls still work';

function createCameraPreview(host: HTMLElement): { video: HTMLVideoElement; draw: (f: HandFrame) => void; remove: () => void } {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.style.transform = 'scaleX(-1)';
  const overlay = document.createElement('canvas');
  host.append(video, overlay);
  const ctx = overlay.getContext('2d') as CanvasRenderingContext2D;
  // Landmarks are already mirrored, so the overlay canvas is not CSS-mirrored.
  const draw = (f: HandFrame) => {
    const width = host.clientWidth || 240;
    const height = Math.round(width / f.aspect);
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.fillStyle = '#3cf';
    for (const hand of f.hands) {
      for (const p of hand.landmarks) {
        ctx.beginPath();
        ctx.arc(p.x * overlay.width, p.y * overlay.height, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  return { video, draw, remove: () => { video.remove(); overlay.remove(); } };
}

async function main(): Promise<void> {
  const viewer = createViewer(document.getElementById('app') as HTMLCanvasElement);
  const hud = createHud(document.body);
  // Relative URLs so the same build works at / (local) and under /hand-assembly/ (GitHub Pages).
  let models: ModelEntry[] = [];
  try {
    const res = await fetch('models.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    models = await res.json();
  } catch (err) {
    console.warn('model list failed', err);
    hud.showLoadError('Could not load the model list (models.json) — run npm run manifest');
  }

  let current: LoadedModel | null = null;
  let exploder: Exploder | null = null;
  let controller: InteractionController | null = null;
  let token = 0;
  let hoverHand: Part | null = null;
  let hoverMouse: Part | null = null;
  const raycaster = new THREE.Raycaster();
  // One picker per model, so the part lookup table is built once, not on every hover/pinch.
  const pickers = new WeakMap<LoadedModel, (ndc: THREE.Vector2) => Part | null>();
  const pickIn = (model: LoadedModel) => {
    let pick = pickers.get(model);
    if (!pick) {
      const byObject = new Map<THREE.Object3D, Part>(model.parts.map((p) => [p.object, p]));
      const objects = model.parts.map((p) => p.object);
      pick = (ndc) => {
        raycaster.setFromCamera(ndc, viewer.camera);
        for (const h of raycaster.intersectObjects(objects, true)) {
          let o: THREE.Object3D | null = h.object;
          while (o && o.parent !== model.root) o = o.parent;
          const part = o ? byObject.get(o) : undefined;
          if (part) return part;
        }
        return null;
      };
      pickers.set(model, pick);
    }
    return pick;
  };
  const show = async (entry: ModelEntry) => {
    const mine = ++token;
    controller?.cancel();
    controller = null;
    hoverHand = null;
    hoverMouse = null;
    exploder?.dispose();
    exploder = null;
    viewer.setModel(null);
    if (current) disposeModel(current);
    current = null;
    hud.showLoadError(null);
    hud.setProgress({ placed: 0, total: 0 });
    hud.setLoading(0);
    let next: LoadedModel;
    try {
      next = await loadModel(entry.url, (r) => {
        if (mine === token) hud.setLoading(r);
      });
    } catch (err) {
      console.warn('model load failed', err);
      if (mine === token) {
        hud.setLoading(null);
        hud.showLoadError(`Could not load ${entry.name}`);
      }
      return;
    }
    if (mine !== token) {
      disposeModel(next);
      return;
    }
    hud.setLoading(null);
    viewer.setModel(next);
    current = next;
    const ex = new Exploder(next, () => controller?.heldPart ?? null);
    exploder = ex;
    const assembly = new Assembly(next);
    assembly.onChange((p) => {
      hud.setProgress(p);
      ex.syncFromPlacement();
    });
    hud.setProgress(assembly.progress());
    ex.onChange(() => assembly.refresh());
    const viewDirLocal = (): THREE.Vector3 => {
      const v = viewer.camera.getWorldDirection(new THREE.Vector3());
      return v.applyQuaternion(next.root.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    };
    controller = new InteractionController({
      camera: viewer.camera,
      model: next,
      exploder: ex,
      pickPart: pickIn(next),
      onGrab: (part) => assembly.unplace(part),
      onRelease: (part) => {
        if (assembly.trySnap(part, viewDirLocal())) flashPart(part, viewer);
      },
    });
  };
  const highlighter = createHighlighter(viewer.scene);
  let shown: { part: Part | null; color: number } = { part: null, color: HOVER_COLOR };
  viewer.onFrame((dt) => {
    exploder?.update(dt);
    const held = controller?.heldPart ?? null;
    const part = held ?? hoverHand ?? hoverMouse;
    const color = held ? HELD_COLOR : HOVER_COLOR;
    if (part !== shown.part || color !== shown.color) {
      shown = { part, color };
      highlighter.show(part, color);
    }
    highlighter.update();
  });
  const route = (ev: GestureEvent) => controller?.handle(ev);
  const canvas = document.getElementById('app') as HTMLCanvasElement;
  attachMouseInput(canvas, route);
  canvas.addEventListener('mousemove', (ev) => {
    if (ev.buttons !== 0 || !current) return;
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1));
    hoverMouse = pickIn(current)(ndc);
  });
  // Hover is for aiming only: drop it as soon as a drag (rotate/grab) or zoom starts.
  for (const type of ['mouseleave', 'mousedown', 'wheel'] as const) {
    canvas.addEventListener(type, () => {
      hoverMouse = null;
    });
  }
  window.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target as HTMLElement | null)?.tagName === 'SELECT') return;
    if (ev.key.toLowerCase() === 'h') hud.toggleHelp();
  });
  const gestures = new GestureTracker();
  const preview = createCameraPreview(hud.previewHost);
  preview.video.addEventListener('loadeddata', () => hud.previewHost.classList.add('live'), { once: true });
  // Without these, a pending permission prompt or a slow model download looks like "hands don't work".
  hud.showCameraStatus('Waiting for camera — click Allow (camera icon in the address bar), then use your hands');
  preview.video.addEventListener('playing', () => hud.showCameraStatus('Starting hand tracking…'), { once: true });
  startHandTracker(preview.video, (frame) => {
    preview.draw(frame);
    for (const ev of gestures.update(frame)) {
      route(ev);
    }
    // Cursors, label and hover all read the tracker's own state, so they always agree with the events.
    const hands = gestures.snapshot();
    const rect = canvas.getBoundingClientRect();
    hud.setCursors(
      hands.map((h) => {
        const px = ndcToPixels(imageToNdc(h.point), rect.width, rect.height);
        return { x: rect.left + px.x, y: rect.top + px.y, pinching: h.pinching };
      }),
    );
    hud.setGesture(gestureLabel(hands[0]));
    const aiming = hands.find((h) => !h.pinching);
    hoverHand = aiming && current && !controller?.heldPart ? pickIn(current)(imageToNdc(aiming.point)) : null;
  }).then(() => hud.showCameraStatus(null), (err: unknown) => {
    console.warn('hand tracking unavailable', err);
    preview.remove();
    hud.previewHost.classList.remove('live');
    hud.setGesture('—');
    const key = err instanceof Error ? err.message : '';
    hud.showCameraError(ERROR_TEXTS[key] ?? ERROR_FALLBACK);
    // Don't cover the model for the whole session; the mouse fallback keeps working.
    setTimeout(() => hud.showCameraError(null), 10_000);
  });
  hud.setModels(models, (entry) => void show(entry));
  if (models.length) void show(models[0]);
}

void main();
