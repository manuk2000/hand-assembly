import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachMouseInput } from '../src/interaction/mouseInput';
import type { GestureEvent } from '../src/tracking/types';

function setup() {
  const listeners = new Map<string, (ev: unknown) => void>();
  vi.stubGlobal('window', {
    addEventListener: (t: string, cb: (ev: unknown) => void) => listeners.set(t, cb),
    removeEventListener: vi.fn(),
  });
  const canvas = { addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as HTMLCanvasElement;
  const emitted: GestureEvent[] = [];
  attachMouseInput(canvas, (e) => emitted.push(e));
  const press = (init: Record<string, unknown>) => listeners.get('keydown')!({ key: 'e', ...init });
  return { emitted, press };
}

describe('mouseInput keys', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('E and C emit explode and collapse', () => {
    const s = setup();
    s.press({ key: 'e', target: { tagName: 'CANVAS' } });
    s.press({ key: 'C', target: { tagName: 'BODY' } });
    expect(s.emitted.map((e) => e.type)).toEqual(['explode', 'collapse']);
  });

  it('ignores modified keys and form controls', () => {
    const s = setup();
    s.press({ ctrlKey: true });
    s.press({ metaKey: true });
    s.press({ altKey: true });
    for (const tagName of ['SELECT', 'INPUT', 'TEXTAREA']) s.press({ target: { tagName } });
    expect(s.emitted).toEqual([]);
  });
});

describe('mouseInput reset key', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('R emits resetView', () => {
    const s = setup();
    s.press({ key: 'r', target: { tagName: 'BODY' } });
    expect(s.emitted.map((e) => e.type)).toEqual(['resetView']);
  });
});

describe('mouseInput reset key guards', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('R inside the model picker does nothing', () => {
    const s = setup();
    s.press({ key: 'r', target: { tagName: 'SELECT' } });
    s.press({ key: 'r', metaKey: true });
    expect(s.emitted).toEqual([]);
  });
});
