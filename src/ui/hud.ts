import type { ModelEntry } from '../types/model';
import './hud.css';

export interface Hud {
  setModels(list: ModelEntry[], onPick: (m: ModelEntry) => void): void;
  setLoading(ratio: number | null): void;
  setProgress(p: { placed: number; total: number }): void;
  setGesture(label: string): void;
  /** One dot per visible hand, in CSS pixels of the window; empty array hides all. */
  setCursors(list: { x: number; y: number; pinching: boolean }[]): void;
  showCameraError(text: string | null): void;
  /** Neutral (blue) camera status, e.g. while waiting for permission; null hides it. */
  showCameraStatus(text: string | null): void;
  showLoadError(text: string | null): void;
  toggleHelp(): void;
  /** Bottom-right container; the camera preview elements are appended here. */
  readonly previewHost: HTMLElement;
}

const HELP_HTML = [
  '<b>Hands</b>',
  'Pinch empty space + move — rotate',
  'Pinch with both hands, spread — zoom',
  'Pinch a part, move, release — grab / place',
  'Open palm, hold still — explode',
  'Fist, hold — collapse',
  '<b>Keys</b> drag · wheel · E explode · C collapse · R reset view · H help',
].join('<br>');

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
  const help = el('div', 'hud-help', hud);
  help.innerHTML = HELP_HTML;
  const previewHost = el('div', 'hud-preview', hud);
  const cursorLayer = el('div', 'hud-cursors', hud);
  const dots: HTMLElement[] = [];
  const loading = el('div', 'hud-loading', hud);
  const fill = el('div', 'hud-loading-fill', loading);
  const cameraError = el('div', 'hud-error', hud);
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
      progress.textContent = p.total === 0 ? 'Loading…' : `Placed ${p.placed} / ${p.total}`;
    },
    toggleHelp() {
      help.hidden = !help.hidden;
    },
    setCursors(list) {
      while (dots.length < list.length) dots.push(el('div', 'hud-cursor', cursorLayer));
      dots.forEach((dot, i) => {
        const c = list[i];
        dot.hidden = !c;
        if (!c) return;
        dot.style.transform = `translate(${c.x}px, ${c.y}px) translate(-50%, -50%)`;
        dot.classList.toggle('pinching', c.pinching);
      });
    },
    setGesture(label) {
      gesture.textContent = label;
    },
    showCameraError(text) {
      cameraError.classList.remove('info');
      cameraError.textContent = text ?? '';
      cameraError.hidden = text === null;
    },
    showCameraStatus(text) {
      cameraError.classList.add('info');
      cameraError.textContent = text ?? '';
      cameraError.hidden = text === null;
    },
    showLoadError(text) {
      loadError.textContent = text ?? '';
      loadError.hidden = text === null;
    },
  };
}
