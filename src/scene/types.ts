import type * as THREE from 'three';

export interface Part {
  id: string;
  name: string;
  object: THREE.Object3D;
  homePosition: THREE.Vector3;
  homeCenter: THREE.Vector3;
  placed: boolean;
}

export interface LoadedModel {
  root: THREE.Group;
  parts: Part[];
  radius: number;
}
