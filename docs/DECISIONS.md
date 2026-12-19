# Decisões

Decisões de regra estão em [RULEBOOK.md](RULEBOOK.md). Aqui ficam as técnicas e de produto.

| # | Decisão | Motivo |
| --- | --- | --- |
| 1 | Fases transitórias (rolar, mover, resolver casa, fim de turno) são eventos, não estados | Uma queda no meio não pode deixar a partida parada entre o dado e o aluguel |
| 2 | Negociação não é uma fase | Ela acontece fora do turno e não deve parar a mesa. As propostas ficam em `state.trades` |
| 3 | Conexão fica na sala, não no estado do jogo | Regras não dependem de quem está online, e presença mudaria o estado sem haver jogada |
| 4 | Um nível de 0 a 5 no lugar de `casas` + `hotel` | Torna impossível representar hotel e casas juntos. `housesOf` e `hotelsOf` fazem a conversão |
| 5 | Um evento `game:action` com união discriminada | Uma validação, uma fila e uma proteção contra repetição para todas as ações |
| 6 | Estado em JSON, mais tabela de eventos | O estado é sempre lido e escrito inteiro; normalizar só acrescentaria pontos de falha. Os eventos dão histórico e auditoria |
| 7 | Salas carregadas sob demanda | Reiniciar o servidor não exige um passo de recuperação: a primeira pessoa que volta traz a sala |
| 8 | O anfitrião pode iniciar sem todos prontos | A especificação só exige dois jogadores. A tela mostra quem falta confirmar |
| 9 | Mudar uma regra desmarca todo mundo | Ninguém começa uma variante sem ter visto |
| 10 | Anfitrião caído só perde o cargo depois de 20 segundos | Atualizar a página não pode custar a função |
| 11 | Sessão guardada por aba e por navegador | Atualizar retoma na hora; fechar e voltar oferece retomar; duas abas podem ser duas pessoas |
| 12 | Sem biblioteca de estado, rotas ou animação | São duas rotas, um estado e transições CSS. O código próprio é menor que a integração |
| 13 | Percurso começa no canto superior esquerdo | Segue a ordem de leitura e se afasta da composição de tabuleiros comerciais |
| 14 | Textos das casas sempre na horizontal | A faixa de cor muda de lado para apontar ao centro, mas ninguém precisa inclinar a cabeça |
| 15 | No celular, o tabuleiro inteiro mostra siglas e ícones, com opção de ampliar | Reduzir os nomes os tornaria ilegíveis |
| 16 | TypeScript 6.0, não 7 | O typescript-eslint ainda não aceita a versão 7 |
| 17 | Prisma 7.10.1 fixado | A etiqueta `latest` do pacote `prisma` aponta para um candidato da versão 8, enquanto o cliente está na 7 |
| 18 | Zod sem compilação dinâmica (`jitless`) | A política de segurança da página proíbe `eval` |
| 19 | `scripts/dev.mjs` no lugar do `concurrently` | No Windows, o `tsx watch` lê a entrada padrão herdada e o servidor nunca iniciava. O script não a repassa e só abre a interface com o servidor no ar |
| 20 | A carta fica 7 segundos na tela, e cada um dispensa a sua | Tempo para ler sem travar quem já leu. O texto completo fica no histórico |

## Pendência conhecida

`npm audit` aponta uma falha alta (ReDoS) no pacote `effect`, trazido pela linha de comando do Prisma. Ela roda só em desenvolvimento e na migração, com arquivos do próprio projeto, e não faz parte do servidor em execução. A correção sugerida pelo npm é voltar ao Prisma 6. Reavaliar quando sair uma versão 7 corrigida.
