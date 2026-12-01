import * as THREE from 'three';
import type { LoadedModel, Part } from './types';

export function buildPivot(scene: THREE.Object3D): { root: THREE.Group; radius: number } {
  scene.updateWorldMatrix(true, true);
  const sphere = new THREE.Box3().setFromObject(scene).getBoundingSphere(new THREE.Sphere());
  const root = new THREE.Group();
  scene.position.sub(sphere.center);
  root.add(scene);
  return { root, radius: sphere.radius };
}

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;

function isMultiPrimitiveGroup(o: THREE.Object3D): boolean {
  return !isMesh(o) && o.children.length > 0 && o.children.every(isMesh);
}

// `depth` is 1 for direct children of root. The glTF scene wrapper sits at depth 1 and must
// never collapse into a single part, so the group rule applies only from depth 2 down.
function collect(obj: THREE.Object3D, depth: number, out: THREE.Object3D[]): void {
  if (isMesh(obj) || (depth >= 2 && isMultiPrimitiveGroup(obj))) {
    out.push(obj);
    return;
  }
  for (const child of [...obj.children]) collect(child, depth + 1, out);
}

export function extractParts(root: THREE.Group): Part[] {
  root.updateWorldMatrix(true, true);
  const found: THREE.Object3D[] = [];
  for (const child of [...root.children]) collect(child, 1, found);

  return found.map((obj, index) => {
    root.attach(obj);
    root.updateWorldMatrix(true, true);
    const homeCenter = root.worldToLocal(
      new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()),
    );
    return {
      id: `${index}:${obj.name || 'part'}`,
      name: obj.name,
      object: obj,
      homePosition: obj.position.clone(),
      homeCenter,
      placed: true,
    };
  });
}

export function disposeModel(m: LoadedModel): void {
  m.root.traverse((o) => {
    if (!isMesh(o)) return;
    o.geometry.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of materials) {
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      mat.dispose();
    }
  });
}
