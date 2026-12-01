import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { EXPLODE_MS } from '../src/scene/constants';
import { Exploder, explodeOffset } from '../src/scene/explode';
import type { LoadedModel, Part } from '../src/scene/types';

function makeModel(): LoadedModel {
  const root = new THREE.Group();
  const centers = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 0, 0)];
  const parts: Part[] = centers.map((c, i) => {
    const object = new THREE.Mesh();
    const homePosition = c.clone().multiplyScalar(0.5);
    object.position.copy(homePosition);
    root.add(object);
    return { id: `p${i}`, name: `p${i}`, object, homePosition, homeCenter: c.clone(), placed: true };
  });
  return { root, parts, radius: 2 };
}

const target = (m: LoadedModel, p: Part) =>
  p.homePosition.clone().add(explodeOffset(p.homeCenter, m.radius, 1));

describe('explodeOffset', () => {
  it('points away from origin', () => {
    const o = explodeOffset(new THREE.Vector3(3, 0, 0), 2, 1);
    expect(o.x).toBeCloseTo(2);
    expect(o.y).toBeCloseTo(0);
  });
  it('factor 0 gives zero', () => {
    expect(explodeOffset(new THREE.Vector3(1, 2, 3), 2, 0).length()).toBe(0);
  });
  it('part at origin goes +Y', () => {
    const o = explodeOffset(new THREE.Vector3(0, 0, 0), 2, 0.5);
    expect(o.x).toBeCloseTo(0);
    expect(o.y).toBeCloseTo(1);
    expect(o.z).toBeCloseTo(0);
  });
});

