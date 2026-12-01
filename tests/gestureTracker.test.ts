import { describe, expect, it } from 'vitest';
import { GestureTracker } from '../src/gestures/gestureTracker';
import type { GestureEvent, RawHand } from '../src/tracking/types';
import { fist, openHand, pinchHand } from './fixtures/hands';

const DT = 33;
const at = (x: number, y = 0.7) => ({ x, y, z: 0 });

/** Feed `hands(i, t)` for frames from t0 (inclusive) to t1 (inclusive) every 33 ms. */
function run(
  tr: GestureTracker,
  t0: number,
  t1: number,
  hands: (t: number) => RawHand[],
): { events: GestureEvent[]; last: number } {
  const events: GestureEvent[] = [];
  let last = t0;
  for (let t = t0; t <= t1; t += DT) {
    events.push(...tr.update({ timeMs: t, aspect: 1, hands: hands(t) }));
    last = t;
  }
  return { events, last };
}
const types = (ev: GestureEvent[]) => ev.map((e) => e.type);

describe('GestureTracker', () => {
  it('pinchStart after 2 frames, not 1', () => {
    const tr = new GestureTracker();
    expect(types(tr.update({ timeMs: 0, aspect: 1, hands: [pinchHand(0.1)] }))).toEqual([]);
    expect(types(tr.update({ timeMs: 33, aspect: 1, hands: [pinchHand(0.1)] }))).toEqual(['pinchStart']);
  });

  it('pinchMove each frame while pinching', () => {
    const tr = new GestureTracker();
    const { events } = run(tr, 0, 33 * 6, () => [pinchHand(0.1)]);
    expect(types(events)).toEqual(['pinchStart', 'pinchMove', 'pinchMove', 'pinchMove', 'pinchMove', 'pinchMove']);
  });

  it('pinchStart uses the smoothed point from the first debounce frame', () => {
    const tr = new GestureTracker();
    const first = tr.update({ timeMs: 0, aspect: 1, hands: [pinchHand(0.1, at(0.5))] });
    expect(first).toEqual([]);
    const ev = tr.update({ timeMs: 33, aspect: 1, hands: [pinchHand(0.1, at(0.55))] });
    const start = ev[0];
    expect(start.type).toBe('pinchStart');
    if (start.type !== 'pinchStart') return;
    const raw = pinchHand(0.1, at(0.5));
    expect(start.point.x).toBeCloseTo((raw.landmarks[4].x + raw.landmarks[8].x) / 2, 6);
  });

  it('hand absent 100 ms → no pinchEnd', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 99, () => [pinchHand(0.1)]);
    const b = run(tr, a.last + DT, a.last + 100, () => []);
    expect(types(b.events)).not.toContain('pinchEnd');
  });

  it('hand absent 250 ms → pinchEnd at last point', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 99, () => [pinchHand(0.1)]);
    const lastMove = a.events.filter((e) => e.type === 'pinchMove').pop();
    const b = run(tr, a.last + DT, a.last + 250, () => []);
    const end = b.events.find((e) => e.type === 'pinchEnd');
    expect(end).toBeDefined();
    expect(lastMove).toBeDefined();
    if (end?.type === 'pinchEnd' && lastMove?.type === 'pinchMove') {
      expect(end.hand).toBe('A');
      expect(end.point).toEqual(lastMove.point);
    }
    expect(b.events.filter((e) => e.type === 'pinchEnd')).toHaveLength(1);
  });

  it('two hands keep their slots when crossing paths slowly', () => {
    const tr = new GestureTracker();
    const events: GestureEvent[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = i * DT;
      const ax = 0.3 + i * 0.01;
      const bx = 0.7 - i * 0.01;
      events.push(
        ...tr.update({ timeMs: t, aspect: 1, hands: [pinchHand(0.1, at(ax, 0.65)), openHand(at(bx, 0.8))] }),
      );
    }
    const pinches = events.filter((e) => e.type === 'pinchStart' || e.type === 'pinchMove' || e.type === 'pinchEnd');
    expect(pinches.length).toBeGreaterThan(30);
    for (const e of pinches) if ('hand' in e) expect(e.hand).toBe('A');
    const lastMove = pinches[pinches.length - 1];
    if ('point' in lastMove) expect(lastMove.point.x).toBeGreaterThan(0.6);
  });

  it('explode once after open palm held 600 ms', () => {
    const tr = new GestureTracker();
    const { events } = run(tr, 0, 700, () => [openHand()]);
    expect(types(events).filter((t) => t === 'explode')).toHaveLength(1);
    const more = run(tr, 733, 2000, () => [openHand()]);
    expect(types(more.events)).not.toContain('explode');
  });

  it('no explode before the hold time', () => {
    const tr = new GestureTracker();
    const { events } = run(tr, 0, 500, () => [openHand()]);
    expect(types(events)).not.toContain('explode');
  });

  it('no explode while pinching', () => {
    const tr = new GestureTracker();
    // Pinch hand has open fingers too; a pinching slot must block explode.
    const { events } = run(tr, 0, 2000, () => [pinchHand(0.1)]);
    expect(types(events)).not.toContain('explode');
  });

  it('no explode within 1 s after pinchEnd', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 300, () => [pinchHand(0.1)]);
    let t = a.last + DT;
    const endFrame = tr.update({ timeMs: t, aspect: 1, hands: [openHand()] });
    const b = run(tr, t + DT, t + DT * 2, () => [openHand()]);
    const endAt = [...endFrame, ...b.events].some((e) => e.type === 'pinchEnd');
    expect(endAt).toBe(true);
    // pinchEnd lands at t+DT (second open frame); nothing explodes until 1 s later.
    const pinchEndTime = t + DT;
    const c = run(tr, b.last + DT, pinchEndTime + 990, () => [openHand()]);
    expect(types(c.events)).not.toContain('explode');
    const d = run(tr, c.last + DT, pinchEndTime + 1200, () => [openHand()]);
    expect(types(d.events)).toContain('explode');
  });

  it('no explode when palm is moving', () => {
    const tr = new GestureTracker();
    const { events } = run(tr, 0, 1500, (t) => [openHand(at(0.3 + (t / 1000) * 0.3))]);
    expect(types(events)).not.toContain('explode');
  });

  it('collapse re-arms only after fist released', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 700, () => [fist()]);
    expect(types(a.events).filter((t) => t === 'collapse')).toHaveLength(1);
    const b = run(tr, a.last + DT, a.last + 1500, () => [fist()]);
    expect(types(b.events)).not.toContain('collapse');
    const c = run(tr, b.last + DT, b.last + 100, () => [pinchHand(0.9)]);
    expect(types(c.events)).not.toContain('collapse');
    const d = run(tr, c.last + DT, c.last + 700, () => [fist()]);
    expect(types(d.events).filter((t) => t === 'collapse')).toHaveLength(1);
  });

  it('fist during pinch emits pinchEnd', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 99, () => [pinchHand(0.1)]);
    expect(types(a.events)).toContain('pinchStart');
    const b = tr.update({ timeMs: a.last + DT, aspect: 1, hands: [fist()] });
    expect(types(b)).toEqual(['pinchEnd']);
  });
});

