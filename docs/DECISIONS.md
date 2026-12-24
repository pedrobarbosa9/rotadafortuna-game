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
| 15 | No celular, o tabuleiro inteiro mostra siglas e ícones; um percurso legível no centro acompanha o peão, e dá para ampliar | Reduzir os nomes os tornaria ilegíveis, e o centro ficava vazio |
| 16 | TypeScript 6.0, não 7 | O typescript-eslint ainda não aceita a versão 7 |
| 17 | Prisma 7.10.1 fixado | A etiqueta `latest` do pacote `prisma` aponta para um candidato da versão 8, enquanto o cliente está na 7 |
| 18 | Zod sem compilação dinâmica (`jitless`) | A política de segurança da página proíbe `eval` |
| 19 | `scripts/dev.mjs` no lugar do `concurrently` | No Windows, o `tsx watch` lê a entrada padrão herdada e o servidor nunca iniciava. O script não a repassa e só abre a interface com o servidor no ar |
| 20 | A carta fica 7 segundos na tela, e cada um dispensa a sua | Tempo para ler sem travar quem já leu. O texto completo fica no histórico |
| 21 | `effect` fixado em 3.22.1 por `overrides` | O Prisma 7.10.1 exige a 3.20.0, com falha alta (CVE-2026-121707). A 3.22.1 é a menor versão corrigida. Remover quando o Prisma 7 atualizar a dependência dele |
| 22 | Conexão começa por HTTP e passa a WebSocket | Com a ordem inversa, a biblioteca não tenta o HTTP quando a rede bloqueia WebSocket |
| 23 | Entrar em outra sala só solta a anterior depois de conseguir | Uma entrada recusada não pode custar o lugar que a pessoa já tinha |
| 24 | No celular a mesa não rola, e painéis altos cobrem parte do tabuleiro | Rolar escondia os saldos na hora de decidir. Casas cobertas ainda aparecem no percurso e ao ampliar |
| 25 | Hipotecar, vender e demolir pedem um segundo clique, com o dedo, o mouse ou o teclado | Já foi só no toque. Mas os botões mudam depois de cada jogada, e com o mouse parado o clique seguinte a "Construir" vendia o grupo inteiro. Na escritura, as vendas também ficam só na coluna em que construir nunca está. Comprar e construir não pedem: confirmar tudo cansaria |
| 26 | Nenhuma orientação é forçada nem sugerida | Em um Galaxy A55 o tabuleiro em pé tem 384 px de largura. Deitado, a altura é de 384 px só em tela cheia; com a barra do navegador, estimamos 300. Deitado nunca fica maior, então é gosto de cada um |
| 27 | A página pede para não ser repintada no modo escuro (`color-scheme: only light`) | A cor identifica o bairro. O Samsung Internet 31 ignora o pedido, com qualquer variante testada. Medido em um Galaxy A55: o `background` do CSS é o que mais se deforma, o SVG embutido mantém o matiz e o `canvas` sai quase intacto. A página não tem como saber que foi repintada: `prefers-color-scheme: dark` responde falso. Por isso a cor do bairro é pintada também no SVG do motivo, e o lobby mostra um aviso, uma vez, a todos que usam esse navegador |
| 28 | O teclado do iPhone é medido por `visualViewport` e só muda o layout quando cobre a página | O Safari ignora `interactive-widget`. No Android a página já encolheu, a diferença é zero e nada muda |
| 29 | A lista de apelidos ofensivos fica só no servidor, e é curta | Na página ela seria pública e viraria manual de como burlar. Curta porque recusar o nome de alguém é pior do que deixar passar uma piada |
| 30 | Botão desabilitado desbota pela cor, não por transparência | A transparência apagava também o texto (contraste de até 2,1), e ele diz o que ainda não pode ser feito |
| 31 | `@axe-core/playwright` como dependência de desenvolvimento | Calcular nomes, papéis e contraste em código próprio seria claramente pior. Não vai para o jogo |
| 32 | Destaques da vitória vêm do servidor, fora do `GameState` | Cada tela escolhia entre os eventos que tinha, e quem recarregava via menos. No estado, engordariam toda atualização e não existiriam nas partidas antigas |
| 33 | Partida ilegível é recusada, não consertada | Inventar um saldo ou uma posse seria pior do que parar. O banco fica intacto e a partida volta quando o servidor souber lê-la |
| 34 | Nos limites por IP, uma rede IPv6 `/64` conta como um endereço | Uma casa recebe a rede inteira e poderia trocar de endereço à vontade. Quem tiver várias redes ainda multiplica o limite, mas agrupar mais juntaria vizinhos |
| 35 | `CF-Connecting-IP` não é lido, nem vindo de loopback | Atrás da Cloudflare, o último item de `X-Forwarded-For` já é o mesmo IP. Atrás do Nginx, que também conecta por loopback, o visitante escolheria o valor |
| 36 | SQLite em modo WAL, com `synchronous = FULL` | Grava mais que o dobro de jogadas por segundo, e cada uma continua no disco antes de aparecer para alguém. Com `NORMAL` dobraria de novo, mas as últimas jogadas sumiriam em uma queda de luz |
| 37 | Uma tela que quebra avisa o servidor por uma rota HTTP, e não pelo socket | O aviso precisa sair mesmo se o que quebrou for a conexão. Vai só o erro, com limite por endereço e para o servidor inteiro, porque a rota é pública e escreve no log |
| 38 | Apelido com caractere invisível ou acento empilhado é recusado, não consertado | Consertar calado daria à pessoa um nome que ela não escreveu. Até dois acentos soltos por letra passam, porque há idiomas que precisam |
| 39 | Acabado o prazo da decisão, o jogo conclui o turno em vez de pular a vez | Pular seria um prêmio: quem lidera deixaria o tempo correr para não cair em um aluguel. Lançar os dados é obrigatório de qualquer forma |
| 40 | A espera por quem está conectado e parado fica na sala, em memória, e soma de um turno para o outro | É presença, não regra. Somar importa no modo com tempo: o jogo conclui cada turno em 90 segundos, e quem saiu deixando o aparelho ligado nunca chegaria a três minutos seguidos |
| 41 | Quem foi tirado do lobby pode entrar de novo | Sem contas não há a quem proibir. Bloquear o endereço tiraria a casa inteira; bloquear o navegador, uma janela anônima resolve. Para se livrar de alguém insistente, crie outra sala |
| 42 | A carta "Visita técnica" não fala em salário | Neste tabuleiro ela nunca passa pelo Início: a próxima empresa fica sempre à frente das três casas de Oportunidade. Um teste confere isso para todas as cartas, e acusa se o tabuleiro mudar |
| 43 | Leilão: o tempo por lance cai de 10 para 5 segundos, sem limite total | Uma disputa típica tem de 20 a 40 lances. Com um limite fixo, venceria quem clicasse por último, e não quem paga mais |
| 44 | Apelidos que se desenham igual contam como repetidos na sala, mas "Lara" e "Iara" são diferentes | São dois nomes comuns. Só se confundem quando o "l" é minúsculo, e só aí são recusados |
| 45 | `Referrer-Policy: no-referrer`, e não mais `same-origin` | Outros sites já não recebiam o endereço. Agora nem o próprio servidor ou um proxy, que poderiam registrar o código da sala a cada figura pedida |
| 46 | `npm start` continua aplicando as migrações, mas elas viraram um passo próprio (`db:deploy`) | Quem inicia à mão não pode esquecer delas. Quem usa supervisor roda uma vez por versão e reinicia só o servidor (`serve`) |
| 47 | `start:log` não religa o servidor que caiu | Religar esconderia o defeito, e no Windows não há quem olhe. As partidas estão no banco e voltam no próximo início |
| 48 | Ao fechar a janela do terminal no Windows, o servidor se desliga direito. No Linux esse sinal fica com o comportamento padrão | Tratá-lo lá desligaria o jogo de quem o deixou rodando com `nohup` |
| 49 | Qualquer mudança no formato da partida sobe a versão, mesmo a que um valor padrão resolveria | O servidor antigo passa a recusar a partida nova em vez de estragá-la. O custo é ela só abrir de novo quando a versão nova voltar |
| 50 | Mais de 5 segundos sem o servidor olhar a hora contam como sono, e o tempo é devolvido | Não dá para distinguir sono de um travamento longo, e nos dois ninguém conseguia jogar. Menos que isso pode ser só o servidor ocupado |
| 51 | O mínimo de 30 segundos por decisão é uma constante do mecanismo, e não um parâmetro gravado na partida | Vale também para as partidas em andamento, e o formato gravado não muda: dá para voltar à versão anterior sem perder nenhuma |
| 52 | Depois de um leilão restam 30 segundos, e não o que sobrava antes dele | Guardar a sobra mudaria o formato gravado. Quem está na vez pode construir antes de lançar os dados, com o prazo cheio |
| 53 | SQLite com `secure_delete`, e o `-wal` esvaziado depois de cada limpeza que apaga algo | Sem os dois, o apelido apagado continuava legível no arquivo e nas cópias. Se o banco estiver em uso, a limpeza não espera: parar o jogo por segundos seria pior que tentar de novo em 10 minutos. Ela usa uma conexão própria, para não tirar a espera das jogadas |
| 54 | O log identifica a sala pelo número interno, e não pelo código | O código é o convite. Embaralhá-lo exigiria uma chave para guardar, e o número interno já existe e leva à mesma sala no banco |
| 55 | `uqr` como dependência da página, para o QR Code do convite | Escrever a correção de erros e as máscaras do QR Code seria claramente pior. É pequena, sem outras dependências, e roda no aparelho: nenhum serviço externo recebe o convite |
| 56 | "Seguir sem" pede um segundo clique. "Iniciar partida" também, mas só com alguém sem confirmar | Um clique eliminava uma pessoa de vez. Com todos prontos, confirmar o início só atrasaria a mesa |
| 57 | Enquanto o banco falha, o relógio da sala tenta de novo a cada 1,5 segundo, mas o log guarda só a primeira falha de cada motivo | Uma queda de uma hora escrevia 2.400 linhas iguais por sala e empurrava para fora do arquivo o que a explicava |
| 58 | O porquê do aluguel é deduzido do valor, e não gravado | Nenhum valor se repete na mesma escritura (há teste). Gravar mudaria o formato da partida, e as antigas ficariam sem a explicação |
| 59 | No GitHub rodam só três dos arquivos de teste no navegador | São os que cobrem entrar, jogar, cair, voltar e terminar. A bateria inteira gastaria os minutos da conta e depende de várias rodadas ao mesmo tempo para ser rápida |

## Vulnerabilidades de dependências

Situação em 23/12/2026: `npm audit` e `npm audit --omit=dev` sem ocorrências, com duas versões fixadas em `overrides`, no `package.json`. As duas chegam pelo `prisma`. Ao atualizá-lo, retire cada uma e veja se o `npm audit` continua limpo.

**`mysql2`** (injeção de SQL em servidores MySQL com `NO_BACKSLASH_ESCAPES`, GHSA-f763-mv98-7rv9). O jogo usa SQLite: nem a migração do banco nem o servidor carregam esse pacote, o que foi confirmado observando os dois. Fixá-lo mantém a verificação do GitHub útil. O conserto automático trocaria o Prisma pela versão 8.

**`effect`** (ReDoS em `Schema.TemplateLiteral`). A falha vinha por `prisma` > `@prisma/config` > `effect`. Uma versão antiga deste documento dizia que ela não fazia parte da produção. Isso estava impreciso: `@prisma/client` declara `prisma` como dependência opcional, então `npm ci --omit=dev` também a instala, e `npm start` executa `prisma migrate deploy`. O processo do servidor não a carrega, o que foi confirmado iniciando-o sem o pacote. O `@prisma/config` não usa a função vulnerável e só lê arquivos do próprio projeto.
