import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildPivot, disposeModel, extractParts } from '../src/scene/parts';
import type { LoadedModel } from '../src/scene/types';

const box = (name = 'm') => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  m.name = name;
  return m;
};

const pivoted = (scene: THREE.Object3D) => buildPivot(scene).root;

describe('extractParts', () => {
  it('one part per mesh', () => {
    const scene = new THREE.Group();
    const a = box('a'); a.position.set(-2, 0, 0);
    const b = box('b'); b.position.set(2, 0, 0);
    scene.add(a, b);
    const parts = extractParts(pivoted(scene));
    expect(parts).toHaveLength(2);
    expect(parts.map((p) => p.name)).toEqual(['a', 'b']);
  });

  it('mesh nested under mesh stays one part', () => {
    const scene = new THREE.Group();
    const outer = box('outer');
    outer.add(box('inner'));
    scene.add(outer);
    const parts = extractParts(pivoted(scene));
    expect(parts).toHaveLength(1);
    expect(parts[0].object).toBe(outer);
  });

  it('group of only meshes is one part', () => {
    const scene = new THREE.Group();
    const g = new THREE.Group();
    g.name = 'multi';
    g.add(box('p1'), box('p2'));
    scene.add(g);
    const parts = extractParts(pivoted(scene));
    expect(parts).toHaveLength(1);
    expect(parts[0].object).toBe(g);
  });

  it('parts become direct children of root and keep world position', () => {
    const scene = new THREE.Group();
    const g = new THREE.Group();
    g.position.set(1, 0, 0);
    g.rotation.y = Math.PI / 2;
    const m = box('m');
    m.position.set(2, 0, 0);
    g.add(m);
    scene.add(g);
    const root = pivoted(scene);
    root.updateWorldMatrix(true, true);
    const before = m.getWorldPosition(new THREE.Vector3());
    const parts = extractParts(root);
    root.updateWorldMatrix(true, true);
    const after = m.getWorldPosition(new THREE.Vector3());
    expect(parts[0].object).toBe(g);
    expect(parts[0].object.parent).toBe(root);
    expect(after.distanceTo(before)).toBeLessThan(1e-6);
    expect(parts[0].homePosition.distanceTo(parts[0].object.position)).toBe(0);
    expect(parts[0].placed).toBe(true);
  });

  it('ids are unique with duplicate names', () => {
    const scene = new THREE.Group();
    const a = box('same'); a.position.x = -2;
    const b = box('same'); b.position.x = 2;
    const c = box(''); c.position.x = 5;
    scene.add(a, b, c);
    const ids = extractParts(pivoted(scene)).map((p) => p.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual(['0:same', '1:same', '2:part']);
  });
});

describe('buildPivot', () => {
  it('puts sphere center at root origin', () => {
    const scene = new THREE.Group();
    const a = box('a'); a.position.set(10, 0, 0);
    const b = box('b'); b.position.set(14, 0, 0);
    scene.add(a, b);
    const { root, radius } = buildPivot(scene);
    root.updateWorldMatrix(true, true);
    const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
    expect(sphere.center.length()).toBeLessThan(1e-6);
    expect(radius).toBeGreaterThan(0);
    expect(root.scale.x).toBe(1);
    expect(scene.parent).toBe(root);
  });
});

describe('disposeModel', () => {
  it('disposes geometries, materials and textures', () => {
    const tex = new THREE.Texture();
    const texSpy = vi.spyOn(tex, 'dispose');
    const mat = new THREE.MeshStandardMaterial({ map: tex });
    const matSpy = vi.spyOn(mat, 'dispose');
    const geo = new THREE.BoxGeometry();
    const geoSpy = vi.spyOn(geo, 'dispose');
    const mesh = new THREE.Mesh(geo, mat);
    const root = new THREE.Group();
    root.add(mesh);
    const model: LoadedModel = { root, parts: extractParts(root), radius: 1 };
    disposeModel(model);
    expect(geoSpy).toHaveBeenCalled();
    expect(matSpy).toHaveBeenCalled();
    expect(texSpy).toHaveBeenCalled();
  });
});