describe('GestureTracker review fixes', () => {
  it('hand reappearing far away within the grace period keeps its slot and pinch', () => {
    const tr = new GestureTracker();
    const a = run(tr, 0, 33 * 4, () => [pinchHand(0.1, at(0.3))]);
    expect(types(a.events)).toContain('pinchStart');
    // hand lost for 100 ms, then comes back 0.4 to the right (fast motion)
    const t = a.last + 100;
    const ev = tr.update({ timeMs: t, aspect: 1, hands: [pinchHand(0.1, at(0.7))] });
    expect(types(ev)).toEqual(['pinchMove']);
    expect((ev[0] as { hand: string }).hand).toBe('A');
    const later = run(tr, t + DT, t + 400, () => [pinchHand(0.1, at(0.7))]);
    expect(types(later.events)).not.toContain('pinchEnd');
  });

  it('debounce does not carry over a hand absence', () => {
    const tr = new GestureTracker();
    run(tr, 0, 33 * 3, () => [openHand()]);
    // one pinch frame, hand lost briefly, then one pinch frame: still needs 2 consecutive frames
    tr.update({ timeMs: 132, aspect: 1, hands: [pinchHand(0.1)] });
    tr.update({ timeMs: 165, aspect: 1, hands: [] });
    expect(types(tr.update({ timeMs: 198, aspect: 1, hands: [pinchHand(0.1)] }))).toEqual([]);
  });

  it('snapshot reports visible hands with committed pinch state and hold progress', () => {
    const tr = new GestureTracker();
    tr.update({ timeMs: 0, aspect: 1, hands: [pinchHand(0.1, at(0.4))] });
    expect(tr.snapshot()).toEqual([expect.objectContaining({ slot: 'A', pinching: false })]);
    tr.update({ timeMs: 33, aspect: 1, hands: [pinchHand(0.1, at(0.4))] });
    expect(tr.snapshot()[0].pinching).toBe(true);
    const tr2 = new GestureTracker();
    run(tr2, 0, 297, () => [openHand()]);
    const s = tr2.snapshot()[0];
    expect(s.openPalm).toBe(true);
    expect(s.holdProgress).toBeCloseTo(297 / 600, 2);
    tr2.update({ timeMs: 330, aspect: 1, hands: [] });
    expect(tr2.snapshot()).toEqual([]);
  });
});
