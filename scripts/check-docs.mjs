/**
 * Confere os links entre as páginas da documentação: o arquivo existe, e a seção também.
 * Uso: npm run docs:check
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'data', 'reports', 'test-results', 'playwright-report', '.stryker-tmp']);

const pagesIn = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(folder, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : pagesIn(path);
    return entry.name.endsWith('.md') ? [path] : [];
  });

/** O texto sem os blocos de código: um "#" ali é comentário, e um "[x](y)" é exemplo. */
const proseOf = (path) => readFileSync(path, 'utf8').replace(/^```[\s\S]*?^```/gm, '');

/** O nome que o GitHub dá a cada título, com um número a mais nos repetidos. */
function anchorsOf(path) {
  const seen = new Map();
  return new Set(
    [...proseOf(path).matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, title]) => {
      const plain = title.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim().toLowerCase();
      const slug = plain.replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
      const count = seen.get(slug) ?? 0;
      seen.set(slug, count + 1);
      return count === 0 ? slug : `${slug}-${count}`;
    }),
  );
}

const problems = [];
const pages = pagesIn(ROOT);
for (const page of pages) {
  for (const [, link] of proseOf(page).replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(link)) continue;
    const [file, anchor] = link.split('#');
    const target = file ? resolve(dirname(page), decodeURIComponent(file)) : page;
    const where = `${relative(ROOT, page)}: ${link}`;
    if (!existsSync(target)) problems.push(`${where} (o arquivo não existe)`);
    else if (anchor && target.endsWith('.md') && !anchorsOf(target).has(decodeURIComponent(anchor))) problems.push(`${where} (a seção não existe)`);
  }
}

if (problems.length > 0) {
  console.error(`Links quebrados na documentação:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`Os links das ${pages.length} páginas estão certos.`);
