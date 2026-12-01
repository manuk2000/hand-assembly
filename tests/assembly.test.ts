import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Assembly } from '../src/interaction/assembly';
import type { LoadedModel, Part } from '../src/scene/types';

function makeModel(): LoadedModel {
  const root = new THREE.Group();
  const parts: Part[] = [0, 1, 2].map((i) => {
    const object = new THREE.Mesh();
    const homePosition = new THREE.Vector3(i, 0, 0);
    object.position.copy(homePosition);
    root.add(object);
    return { id: `p${i}`, name: `p${i}`, object, homePosition, homeCenter: homePosition.clone(), placed: true };
  });
  return { root, parts, radius: 10 };
}
const Z = new THREE.Vector3(0, 0, 1);

describe('Assembly', () => {
  it('snaps within 10% of radius', () => {
    const m = makeModel();
    const a = new Assembly(m);
    const p = m.parts[0];
    p.placed = false;
    p.object.position.copy(p.homePosition).add(new THREE.Vector3(0.99, 0, 0));
    expect(a.trySnap(p, Z)).toBe(true);
    expect(p.object.position.equals(p.homePosition)).toBe(true);
    expect(p.placed).toBe(true);
  });

  it('does not snap at 11%', () => {
    const m = makeModel();
    const a = new Assembly(m);
    const p = m.parts[0];
    p.placed = false;
    p.object.position.copy(p.homePosition).add(new THREE.Vector3(1.1, 0, 0));
    expect(a.trySnap(p, Z)).toBe(false);
    expect(p.placed).toBe(false);
    expect(p.object.position.x).toBeCloseTo(1.1);
  });

  it('depth difference along the view direction is ignored', () => {
    const m = makeModel();
    const a = new Assembly(m);
    const p = m.parts[1];
    p.placed = false;
    p.object.position.copy(p.homePosition).add(new THREE.Vector3(0.5, 0, 50));
    expect(a.trySnap(p, Z)).toBe(true);
  });

  it('works with root rotated', () => {
    const m = makeModel();
    m.root.rotation.y = Math.PI / 2;
    m.root.updateMatrixWorld(true);
    const world = new THREE.Vector3(0, 0, -1);
    const local = world.applyQuaternion(m.root.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    const a = new Assembly(m);
    const p = m.parts[1];
    p.placed = false;
    // offset 50 along the world view direction, expressed in root space
    p.object.position.copy(p.homePosition).addScaledVector(local, 50);
    expect(a.trySnap(p, local)).toBe(true);
    p.object.position.copy(p.homePosition).addScaledVector(local, 50).add(new THREE.Vector3(0, 2, 0));
    expect(a.trySnap(p, local)).toBe(false);
  });

  it('progress counts placed parts', () => {
    const m = makeModel();
    const a = new Assembly(m);
    expect(a.progress()).toEqual({ placed: 3, total: 3 });
    m.parts[0].placed = false;
    m.parts[1].placed = false;
    expect(a.progress()).toEqual({ placed: 1, total: 3 });
  });

  it('unplace decreases progress', () => {
    const m = makeModel();
    const a = new Assembly(m);
    a.unplace(m.parts[2]);
    expect(m.parts[2].placed).toBe(false);
    expect(a.progress()).toEqual({ placed: 2, total: 3 });
  });

  it('onChange fires on snap, unplace and refresh', () => {
    const m = makeModel();
    const a = new Assembly(m);
    const cb = vi.fn();
    a.onChange(cb);
    a.unplace(m.parts[0]);
    expect(cb).toHaveBeenLastCalledWith({ placed: 2, total: 3 });
    a.trySnap(m.parts[0], Z);
    expect(cb).toHaveBeenLastCalledWith({ placed: 3, total: 3 });
    a.refresh();
    expect(cb).toHaveBeenCalledTimes(3);
  });

  it('unplace of an unplaced part does not emit', () => {
    const m = makeModel();
    const a = new Assembly(m);
    a.unplace(m.parts[0]);
    const cb = vi.fn();
    a.onChange(cb);
    a.unplace(m.parts[0]);
    expect(cb).not.toHaveBeenCalled();
  });
});
