const smoothingFactor = (cutoffHz: number, dtSec: number): number => {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
};

/** One-Euro filter (Casiez et al. 2012). The first sample passes through unchanged. */
export class OneEuroFilter {
  private prevRaw: number | null = null;
  private prevFiltered = 0;
  private prevDeriv = 0;
  private prevT = 0;

  constructor(
    private readonly minCutoff: number,
    private readonly beta: number,
    private readonly dCutoff: number,
  ) {}

  filter(value: number, tMs: number): number {
    if (this.prevRaw === null) {
      this.prevRaw = value;
      this.prevFiltered = value;
      this.prevDeriv = 0;
      this.prevT = tMs;
      return value;
    }
    const dt = (tMs - this.prevT) / 1000;
    if (dt <= 0) return this.prevFiltered;
    const rawDeriv = (value - this.prevRaw) / dt;
    const aD = smoothingFactor(this.dCutoff, dt);
    const deriv = aD * rawDeriv + (1 - aD) * this.prevDeriv;
    const cutoff = this.minCutoff + this.beta * Math.abs(deriv);
    const a = smoothingFactor(cutoff, dt);
    const filtered = a * value + (1 - a) * this.prevFiltered;
    this.prevRaw = value;
    this.prevFiltered = filtered;
    this.prevDeriv = deriv;
    this.prevT = tMs;
    return filtered;
  }

  reset(): void {
    this.prevRaw = null;
  }
}
