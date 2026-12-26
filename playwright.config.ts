import { defineConfig, devices } from '@playwright/test';
import { CONTROL_PORT, GAME_PORT } from './e2e/ports';

const SILENT = {
  cookies: [],
  origins: [{ origin: `http://localhost:${GAME_PORT}`, localStorage: [{ name: 'rota-da-fortuna:preferencias', value: '{"muted":true}' }] }],
};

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
    // Cada aba baixaria a música e a decodificaria, e seis navegadores disputam esta máquina. Os testes de som ligam o deles.
    storageState: SILENT,
  },
  // Um contorno de letra um pouco diferente não é um defeito. Um peão uma casa adiante é: ele troca uns mil pontos.
  expect: { toHaveScreenshot: { maxDiffPixels: 400 } },
  projects: [
    {
      name: 'chromium',
      testIgnore: ['**/full-match.spec.ts', '**/iphone.spec.ts', '**/visual.spec.ts'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    // O motor do Safari em tamanhos de iPhone. É o motor, não o aparelho: teclado, barras e gestos do iOS não existem aqui.
    { name: 'iphone', testMatch: '**/iphone.spec.ts', use: { ...devices['iPhone 14'] } },
    // Compara imagens (npm run test:visual). No Safari e no Firefox é para olhar: --project=visual-webkit --update-snapshots
    { name: 'visual', testMatch: '**/visual.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'visual-webkit', testMatch: '**/visual.spec.ts', use: { ...devices['Desktop Safari'] } },
    { name: 'visual-firefox', testMatch: '**/visual.spec.ts', use: { ...devices['Desktop Firefox'] } },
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
