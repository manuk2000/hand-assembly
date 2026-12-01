import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { InteractionController } from '../src/interaction/controller';
import type { Exploder } from '../src/scene/explode';
import type { LoadedModel, Part } from '../src/scene/types';
import { CAMERA_DISTANCE_FACTOR } from '../src/scene/constants';

const pt = (x: number, y: number) => ({ x, y, z: 0 });
// image point that maps to NDC (0,0)
const C = pt(0.5, 0.5);

function setup(pick: (ndc: THREE.Vector2) => Part | null = () => null) {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const root = new THREE.Group();
  const obj = new THREE.Object3D();
  root.add(obj);
  const part: Part = {
    id: 'p', name: 'p', object: obj,
    homePosition: new THREE.Vector3(), homeCenter: new THREE.Vector3(), placed: false,
  };
  const model: LoadedModel = { root, parts: [part], radius: 2 };
  const exploder = { explode: vi.fn(), collapse: vi.fn() } as unknown as Exploder;
  const onGrab = vi.fn();
  const onRelease = vi.fn();
  const pickPart = vi.fn(pick);
  const c = new InteractionController({ camera, model, exploder, pickPart, onGrab, onRelease });
  return { c, camera, root, model, part, exploder, onGrab, onRelease, pickPart };
}

describe('InteractionController', () => {
  it('pinch on part holds it and pinchEnd calls onRelease', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    expect(s.c.heldPart).toBe(s.part);
    expect(s.onGrab).toHaveBeenCalledWith(s.part);
    s.c.handle({ type: 'pinchEnd', hand: 'A', point: C });
    expect(s.c.heldPart).toBeNull();
    expect(s.onRelease).toHaveBeenCalledWith(s.part);
  });

  it('drag moves part parallel to the screen in root-local space', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.7, 0.5) }); // ndc x = +0.5
    const half = Math.tan(THREE.MathUtils.degToRad(22.5)) * 10 * 0.5;
    expect(s.part.object.position.x).toBeCloseTo(half, 4);
    expect(s.part.object.position.y).toBeCloseTo(0, 6);
    expect(s.part.object.position.z).toBeCloseTo(0, 6);
  });

  it('drag works with the root rotated 90 degrees about Y', () => {
    const s = setup();
    s.root.rotation.y = Math.PI / 2;
    s.root.updateMatrixWorld(true);
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.7, 0.5) });
    const half = Math.tan(THREE.MathUtils.degToRad(22.5)) * 10 * 0.5;
    // world +x maps to root-local +z when root is yawed +90deg
    expect(s.part.object.position.x).toBeCloseTo(0, 4);
    expect(s.part.object.position.z).toBeCloseTo(half, 4);
  });

  it('pinch on empty space rotates root', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.4, 0.5) });
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.65, 0.5) });
    expect(s.root.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(s.root.rotation.x).toBeCloseTo(0);
  });

  it('pitch clamps at 80 degrees', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.5, 0.1) });
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.5, 0.9) });
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.5, 1.5) });
    expect(s.root.rotation.x).toBeCloseTo(THREE.MathUtils.degToRad(80));
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.5, -3) });
    expect(s.root.rotation.x).toBeCloseTo(-THREE.MathUtils.degToRad(80));
  });

  it('two empty pinches zoom from start distance and clamp', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.4, 0.5) });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: pt(0.6, 0.5) });
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.8, 0.5) }); // 0.2 -> 0.4
    expect(s.camera.position.length()).toBeCloseTo(5);
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.405, 0.5) }); // tiny -> max
    expect(s.camera.position.length()).toBeCloseTo(12); // ZOOM_MAX * radius 2
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(5, 0.5) }); // huge -> min
    expect(s.camera.position.length()).toBeCloseTo(1); // ZOOM_MIN * radius 2
    expect(s.root.rotation.y).toBe(0);
  });

  it('second pinch on a part while one is held is ignored', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: C });
    expect(s.onGrab).toHaveBeenCalledTimes(1);
    s.c.handle({ type: 'pinchEnd', hand: 'B', point: C });
    expect(s.c.heldPart).toBe(s.part);
    expect(s.onRelease).not.toHaveBeenCalled();
  });

  it('no zoom while a part is held', () => {
    const s = setup();
    s.pickPart.mockImplementationOnce(() => s.part).mockImplementation(() => null);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.4, 0.5) });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: pt(0.6, 0.5) });
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.8, 0.5) });
    s.c.handle({ type: 'zoomBy', factor: 2 });
    expect(s.camera.position.length()).toBeCloseTo(10);
  });

  it('zoomBy scales distance and clamps', () => {
    const s = setup();
    s.c.handle({ type: 'zoomBy', factor: 0.5 });
    expect(s.camera.position.length()).toBeCloseTo(5);
    s.c.handle({ type: 'zoomBy', factor: 100 });
    expect(s.camera.position.length()).toBeCloseTo(12);
  });

  it('releasing one zoom hand resumes rotate without a jump', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.4, 0.5) });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: pt(0.6, 0.5) });
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.7, 0.5) });
    s.c.handle({ type: 'pinchEnd', hand: 'A', point: pt(0.4, 0.5) });
    expect(s.root.rotation.y).toBe(0);
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.7, 0.5) });
    expect(s.root.rotation.y).toBeCloseTo(0);
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.95, 0.5) });
    expect(s.root.rotation.y).toBeCloseTo(Math.PI / 2);
  });

  it('collapse cancels held part first', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.exploder.collapse = vi.fn(() => {
      expect(s.c.heldPart).toBeNull();
    });
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.handle({ type: 'collapse' });
    expect(s.exploder.collapse).toHaveBeenCalled();
    expect(s.onRelease).not.toHaveBeenCalled();
  });

  it('explode is forwarded', () => {
    const s = setup();
    s.c.handle({ type: 'explode' });
    expect(s.exploder.explode).toHaveBeenCalled();
  });

  it('cancel clears heldPart', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.cancel();
    expect(s.c.heldPart).toBeNull();
    s.c.handle({ type: 'pinchMove', hand: 'A', point: pt(0.9, 0.5) });
    expect(s.part.object.position.x).toBe(0);
  });

  it('grab with no plane hit uses a zero offset (no teleport)', () => {
    const s = setup();
    s.part.object.position.set(0, 0, 20); // plane is behind the camera: no intersection
    s.root.updateMatrixWorld(true);
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.camera.position.set(0, 0, 30); // plane z=20 is now in front of the camera
    s.camera.updateMatrixWorld();
    s.c.handle({ type: 'pinchMove', hand: 'A', point: C });
    expect(s.part.object.position.z).toBeCloseTo(20, 4);
  });

  it('zoom start distance is clamped so coincident hands do not collapse the camera', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'A', point: pt(0.5, 0.5) });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: pt(0.5, 0.5) });
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.52, 0.5) }); // 0.02 = clamped start
    expect(s.camera.position.length()).toBeCloseTo(10);
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.54, 0.5) }); // 0.04 -> half
    expect(s.camera.position.length()).toBeCloseTo(5);
  });

  it('mouse drag does not move a part held by hand A', () => {
    const s = setup();
    s.pickPart.mockImplementation(() => s.part);
    s.c.handle({ type: 'pinchStart', hand: 'A', point: C });
    s.c.handle({ type: 'pinchStart', hand: 'M', point: C });
    s.c.handle({ type: 'pinchMove', hand: 'M', point: pt(0.9, 0.5) });
    expect(s.part.object.position.x).toBeCloseTo(0, 6);
    s.c.handle({ type: 'pinchEnd', hand: 'M', point: pt(0.9, 0.5) });
    expect(s.c.heldPart).toBe(s.part);
  });

  it('mouse empty pinch plus hand B empty pinch does not start zoom', () => {
    const s = setup();
    s.c.handle({ type: 'pinchStart', hand: 'M', point: pt(0.3, 0.5) });
    s.c.handle({ type: 'pinchStart', hand: 'B', point: pt(0.7, 0.5) });
    const d = s.camera.position.length();
    s.c.handle({ type: 'pinchMove', hand: 'B', point: pt(0.9, 0.5) });
    expect(s.camera.position.length()).toBeCloseTo(d, 6);
  });
});

describe('InteractionController resetView', () => {
  it('resetView clears rotation and restores the default camera distance', () => {
    const s = setup();
    s.root.rotation.set(0.3, 1.2, 0);
    s.camera.position.set(3, 1, 4);
    s.c.handle({ type: 'resetView' });
    expect(s.root.rotation.x).toBe(0);
    expect(s.root.rotation.y).toBe(0);
    expect(s.camera.position.x).toBeCloseTo(0);
    expect(s.camera.position.y).toBeCloseTo(0);
    expect(s.camera.position.z).toBeCloseTo(CAMERA_DISTANCE_FACTOR * s.model.radius);
  });
});
