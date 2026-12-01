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

const VIDEO_WIDTH = 240;

function createCameraPreview(): { video: HTMLVideoElement; draw: (f: HandFrame) => void; remove: () => void } {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.style.cssText = `position:fixed;right:8px;bottom:8px;width:${VIDEO_WIDTH}px;z-index:10;transform:scaleX(-1)`;
  const overlay = document.createElement('canvas');
  overlay.style.cssText = `position:fixed;right:8px;bottom:8px;width:${VIDEO_WIDTH}px;z-index:11;pointer-events:none`;
  document.body.append(video, overlay);
  const ctx = overlay.getContext('2d') as CanvasRenderingContext2D;
  // Landmarks are already mirrored, so the overlay canvas is not CSS-mirrored.
  const draw = (f: HandFrame) => {
    const height = Math.round(VIDEO_WIDTH / f.aspect);
    if (overlay.width !== VIDEO_WIDTH || overlay.height !== height) {
      overlay.width = VIDEO_WIDTH;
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

  // Temporary model picker; replaced by the real UI in a later task.
  const select = document.createElement('select');
  select.style.cssText = 'position:fixed;top:8px;left:8px;z-index:10';
  for (const m of models) select.add(new Option(m.name, m.id));
  document.body.appendChild(select);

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
    const next = await loadModel(`/${entry.url}`);
    if (mine !== token) {
      disposeModel(next);
      return;
    }
    controller?.cancel();
    viewer.setModel(next);
    exploder?.dispose();
    if (current) disposeModel(current);
    current = next;
    const ex = new Exploder(next, () => controller?.heldPart ?? null);
    exploder = ex;
    const assembly = new Assembly(next);
    assembly.onChange((p) => console.debug('progress', p));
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
  const preview = createCameraPreview();
  startHandTracker(preview.video, (frame) => {
    preview.draw(frame);
    for (const ev of gestures.update(frame)) {
      route(ev);
    }
  }).catch((err) => {
    console.warn('hand tracking unavailable', err);
    preview.remove();
  });
  select.addEventListener('change', () => {
    const entry = models.find((m) => m.id === select.value);
    if (entry) void show(entry);
  });
  if (models.length) void show(models[0]);
}

void main();
