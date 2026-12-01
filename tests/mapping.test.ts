import { describe, expect, it } from 'vitest';
import { imageToNdc } from '../src/interaction/mapping';

describe('imageToNdc', () => {
  it('margin maps 0.1 to -1 and 0.9 to +1', () => {
    const a = imageToNdc({ x: 0.1, y: 0.1, z: 0 });
    expect(a.x).toBeCloseTo(-1);
    expect(a.y).toBeCloseTo(1);
    const b = imageToNdc({ x: 0.9, y: 0.9, z: 0 });
    expect(b.x).toBeCloseTo(1);
    expect(b.y).toBeCloseTo(-1);
    const c = imageToNdc({ x: 0.5, y: 0.5, z: 0 });
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(0);
  });

  it('clamps outside the margin', () => {
    const a = imageToNdc({ x: -0.5, y: 2, z: 0 });
    expect(a.x).toBe(-1);
    expect(a.y).toBe(-1);
  });
});
