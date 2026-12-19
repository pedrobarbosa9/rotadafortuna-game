# Rota da Fortuna

Jogo de tabuleiro imobiliário brasileiro para navegador. De 2 a 6 pessoas, cada uma no seu aparelho, em tempo real.

## Começar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo.

```
npm install
npm run setup
npm run dev
```

Abra http://localhost:5173, crie uma partida e mande o código para quem vai jogar.

Para testar sozinho, abra o convite em uma janela anônima ou em outro navegador.

## Jogar com outras pessoas

**Na mesma rede (Wi-Fi de casa).** Gere a versão final e inicie:

```
npm run build
npm start
```

Os outros aparelhos acessam `http://IP-DO-SEU-COMPUTADOR:3001`. No Windows, o IP aparece com `ipconfig`, em "Endereço IPv4". Se o Firewall perguntar, permita redes privadas.

**Pela internet.** O servidor precisa estar em um endereço público, seja em uma hospedagem, seja por um túnel até o seu computador. É um processo Node comum que serve a interface e o multiplayer na mesma porta, com WebSocket e um arquivo SQLite em `data/`. Atrás de um proxy, defina `TRUST_PROXY=true`. Use `https`. Nada é publicado automaticamente.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Desenvolvimento, com recarga |
| `npm run build` e `npm start` | Versão final, em um processo só |
| `npm test` | Testes das regras e do servidor |
| `npm run test:e2e` | Testes em navegadores reais (antes: `npx playwright install chromium`) |
| `npm run check` | Tipos, lint, testes e build |
| `npm run simulate -- 150` | Mede o equilíbrio com partidas entre bots |

## Configuração

Tudo tem valor padrão. Para mudar, copie `.env.example` para `.env`.

As partidas ficam em `data/rota.db`. Salas paradas por 30 dias são apagadas.

## Documentação

- [Regras do jogo](docs/RULEBOOK.md)
- [Economia e tabelas](docs/ECONOMY.md)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Protocolo em tempo real](docs/REALTIME_PROTOCOL.md)
- [Testes](docs/TEST_PLAN.md)
- [Decisões](docs/DECISIONS.md)
- [Produto](docs/PRODUCT_BRIEF.md)
