import { describe, expect, it } from 'vitest';
import { classifyHand } from '../src/gestures/classify';
import { fist, openHand, pinchHand } from './fixtures/hands';

describe('classifyHand', () => {
  it('open hand is openPalm', () => {
    const r = classifyHand(openHand(), 1, false);
    expect(r.openPalm).toBe(true);
    expect(r.fist).toBe(false);
  });
  it('fist is fist', () => {
    const r = classifyHand(fist(), 1, false);
    expect(r.fist).toBe(true);
    expect(r.openPalm).toBe(false);
  });
  it('fist does not pinch', () => {
    expect(classifyHand(fist(), 1, false).pinching).toBe(false);
    expect(classifyHand(fist(), 1, true).pinching).toBe(false);
  });
  it('ratio 0.25 starts pinch', () => {
    expect(classifyHand(pinchHand(0.25), 1, false).pinching).toBe(true);
  });
  it('ratio 0.40 does not start pinch', () => {
    expect(classifyHand(pinchHand(0.4), 1, false).pinching).toBe(false);
  });
  it('hysteresis keeps pinch during ratio 0.31–0.44', () => {
    for (const r of [0.31, 0.38, 0.44]) expect(classifyHand(pinchHand(r), 1, true).pinching).toBe(true);
  });
  it('ratio 0.50 ends pinch', () => {
    expect(classifyHand(pinchHand(0.5), 1, true).pinching).toBe(false);
  });
  it('aspect scales x distances', () => {
    // Horizontal thumb-index gap: ratio 0.25 at aspect 1 grows with aspect, so pinch is lost.
    const h = pinchHand(0.25);
    expect(classifyHand(h, 1, false).pinching).toBe(true);
    expect(classifyHand(h, 16 / 9, false).pinching).toBe(false);
  });
  it('pinchPoint is the midpoint of thumb tip and index tip', () => {
    const h = pinchHand(0.2);
    const r = classifyHand(h, 1, false);
    expect(r.pinchPoint.x).toBeCloseTo((h.landmarks[4].x + h.landmarks[8].x) / 2, 9);
    expect(r.pinchPoint.y).toBeCloseTo((h.landmarks[4].y + h.landmarks[8].y) / 2, 9);
  });
});
