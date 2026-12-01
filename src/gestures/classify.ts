import type { RawHand, Vec3 } from '../tracking/types';
import { PINCH_END, PINCH_START } from './constants';

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];
const MCPS = [5, 9, 13, 17];

export interface HandClass {
  pinching: boolean;
  pinchPoint: Vec3;
  openPalm: boolean;
  fist: boolean;
}

export function classifyHand(hand: RawHand, aspect: number, wasPinching: boolean): HandClass {
  const l = hand.landmarks;
  const dist = (i: number, j: number) => Math.hypot((l[i].x - l[j].x) * aspect, l[i].y - l[j].y);
  // Pinch ratio = thumb-tip to index-tip distance, relative to palm size (wrist to middle MCP).
  const palm = Math.max(dist(WRIST, MIDDLE_MCP), 1e-6);
  const ratio = dist(THUMB_TIP, INDEX_TIP) / palm;
  const openPalm = TIPS.every((t, i) => dist(t, WRIST) > dist(PIPS[i], WRIST));
  const fist = TIPS.every((t, i) => dist(t, WRIST) < dist(MCPS[i], WRIST));
  const pinching = !fist && (wasPinching ? ratio < PINCH_END : ratio < PINCH_START);
  const pinchPoint: Vec3 = {
    x: (l[THUMB_TIP].x + l[INDEX_TIP].x) / 2,
    y: (l[THUMB_TIP].y + l[INDEX_TIP].y) / 2,
    z: (l[THUMB_TIP].z + l[INDEX_TIP].z) / 2,
  };
  return { pinching, pinchPoint, openPalm, fist };
}
