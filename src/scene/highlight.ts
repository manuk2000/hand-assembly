import * as THREE from 'three';
import type { Part } from './types';

export const HOVER_COLOR = 0x66ccff;
export const HELD_COLOR = 0x33ff77;

/** One world-space box outline around a part; no material changes, so it never fights the snap flash. */
export interface Highlighter {
  show(part: Part | null, color?: number): void;
  /** Re-fit the box to the part's current position; call once per rendered frame. */
  update(): void;
}

export function createHighlighter(scene: THREE.Scene): Highlighter {
  const helper = new THREE.BoxHelper(new THREE.Object3D(), HOVER_COLOR);
  const material = helper.material as THREE.LineBasicMaterial;
  material.depthTest = false;
  material.transparent = true;
  helper.renderOrder = 999;
  helper.visible = false;
  scene.add(helper);
  let current: Part | null = null;

  return {
    show(part, color = HOVER_COLOR) {
      current = part;
      helper.visible = part !== null;
      if (!part) return;
      material.color.setHex(color);
      helper.setFromObject(part.object);
    },
    update() {
      if (current) helper.setFromObject(current.object);
    },
  };
}
