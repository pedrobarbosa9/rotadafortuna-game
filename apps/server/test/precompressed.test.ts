import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import express from 'express';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { precompressed } from '../src/middleware/precompressed';

const CODE = 'const frase = "a fortuna muda de mãos";\n'.repeat(200);
let folder: string;
let server: Server;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'rota-'));
  writeFileSync(join(folder, 'index-a1.js'), CODE);
  writeFileSync(join(folder, 'index-a1.js.br'), brotliCompressSync(CODE));
  writeFileSync(join(folder, 'index-a1.js.gz'), gzipSync(CODE));
  writeFileSync(join(folder, 'solto-b2.css'), 'p{color:red}');
  writeFileSync(join(folder, 'letra-c3.woff2'), 'fonte');
  const app = express();
  app.use('/assets', precompressed(folder), express.static(folder, { immutable: true, maxAge: '1y' }));
  await new Promise<void>((done) => (server = app.listen(0, () => done())));
});
afterAll(async () => {
  await new Promise((done) => server.close(done));
  rmSync(folder, { recursive: true, force: true });
});

/** O `fetch` descomprime sozinho e pede do jeito dele. */
function ask(path: string, accept?: string, more: Record<string, string> = {}): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  const headers = { ...(accept === undefined ? {} : { 'Accept-Encoding': accept }), ...more };
  return new Promise((done, fail) => {
    get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, headers }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('end', () => done({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(parts) }));
    }).on('error', fail);
  });
}

it.each([
  ['um navegador de hoje', 'gzip, deflate, br, zstd', 'br', brotliDecompressSync],
  ['um que só conhece gzip', 'gzip, deflate', 'gzip', gunzipSync],
  ['um que recusa o brotli', 'br;q=0, gzip', 'gzip', gunzipSync],
  ['um que não aceita nada', 'identity', undefined, (body: Buffer) => body],
  ['um que não diz', undefined, undefined, (body: Buffer) => body],
])('%s recebe o que entende, com o tipo do original', async (_who, accept, encoding, open) => {
  const { status, headers, body } = await ask('/assets/index-a1.js?x=1', accept);
  expect(status).toBe(200);
  expect(headers['content-encoding']).toBe(encoding);
  expect(headers['content-type']).toMatch(/^text\/javascript/);
  expect(headers['cache-control']).toBe('public, max-age=31536000, immutable');
  expect(headers.vary).toContain('Accept-Encoding');
  expect(open(body).toString()).toBe(CODE);
  if (encoding) expect(body.length).toBeLessThan(CODE.length / 4);
});

it('a versão guardada pelo navegador continua valendo, e cada codificação tem a sua marca', async () => {
  const brotli = await ask('/assets/index-a1.js', 'br');
  const plain = await ask('/assets/index-a1.js');
  expect(brotli.headers.etag).not.toBe(plain.headers.etag);
  expect((await ask('/assets/index-a1.js', 'br', { 'If-None-Match': brotli.headers.etag! })).status).toBe(304);
});

it('o que não foi comprimido no build segue como está, e o que não existe continua não existindo', async () => {
  for (const [path, content] of [['/assets/solto-b2.css', 'p{color:red}'], ['/assets/letra-c3.woff2', 'fonte']] as const) {
    const { headers, body } = await ask(path, 'br, gzip');
    expect(headers['content-encoding']).toBeUndefined();
    expect(body.toString()).toBe(content);
  }
  for (const path of ['/assets/nada.js', '/assets/..%2f..%2fpackage.js', '/assets/%2e%2e/index-a1.js']) {
    expect((await ask(path, 'br')).status).toBeGreaterThanOrEqual(400);
  }
});
