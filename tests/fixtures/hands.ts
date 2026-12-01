import type { RawHand, Vec3 } from '../../src/tracking/types';

const DEFAULT_AT: Vec3 = { x: 0.5, y: 0.7, z: 0 };
// Wrist-relative layout (image y grows downwards, hand points up). Wrist to middle MCP = 0.10.
const FINGER_X = [-0.04, 0, 0.03, 0.055]; // index, middle, ring, pinky
const MCP_Y = [-0.1, -0.1, -0.095, -0.085];
const PALM = 0.1;

function build(at: Vec3, rel: Vec3[]): RawHand {
  return { landmarks: rel.map((p) => ({ x: at.x + p.x, y: at.y + p.y, z: 0 })) };
}

function fingers(tipLen: number): Vec3[] {
  // For each finger: MCP, PIP, DIP, tip; tipLen = how far the tip sits past the MCP (negative = curled).
  const out: Vec3[] = [];
  FINGER_X.forEach((x, i) => {
    const m = MCP_Y[i];
    if (tipLen > 0) {
      out.push({ x, y: m, z: 0 }, { x, y: m - tipLen * 0.4, z: 0 }, { x, y: m - tipLen * 0.7, z: 0 }, { x, y: m - tipLen, z: 0 });
    } else {
      // curled: PIP stays above MCP, tip folds back below MCP toward the wrist
      out.push({ x, y: m, z: 0 }, { x, y: m - 0.04, z: 0 }, { x, y: m - 0.01, z: 0 }, { x, y: m + 0.05, z: 0 });
    }
  });
  return out;
}

function thumb(tip: Vec3): Vec3[] {
  return [
    { x: -0.03, y: -0.03, z: 0 },
    { x: -0.06, y: -0.06, z: 0 },
    { x: -0.08, y: -0.09, z: 0 },
    tip,
  ];
}

function compose(at: Vec3, thumbTip: Vec3, tipLen: number): RawHand {
  return build(at, [{ x: 0, y: 0, z: 0 }, ...thumb(thumbTip), ...fingers(tipLen)]);
}

export function openHand(at: Vec3 = DEFAULT_AT): RawHand {
  return compose(at, { x: -0.1, y: -0.12, z: 0 }, 0.11);
}

export function fist(at: Vec3 = DEFAULT_AT): RawHand {
  // Thumb tip rests against the curled index tip, so the raw pinch ratio is small.
  return compose(at, { x: -0.035, y: -0.045, z: 0 }, -1);
}

/** Open hand whose thumb tip sits horizontally from the index tip so dist(4,8)/dist(0,9) == ratio at aspect 1. */
export function pinchHand(ratio: number, at: Vec3 = DEFAULT_AT): RawHand {
  const indexTip: Vec3 = { x: FINGER_X[0], y: MCP_Y[0] - 0.11, z: 0 };
  return compose(at, { x: indexTip.x - ratio * PALM, y: indexTip.y, z: 0 }, 0.11);
}
