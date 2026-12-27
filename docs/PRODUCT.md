# Produto

**Rota da Fortuna** é um jogo de tabuleiro imobiliário brasileiro para navegador, com partidas online em tempo real de 2 a 6 pessoas. O nome é provisório e fica em `packages/shared/src/brand.ts`.

## Para quem

Amigos e famílias que querem jogar juntos à distância ou na mesma sala, cada um no seu aparelho, sem cadastro nem instalação.

## Promessa

Abrir o site, mandar um código para os amigos e jogar uma partida inteira, do primeiro lance à vitória, com a sensação de uma mesa de verdade.

## Prioridades, nesta ordem

1. Regras corretas e consistentes
2. Multiplayer que aguenta queda, atualização de página e reinício do servidor
3. Interface bonita e clara
4. Sistema financeiro confiável
5. Boa experiência em desktop e celular
6. Código testável e fácil de evoluir

## Identidade

- **Conceito:** sinalização urbana brasileira. Placas de rua esmaltadas no logotipo e na vez do jogador, calçadas e, no centro da mesa, a paisagem da própria rota.
- **Assinatura:** cada grupo de cidades tem cor **e** motivo gráfico (fitas, frevo, dunas, azulejo...). A informação nunca depende só da cor.
- **Princípio:** papel é jogo, azul é mesa. O que pertence à partida é claro; a interface em volta é azul-marinho.
- **Calma:** a paisagem fica em tons de azul, e o dourado cheio é só da jogada. O que não muda a partida mora no menu.
- **Tipos:** Gabarito (fundição brasileira Naipe) e Sofia Sans Condensed, servidas pelo próprio site.
- **Peças:** capivara, jangada, pipa, filtro de barro, bonde, tucano, jacaré, caju, violão, café, bola e coco, desenhadas para o projeto.
- **Empresas:** fictícias, batizadas com figuras do folclore.
- **Voz:** direta, em português do Brasil, com humor leve nas cartas. Erros dizem o que houve e o que fazer.

Nomes, textos, ilustrações, distribuição das casas e valores são próprios. Nenhum elemento de produto comercial é reproduzido.

## O que existe hoje

| | |
| --- | --- |
| A mesa | 40 casas, 32 cartas, detenção, construções, hipotecas, negociação com contraproposta e placa de "Vende-se", leilão, falência |
| Como acaba | Quando resta um, pelo relógio, por uma meta de patrimônio ou por acordo |
| Regras da mesa | Três conjuntos prontos e poucas opções: meta, leilão, onde construir, festa, títulos do começo, dinheiro e salário |
| Bots | Ocupam lugares ou jogam por quem caiu. Negociam, constroem e jogam para vencer |
| A sala | Código, QR Code, senha, plateia, reações prontas, revanche com placar |
| Para aprender | Partida guiada, dicas na primeira vez, regras e um "?" em cada painel |
| Depois do fim | Uma medalha para cada pessoa, o que marcou a partida, gráfico do patrimônio, títulos que mais renderam, replay, resultado para compartilhar |
| Entre partidas | "Minhas partidas", com treze conquistas, guardado só no aparelho |
| No aparelho | Instalável, abre sem rede, avisos de vez, som, música, vibração, tela acesa, padrões realçados, piso da mesa |

## O que ficou de fora, por decisão

Contas, bate-papo, ranking, vários servidores ao mesmo tempo e PostgreSQL. Nenhum deles faz falta para uma mesa de amigos.

## O que ainda não se sabe

- **Se a música convive com outro aplicativo no celular.** O jogo toca pelo caminho que, pela documentação do Chrome e do Safari, não pausa o Spotify e respeita a chave de silencioso do iPhone. Falta ver em um aparelho.
- **Se a economia agrada a pessoas.** O equilíbrio foi medido com bots. `npm run db:stats` resume as partidas de verdade: com umas 30 dá para decidir se algum valor precisa mudar.
- **Como é em um iPhone de verdade.** Só o motor do Safari foi testado.
- **Se os avisos fora da tela chegam.** O envio foi testado com um serviço de mentira.
