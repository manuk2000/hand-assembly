import { loadModel } from './scene/modelLoader';
import { Exploder } from './scene/explode';
import { disposeModel } from './scene/parts';
import type { LoadedModel } from './scene/types';
import { createViewer } from './scene/viewer';
import type { ModelEntry } from './types/model';
import { GestureTracker } from './gestures/gestureTracker';
import { startHandTracker } from './tracking/handTracker';
import type { HandFrame } from './tracking/types';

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
  let token = 0;
  const show = async (entry: ModelEntry) => {
    const mine = ++token;
    const next = await loadModel(`/${entry.url}`);
    if (mine !== token) {
      disposeModel(next);
      return;
    }
    viewer.setModel(next);
    exploder?.dispose();
    if (current) disposeModel(current);
    current = next;
    exploder = new Exploder(next, () => null);
  };
  // Temporary E/C keys; replaced by gestures in a later task.
  viewer.onFrame((dt) => exploder?.update(dt));
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'e') exploder?.explode();
    if (ev.key === 'c') exploder?.collapse();
  });
  const gestures = new GestureTracker();
  const preview = createCameraPreview();
  startHandTracker(preview.video, (frame) => {
    preview.draw(frame);
    for (const ev of gestures.update(frame)) {
      console.debug('gesture', ev);
      if (ev.type === 'explode') exploder?.explode();
      if (ev.type === 'collapse') exploder?.collapse();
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
