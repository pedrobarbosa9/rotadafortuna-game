# Testes

| Comando | O que roda |
| --- | --- |
| `npm test` | Regras, servidor e lógica da interface (Vitest) |
| `npm run test:e2e` | Navegadores reais (Playwright) |
| `npm run simulate -- 150` | Equilíbrio econômico com bots |
| `npm run check` | Tipos, lint, testes e build |

Na primeira vez, o Playwright precisa do navegador: `npx playwright install chromium`.

## Camadas

### Regras: `packages/game-engine/test`

`TestGame` monta cenários e confere todos os invariantes depois de **cada** ação. Os dados são roteirizados; uma rolagem não prevista falha o teste.

| Arquivo | Cobre |
| --- | --- |
| `data` | 40 casas, curva econômica, 32 cartas, texto igual ao efeito |
| `movement` | Passo exato, volta, Início, duplas, três duplas, ordem de turno |
| `property` | Compra, recusa, aluguel básico, dobrado, construído e de empresas |
| `finance` | Imposto, bônus, hipoteca, resgate, dívida, falência |
| `building` | Uniformidade, estoque, hotel, venda pela metade |
| `jail` | Visita, fiança, dupla, carta, três tentativas |
| `cards` | Cada tipo de efeito, descarte e reembaralhamento |
| `trade` | Atomicidade, hipotecados, propostas que perdem a validade |
| `auction` | Lances, tempo, desistência, abandono |
| `endgame` | Tempo, patrimônio, desempate, abandono |
| `simulation` | Partidas inteiras com bots razoáveis e com jogadas aleatórias |

### Servidor: `apps/server/test`

Sockets reais e um banco temporário por teste.

- `rooms`: criar, entrar, sala cheia, cor repetida, anfitrião, origem, limites de frequência
- `game`: compra e aluguel sincronizados, fora do turno, comando repetido, clique duplo, reconexão, troca de aba, abandono, reinício do servidor
- `fullGame`: partidas completas pela rede, com todos os clientes e o banco idênticos no final

### Interface: `apps/web/test`

- `geometry`: percurso no perímetro, sentido horário, peões sem sobreposição
- `describeEvent`: toda frase do histórico completa, conferida contra partidas simuladas

### Navegador: `e2e`

Cada jogador em um contexto isolado, como se fosse outro aparelho.

- `acceptance`: os 20 passos da seção 26 da especificação
- `rooms`: lobby, convite, seis jogadores, queda, reinício, segunda aba
- `economy`: hotel, negociação, leilão, detenção, falência, nova partida
- `interface`: celular, teclado, movimento reduzido, console limpo

`e2e/server.ts` sobe o servidor real com banco descartável e uma porta de controle, aberta só na própria máquina, para escolher dados e montar cenários. O servidor normal não tem essa porta nem opção que a ative.

## Ao mudar algo

- **Regra:** teste no mecanismo, com o caso permitido e o recusado. Atualize o RULEBOOK.
- **Valor:** `npm test`, `npm run simulate -- 150` e `npm run docs:economy`.
- **Protocolo:** teste no servidor. Atualize REALTIME_PROTOCOL.
- **Tela:** teste de navegador se envolver fluxo entre jogadores.
