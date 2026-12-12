import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const parent = fileURLToPath(new URL('../', import.meta.url));
export const backendDir = existsSync(join(parent, 'package.json')) ? parent : resolve(parent, '..', '..');
