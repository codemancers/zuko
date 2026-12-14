import { mkdir, writeFile } from 'node:fs/promises';
import { library } from '@openuidev/dashboard-library';

const out = new URL('../src/generated/openui-spec.json', import.meta.url);
await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, `${JSON.stringify(library.toSpec(), null, 2)}\n`);
console.log('wrote', out.pathname);
