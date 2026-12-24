import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { licensesOf } from '../worker/plugin';

const inPackages = (path: string): string => fileURLToPath(new URL(`../../../node_modules/${path}`, import.meta.url));

describe('licenças do que a página usa', () => {
  const text = licensesOf([
    '/projeto/apps/web/src/App.tsx',
    inPackages('react/index.js'),
    inPackages('react/jsx-runtime.js'),
    `\0${inPackages('zod/index.js')}?commonjs-module`,
    inPackages('@fontsource-variable/gabarito/index.css'),
  ]);

  it('cada pacote aparece uma vez, com nome, versão, licença e o texto dela', () => {
    expect(text.match(/^react \d+\.\d+\.\d+ \(MIT\)$/gm)).toHaveLength(1);
    expect(text).toMatch(/^zod \d+\.\d+\.\d+ \(MIT\)$/m);
    expect(text).toContain('Permission is hereby granted');
    expect(text).not.toContain('O pacote não traz');
  });

  it('as fontes levam o aviso da OFL, que exige o texto junto dos arquivos', () => {
    expect(text).toMatch(/^@fontsource-variable\/gabarito \S+ \(OFL-1\.1\)$/m);
    expect(text).toContain('SIL OPEN FONT LICENSE');
  });
});
