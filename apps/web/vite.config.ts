import { BRAND } from '../../packages/shared/src/brand.ts';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { offlineShell, precompress } from './worker/plugin.ts';

const server = process.env.SERVER_URL ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    offlineShell(),
    precompress(),
    {
      name: 'marca-no-html',
      transformIndexHtml: (html) =>
        html.replaceAll('%BRAND_NAME%', BRAND.name).replaceAll('%BRAND_TAGLINE%', BRAND.tagline),
    },
  ],
  server: {
    port: 5173,
    // Aceita conexões da rede local, para testar com celular e outros computadores.
    host: true,
    // Por isso só entrega o que a página usa. O padrão é o projeto inteiro, e o banco, as cópias e o log moram nele.
    fs: { allow: ['.', '../../packages', '../../node_modules'] },
    proxy: {
      '/socket.io': { target: server, ws: true },
      '/api': server,
    },
  },
  build: {
    target: 'es2022',
    // Uma fonte ou um som embutidos obrigariam a política de conteúdo a aceitar `data:`.
    assetsInlineLimit: (file) => (/\.(woff2|mp3)$/.test(file) ? false : undefined),
  },
});
