import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { expect, it } from 'vitest';
import { surviveBrokenUpgrades } from '../src/middleware/upgrade';

const HANDSHAKE = [
  'GET /socket.io/?EIO=4&transport=websocket HTTP/1.1',
  'Host: localhost',
  'Upgrade: websocket',
  'Connection: Upgrade',
  'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
  'Sec-WebSocket-Version: 13',
  '',
  '',
].join('\r\n');

it('uma conexão que cai no meio do aperto de mão não derruba o servidor, mesmo com a conferência demorada', async () => {
  const errors: string[] = [];
  const trap = (error: Error): void => void errors.push(error.message);
  const previous = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException').on('uncaughtException', trap);
  const http = createServer();
  surviveBrokenUpgrades(http);
  const io = new Server(http, { allowRequest: (_request, done) => void setTimeout(() => done(null, true), 60) });
  try {
    await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
    const { port } = http.address() as AddressInfo;
    const drop = (): Promise<void> =>
      new Promise((done) => {
        const visitor = connect(port, '127.0.0.1', () => {
          visitor.write(HANDSHAKE);
          setTimeout(() => visitor.resetAndDestroy(), 15);
        });
        visitor.on('error', () => undefined).once('close', () => done());
      });
    await Promise.all(Array.from({ length: 10 }, drop));
    await new Promise((done) => setTimeout(done, 200));
    expect(errors).toEqual([]);
  } finally {
    await io.close();
    process.removeAllListeners('uncaughtException');
    for (const listener of previous) process.on('uncaughtException', listener);
  }
});
