import type { GestureEvent, Vec3 } from '../tracking/types';
import { HAND_MARGIN } from './constants';

const WHEEL_STEP = 1.1;

export function attachMouseInput(canvas: HTMLCanvasElement, emit: (e: GestureEvent) => void): () => void {
  const toPoint = (ev: MouseEvent): Vec3 => {
    const r = canvas.getBoundingClientRect();
    const span = 1 - 2 * HAND_MARGIN;
    return {
      x: HAND_MARGIN + ((ev.clientX - r.left) / r.width) * span,
      y: HAND_MARGIN + ((ev.clientY - r.top) / r.height) * span,
      z: 0,
    };
  };
  let dragging = false;
  const down = (ev: MouseEvent) => {
    if (ev.button !== 0) return;
    dragging = true;
    emit({ type: 'pinchStart', hand: 'M', point: toPoint(ev) });
  };
  const move = (ev: MouseEvent) => {
    if (dragging) emit({ type: 'pinchMove', hand: 'M', point: toPoint(ev) });
  };
  const up = (ev: MouseEvent) => {
    if (!dragging || ev.button !== 0) return;
    dragging = false;
    emit({ type: 'pinchEnd', hand: 'M', point: toPoint(ev) });
  };
  const wheel = (ev: WheelEvent) => {
    ev.preventDefault();
    emit({ type: 'zoomBy', factor: ev.deltaY > 0 ? WHEEL_STEP : 1 / WHEEL_STEP });
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = (ev.target as { tagName?: string } | null)?.tagName?.toLowerCase();
    if (tag === 'select' || tag === 'input' || tag === 'textarea') return;
    const k = ev.key.toLowerCase();
    if (k === 'e') emit({ type: 'explode' });
    else if (k === 'c') emit({ type: 'collapse' });
    else if (k === 'r') emit({ type: 'resetView' });
  };
  canvas.addEventListener('mousedown', down);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', key);
  return () => {
    canvas.removeEventListener('mousedown', down);
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    canvas.removeEventListener('wheel', wheel);
    window.removeEventListener('keydown', key);
  };
}
