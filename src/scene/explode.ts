import * as THREE from 'three';
import { EXPLODE_MAX_FACTOR, EXPLODE_MS } from './constants';
import type { LoadedModel, Part } from './types';

export type ExploderState = 'assembled' | 'exploding' | 'exploded' | 'collapsing';

export function explodeOffset(homeCenter: THREE.Vector3, radius: number, factor: number): THREE.Vector3 {
  const dir = homeCenter.lengthSq() > 0 ? homeCenter.clone().normalize() : new THREE.Vector3(0, 1, 0);
  return dir.multiplyScalar(EXPLODE_MAX_FACTOR * radius * factor);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface Track {
  part: Part;
  from: THREE.Vector3;
  to: THREE.Vector3;
}

export class Exploder {
  private current: ExploderState = 'assembled';
  private tracks: Track[] = [];
  private elapsed = 0;
  private readonly listeners: Array<() => void> = [];

  constructor(
    private readonly model: LoadedModel,
    private readonly getHeld: () => Part | null,
  ) {}

  get state(): ExploderState {
    return this.current;
  }

  explode(): void {
    if (this.current !== 'assembled') return;
    this.begin((p) => p.homePosition.clone().add(explodeOffset(p.homeCenter, this.model.radius, 1)));
    for (const p of this.model.parts) p.placed = false;
    this.current = 'exploding';
    this.emit();
  }

  collapse(): void {
    if (this.current === 'assembled' || this.current === 'collapsing') return;
    this.begin((p) => p.homePosition.clone());
    this.current = 'collapsing';
  }

  update(dtMs: number): void {
    if (this.current !== 'exploding' && this.current !== 'collapsing') return;
    this.elapsed = Math.min(this.elapsed + dtMs, EXPLODE_MS);
    const k = easeInOutCubic(this.elapsed / EXPLODE_MS);
    const held = this.getHeld();
    for (const t of this.tracks) {
      if (t.part === held) continue;
      t.part.object.position.lerpVectors(t.from, t.to, k);
    }
    if (this.elapsed < EXPLODE_MS) return;
    if (this.current === 'exploding') {
      this.current = 'exploded';
    } else {
      this.current = 'assembled';
      for (const p of this.model.parts) p.placed = true;
      this.emit();
    }
  }

  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  dispose(): void {
    this.listeners.length = 0;
    this.tracks = [];
  }

  private begin(target: (p: Part) => THREE.Vector3): void {
    this.elapsed = 0;
    this.tracks = this.model.parts.map((part) => ({
      part,
      from: part.object.position.clone(),
      to: target(part),
    }));
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }
}
