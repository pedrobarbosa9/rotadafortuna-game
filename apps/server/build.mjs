import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { dependencies } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));

// Os pacotes @rota/* são TypeScript puro e entram no bundle; o resto vem de node_modules.
await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  external: Object.keys(dependencies)
    .filter((name) => !name.startsWith('@rota/'))
    .flatMap((name) => [name, `${name}/*`]),
});
