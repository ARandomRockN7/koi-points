import { build } from 'esbuild';
import './schema.mjs';

await build({
  entryPoints: ['src/server/main.ts', 'src/server/seed.ts', 'src/server/vercel.ts'],
  outdir: 'dist/server',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  loader: { '.sql': 'text' },
});
