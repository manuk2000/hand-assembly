import { describe, expect, it } from 'vitest';
import { buildManifest } from '../scripts/manifest.mjs';

describe('buildManifest', () => {
  it('picks the glb in each folder', () => {
    expect(
      buildManifest(['01-iphone-12'], { '01-iphone-12': ['original-fbx.zip', 'model-4k.glb'] }),
    ).toEqual([{ id: '01-iphone-12', name: 'Iphone 12', url: 'models/01-iphone-12/model-4k.glb' }]);
  });

  it('prefers model.glb over model-4k.glb', () => {
    const [entry] = buildManifest(['02-guitar'], { '02-guitar': ['model-4k.glb', 'model.glb'] });
    expect(entry.url).toBe('models/02-guitar/model.glb');
  });

  it('skips dot-folders and folders without glb', () => {
    const result = buildManifest(['.claude', '03-engine', '04-empty'], {
      '.claude': ['model.glb'],
      '03-engine': ['model.glb'],
      '04-empty': ['original.zip'],
    });
    expect(result.map((e) => e.id)).toEqual(['03-engine']);
  });

  it('sorts by folder name', () => {
    const result = buildManifest(['02-b', '01-a'], {
      '02-b': ['model.glb'],
      '01-a': ['model.glb'],
    });
    expect(result.map((e) => e.id)).toEqual(['01-a', '02-b']);
  });
});
