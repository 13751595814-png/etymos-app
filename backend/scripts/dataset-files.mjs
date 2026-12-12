import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const workspace = fileURLToPath(new URL('../../', import.meta.url));
export const datasetFiles = ['units', 'words', 'affixes', 'phrases', 'confusables', 'boss_quizzes'];

export async function readDataset(directory) {
  const entries = await Promise.all(datasetFiles.map(async name => {
    try {
      const value = JSON.parse((await readFile(join(directory, name + '.json'), 'utf8')).replace(/^\uFEFF/u, ''));
      if (!Array.isArray(value) || value.length === 0 ||
          value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
        throw new Error('expected a non-empty array of objects');
      }
      return [name, { rows: value }];
    } catch (error) {
      const reason = error.code === 'ENOENT' ? 'file missing' : error instanceof SyntaxError ? 'JSON is incomplete or invalid' : error.message;
      return [name, { rows: [], error: name + '.json — ' + reason }];
    }
  }));
  return Object.fromEntries(entries);
}
