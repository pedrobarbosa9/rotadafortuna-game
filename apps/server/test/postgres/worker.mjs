import { workerData } from 'node:worker_threads';
import pg from 'pg';

/** Consulta o PostgreSQL enquanto a thread do teste espera parada pelo sinal. */
const { url, signal, port } = workerData;

// O Prisma grava as horas em UTC, sem fuso. O driver as leria como hora local.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMP, (text) => `${text.replace(' ', 'T')}Z`);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
const client = new pg.Client({ connectionString: url });
const ready = client.connect();

port.on('message', async ({ schema, sql, params }) => {
  let reply;
  try {
    await ready;
    await client.query(`SET search_path TO "${schema}"`);
    const result = await client.query(sql, params.length > 0 ? params : undefined);
    reply = { rows: result.rows };
  } catch (error) {
    reply = { error: String(error) };
  }
  port.postMessage(reply);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