describe('Exploder', () => {
  it('explode reaches target after 600 ms', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    expect(e.state).toBe('exploding');
    e.update(EXPLODE_MS / 2);
    const p = m.parts[0];
    const mid = p.homePosition.clone().add(target(m, p)).multiplyScalar(0.5);
    expect(p.object.position.distanceTo(mid)).toBeLessThan(1e-6);
    e.update(EXPLODE_MS / 2);
    expect(e.state).toBe('exploded');
    for (const part of m.parts) {
      expect(part.object.position.distanceTo(target(m, part))).toBeLessThan(1e-9);
      expect(part.placed).toBe(false);
    }
  });

  it('explode works the same after root is rotated', () => {
    const m = makeModel();
    m.root.rotation.set(0.7, 1.1, 0.3);
    m.root.updateMatrixWorld(true);
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS);
    for (const part of m.parts) {
      expect(part.object.position.distanceTo(target(m, part))).toBeLessThan(1e-9);
    }
  });

  it('collapse returns parts home and marks placed', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS);
    e.collapse();
    expect(e.state).toBe('collapsing');
    e.update(EXPLODE_MS);
    expect(e.state).toBe('assembled');
    for (const part of m.parts) {
      expect(part.object.position.distanceTo(part.homePosition)).toBeLessThan(1e-9);
      expect(part.placed).toBe(true);
    }
  });

  it('explode is a no-op when exploded', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    const cb = vi.fn();
    e.onChange(cb);
    e.explode();
    e.update(EXPLODE_MS);
    e.explode();
    expect(e.state).toBe('exploded');
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('held part is not moved', () => {
    const m = makeModel();
    const held = m.parts[1];
    const e = new Exploder(m, () => held);
    const before = held.object.position.clone();
    e.explode();
    e.update(EXPLODE_MS);
    expect(held.object.position.equals(before)).toBe(true);
    expect(m.parts[0].object.position.distanceTo(target(m, m.parts[0]))).toBeLessThan(1e-9);
  });

  it('onChange fires on explode and collapse end', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    const cb = vi.fn();
    e.onChange(cb);
    e.explode();
    expect(cb).toHaveBeenCalledTimes(1);
    e.update(EXPLODE_MS);
    expect(cb).toHaveBeenCalledTimes(1);
    e.collapse();
    expect(cb).toHaveBeenCalledTimes(1);
    e.update(EXPLODE_MS);
    expect(cb).toHaveBeenCalledTimes(2);
  });
  it('collapse during explode starts from current positions and ends assembled', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS / 2);
    const mid = m.parts.map((p) => p.object.position.clone());
    e.collapse();
    expect(e.state).toBe('collapsing');
    e.update(1);
    m.parts.forEach((p, i) => {
      expect(p.object.position.distanceTo(mid[i])).toBeLessThan(1e-3);
    });
    e.update(EXPLODE_MS);
    expect(e.state).toBe('assembled');
    for (const part of m.parts) {
      expect(part.object.position.distanceTo(part.homePosition)).toBeLessThan(1e-9);
      expect(part.placed).toBe(true);
    }
  });

  it('explode during collapse is a no-op', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    const cb = vi.fn();
    e.explode();
    e.update(EXPLODE_MS);
    e.collapse();
    e.update(EXPLODE_MS / 2);
    e.onChange(cb);
    const snap = m.parts.map((p) => p.object.position.clone());
    e.explode();
    expect(e.state).toBe('collapsing');
    expect(cb).not.toHaveBeenCalled();
    expect(m.parts.every((p, i) => p.object.position.equals(snap[i]))).toBe(true);
    e.update(EXPLODE_MS);
    expect(e.state).toBe('assembled');
  });

  it('dispose stops onChange and update writes', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    const cb = vi.fn();
    e.onChange(cb);
    e.explode();
    expect(cb).toHaveBeenCalledTimes(1);
    e.update(EXPLODE_MS / 2);
    e.dispose();
    const snap = m.parts.map((p) => p.object.position.clone());
    e.update(EXPLODE_MS);
    expect(m.parts.every((p, i) => p.object.position.equals(snap[i]))).toBe(true);
    e.collapse();
    e.update(EXPLODE_MS);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('collapse brings back a part pulled off an assembled model', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    m.parts[0].object.position.add(new THREE.Vector3(3, 0, 0));
    m.parts[0].placed = false;
    e.collapse();
    expect(e.state).toBe('collapsing');
    e.update(EXPLODE_MS);
    expect(e.state).toBe('assembled');
    expect(m.parts[0].object.position.distanceTo(m.parts[0].homePosition)).toBeLessThan(1e-9);
    expect(m.parts[0].placed).toBe(true);
  });

  it('explode works after all parts were snapped back manually', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS);
    for (const p of m.parts) {
      p.object.position.copy(p.homePosition);
      p.placed = true;
    }
    e.syncFromPlacement();
    expect(e.state).toBe('assembled');
    e.explode();
    expect(e.state).toBe('exploding');
  });

  it('explode works after manual reassembly even without syncFromPlacement', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS);
    for (const p of m.parts) {
      p.object.position.copy(p.homePosition);
      p.placed = true;
    }
    e.explode();
    expect(e.state).toBe('exploding');
  });

  it('part grabbed during explode is not moved after release', () => {
    const m = makeModel();
    let held: Part | null = null;
    const e = new Exploder(m, () => held);
    e.explode();
    e.update(EXPLODE_MS / 2);
    const p = m.parts[0];
    held = p;
    e.update(10);
    p.object.position.copy(p.homePosition);
    held = null;
    e.update(EXPLODE_MS);
    expect(p.object.position.distanceTo(p.homePosition)).toBeLessThan(1e-9);
  });
});

describe('Exploder review fixes', () => {
  it('part grabbed during collapse is not marked placed at the end', () => {
    const m = makeModel();
    let held: Part | null = null;
    const e = new Exploder(m, () => held);
    e.explode();
    e.update(EXPLODE_MS);
    e.collapse();
    e.update(EXPLODE_MS / 2);
    held = m.parts[0];
    e.update(EXPLODE_MS / 2);
    expect(e.state).toBe('assembled');
    expect(m.parts[0].placed).toBe(false);
    expect(m.parts[1].placed).toBe(true);
  });

  it('collapse ends with parts exactly at home', () => {
    const m = makeModel();
    const e = new Exploder(m, () => null);
    e.explode();
    e.update(EXPLODE_MS);
    e.collapse();
    e.update(EXPLODE_MS / 3);
    e.update(EXPLODE_MS);
    for (const p of m.parts) expect(p.object.position.equals(p.homePosition)).toBe(true);
  });
});
