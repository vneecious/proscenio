/** Copies the license into the package being packed, because npm only looks for it in the folder of the package. */
import { copyFileSync } from 'node:fs';

for (const name of ['LICENSE', 'NOTICE']) copyFileSync(new URL(`../${name}`, import.meta.url), name);
