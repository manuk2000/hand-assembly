import * as THREE from 'three';
import type { Vec3 } from '../tracking/types';
import { HAND_MARGIN } from './constants';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function imageToNdc(p: Vec3): THREE.Vector2 {
  const span = 1 - 2 * HAND_MARGIN;
  const u = clamp01((p.x - HAND_MARGIN) / span);
  const v = clamp01((p.y - HAND_MARGIN) / span);
  return new THREE.Vector2(u * 2 - 1, -(v * 2 - 1));
}

export function ndcToPixels(ndc: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
  return { x: ((ndc.x + 1) / 2) * width, y: ((1 - ndc.y) / 2) * height };
}
