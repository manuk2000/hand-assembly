import type { ModelEntry } from '../types/model';
import './hud.css';

export interface Hud {
  setModels(list: ModelEntry[], onPick: (m: ModelEntry) => void): void;
  setLoading(ratio: number | null): void;
  setProgress(p: { placed: number; total: number }): void;
  setGesture(label: string): void;
  showCameraError(text: string | null): void;
  showLoadError(text: string | null): void;
  /** Bottom-right container; the camera preview elements are appended here. */
  readonly previewHost: HTMLElement;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

export function createHud(root: HTMLElement): Hud {
  const hud = el('div', 'hud', root);
  const models = el('div', 'hud-models', hud);
  const select = el('select', '', models);
  const progress = el('div', 'hud-progress', hud);
  const gesture = el('div', 'hud-gesture', hud);
  const previewHost = el('div', 'hud-preview', hud);
  const loading = el('div', 'hud-loading', hud);
  const fill = el('div', 'hud-loading-fill', loading);
  const cameraError = el('div', 'hud-error hud-error-camera', hud);
  const loadError = el('div', 'hud-error hud-error-load', hud);
  loading.hidden = true;
  cameraError.hidden = true;
  loadError.hidden = true;
  progress.textContent = 'Placed 0 / 0';
  gesture.textContent = '—';

  return {
    previewHost,
    setModels(list, onPick) {
      select.replaceChildren(...list.map((m) => new Option(m.name, m.id)));
      select.onchange = () => {
        const entry = list.find((m) => m.id === select.value);
        if (entry) onPick(entry);
        select.blur();
      };
    },
    setLoading(ratio) {
      if (ratio === null) {
        loading.hidden = true;
        return;
      }
      loading.hidden = false;
      // Non-finite ratio = size unknown: show an indeterminate bar.
      loading.classList.toggle('indeterminate', !Number.isFinite(ratio));
      fill.style.width = Number.isFinite(ratio) ? `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` : '';
    },
    setProgress(p) {
      progress.textContent = `Placed ${p.placed} / ${p.total}`;
    },
    setGesture(label) {
      gesture.textContent = label;
    },
    showCameraError(text) {
      cameraError.textContent = text ?? '';
      cameraError.hidden = text === null;
    },
    showLoadError(text) {
      loadError.textContent = text ?? '';
      loadError.hidden = text === null;
    },
  };
}
