import * as THREE from 'three';
import type { Part } from './types';
import type { Viewer } from './viewer';

const FLASH_MS = 300;
const FLASH_COLOR = 0x22ff66;

function materialsOf(part: Part): THREE.Material[] {
  const out: THREE.Material[] = [];
  part.object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    out.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]));
  });
  return out;
}

function cloneMaterialsOnce(part: Part): void {
  if (part.object.userData.flashCloned) return;
  part.object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
  });
  part.object.userData.flashCloned = true;
}

type Emissive = THREE.Material & { emissive: THREE.Color; emissiveIntensity: number };
const hasEmissive = (m: THREE.Material): m is Emissive => 'emissive' in m;

export function flashPart(part: Part, viewer: Viewer): void {
  cloneMaterialsOnce(part);
  const mats = materialsOf(part).filter(hasEmissive);
  if (!mats.length) return;
  const saved = mats.map((m) => ({ color: m.emissive.clone(), intensity: m.emissiveIntensity }));
  let elapsed = 0;
  const off = viewer.onFrame((dt) => {
    elapsed += dt;
    const k = Math.max(0, 1 - elapsed / FLASH_MS);
    mats.forEach((m, i) => {
      if (k > 0) {
        m.emissive.setHex(FLASH_COLOR);
        m.emissiveIntensity = k;
      } else {
        m.emissive.copy(saved[i].color);
        m.emissiveIntensity = saved[i].intensity;
      }
    });
    if (k <= 0) off();
  });
}
