# Rota da Fortuna

Jogo de tabuleiro imobiliário brasileiro para navegador. De 2 a 6 pessoas, cada uma no seu aparelho, em tempo real, sem cadastro nem instalação.

![A mesa no computador, no fim de um turno](docs/img/mesa.png)

<img src="docs/img/celular.png" alt="A mesma mesa no celular" width="240" align="right">

- **Joga-se com gente ou com bots.** Um código abre a mesa para os amigos. Os bots compram, negociam, constroem e jogam para ganhar, sem ver dados nem cartas.
- **Aguenta o mundo real.** Página recarregada, internet que cai, servidor que reinicia: cada pessoa volta ao mesmo lugar, e nenhuma jogada confirmada se perde.
- **As regras são da mesa.** Clássica, Rápida ou Maratona, ou cada valor escolhido à mão: leilão, onde construir, títulos no começo, meta de patrimônio e mais.
- **Cabe no celular**, em pé ou deitado, e funciona com teclado e leitor de tela.
- **Ensina a jogar.** Uma partida guiada, dicas na primeira vez e um "?" em cada painel.

## Começar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo.

```
npm install
npm run setup
npm run dev
```

Abra http://localhost:5173, crie uma partida e mande o código para quem vai jogar. Para experimentar sozinho, use "Jogar contra bots" ou "Aprender jogando", na página inicial.

## Jogar com outras pessoas

```
npm run build
npm start
```

| Onde estão os outros | O que fazer |
| --- | --- |
| Na mesma casa | O terminal mostra o endereço para os aparelhos da rede. [Passo a passo](docs/HOSTING.md) |
| Em outra casa | Um túnel gratuito leva o jogo até lá sem abrir o roteador. [Como e com que limites](docs/HOSTING.md#pela-internet-com-túnel-da-cloudflare) |
| Em qualquer lugar, sempre no ar | Exige um servidor alugado. Ainda não foi feito. [O que falta](docs/DEPLOYMENT.md) |

Não abra a porta do seu roteador para jogar pela internet.

As partidas ficam em `data/rota.db`. Salas paradas por 30 dias são apagadas; lobbies em que nada começou, em 24 horas. Para mudar portas, prazos e limites, copie `.env.example` para `.env`: tudo tem valor padrão.

## Como é feito

TypeScript de ponta a ponta, em quatro pacotes:

| Caminho | O que é | Com quê |
| --- | --- | --- |
| `packages/shared` | Tipos, protocolo e limites que página e servidor combinam | Zod |
| `packages/game-engine` | As regras, puras e sem relógio nem rede, e os bots | Nada |
| `apps/server` | Salas, gravação e transmissão. É quem decide tudo | Express, Socket.IO, Prisma, SQLite |
| `apps/web` | A mesa, em CSS e SVG | React, Tailwind, Vite |
| `e2e` | Navegadores de verdade jogando entre si | Playwright |

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Desenvolvimento, com recarga |
| `npm run build` e `npm start` | Versão final, em um processo só. `npm run start:log` também guarda o log em `data/logs` |
| `npm run check` | Tipos, lint, testes, links da documentação e build. Rode antes de enviar |
| `npm test` | Regras, servidor e lógica da interface |
| `npm run test:e2e` | Navegadores reais. Na primeira vez, `npx playwright install chromium webkit` |
| `npm run simulate -- 150` | Mede o equilíbrio com partidas entre bots |
| `npm run db:backup` | Copia o banco, mesmo com o jogo ligado |

Os outros testes estão em [TESTING.md](docs/TESTING.md), e os de cópia e restauração, em [HOSTING.md](docs/HOSTING.md#backup-diário-no-windows).

## Documentação

O índice está em [docs/README.md](docs/README.md). Para mudar o jogo, comece por [CONTRIBUTING.md](CONTRIBUTING.md). As novidades estão em [CHANGELOG.md](CHANGELOG.md).

Todos os direitos reservados. Fontes e bibliotecas de terceiros têm as próprias licenças, em `/licencas.txt`, dentro do jogo. A origem dos sons está em [apps/web/src/assets](apps/web/src/assets/README.md): leia antes de tornar o repositório público.
