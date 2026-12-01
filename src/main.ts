import { loadModel } from './scene/modelLoader';
import { Exploder } from './scene/explode';
import { disposeModel } from './scene/parts';
import type { LoadedModel } from './scene/types';
import { createViewer } from './scene/viewer';
import type { ModelEntry } from './types/model';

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
  select.addEventListener('change', () => {
    const entry = models.find((m) => m.id === select.value);
    if (entry) void show(entry);
  });
  if (models.length) void show(models[0]);
}

void main();
