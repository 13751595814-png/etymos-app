import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { datasetFiles, readDataset, workspace } from './dataset-files.mjs';

const { values } = parseArgs({ options: { data: { type: 'string' }, out: { type: 'string' } } });
const out = values.out ?? join(workspace, 'mobile', 'src', 'data', 'bundle');
const source = await readDataset(values.data ?? join(workspace, 'data'));
const errors = Object.values(source).flatMap(result => result.error ?? []);
if (errors.length) {
  console.error('Offline bundle was skipped. ' + errors.join('; '));
  process.exitCode = 1;
} else {
  await mkdir(out, { recursive: true });
  const outputs = datasetFiles.map(name => {
    const file = join(out, name + '.json');
    return { file, temp: file + '.' + randomUUID() + '.tmp', content: JSON.stringify(source[name].rows) + '\n' };
  });
  try {
    for (const output of outputs) await writeFile(output.temp, output.content, { flag: 'wx', encoding: 'utf8' });
    for (const output of outputs) await rename(output.temp, output.file);
  } finally {
    await Promise.all(outputs.map(output => rm(output.temp, { force: true }).catch(() => {})));
  }
  const bytes = outputs.reduce((total, output) => total + Buffer.byteLength(output.content), 0);
  console.log('Bundled ' + outputs.length + ' curriculum files (' + Math.round(bytes / 1024) + ' KiB) into ' + out);
}
