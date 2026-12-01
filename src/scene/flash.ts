import * as THREE from 'three';
import type { Part } from './types';
import type { Viewer } from './viewer';

const FLASH_MS = 300;
const FLASH_COLOR = 0x22ff66;

type Emissive = THREE.Material & { emissive: THREE.Color; emissiveIntensity: number };
const hasEmissive = (m: THREE.Material): m is Emissive => 'emissive' in m;

interface Pulse {
  elapsed: number;
  off: () => void;
}

function cloneOnce(m: THREE.Material): THREE.Material {
  const c = m.clone();
  if (hasEmissive(c)) c.userData.flashOriginal = { color: c.emissive.clone(), intensity: c.emissiveIntensity };
  return c;
}

function cloneMaterialsOnce(part: Part): void {
  if (part.object.userData.flashCloned) return;
  part.object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneOnce) : cloneOnce(mesh.material);
  });
  part.object.userData.flashCloned = true;
}

function emissiveMaterials(part: Part): Emissive[] {
  const out: Emissive[] = [];
  part.object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (hasEmissive(m) && m.userData.flashOriginal) out.push(m);
    }
  });
  return out;
}

export function flashPart(part: Part, viewer: Viewer): void {
  cloneMaterialsOnce(part);
  const active = part.object.userData.flashPulse as Pulse | undefined;
  if (active) {
    active.elapsed = 0;
    return;
  }
  const mats = emissiveMaterials(part);
  if (!mats.length) return;
  const pulse: Pulse = { elapsed: 0, off: () => undefined };
  part.object.userData.flashPulse = pulse;
  pulse.off = viewer.onFrame((dt) => {
    pulse.elapsed += dt;
    const k = Math.max(0, 1 - pulse.elapsed / FLASH_MS);
    for (const m of mats) {
      if (k > 0) {
        m.emissive.setHex(FLASH_COLOR);
        m.emissiveIntensity = k;
      } else {
        const o = m.userData.flashOriginal as { color: THREE.Color; intensity: number };
        m.emissive.copy(o.color);
        m.emissiveIntensity = o.intensity;
      }
    }
    if (k <= 0) {
      pulse.off();
      delete part.object.userData.flashPulse;
    }
  });
}
