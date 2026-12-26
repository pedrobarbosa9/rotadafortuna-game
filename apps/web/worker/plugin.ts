import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { BRAND } from '../../../packages/shared/src/brand.ts';

const PUBLIC = new URL('../public/', import.meta.url);

/** Letras de outros alfabetos e o som, que começa desligado: o navegador só os busca se precisar, e ninguém os baixa antes. */
const RARELY_USED = /-(latin-ext|vietnamese|cyrillic|cyrillic-ext|greek)-|\.mp3$/;

const manifest = {
  name: BRAND.name,
  short_name: BRAND.name,
  description: BRAND.tagline,
  lang: 'pt-BR',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#0f2346',
  theme_color: '#0f2346',
  icons: [
    { src: '/icone.svg', sizes: 'any', type: 'image/svg+xml' },
    { src: '/icone-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icone-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icone-recortavel-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

/** O texto da licença de cada pacote que foi parar na página, como as licenças exigem. */
export function licensesOf(moduleIds: string[]): string {
  const roots = new Set<string>();
  for (const id of moduleIds) {
    const path = id.replaceAll('\\', '/').replace(/^\0/, '');
    const root = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/@][^/]*)\//.exec(path)?.[1];
    if (root) roots.add(root);
  }
  const texts = [...roots].sort((a, b) => a.localeCompare(b)).map((root) => {
    const { name, version, license } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, string>;
    const file = readdirSync(root).find((entry) => /^licen[cs]e/i.test(entry));
    const text = file ? readFileSync(join(root, file), 'utf8').trim() : 'O pacote não traz o texto da licença.';
    return `${name} ${version} (${license})\n\n${text}`;
  });
  return [`Bibliotecas e fontes de terceiros servidas com ${BRAND.name}.`, ...texts].join(`\n\n${'-'.repeat(80)}\n\n`);
}

/** Torna a interface instalável e capaz de abrir sem rede: gera o manifesto e o service worker com a lista do build. */
export function offlineShell(): Plugin {
  return {
    name: 'interface-sem-rede',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      this.emitFile({ type: 'asset', fileName: 'licencas.txt', source: licensesOf([...this.getModuleIds()]) });
      this.emitFile({ type: 'asset', fileName: 'manifesto.webmanifest', source: JSON.stringify(manifest) });
      const built = Object.values(bundle).filter(({ fileName }) => fileName !== 'index.html' && !RARELY_USED.test(fileName));
      const files = ['/', '/manifesto.webmanifest', ...readdirSync(PUBLIC).map((name) => `/${name}`), ...built.map(({ fileName }) => `/${fileName}`)];
      const digest = createHash('sha256').update(JSON.stringify(manifest));
      // Os arquivos do build têm um resumo do conteúdo no nome. Os de `public` e a página, não.
      for (const name of readdirSync(PUBLIC)) digest.update(name).update(readFileSync(new URL(name, PUBLIC)));
      const page = bundle['index.html'];
      if (page?.type === 'asset') digest.update(page.source);
      const source = readFileSync(new URL('sw.js', import.meta.url), 'utf8');
      digest.update(source).update(files.join());
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source
          .replace("'__VERSION__'", JSON.stringify(digest.digest('hex').slice(0, 12)))
          .replace('__FILES__', JSON.stringify(files))
          .replace("'__BRAND__'", JSON.stringify(BRAND.name)),
      });
    },
  };
}

/**
 * Deixa o código e o estilo já comprimidos ao lado dos originais: são três quartos a menos para baixar. Feito uma vez,
 * no build, usa o esforço máximo e não custa nada ao servidor. As fontes já vêm comprimidas.
 */
export function precompress(): Plugin {
  return {
    name: 'arquivos-comprimidos',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      for (const fileName of Object.keys(bundle).filter((name) => /^assets\/.*\.(js|css)$/.test(name))) {
        const file = join(dir!, fileName);
        const source = readFileSync(file);
        writeFileSync(`${file}.br`, brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: source.length } }));
        writeFileSync(`${file}.gz`, gzipSync(source, { level: 9 }));
      }
    },
  };
}
