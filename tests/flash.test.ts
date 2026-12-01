import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { flashPart } from '../src/scene/flash';
import type { Part } from '../src/scene/types';
import type { Viewer } from '../src/scene/viewer';

function fakeViewer() {
  const cbs = new Set<(dt: number) => void>();
  const viewer = { onFrame: (cb: (dt: number) => void) => (cbs.add(cb), () => cbs.delete(cb)) } as unknown as Viewer;
  const run = (ms: number) => {
    for (let t = 0; t < ms; t += 50) for (const cb of [...cbs]) cb(50);
  };
  return { viewer, run, count: () => cbs.size };
}

describe('flashPart', () => {
  it('second flash within 300 ms restores the original emissive', () => {
    const mat = new THREE.MeshStandardMaterial({ emissive: 0x112233, emissiveIntensity: 0.5 });
    const object = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    const part = { id: 'a', name: 'a', object, homePosition: new THREE.Vector3(), homeCenter: new THREE.Vector3(), placed: true } as Part;
    const { viewer, run, count } = fakeViewer();
    flashPart(part, viewer);
    run(150);
    flashPart(part, viewer);
    expect(count()).toBe(1);
    run(400);
    const m = object.material as THREE.MeshStandardMaterial;
    expect(m.emissive.getHex()).toBe(0x112233);
    expect(m.emissiveIntensity).toBe(0.5);
    expect(count()).toBe(0);
    expect(m).not.toBe(mat);
    expect(mat.emissive.getHex()).toBe(0x112233);
  });
});
