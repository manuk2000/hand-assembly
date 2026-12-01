export type Vec3 = { x: number; y: number; z: number };
export interface RawHand {
  landmarks: Vec3[];
}
export interface HandFrame {
  timeMs: number;
  aspect: number;
  hands: RawHand[];
}
export type HandSlot = 'A' | 'B';
/** Camera hand slots plus 'M' for the mouse, which never joins two-hand zoom. */
export type InputSlot = HandSlot | 'M';
export type GestureEvent =
  | { type: 'pinchStart' | 'pinchMove' | 'pinchEnd'; hand: InputSlot; point: Vec3 }
  | { type: 'explode' }
  | { type: 'collapse' }
  | { type: 'zoomBy'; factor: number }
  | { type: 'resetView' };
