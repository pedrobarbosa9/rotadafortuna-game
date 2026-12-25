# Acessibilidade

O objetivo é a WCAG 2.1 nível AA. O que segue diz o que foi conferido por máquina, o que foi por gente, e o que ninguém conferiu.

## O que o jogo faz

- **Cor nunca é a única pista.** Cada grupo tem um motivo, cada dono um peão e cada aviso um ícone ou texto. "Realçar padrões", em Preferências, deixa os motivos bem mais fortes.
- **Teclado:** tudo se faz sem mouse. A tela de fim começa em quem venceu. O foco volta a quem abriu a janela ou, se esse botão sumiu, ao painel da decisão.
- **Leitor de tela:** vez, carta, aluguel, leilão, dívida, falência e reações são falados por uma região viva, também dentro das janelas.
- **Movimento reduzido:** respeita a opção do sistema. O peão chega sem andar casa a casa, e as reações não pulam.
- **Toque:** botões com pelo menos 44 px.
- **Som:** desligado de início, e nunca é o único aviso.
- **Tempo:** a partida sem relógio não tem prazo. A mesa pode escolher esperar por quem demora, e a primeira decisão com relógio vai até 3 minutos.

## O que foi conferido

| O quê | Como |
| --- | --- |
| Regras automáticas da WCAG 2.1 AA em todas as telas, no computador e no celular | axe, em `e2e/accessibility.spec.ts` |
| Contraste também dos botões desabilitados | O mesmo teste. O axe os ignora |
| O que é anunciado, dentro e fora das janelas | O teste lê a região viva |
| Retorno do foco | Teclado, no navegador |
| Tamanho e alcance dos botões, texto cortado | `mobile`, `iphone` e `layout`, de 320 px ao monitor |
| Contornos com movimento reduzido | `interface` |

## O que não foi

- **Nenhuma pessoa com leitor de tela jogou.** NVDA, JAWS, TalkBack e VoiceOver não foram usados. O teste sabe que o texto foi anunciado, não se ele faz sentido no ritmo da mesa.
- **Nenhuma pessoa com daltonismo opinou** sobre os motivos.
- **Nenhum iPhone de verdade.** Só o motor do Safari.
- Controle por voz, acionadores e ampliação do sistema acima de 200%.
- O tabuleiro no celular mostra siglas. O nome completo está no texto lido e no percurso, abaixo dele.

## Avisar de um problema

Conte a quem hospeda o jogo: a tela em que estava, o que tentou fazer, o aparelho, o navegador e a ferramenta de apoio, com as versões. Não mande o código da sala, que é o convite. Um problema que impede de jogar tem prioridade sobre qualquer novidade.
