# Incidente: <o que as pessoas viram, em uma linha>

Copie este arquivo para `docs/incidentes/AAAA-MM-DD-assunto.md`. Escreva em até dois dias, enquanto a memória ajuda. O texto procura causas, e não culpados: "o comando permitia" em vez de "fulano rodou". Não ponha apelido, código de sala nem endereço de ninguém.

| | |
| --- | --- |
| Data e duração | De quando a primeira pessoa sentiu até a última voltar |
| Quem sentiu | Quantas salas e pessoas, e o que elas não conseguiam fazer |
| Perda de dados | Nenhuma, ou exatamente o quê |
| Versão no ar | `git log -1 --format=%h` |
| Como soubemos | Alguém avisou, log, métrica |

## O que aconteceu

Três a cinco frases que alguém de fora entenda.

## Linha do tempo

| Hora | Fato | Como se sabe |
| --- | --- | --- |
| | | log, métrica, relato |

Só fatos. O que for suposição, escreva "provavelmente".

## Por que aconteceu

A causa, e por que ela passou: que teste não existia, que aviso não tocou, que documento estava errado. Se a causa não foi reproduzida, diga.

## O que ajudou e o que atrapalhou

## O que muda

| Ação | Evita, detecta ou conserta? | Prova |
| --- | --- | --- |
| | | teste que falha sem a correção |

Todo defeito vira um teste permanente e uma linha em [AUDIT.md](AUDIT.md). Se uma regra ou decisão mudou, atualize [RULEBOOK.md](RULEBOOK.md) ou [DECISIONS.md](DECISIONS.md).
