import { describe, expect, it } from 'vitest';
import { OneEuroFilter } from '../src/gestures/oneEuro';
import { ONE_EURO } from '../src/gestures/constants';

const variance = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
};

describe('OneEuroFilter', () => {
  it('constant input passes through', () => {
    const f = new OneEuroFilter(ONE_EURO.minCutoff, ONE_EURO.beta, ONE_EURO.dCutoff);
    for (let i = 0; i < 30; i++) expect(f.filter(0.42, i * 33)).toBeCloseTo(0.42, 9);
  });

  it('reduces jitter on noisy input', () => {
    const f = new OneEuroFilter(ONE_EURO.minCutoff, ONE_EURO.beta, ONE_EURO.dCutoff);
    const noisy: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 200; i++) {
      const v = 0.5 + (i % 2 === 0 ? 0.01 : -0.01) * (1 + (i % 3) * 0.3);
      noisy.push(v);
      out.push(f.filter(v, i * 33));
    }
    expect(variance(out.slice(20))).toBeLessThan(variance(noisy.slice(20)));
  });

  it('reset makes the next sample pass through', () => {
    const f = new OneEuroFilter(1, 0.02, 1);
    f.filter(0, 0);
    f.filter(1, 33);
    f.reset();
    expect(f.filter(0.7, 66)).toBe(0.7);
  });
});
