import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAMERA_DISTANCE_FACTOR } from './constants';
import type { LoadedModel } from './types';

export interface Viewer {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  setModel(m: LoadedModel | null): void;
  onFrame(cb: (dtMs: number) => void): () => void;
}

export function createViewer(canvas: HTMLCanvasElement): Viewer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1d22);
  // Image-based light: metallic PBR materials (engine, calculator, drone) render near-black without it.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  camera.position.set(0, 0, CAMERA_DISTANCE_FACTOR);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6);
  fill.position.set(-4, 2, 5);
  scene.add(fill);

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  let current: LoadedModel | null = null;
  const setModel = (m: LoadedModel | null) => {
    if (current) scene.remove(current.root);
    current = m;
    if (m) {
      scene.add(m.root);
      const d = CAMERA_DISTANCE_FACTOR * m.radius;
      camera.position.set(0, 0, d);
      camera.near = d / 100;
      camera.far = d * 10;
      camera.updateProjectionMatrix();
      camera.lookAt(0, 0, 0);
    }
  };

  const callbacks = new Set<(dtMs: number) => void>();
  let last = performance.now();
  const loop = (now: number) => {
    const dt = now - last;
    last = now;
    for (const cb of callbacks) cb(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  return {
    scene,
    camera,
    renderer,
    setModel,
    onFrame(cb) {
      callbacks.add(cb);
      return () => {
        callbacks.delete(cb);
      };
    },
  };
}
