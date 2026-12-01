import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildPivot, extractParts } from './parts';
import type { LoadedModel } from './types';

export async function loadModel(
  url: string,
  onProgress?: (ratio: number) => void,
): Promise<LoadedModel> {
  const gltf = await new GLTFLoader().loadAsync(url, (e) => {
    if (onProgress && e.lengthComputable) onProgress(e.loaded / e.total);
  });
  // gltf.animations are intentionally ignored: the rest pose is the assembled home pose.
  const { root, radius } = buildPivot(gltf.scene);
  return { root, parts: extractParts(root), radius };
}
