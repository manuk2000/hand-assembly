import * as THREE from 'three';
import type { GestureEvent, InputSlot, Vec3 } from '../tracking/types';
import type { Exploder } from '../scene/explode';
import type { LoadedModel, Part } from '../scene/types';
import { PITCH_LIMIT_DEG, ZOOM_MAX, ZOOM_MIN } from './constants';
import { imageToNdc } from './mapping';
import { CAMERA_DISTANCE_FACTOR } from '../scene/constants';

interface SlotState {
  mode: 'grab' | 'rotate' | 'zoom';
  last: Vec3;
}

export interface InteractionOptions {
  camera: THREE.PerspectiveCamera;
  model: LoadedModel;
  exploder: Exploder;
  pickPart: (ndc: THREE.Vector2) => Part | null;
  onGrab?: (p: Part) => void;
  onRelease?: (p: Part) => void;
}

const MIN_ZOOM_HAND_DIST = 0.02;
const PITCH_LIMIT = THREE.MathUtils.degToRad(PITCH_LIMIT_DEG);

export class InteractionController {
  private readonly slots = new Map<InputSlot, SlotState>();
  private held: Part | null = null;
  private plane = new THREE.Plane();
  private grabOffset = new THREE.Vector3();
  private startCamDist = 1;
  private startHandDist = 1;
  private readonly raycaster = new THREE.Raycaster();

  constructor(private readonly opts: InteractionOptions) {}

  get heldPart(): Part | null {
    return this.held;
  }

  handle(e: GestureEvent): void {
    switch (e.type) {
      case 'pinchStart':
        return this.pinchStart(e.hand, e.point);
      case 'pinchMove':
        return this.pinchMove(e.hand, e.point);
      case 'pinchEnd':
        return this.pinchEnd(e.hand);
      case 'explode':
        return this.opts.exploder.explode();
      case 'collapse':
        this.cancel();
        return this.opts.exploder.collapse();
      case 'zoomBy':
        if (this.held) return;
        return this.setDistance(this.camDistance() * e.factor);
      case 'resetView':
        return this.resetView();
    }
  }

  private resetView(): void {
    const { camera, model } = this.opts;
    model.root.rotation.set(0, 0, 0);
    camera.position.set(0, 0, CAMERA_DISTANCE_FACTOR * model.radius);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  }

  cancel(): void {
    this.held = null;
    this.slots.clear();
  }

  private pinchStart(hand: InputSlot, point: Vec3): void {
    if (this.slots.has(hand)) return;
    const part = this.opts.pickPart(imageToNdc(point));
    if (part && !this.held) {
      this.beginGrab(hand, point, part);
      return;
    }
    if (part) return; // another hand holds a part: ignore this slot
    this.slots.set(hand, { mode: 'rotate', last: point });
    const other = this.otherSlot(hand);
    if (other?.mode === 'rotate') {
      this.slots.get(hand)!.mode = 'zoom';
      other.mode = 'zoom';
      this.startCamDist = this.camDistance();
      this.startHandDist = Math.max(this.handDistance(), MIN_ZOOM_HAND_DIST);
    }
  }

  private pinchMove(hand: InputSlot, point: Vec3): void {
    const s = this.slots.get(hand);
    if (!s) return;
    const prev = s.last;
    s.last = point;
    if (s.mode === 'grab') this.dragPart(point);
    else if (s.mode === 'rotate') this.rotate(point.x - prev.x, point.y - prev.y);
    else {
      const cur = this.handDistance();
      if (cur > 0) this.setDistance((this.startCamDist * this.startHandDist) / cur);
    }
  }

  private pinchEnd(hand: InputSlot): void {
    const s = this.slots.get(hand);
    if (!s) return;
    this.slots.delete(hand);
    if (s.mode === 'grab') {
      const part = this.held;
      this.held = null;
      if (part) this.opts.onRelease?.(part);
    } else if (s.mode === 'zoom') {
      for (const o of this.slots.values()) if (o.mode === 'zoom') o.mode = 'rotate';
    }
  }

  private beginGrab(hand: InputSlot, point: Vec3, part: Part): void {
    const { camera, model } = this.opts;
    const worldPos = part.object.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    this.plane.setFromNormalAndCoplanarPoint(dir, worldPos);
    this.held = part;
    this.slots.set(hand, { mode: 'grab', last: point });
    const hit = this.intersect(point);
    if (hit) this.grabOffset.copy(part.object.position).sub(model.root.worldToLocal(hit));
    else this.grabOffset.set(0, 0, 0);
    this.opts.onGrab?.(part);
  }

  private dragPart(point: Vec3): void {
    if (!this.held) return;
    const hit = this.intersect(point);
    if (!hit) return;
    this.opts.model.root.updateMatrixWorld(true);
    this.held.object.position.copy(this.opts.model.root.worldToLocal(hit)).add(this.grabOffset);
  }

  private intersect(point: Vec3): THREE.Vector3 | null {
    this.raycaster.setFromCamera(imageToNdc(point), this.opts.camera);
    return this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
  }

  private rotate(dx: number, dy: number): void {
    const r = this.opts.model.root.rotation;
    r.y += dx * 2 * Math.PI;
    r.x = THREE.MathUtils.clamp(r.x + dy * Math.PI, -PITCH_LIMIT, PITCH_LIMIT);
  }

  private otherSlot(hand: InputSlot): SlotState | undefined {
    if (hand === 'M') return undefined;
    return this.slots.get(hand === 'A' ? 'B' : 'A');
  }

  private handDistance(): number {
    const a = this.slots.get('A');
    const b = this.slots.get('B');
    return a && b ? Math.hypot(a.last.x - b.last.x, a.last.y - b.last.y) : 0;
  }

  private camDistance(): number {
    return this.opts.camera.position.length();
  }

  private setDistance(d: number): void {
    const { camera, model } = this.opts;
    const dist = THREE.MathUtils.clamp(d, ZOOM_MIN * model.radius, ZOOM_MAX * model.radius);
    const dir = camera.position.clone().normalize();
    camera.position.copy(dir.multiplyScalar(dist));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  }
}
