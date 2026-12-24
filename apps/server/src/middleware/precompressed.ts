import type { RequestHandler } from 'express';
import { readdirSync } from 'node:fs';

/** Do menor para o maior. */
const ENCODINGS = [
  ['br', '.br'],
  ['gzip', '.gz'],
] as const;

/**
 * O build deixa cada arquivo de código e estilo também comprimido. Aqui só se escolhe o que o navegador entende, e quem
 * entrega continua sendo o `express.static` que vem depois. A lista é lida uma vez: os nomes trazem um resumo do
 * conteúdo, e o servidor é religado a cada versão.
 */
export function precompressed(folder: string): RequestHandler {
  const files = new Set(readdirSync(folder));
  return (request, response, next) => {
    const name = request.path.slice(1);
    const extension = /\.(js|css)$/.exec(name)?.[1];
    if (!extension || !files.has(name)) return next();
    // Um cache no caminho não pode dar a versão comprimida a quem não a pediu.
    response.vary('Accept-Encoding');
    const choice = ENCODINGS.find(([encoding, suffix]) => files.has(name + suffix) && request.acceptsEncodings(encoding));
    if (choice) {
      response.type(extension).set('Content-Encoding', choice[0]);
      request.url = `/${name}${choice[1]}`;
    }
    next();
  };
}
