import type { GestureEvent, HandFrame, HandSlot, Vec3 } from '../tracking/types';
import { classifyHand } from './classify';
import {
  HAND_LOST_MS,
  ONE_EURO,
  PALM_STILL_SPEED,
  PINCH_DEBOUNCE_FRAMES,
  POSE_COOLDOWN_AFTER_PINCH_MS,
  POSE_HOLD_MS,
  SLOT_MATCH_MAX,
} from './constants';
import { OneEuroFilter } from './oneEuro';

const SLOTS: HandSlot[] = ['A', 'B'];

export interface HandSnapshot {
  slot: HandSlot;
  point: Vec3;
  pinching: boolean;
  openPalm: boolean;
  fist: boolean;
  /** 0..1 progress of the current open-palm or fist hold toward POSE_HOLD_MS. */
  holdProgress: number;
}

interface SlotState {
  filterX: OneEuroFilter;
  filterY: OneEuroFilter;
  wrist: Vec3;
  wristTimeMs: number;
  lastSeenMs: number;
  lastPoint: Vec3;
  pinching: boolean;
  flipFrames: number;
  flipPoint: Vec3 | null;
  openSinceMs: number | null;
  fistSinceMs: number | null;
  openPalm: boolean;
  fist: boolean;
}

const newFilter = (): [OneEuroFilter, OneEuroFilter] => [
  new OneEuroFilter(ONE_EURO.minCutoff, ONE_EURO.beta, ONE_EURO.dCutoff),
  new OneEuroFilter(ONE_EURO.minCutoff, ONE_EURO.beta, ONE_EURO.dCutoff),
];

export class GestureTracker {
  private readonly slots = new Map<HandSlot, SlotState>();
  private lastPinchEndMs = -Infinity;
  private lastFrameMs = -Infinity;
  private explodeArmed = true;
  private collapseArmed = true;

  /** Hands seen in the latest frame, with the same smoothed point and committed pinch state the events use. */
  snapshot(): HandSnapshot[] {
    const out: HandSnapshot[] = [];
    for (const slot of SLOTS) {
      const st = this.slots.get(slot);
      if (!st || st.lastSeenMs !== this.lastFrameMs) continue;
      const since = st.openSinceMs ?? st.fistSinceMs;
      const holdProgress = since === null ? 0 : Math.min(1, (this.lastFrameMs - since) / POSE_HOLD_MS);
      out.push({ slot, point: st.lastPoint, pinching: st.pinching, openPalm: st.openPalm, fist: st.fist, holdProgress });
    }
    return out;
  }

