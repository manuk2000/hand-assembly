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
import { classifyHand } from './gestures/classify';
import { createHud } from './ui/hud';

const ERROR_TEXTS: Record<string, string> = {
  'camera-denied': 'Camera blocked — allow it in the browser, or use the mouse (drag, wheel, E/C)',
  'no-camera': 'No camera found — mouse controls still work',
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
  const models: ModelEntry[] = await (await fetch('/models.json')).json();

  const hud = createHud(document.body);

  let current: LoadedModel | null = null;
  let exploder: Exploder | null = null;
  let controller: InteractionController | null = null;
  let token = 0;
  const raycaster = new THREE.Raycaster();
  const pickIn = (model: LoadedModel) => (ndc: THREE.Vector2): Part | null => {
    const byObject = new Map<THREE.Object3D, Part>(model.parts.map((p) => [p.object, p]));
    raycaster.setFromCamera(ndc, viewer.camera);
    const hits = raycaster.intersectObjects(
      model.parts.map((p) => p.object),
      true,
    );
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.parent !== model.root) o = o.parent;
      const part = o ? byObject.get(o) : undefined;
      if (part) return part;
    }
    return null;
  };
  const show = async (entry: ModelEntry) => {
    const mine = ++token;
    controller?.cancel();
    controller = null;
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
      next = await loadModel(`/${entry.url}`, (r) => {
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
    assembly.onChange((p) => hud.setProgress(p));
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
  viewer.onFrame((dt) => exploder?.update(dt));
  const route = (ev: GestureEvent) => controller?.handle(ev);
  attachMouseInput(document.getElementById('app') as HTMLCanvasElement, route);
  const gestures = new GestureTracker();
  const preview = createCameraPreview(hud.previewHost);
  preview.video.addEventListener('loadeddata', () => hud.previewHost.classList.add('live'), { once: true });
  let lastPinching = false;
  startHandTracker(preview.video, (frame) => {
    preview.draw(frame);
    const hand = frame.hands[0];
    if (hand) {
      const c = classifyHand(hand, frame.aspect, lastPinching);
      lastPinching = c.pinching;
      hud.setGesture(c.pinching ? 'Pinch' : c.fist ? 'Fist' : c.openPalm ? 'Open palm' : '—');
    } else {
      lastPinching = false;
      hud.setGesture('—');
    }
    for (const ev of gestures.update(frame)) {
      route(ev);
    }
  }).catch((err: unknown) => {
    console.warn('hand tracking unavailable', err);
    preview.remove();
    hud.previewHost.classList.remove('live');
    hud.setGesture('—');
    const key = err instanceof Error ? err.message : '';
    hud.showCameraError(ERROR_TEXTS[key] ?? ERROR_FALLBACK);
  });
  hud.setModels(models, (entry) => void show(entry));
  if (models.length) void show(models[0]);
}

void main();
