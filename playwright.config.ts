import { defineConfig, devices } from '@playwright/test';
import { CONTROL_PORT, GAME_PORT } from './e2e/ports';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  // O servidor de testes tem uma única fila de dados escolhidos, então os testes vão em sequência.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${GAME_PORT}`,
    trace: 'retain-on-failure',
    locale: 'pt-BR',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: ['**/full-match.spec.ts', '**/iphone.spec.ts'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    // O motor do Safari em tamanhos de iPhone. É o motor, não o aparelho: teclado, barras e gestos do iOS não existem aqui.
    { name: 'iphone', testMatch: '**/iphone.spec.ts', use: { ...devices['iPhone 14'] } },
    // Uma partida inteira leva dezenas de minutos: fica fora da rodada comum (npm run test:e2e:partida).
    { name: 'partida', testMatch: '**/full-match.spec.ts', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run build -w @rota/web && npx tsx e2e/server.ts',
    url: `http://127.0.0.1:${CONTROL_PORT}/pronto`,
    reuseExistingServer: true,
    timeout: 90_000,
  },
});
