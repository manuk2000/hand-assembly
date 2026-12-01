/** @typedef {{ id: string, name: string, url: string }} ModelEntry */

/**
 * @param {string} dir
 * @returns {string}
 */
function displayName(dir) {
  const words = dir.replace(/^\d+-/, '').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * @param {string[]} files
 * @returns {string | undefined}
 */
function pickGlb(files) {
  if (files.includes('model.glb')) return 'model.glb';
  return files
    .filter((f) => f.startsWith('model') && f.endsWith('.glb'))
    .sort()[0];
}

/**
 * @param {string[]} dirNames
 * @param {Record<string, string[]>} filesByDir
 * @returns {ModelEntry[]}
 */
export function buildManifest(dirNames, filesByDir) {
  /** @type {ModelEntry[]} */
  const entries = [];
  for (const dir of [...dirNames].sort()) {
    if (dir.startsWith('.')) continue;
    const glb = pickGlb(filesByDir[dir] ?? []);
    if (!glb) continue;
    entries.push({ id: dir, name: displayName(dir), url: `models/${dir}/${glb}` });
  }
  return entries;
}
