import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Object3D, Mesh } from 'three';
import { buildPivot, extractParts } from './parts';
import type { LoadedModel } from './types';

export async function loadModel(
  url: string,
  onProgress?: (ratio: number) => void,
): Promise<LoadedModel> {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => {
    if (onProgress) onProgress(e.lengthComputable ? e.loaded / e.total : NaN);
  });
  // gltf.animations are intentionally ignored: the rest pose is the assembled home pose.
  flagMultiPrimitiveGroups(gltf.scene, gltf.parser.associations);
  const { root, radius } = buildPivot(gltf.scene);
  return { root, parts: extractParts(root), radius };
}

type Associations = Map<object, { meshes?: number; primitives?: number }>;

// glTF meshes with several primitives load as a Group of Meshes that share one `meshes` index.
function flagMultiPrimitiveGroups(scene: Object3D, associations: Associations): void {
  scene.traverse((o) => {
    if ((o as Mesh).isMesh || o.children.length === 0) return;
    if (!o.children.every((c) => (c as Mesh).isMesh)) return;
    const assocs = o.children.map((c) => associations.get(c));
    const first = assocs[0];
    if (
      first?.meshes !== undefined &&
      assocs.every((a) => a?.primitives !== undefined && a.meshes === first.meshes)
    ) {
      o.userData.multiPrimitive = true;
    }
  });
}
