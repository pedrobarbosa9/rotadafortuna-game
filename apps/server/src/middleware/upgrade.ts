import type { Server } from 'node:http';

/**
 * Uma conexão que cai no meio do aperto de mão do WebSocket avisa com um erro, e um erro que ninguém ouve derruba o
 * processo, com todas as mesas. O Socket.IO já deixou esse intervalo aberto mais de uma vez (CVE-2026-137200,
 * CVE-2026-160211). Precisa ser chamado antes de ele se ligar ao servidor.
 */
export function surviveBrokenUpgrades(http: Server): void {
  http.on('upgrade', (_request, socket) => socket.on('error', () => socket.destroy()));
}
