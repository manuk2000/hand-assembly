import * as THREE from 'three';
import type { LoadedModel, Part } from '../scene/types';
import { SNAP_DISTANCE_FACTOR } from './constants';

export interface Progress {
  placed: number;
  total: number;
}

export class Assembly {
  private readonly listeners: Array<(p: Progress) => void> = [];

  constructor(private readonly model: LoadedModel) {}

  trySnap(part: Part, viewDirLocal: THREE.Vector3): boolean {
    const d = part.object.position.clone().sub(part.homePosition);
    d.addScaledVector(viewDirLocal, -d.dot(viewDirLocal));
    if (d.length() > SNAP_DISTANCE_FACTOR * this.model.radius) return false;
    part.object.position.copy(part.homePosition);
    part.placed = true;
    this.emit();
    return true;
  }

  unplace(part: Part): void {
    if (!part.placed) return;
    part.placed = false;
    this.emit();
  }

  refresh(): void {
    this.emit();
  }

  progress(): Progress {
    return { placed: this.model.parts.filter((p) => p.placed).length, total: this.model.parts.length };
  }

  onChange(cb: (p: Progress) => void): void {
    this.listeners.push(cb);
  }

  private emit(): void {
    const p = this.progress();
    for (const cb of this.listeners) cb(p);
  }
}