  update(frame: HandFrame): GestureEvent[] {
    const events: GestureEvent[] = [];
    const { timeMs, aspect } = frame;
    this.lastFrameMs = timeMs;
    const assignment = this.assign(frame);

    // Slots whose hand is absent: expire after HAND_LOST_MS, otherwise stay silent.
    for (const slot of SLOTS) {
      const st = this.slots.get(slot);
      if (!st || assignment.has(slot)) continue;
      st.openSinceMs = null;
      st.fistSinceMs = null;
      st.openPalm = false;
      st.fist = false;
      st.flipFrames = 0;
      st.flipPoint = null;
      if (timeMs - st.lastSeenMs > HAND_LOST_MS) {
        if (st.pinching) {
          events.push({ type: 'pinchEnd', hand: slot, point: st.lastPoint });
          this.lastPinchEndMs = timeMs;
        }
        this.slots.delete(slot);
      }
    }

    for (const [slot, handIndex] of assignment) {
      const hand = frame.hands[handIndex];
      let st = this.slots.get(slot);
      const cls = classifyHand(hand, aspect, st?.pinching ?? false);
      const wrist = hand.landmarks[0];
      if (!st) {
        const [filterX, filterY] = newFilter();
        st = {
          filterX,
          filterY,
          wrist,
          wristTimeMs: timeMs,
          lastSeenMs: timeMs,
          lastPoint: cls.pinchPoint,
          pinching: false,
          flipFrames: 0,
          flipPoint: null,
          openSinceMs: null,
          fistSinceMs: null,
          openPalm: false,
          fist: false,
        };
        this.slots.set(slot, st);
      }

      const dtSec = (timeMs - st.wristTimeMs) / 1000;
      const speed = dtSec > 0 ? Math.hypot((wrist.x - st.wrist.x) * aspect, wrist.y - st.wrist.y) / dtSec : 0;
      st.wrist = wrist;
      st.wristTimeMs = timeMs;
      st.lastSeenMs = timeMs;

      const smoothed: Vec3 = {
        x: st.filterX.filter(cls.pinchPoint.x, timeMs),
        y: st.filterY.filter(cls.pinchPoint.y, timeMs),
        z: cls.pinchPoint.z,
      };
      st.lastPoint = smoothed;

      // Pinch state with debounce; a fist ends a pinch immediately.
      if (cls.fist && st.pinching) {
        st.pinching = false;
        st.flipFrames = 0;
        st.flipPoint = null;
        events.push({ type: 'pinchEnd', hand: slot, point: smoothed });
        this.lastPinchEndMs = timeMs;
      } else if (cls.pinching !== st.pinching) {
        if (st.flipFrames === 0) st.flipPoint = smoothed;
        st.flipFrames += 1;
        if (st.flipFrames >= PINCH_DEBOUNCE_FRAMES) {
          st.pinching = cls.pinching;
          const point = st.flipPoint ?? smoothed;
          st.flipFrames = 0;
          st.flipPoint = null;
          if (st.pinching) {
            events.push({ type: 'pinchStart', hand: slot, point });
          } else {
            events.push({ type: 'pinchEnd', hand: slot, point: smoothed });
            this.lastPinchEndMs = timeMs;
          }
        }
      } else {
        st.flipFrames = 0;
        st.flipPoint = null;
        if (st.pinching) events.push({ type: 'pinchMove', hand: slot, point: smoothed });
      }

      // Pose hold timers.
      st.openPalm = cls.openPalm;
      st.fist = cls.fist;
      const openOk = cls.openPalm && speed < PALM_STILL_SPEED;
      st.openSinceMs = openOk ? (st.openSinceMs ?? timeMs) : null;
      st.fistSinceMs = cls.fist ? (st.fistSinceMs ?? timeMs) : null;
    }

    this.evaluatePoses(timeMs, events);
    return events;
  }

  private evaluatePoses(timeMs: number, events: GestureEvent[]): void {
    const states = [...this.slots.values()];
    if (!states.some((s) => s.openPalm)) this.explodeArmed = true;
    if (!states.some((s) => s.fist)) this.collapseArmed = true;

    const anyPinching = states.some((s) => s.pinching);
    if (anyPinching) for (const s of states) s.openSinceMs = null;

    if (
      this.explodeArmed &&
      !anyPinching &&
      timeMs - this.lastPinchEndMs >= POSE_COOLDOWN_AFTER_PINCH_MS &&
      states.some((s) => s.openSinceMs !== null && timeMs - s.openSinceMs >= POSE_HOLD_MS)
    ) {
      this.explodeArmed = false;
      events.push({ type: 'explode' });
    }
    if (
      this.collapseArmed &&
      states.some((s) => s.fistSinceMs !== null && timeMs - s.fistSinceMs >= POSE_HOLD_MS)
    ) {
      this.collapseArmed = false;
      events.push({ type: 'collapse' });
    }
  }

  /** Match hands to slots by nearest previous wrist (greedy), else the first free slot. Returns slot → hand index. */
  private assign(frame: HandFrame): Map<HandSlot, number> {
    const result = new Map<HandSlot, number>();
    const usedHands = new Set<number>();
    const pairs: { slot: HandSlot; hand: number; d: number }[] = [];
    frame.hands.slice(0, 2).forEach((h, hi) => {
      const w = h.landmarks[0];
      for (const [slot, st] of this.slots) {
        const d = Math.hypot((w.x - st.wrist.x) * frame.aspect, w.y - st.wrist.y);
        if (d <= SLOT_MATCH_MAX) pairs.push({ slot, hand: hi, d });
      }
    });
    pairs.sort((a, b) => a.d - b.d);
    for (const p of pairs) {
      if (result.has(p.slot) || usedHands.has(p.hand)) continue;
      result.set(p.slot, p.hand);
      usedHands.add(p.hand);
    }
    frame.hands.slice(0, 2).forEach((_, hi) => {
      if (usedHands.has(hi)) return;
      // Prefer a slot whose hand was just lost (fast motion jumps farther than SLOT_MATCH_MAX), then a free one.
      const free =
        SLOTS.find((s) => this.slots.has(s) && !result.has(s)) ?? SLOTS.find((s) => !this.slots.has(s) && !result.has(s));
      if (free) {
        result.set(free, hi);
        usedHands.add(hi);
      }
    });
    return result;
  }
}
