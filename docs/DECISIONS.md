# Decisões

O que foi escolhido, por quê, e o que se perdeu com isso. As decisões de regra estão em [RULEBOOK.md](RULEBOOK.md), marcadas como **Decisão**; aqui ficam as técnicas e de produto.

O número é a ordem em que cada uma foi tomada e não muda: comentários no código e outros documentos citam por ele. Para acrescentar, use o próximo número (180) no assunto certo. Uma decisão revista ganha texto novo no mesmo número.

- [Mecanismo e regras](#mecanismo-e-regras): 22
- [Estado gravado, histórico e replay](#estado-gravado-histórico-e-replay): 11
- [Salas, sessão e presença](#salas-sessão-e-presença): 20
- [Rede e tempo](#rede-e-tempo): 10
- [Segurança e privacidade](#segurança-e-privacidade): 17
- [Bots e equilíbrio](#bots-e-equilíbrio): 14
- [Interface da mesa](#interface-da-mesa): 43
- [Aparelhos, instalação e avisos](#aparelhos-instalação-e-avisos): 22
- [Operação](#operação): 5
- [Ferramentas, testes e dependências](#ferramentas-testes-e-dependências): 15
- [Vulnerabilidades de dependências](#vulnerabilidades-de-dependências)

## Mecanismo e regras

| # | Decisão | Motivo |
| --- | --- | --- |
| 1 | Fases transitórias (rolar, mover, resolver casa, fim de turno) são eventos, não estados | Uma queda no meio não pode deixar a partida parada entre o dado e o aluguel |
| 2 | Negociação não é uma fase | Ela acontece fora do turno e não deve parar a mesa. As propostas ficam em `state.trades` |
| 3 | Conexão fica na sala, não no estado do jogo | Regras não dependem de quem está online, e presença mudaria o estado sem haver jogada |
| 4 | Um nível de 0 a 5 no lugar de `casas` + `hotel` | Torna impossível representar hotel e casas juntos. `housesOf` e `hotelsOf` fazem a conversão |
| 39 | Acabado o prazo da decisão, o jogo conclui o turno em vez de pular a vez | Pular seria um prêmio: quem lidera deixaria o tempo correr para não cair em um aluguel. Lançar os dados é obrigatório de qualquer forma |
| 42 | A carta "Visita técnica" não fala em salário | Neste tabuleiro ela nunca passa pelo Início: a próxima empresa fica sempre à frente das três casas de Oportunidade. Um teste confere isso para todas as cartas, e acusa se o tabuleiro mudar |
| 43 | Leilão: o tempo por lance cai de 10 para 5 segundos, sem limite total | Uma disputa típica tem de 20 a 40 lances. Com um limite fixo, venceria quem clicasse por último, e não quem paga mais |
| 51 | O mínimo de 30 segundos por decisão é uma constante do mecanismo, e não um parâmetro gravado na partida | Vale também para as partidas em andamento, e o formato gravado não muda: dá para voltar à versão anterior sem perder nenhuma |
| 52 | Depois de um leilão restam 30 segundos, e não o que sobrava antes dele | Guardar a sobra mudaria o formato gravado. Quem está na vez pode construir antes de lançar os dados, com o prazo cheio |
| 58 | O porquê do aluguel é deduzido do valor, e não gravado | Nenhum valor se repete na mesma escritura (há teste). Gravar mudaria o formato da partida, e as antigas ficariam sem a explicação |
| 65 | Com três casas por hotel, o hotel continua sendo o nível 5 gravado | Os aluguéis, o desenho e as partidas antigas já o conhecem assim. A mesa só pula o nível 4 |
| 66 | O aluguel do hotel vai de 100% a 200%, e nunca abaixo | Abaixo do valor de quatro casas, construir pioraria o terreno, e dois níveis poderiam ter o mesmo aluguel: a frase que explica a cobrança (decisão 58) deixaria de ser certa |
| 120 | Encerrar por acordo é uma regra da partida, com proposta e respostas gravadas, e não um botão do anfitrião | Na mesa sem relógio, que é a padrão, só acabava quando todos falissem ou saíssem: uma partida de teste passou de 700 turnos em um impasse. O anfitrião não pode decidir sozinho quem ganhou. Como regra, vale também para o replay, para os bots e depois de um reinício |
| 121 | A resposta à proposta diz a qual ela se refere | Um "Concordar" enviado antes de uma queda chegaria depois, e poderia encerrar a partida em uma proposta seguinte |
| 130 | Meta de patrimônio opcional, em porcentagem do dinheiro inicial, e só para quem começa a vez com ela | Sem relógio, partidas de seis empacavam em 9% das simulações, e com ele a mesa joga olhando a hora. A meta dá um fim previsível que se vê chegar. Em dinheiro fixo ela seria curta em uma mesa e impossível em outra |
| 136 | "Onde construir" é uma regra da mesa com três opções, e nenhum conjunto pronto a usa | Construir sem o grupo tira parte da razão de negociar. Quem quer casas mais cedo pode escolher, e a Clássica continua a mesma |
| 170 | A tela oferece só as regras que mudam o jeito de jogar. Fiança, dobra do grupo, casas antes do hotel, aluguel do hotel, duração do leilão e seguir sem quem está parado ficaram fixos nela | Quem jogou achou que havia opções demais. Eram quinze em "Personalizar", e são sete, mais o prazo quando há relógio. O mecanismo e o protocolo continuam aceitando todas, porque os replays e as salas de antes dependem delas |
| 138 | O prêmio da Praça Livre saiu do jogo em 27/12/2026. A praça agora é de onde a festa sai | Eram duas opções para a mesma casa, e a mesa tinha regras demais para escolher. O dinheiro do prêmio nunca saiu do saldo do banco, e por isso nenhuma conta mudou. `SQUARE_PRIZE` continua legível no histórico de antes |
| 141 | Quem saiu encerra a mesa que ficou só com bots por uma mensagem própria (`game:end-bots`), que faz um bot propor pela regra de sempre | Uma ação de jogo exigiria aceitar jogada de quem não está em jogo. Assim o mecanismo não ganha exceção, e o replay chega ao mesmo fim |
| 144 | Começar com títulos é uma regra opcional, com o patrimônio de todos igualado em dinheiro | Na Rápida entre pessoas, metade das partidas acabava sem uma casa. Com 2 títulos são 5%, e a vantagem de quem joga primeiro quase some. Cobrar pelos títulos deixaria sem saldo quem recebesse os caros |
| 148 | O aluguel cobrado na festa leva uma marca (`inFestival`) na dívida e no evento | A decisão 58 deduz o porquê do aluguel pelo valor, e aqui ele não basta: um terreno vazio em festa custa o mesmo que com o grupo completo. Sem a marca, a tela daria o motivo errado |
| 169 | A festa é um título (`festival`) e uma escolha aberta (`openFestival`), sem fase nova. Quem joga pode ignorá-la e encerrar | Uma fase prenderia o turno a uma decisão opcional, e o prazo teria de escolher por quem sumiu. Assim, o fim do turno já serve. A ação é conferida contra o passo, porque reenviada mais tarde valeria na parada seguinte |

## Estado gravado, histórico e replay

| # | Decisão | Motivo |
| --- | --- | --- |
| 6 | Estado em JSON, mais tabela de eventos | O estado é sempre lido e escrito inteiro; normalizar só acrescentaria pontos de falha. Os eventos dão histórico e auditoria |
| 32 | Destaques da vitória vêm do servidor, fora do `GameState` | Cada tela escolhia entre os eventos que tinha, e quem recarregava via menos. No estado, engordariam toda atualização e não existiriam nas partidas antigas |
| 33 | Partida ilegível é recusada, não consertada | Inventar um saldo ou uma posse seria pior do que parar. O banco fica intacto e a partida volta quando o servidor souber lê-la |
| 36 | SQLite em modo WAL, com `synchronous = FULL` | Grava mais que o dobro de jogadas por segundo, e cada uma continua no disco antes de aparecer para alguém. Com `NORMAL` dobraria de novo, mas as últimas jogadas sumiriam em uma queda de luz |
| 49 | Qualquer mudança no formato da partida sobe a versão, mesmo a que um valor padrão resolveria | O servidor antigo passa a recusar a partida nova em vez de estragá-la. O custo é ela só abrir de novo quando a versão nova voltar |
| 53 | SQLite com `secure_delete`, e o `-wal` esvaziado depois de cada limpeza que apaga algo | Sem os dois, o apelido apagado continuava legível no arquivo e nas cópias. Se o banco estiver em uso, a limpeza não espera: parar o jogo por segundos seria pior que tentar de novo em 10 minutos. Ela usa uma conexão própria, para não tirar a espera das jogadas |
| 71 | Os eventos têm versão própria (`v`), separada da do estado, e um evento que não dá para ler é pulado em vez de recusar a partida | A partida não é refeita a partir dos eventos: perder uma linha do histórico não pode custar a mesa nem a tela de vitória. O `db:check` trata o mesmo evento como falha e diz o motivo, porque ali ainda dá para não atualizar. `GAME_UNREADABLE` continua só para o estado |
| 87 | **Eventos são o histórico; ações são o replay.** Os eventos dizem o que as pessoas viram e servem para narrar. O replay guarda o começo da partida, cada ação, a hora e os números sorteados, e refaz tudo com as regras | Refazer a mesa a partir dos eventos exigiria que cada um deles contasse tudo, e qualquer esquecimento apareceria como uma mesa errada. Com as ações, o replay é também uma prova: se as regras derem outro resultado, ele acusa em vez de mostrar uma mesa que não existiu. O custo: só abre na versão das regras em que foi gravado, ou em uma que não as tenha mudado |
| 88 | O replay só sai depois do fim da partida | Os sorteios do baralho estão nele. Antes do fim, diriam a ordem das cartas |
| 103 | Um esquema só do banco. O de PostgreSQL é gerado na hora do teste | Dois arquivos divergiriam sem ninguém ver. O jogo continua em SQLite: o teste existe para a troca continuar possível, e não porque esteja planejada |
| 129 | O placar da sala soma as partidas que o banco já guarda, e só de quem ainda está nela | Um contador próprio poderia divergir delas. Quem sai e entra de novo é outro participante, porque não há contas: o placar vale para a noite de jogo, e não para a vida toda |

## Salas, sessão e presença

| # | Decisão | Motivo |
| --- | --- | --- |
| 7 | Salas carregadas sob demanda | Reiniciar o servidor não exige um passo de recuperação: a primeira pessoa que volta traz a sala |
| 8 | O anfitrião pode iniciar sem todos prontos | A especificação só exige dois jogadores. A tela mostra quem falta confirmar |
| 9 | Mudar uma regra desmarca todo mundo | Ninguém começa uma variante sem ter visto |
| 10 | Anfitrião caído só perde o cargo depois de 20 segundos | Atualizar a página não pode custar a função |
| 11 | Sessão guardada por aba e por navegador | Atualizar retoma na hora; fechar e voltar oferece retomar; duas abas podem ser duas pessoas |
| 23 | Entrar em outra sala só solta a anterior depois de conseguir | Uma entrada recusada não pode custar o lugar que a pessoa já tinha |
| 40 | A espera por quem está conectado e parado fica na sala, em memória, e soma de um turno para o outro | É presença, não regra. Somar importa no modo com tempo: o jogo conclui cada turno em 90 segundos, e quem saiu deixando o aparelho ligado nunca chegaria a três minutos seguidos |
| 41 | Quem foi tirado do lobby pode entrar de novo | Sem contas não há a quem proibir. Bloquear o endereço tiraria a casa inteira; bloquear o navegador, uma janela anônima resolve. Para se livrar de alguém insistente, crie outra sala |
| 44 | Apelidos que se desenham igual contam como repetidos na sala, mas "Lara" e "Iara" são diferentes | São dois nomes comuns. Só se confundem quando o "l" é minúsculo, e só aí são recusados |
| 63 | O preset não é gravado nem enviado: é calculado pelos valores | Guardar os dois permitiria uma sala "Clássica" com salário de Maratona. Assim o nome nunca mente, e mudar um valor de volta devolve o nome |
| 64 | Limites e passos de cada parâmetro no esquema Zod, em `RULE_LIMITS`, e botões com valores escolhidos na tela | O servidor aceita qualquer valor dentro dos limites. Na tela, poucos botões evitam um campo numérico por regra no celular, e um valor fora deles aparece mesmo assim |
| 79 | A sala com alguém conectado nunca sai da memória, mesmo passando de `MAX_LOADED_ROOMS` | Ela voltaria do banco na jogada seguinte, e o relógio dela pararia no meio. O limite existe para quem abre convites em sequência, e essas salas estão vazias |
| 89 | Assistir é uma escolha da sala, desligada por padrão, com até 10 pessoas, sem token e sem apelido | Quem assiste vê o que qualquer jogador vê, mas pode contar a alguém da mesa o que um terceiro negociou. Quem abre a sala decide. Sem identidade não há o que guardar nem apagar |
| 90 | A plateia não conta como presença: não faz relógio correr, não segura a sala na mesa e não recebe `idleAt` de ninguém | Uma aba esquecida manteria a partida viva sem jogadores |
| 91 | **Reações são uma lista fechada, sem texto livre.** Não há conversa no jogo | Texto livre exigiria moderação, denúncia e um lugar para guardar o que foi dito, e quem hospeda é uma pessoa só. Uma lista de dezesseis figuras e frases prontas não tem o que moderar. Elas não são gravadas e somem em 3 segundos |
| 109 | A tela que perdeu o lugar para outra se desconecta e só volta com um clique | Conectada, ela retomava o lugar sozinha a cada queda da rede ou reinício do servidor, e tirava a pessoa da tela em que estava jogando |
| 110 | A tela inicial lista os lugares guardados neste navegador, e pergunta ao servidor se cada sala ainda existe | O convite some no meio da conversa, e o lugar já estava guardado aqui. A resposta também serve para apagar do aparelho o token de uma sala que acabou |
| 114 | "Jogar contra bots" faz pela tela o que já existia: cria a sala, soma três bots e inicia | Sem comando novo no servidor. Se algo falhar no meio, a pessoa cai no lobby da sala que já existe. Três bots dão negociação e disputa sem a espera de uma volta de seis |
| 139 | O convidado lê as regras da mesa em texto; só o anfitrião vê botões | Desabilitados, eles tomavam três telas de celular para dizer o que cabe em cinco linhas |
| 146 | O ritmo dos bots muda no meio da partida, por quem hospeda, dentro de Preferências | É jogando que se descobre que ele está lento. Não é regra, então ninguém confirma de novo, e a mesa não ganha mais um botão |

## Rede e tempo

| # | Decisão | Motivo |
| --- | --- | --- |
| 5 | Um evento `game:action` com união discriminada | Uma validação, uma fila e uma proteção contra repetição para todas as ações |
| 22 | Conexão começa por HTTP e passa a WebSocket | Com a ordem inversa, a biblioteca não tenta o HTTP quando a rede bloqueia WebSocket |
| 50 | Mais de 5 segundos sem o servidor olhar a hora contam como sono, e o tempo é devolvido | Não dá para distinguir sono de um travamento longo, e nos dois ninguém conseguia jogar. Menos que isso pode ser só o servidor ocupado |
| 57 | Enquanto o banco falha, o relógio da sala tenta de novo a cada 1,5 segundo, mas o log guarda só a primeira falha de cada motivo | Uma queda de uma hora escrevia 2.400 linhas iguais por sala e empurrava para fora do arquivo o que a explicava |
| 76 | Mensagens do cliente continuam limitadas a 16 KB, e não aos 200 KB que se costuma usar | A maior intenção de verdade tem menos de 2 KB. Um limite doze vezes maior só ajudaria quem quisesse ocupar o servidor |
| 77 | Compressão ligada nas mensagens acima de 1 KB, sem contexto guardado | Medido em 24/12/2026: uma partida de seis pessoas são cerca de 1.400 avisos por aparelho, de 6,8 KB em média. Comprimidos, 1,7 KB, ou uns 7 MB a menos no plano de dados de cada um. Custa 0,05 ms por mensagem. Guardar contexto comprimiria mais, mas prenderia memória em cada conexão parada |
| 78 | **Sem juntar avisos de estado seguidos em um só** | Medido: uma jogada gera um aviso, e as pessoas jogam com segundos de intervalo. Só a volta do computador que dormiu gera dois seguidos. Juntar atrasaria cada jogada para economizar no que não acontece |
| 80 | Uma conexão que não dá conta de receber é fechada, em vez de pular estados | Pular exigiria saber o que cada um já viu, por causa dos eventos. Fechar usa o caminho de volta que já existe e já é testado |
| 125 | A cada conexão, a página confere qual programa o servidor entrega e, se mudou, recarrega sozinha. Espera a pessoa fechar a janela e parar de escrever, e só tenta uma vez por versão | Quem hospeda atualiza o jogo com a partida em curso, e a aba aberta seguiria com o programa antigo, sem conhecer as jogadas novas. Comparar o nome do arquivo não pede número de versão nem mensagem nova. Com o armazenamento bloqueado ela não recarrega: o lugar na mesa só existe naquela página |
| 145 | A página cruza todas as provas da hora do servidor (`ServerClock`), em vez de usar a última mensagem | Uma mensagem presa 3 segundos na rede deixava o relógio do leilão 3 segundos atrasado. Com perguntas de ida e volta, o erro nunca passa de metade da mais rápida |

## Segurança e privacidade

| # | Decisão | Motivo |
| --- | --- | --- |
| 29 | A lista de apelidos ofensivos fica só no servidor, e é curta | Na página ela seria pública e viraria manual de como burlar. Curta porque recusar o nome de alguém é pior do que deixar passar uma piada |
| 34 | Nos limites por IP, uma rede IPv6 `/64` conta como um endereço | Uma casa recebe a rede inteira e poderia trocar de endereço à vontade. Quem tiver várias redes ainda multiplica o limite, mas agrupar mais juntaria vizinhos |
| 35 | `CF-Connecting-IP` não é lido, nem vindo de loopback | Atrás da Cloudflare, o último item de `X-Forwarded-For` já é o mesmo IP. Atrás do Nginx, que também conecta por loopback, o visitante escolheria o valor |
| 38 | Apelido com caractere invisível ou acento empilhado é recusado, não consertado | Consertar calado daria à pessoa um nome que ela não escreveu. Até dois acentos soltos por letra passam, porque há idiomas que precisam |
| 45 | `Referrer-Policy: no-referrer`, e não mais `same-origin` | Outros sites já não recebiam o endereço. Agora nem o próprio servidor ou um proxy, que poderiam registrar o código da sala a cada figura pedida |
| 54 | O log identifica a sala pelo número interno, e não pelo código | O código é o convite. Embaralhá-lo exigiria uma chave para guardar, e o número interno já existe e leva à mesma sala no banco |
| 60 | Senha da sala com `scrypt`, do próprio Node, e não argon2id ou bcrypt | O argon2id é a primeira indicação da OWASP, mas pediria uma dependência com código nativo. O `scrypt` já está no Node, roda fora do laço de eventos e está na mesma lista, com o custo usado aqui (N = 2¹⁴, r = 8, p = 5). O bcrypt corta a senha em 72 bytes. O custo fica gravado junto do hash e pode subir depois |
| 61 | Em sala com senha, a prévia não mostra nomes, regras nem vagas, mas continua dizendo que a sala existe | Esconder a existência faria a senha errada responder "sala não encontrada", e quem errou uma letra procuraria o erro no código. O que a senha protege é quem está na mesa |
| 62 | O limite de senhas por sala pode deixar um convidado esperando enquanto alguém ataca | Sem ele, bastaria dividir os chutes entre muitos endereços. Quem já está na sala não é afetado, e o anfitrião pode tirar a senha ou abrir outra sala |
| 177 | Os erros de senha contam por sala e endereço, e a sala repõe só 2 tentativas por minuto | Contados só por endereço, acertar a senha de uma sala própria perdoava os erros na alheia: um computador testava 10.800 senhas por dia, e agora testa 300. Mil endereços juntos testam 2.900, menos de um terço das senhas de quatro números. O preço é o da decisão 62: dez endereços bastam para fazer um convidado esperar |
| 178 | Senhas óbvias ("1234", "0000", "senha") são recusadas ao criar | São as primeiras de qualquer lista, e nenhum limite de tentativas protege contra um chute que acerta de primeira. É o que o NIST pede no lugar de exigir maiúsculas e símbolos. Salas que já tinham uma continuam com ela |
| 179 | Quem manda mensagens demais tem a conexão cortada na hora, mesmo que sejam mensagens que o jogo ignora | O limite antigo só contava eventos do jogo. Com quatro conexões, pedir sem parar uma "sala" do protocolo que não existe parava todas as mesas |
| 73 | Sem token, `/metrics` recusa também quem chega de `127.0.0.1` com marca de proxy ou outro nome de site | O nginx e o Cloudflare Tunnel rodam na mesma máquina: por eles, a internet inteira chega do endereço local. Olhar só o endereço publicaria os números |
| 74 | O código da sala vai depois do `#` no endereço | O navegador não envia essa parte a ninguém, então nenhum proxy, túnel ou registro no caminho a vê. Os links antigos, com o código no caminho, continuam abrindo e viram o novo formato na hora |
| 75 | Os apelidos são apagados do log pelo contexto da sala, e não por um padrão de texto | Um padrão genérico apagaria palavras comuns e deixaria passar apelidos incomuns. O custo: um apelido igual a uma palavra da mensagem a troca também, e um erro fora de qualquer sala não tem lista para consultar |
| 98 | O servidor só envia avisos a endereços dos serviços de push conhecidos (Google, Mozilla, Microsoft, Apple) | O endereço vem do navegador. Aceitar qualquer um deixaria alguém usar o servidor para bater em máquinas da rede interna. Um navegador com outro serviço fica sem avisos, e a tela diz isso |
| 105 | `security.txt` só existe se quem hospeda preencher `SECURITY_CONTACT` | Publicar o contato de alguém não pode ser um padrão. Sem ele, o endereço responde 404, e não um contato inventado |

## Bots e equilíbrio

| # | Decisão | Motivo |
| --- | --- | --- |
| 67 | A Maratona vem com CR$ 2.000.000 e 2 horas, e não com mais dinheiro sem relógio | Com CR$ 2.500.000, só 29% das partidas de seis bots acabavam. Os números estão em [ECONOMY.md](ECONOMY.md) |
| 81 | O bot da partida é o mesmo da simulação econômica. Ele calcula, e não decora: quanto cada título rende sai das casas em que mais se para, contadas a partir do tabuleiro e das cartas | Um bot só, medido em milhares de partidas, é mais fácil de confiar do que dois. O anterior seguia preços fixos: 91% das partidas rápidas dele acabavam sem uma casa, e 93% sem uma troca. O novo vence o antigo em 3 de cada 4 partidas a dois. Como nada nele é decorado, ele também joga bem com regras mudadas pela mesa |
| 82 | O bot decide com `toPublicState` e joga pelo mesmo caminho das pessoas | Não há como ele espiar o baralho, nem por engano: o tipo que ele recebe não tem essa informação, e um teste troca a ordem das cartas e exige a mesma jogada. Se as regras recusarem a jogada dele duas vezes, ele usa a saída mais simples, para a mesa nunca parar |
| 83 | No lugar de uma pessoa, o bot não negocia, e só entra a pedido da mesa e depois do mesmo prazo de "seguir sem" | Comprar e hipotecar têm conserto; uma troca, não. E alguém poderia esperar a queda para tirar dela a última peça de um grupo |
| 84 | Na partida sem relógio, o botão do bot vem antes de "Seguir sem"; na com tempo, depois | O bot tem volta, e a eliminação não. Com hora para acabar, porém, um lugar que ninguém joga de verdade pesa mais para quem ficou |
| 85 | O bot espera a animação da jogada anterior, calculada no servidor, e mais 1 a 2 segundos | Jogando assim que o servidor pode, três bots fariam uma volta antes de a tela mostrar o primeiro dado, e a fila pularia as animações |
| 108 | `db:stats` separa as partidas com bots | Um bot decide em segundos e negocia mal. Misturadas, elas mudariam a duração e o equilíbrio que se quer medir entre pessoas |
| 122 | No ritmo mais rápido dos bots, 0,5 segundo, o servidor conta dados e peões pela metade, e todas as telas da mesa os mostram assim | Só encurtar a espera não bastava: o que mais demora é a cena que o bot espera acabar. Uma volta de três bots cai de uns 19 para uns 8 segundos. Se só o servidor andasse mais rápido, a fila de animações pularia jogadas. As cartas mantêm o tempo de leitura |
| 134 | O bot propõe pouco: uma troca por vez, só se a estimativa de troca (decisão 86) não for pior para o outro lado, e com espera que dobra a cada recusa. Desde 26/12/2026, quem ouve uma proposta tem ainda 8 turnos de sossego de todos os bots, menos pelo título em que pôs a placa | Uma versão que insistia fazia 12 propostas por partida a quem recusava tudo. Uma proposta ruim atrás da outra só ensina a pessoa a recusar sem ler. A espera era por título, e com vários bots a mesma pessoa chegava a ouvir 10 em cinco rodadas; com o sossego são no máximo 4 ([medidas](ECONOMY.md#o-que-uma-pessoa-ouve-dos-bots)) |
| 159 | Nenhuma regra encurta o final entre dois | Uma partida real passou metade do tempo nele, mas em 200 partidas de quatro bots na Clássica ele dura 17 turnos na mediana, 15% da partida. Quem entra com mais de 70% da riqueza vence sempre, e em 10 a 16 turnos. Só demora quando os dois chegam parelhos, e aí ele ainda decide. Quem quiser parar tem "Encerrar por acordo", que o bot aceita |
| 160 | Ao recusar uma pessoa, o bot reage: "Faltou pouco", "Quero bem mais" ou "Nem pensar" | Em uma partida real, duas ofertas seguidas foram recusadas sem pista nenhuma, e a pessoa só podia adivinhar. Ele diz para que lado tentar, e não o preço: por pouco é até um quinto dele, e "nem pensar" quer dizer que nem todo o dinheiro da pessoa bastaria. É fala, pela lista fechada da decisão 91: não entra no histórico nem no estado |
| 135 | O bot aceita e propõe trocas entre bots do mesmo jeito que com pessoas | Dar preferência a um ou a outro seria jogar a mesa contra alguém |
| 152 | Cada bot tem um jeito de jogar, que vem com o nome. O bot no lugar de uma pessoa sempre equilibra | Dez bots iguais eram um adversário só. Pelo nome, não há nada a mais para gravar nem para enviar, e quem jogou contra a Cuca ontem sabe o que esperar hoje. Os pesos foram medidos em torneio para nenhum ser o fraco da mesa ([ECONOMY.md](ECONOMY.md)) |
| 168 | Os bots têm dois níveis. O esperto, padrão, joga para ganhar. O tranquilo deixa passar metade das compras, nunca a que fecha um grupo dele, e aceita trocas um pouco piores para ele. No meio da partida, só quem joga sozinho muda o nível | Contra três espertos, quem não propõe trocas vence 5% das Clássicas. Proibir trocas entre bots deixava a mesa justa, mas a partida dobrava de tamanho e tinha menos casas; construir só até duas casas a triplicava. Deixar compras passar devolve chances sem mudar a duração. Com mais gente à mesa, quem hospeda poderia amansar os bots na hora do próprio negócio ([medidas](ECONOMY.md#bots-tranquilos)) |

## Interface da mesa

| # | Decisão | Motivo |
| --- | --- | --- |
| 13 | Percurso começa no canto superior esquerdo | Segue a ordem de leitura e se afasta da composição de tabuleiros comerciais |
| 14 | Textos das casas sempre na horizontal | A faixa de cor muda de lado para apontar ao centro, mas ninguém precisa inclinar a cabeça |
| 15 | No celular, o tabuleiro inteiro mostra siglas e ícones; um percurso legível no centro acompanha o peão, e dá para ampliar | Reduzir os nomes os tornaria ilegíveis, e o centro ficava vazio |
| 20 | A carta fica 7 segundos na tela, e cada um dispensa a sua | Tempo para ler sem travar quem já leu. O texto completo fica no histórico |
| 24 | No celular a mesa não rola, e painéis altos cobrem parte do tabuleiro | Rolar escondia os saldos na hora de decidir. Casas cobertas ainda aparecem no percurso e ao ampliar |
| 25 | Hipotecar, vender e demolir pedem um segundo clique, com o dedo, o mouse ou o teclado | Já foi só no toque. Mas os botões mudam depois de cada jogada, e com o mouse parado o clique seguinte a "Construir" vendia o grupo inteiro. Na escritura, as vendas também ficam só na coluna em que construir nunca está. Comprar e construir não pedem: confirmar tudo cansaria |
| 30 | Botão desabilitado desbota pela cor, não por transparência | A transparência apagava também o texto (contraste de até 2,1), e ele diz o que ainda não pode ser feito |
| 56 | "Seguir sem" pede um segundo clique. "Iniciar partida" também, mas só com alguém sem confirmar | Um clique eliminava uma pessoa de vez. Com todos prontos, confirmar o início só atrasaria a mesa |
| 68 | **O tutorial nunca interrompe a partida.** Nada se abre sozinho: há um "?" em cada painel e uma dica curta na primeira vez em cada situação, dentro do painel e depois dos botões. O que foi visto não volta, a não ser que a pessoa peça | A mesa inteira espera por quem está decidindo. Uma janela no meio da vez custa tempo a todos, e quem já conhece o jogo a fecharia sem ler |
| 69 | A dica conta como vista quando aparece, e não quando alguém clica em "Entendi" | Quem joga sem clicar nela a veria em todo turno. O custo: quem recarrega a página naquela hora não a vê mais, e as regras continuam no "?". Em tela com menos de 608 pixels de altura ela não aparece nem conta como vista: empurraria o painel por cima dos saldos |
| 86 | A estimativa da troca, que só os bots usam (decisão 155), soma preço, três visitas de aluguel e resgate, sem construções, e considera equilibrada uma diferença de até 15% | O pedido incluía o valor das construções, mas um grupo construído nunca pode ser negociado: a conta existia e dava sempre zero. Três visitas é uma escolha para o aluguel pesar sem engolir o preço, e não uma medida. O valor é a média entre quem entrega e quem recebe: a última peça de um grupo vale mais do que parece na mão de quem a tem |
| 92 | "Aprender jogando" é uma partida de verdade, no navegador, com dados e cartas escolhidos, e não um passo a passo de janelas | A pessoa clica nos mesmos botões que vai usar depois. Usa o mecanismo que já está na página, então não precisa do servidor nem abre sala. Só começa a pedido, nada avança sozinho e dá para sair em qualquer passo |
| 113 | Um título marcado em uma proposta que muda de mãos fica à vista, e bloqueia o envio até ser desmarcado | Tirá-lo sozinho mudaria o negócio sem a pessoa notar: o dinheiro oferecido por dois títulos passaria a valer por um |
| 115 | O patrimônio ao longo da partida é calculado no aparelho, a partir do replay, e no fim da partida só a pedido | O servidor já guarda tudo o que é preciso. Refazer a partida pesa no celular e baixa o replay inteiro: quem só quer ver quem venceu não paga por isso. Na repetição, o que ainda não passou fica apagado |
| 116 | No gráfico, cada linha termina no peão da pessoa, e tocar um nome destaca a linha | As cores dos peões são a identidade de cada um e não mudam, mas duas delas ficam parecidas para quem não distingue verde de vermelho. O peão tem forma própria |
| 117 | "Sua vez chega em 3 turnos" conta turnos, e não tempo | Uma dupla repete a vez de alguém sem mudar a ordem, e ninguém sabe quanto o outro vai pensar. Prometer minutos seria inventar |
| 119 | "Animações rápidas" acelera dados e peões, e não as cartas, e só na tela de quem ligou | Cada tela encena a jogada por conta própria: a de um não apressa a dos outros. Uma carta precisa do tempo de ser lida, e já pode ser dispensada com um toque |
| 123 | Aceitar uma troca pede um segundo clique. Recusar, não | Uma troca não tem volta. A proposta surge no alto da coluna e empurra o que estava ali, e com duas abertas a segunda toma o lugar da primeira: um clique duplo aceitava as duas |
| 124 | No celular, o relógio da partida ocupa o lugar do ícone do menu. A mesa é avisada com 5 minutos e com 1 minuto, com a posição de cada um | O tempo só aparecia dentro de uma janela, e a partida acabava de surpresa. Uma faixa própria tiraria espaço do tabuleiro; o botão já leva aonde o tempo é explicado. Quem usa leitor de tela ouve os avisos, e não cada segundo |
| 128 | Antes de lançar, a mesa diz a chance de pagar aluguel e o pior caso. O que uma carta faria depois não entra | Dá para construir antes dos dados, e a escolha era no escuro para quem não sabe de cor as chances de cada soma. Tudo o que entra na conta já está à vista. A ordem das cartas é segredo, e o aviso diria algo sobre ela |
| 131 | A tela avisa quem chega à meta e quem sai dela, e mostra quanto cada um já tem | A regra só é justa se todos souberem que há uma volta para reagir. A barra em cada jogador dispensa abrir seis janelas para comparar |
| 137 | O cartão do último acontecimento fica 5 segundos quando mexe com quem está olhando, e o resto da tela mostra menos | Aluguel pago, leilão vencido e troca aceita passavam em uma linha do histórico. O valor em letra grande, com os dois peões, conta quem pagou a quem sem precisar ler |
| 140 | A proposta que nasce do título de alguém já vem com o preço da escritura em dinheiro | Montar uma oferta do zero era a parte difícil de negociar, sobretudo no celular. Já veio com um preço "justo" e um botão "Equilibrar", retirados pela decisão 155 |
| 155 | A negociação não diz se a troca é equilibrada | Pedido de quem hospeda, depois de jogar: entre pessoas, tem graça alguém cair em um negócio ruim. Com o veredicto na tela, toda troca virava a mesma troca. Continua à vista o que é fato: o que muda de mãos, as hipotecas e quem completa um grupo |
| 156 | "Construir", no fim do turno, abre a lista do que dá para construir, e não a escritura de um terreno | A regra pede casas por igual, uma em cada terreno. Pela escritura, cada casa custava fechar uma janela e abrir outra |
| 157 | Obras, vendas e hipotecas seguidas passam em um terço do tempo a partir da segunda, e viram um cartão e uma linha só | Em uma partida real de 43 minutos, perto de 4 foram a mesa olhando bots construírem casa por casa, em blocos de até 35 segundos. A primeira ainda se vê com calma, e o assunto seguinte espera a pausa de sempre |
| 158 | "Resolver por mim", na dívida, usa o caminho que o jogo já segue quando o prazo acaba, e não o cálculo dos bots | A tela consegue prever cada passo rodando a mesma regra, sem levar o código dos bots para o navegador. Também não dá a quem aperta uma jogada melhor do que a de quem escolhe |
| 161 | Na compra, no leilão e na proposta recebida, o nome do título abre a escritura, só para consultar | Sem o veredicto da decisão 155, quem decide precisa dos aluguéis. No celular o painel cobre o tabuleiro, e achar a casa custava fechar uma janela com o relógio correndo. É o próprio nome, sublinhado, para não gastar uma linha a mais. Na montagem da proposta ele não abre: ali a linha inteira marca o título, e um toque no lugar errado abriria uma janela |
| 162 | A placa "Vende-se" mora no estado da partida, sem preço e sem compromisso | Sem bate-papo, ninguém tinha como dizer que ouve propostas, e com bots só restava esperar. No estado, ela atravessa quedas, atualizações e o replay, ao custo de subir o formato para a versão 7. Um preço na placa viraria uma segunda negociação, com regra própria para o que mudou no meio |
| 163 | Para um título com a placa, o bot propõe qualquer negócio que não piore nenhum dos dois lados. Os bots não penduram placas | Com a régua de sempre, que pede um ganho que compense perguntar, só 39% das placas em uma mesa de quatro tinham resposta na primeira rodada. Assim são 52%, oferecendo na mediana 1,3 vez a tabela quando é só dinheiro. Placa de bot encheria o tabuleiro: ele já propõe sozinho o que quer vender |
| 167 | A janela de troca diz quais títulos fecham ou aproximam um grupo de quem os receberia, e os põe no alto. Continua sem dizer se a troca é boa | É fato à vista no tabuleiro, só que espalhado por 40 casas. Oferecendo só dinheiro, a proposta que a tela sugere era aceita pelos bots em 4% a 10% das vezes; com um título que fecha um grupo deles, em 46% a 81% ([medidas](ECONOMY.md#o-que-uma-pessoa-ouve-dos-bots)) |
| 164 | O que não é jogada mora em um menu só, igual no computador e no celular. À vista ficam o código, o relógio, o som e quem está jogando | No computador eram seis controles sempre à vista, e o de mais destaque era "Abandonar", o que menos se usa. O custo é um clique a mais para as preferências. O estoque de casas só aparece fora do menu quando está acabando |
| 165 | O centro do tabuleiro é uma paisagem, com um marco de cada grupo na ordem da volta, toda em tons do azul da mesa. A calçada escolhida fica embaixo | A calçada cobria o centro inteiro com contraste alto, e disputava com dados e decisões. Tom sobre tom, a paisagem enfeita sem competir, e o texto claro por cima tem contraste de ao menos 4,5. Cartas e empresas ganharam papel de cor, para a volta se ler antes dos nomes |
| 166 | O dourado cheio é só da jogada. "Negociar", no celular, tem só o ícone dourado, e a casa em festa, só um véu e a bandeirinha | Dois botões dourados na mesma tela não dizem qual apertar. Uma casa inteira dourada parecia ter dono, porque essa também é a cor de um jogador |
| 171 | O cenário do centro vira tarde e noite conforme as rodadas, e os dados têm a cor de quem os lança. Nenhum dos dois é uma opção | Uma partida de uma hora tinha a mesma cena do começo ao fim. A hora sai do turno, e não do relógio, para a mesa inteira e o replay verem a mesma. Todo tom sob um texto claro tem contraste de 4,5 para 1. Os pontos dos dados são escuros porque o branco some no dourado |
| 172 | "Administrar" só aparece ao lado de uma compra ou fiança que o dinheiro não cobre. Antes de lançar, o botão é "Construir", e só quando dá | No celular ele repetia a aba "Títulos", e em telas estreitas os botões do fim do turno empilhavam em três linhas sobre o tabuleiro |
| 173 | Nenhuma animação dura para sempre nem anda em um SVG: o peão da vez balança 15 segundos, dentro de uma caixa comum | O navegador não passa a animação de um SVG para a placa de vídeo. Em um Galaxy A55, só o peão ocupava um terço de um núcleo com a mesa parada. Um teste confere |
| 174 | O dinheiro que passa de uma pessoa a outra voa em cédulas, do peão de quem paga até o cartão de quem recebe. Com o banco, não | O valor já aparecia nos dois cartões, mas ligar um ao outro ficava por conta de quem olha. O peão está em cima do motivo. Com o banco, seria em quase toda jogada, e o enfeite cansaria. A partida não espera por ele |
| 175 | A doação é um link para fora, na página inicial e no fim da partida. Nunca aparece durante o jogo, não dá nada em troca, e o endereço mora em `brand.ts` | Pedido de quem criou o jogo, em 27/12/2026. Qualquer vantagem paga estragaria uma disputa entre amigos, e um pedido no meio dela interromperia a mesa. O jogo não carrega nada do serviço nem sabe quem doou |
| 176 | A cor Coral vira Laranja (`#ff5500`), e o código gravado continua `coral` | Era a mais parecida com o laranja pedido, e entre três tons este é o que mais se afasta do Ouro, também para quem não distingue verde de vermelho. Trocar o código impediria de abrir partidas, salas e replays já gravados |
| 142 | "Negociar" aberto do zero mostra até três trocas que fecham um grupo, e só elas | São as que decidem a partida e as mais difíceis de achar no tabuleiro. Uma lista de todas as trocas possíveis seria mais uma coisa para estudar |
| 143 | A tela de fim começa com o foco em quem venceu, e não no primeiro botão | O navegador rola até o que tem foco: no celular a janela abria nos botões, e um Enter começaria outra partida |
| 147 | As medalhas do fim são calculadas na página, a partir dos números que o estado já guarda, e um empate não é de ninguém | Nada novo a gravar nem a enviar, e as partidas antigas também as têm. Todos saem com uma: quem perdeu costuma ser quem menos teria o que mostrar |

## Aparelhos, instalação e avisos

| # | Decisão | Motivo |
| --- | --- | --- |
| 26 | Nenhuma orientação é forçada nem sugerida | Em um Galaxy A55 o tabuleiro em pé tem 384 px de largura. Deitado, a altura é de 384 px só em tela cheia; com a barra do navegador, estimamos 300. Deitado nunca fica maior, então é gosto de cada um |
| 27 | A página pede para não ser repintada no modo escuro (`color-scheme: only light`) | A cor identifica o bairro. O Samsung Internet 31 ignora o pedido, com qualquer variante testada. Medido em um Galaxy A55: o `background` do CSS é o que mais se deforma, o SVG embutido mantém o matiz e o `canvas` sai quase intacto. A página não tem como saber que foi repintada: `prefers-color-scheme: dark` responde falso. Por isso a cor do bairro é pintada também no SVG do motivo, e o lobby mostra um aviso, uma vez, a todos que usam esse navegador |
| 28 | O teclado do iPhone é medido por `visualViewport` e só muda o layout quando cobre a página | O Safari ignora `interactive-widget`. No Android a página já encolheu, a diferença é zero e nada muda |
| 37 | Uma tela que quebra avisa o servidor por uma rota HTTP, e não pelo socket | O aviso precisa sair mesmo se o que quebrou for a conexão. Vai só o erro, com limite por endereço e para o servidor inteiro, porque a rota é pública e escreve no log |
| 93 | O service worker é escrito à mão, com a lista de arquivos feita no build, e não com Workbox | São duas necessidades: abrir sem rede e mostrar avisos. A biblioteca seria maior que o arquivo. Ele não guarda nada do jogo: estado velho na tela seria pior que nenhum |
| 94 | A página nova vem do servidor sempre que ele responde em 4 segundos; a guardada é só para quando não | A ordem contrária, comum em aplicativos, deixaria uma pessoa da mesa com a versão de ontem |
| 95 | Avisos fora da tela com `web-push`, desligados até alguém preencher as chaves `VAPID_*` | O padrão da web não pede conta em serviço nenhum. Escrever a cifra à mão seria claramente pior. A licença (MPL-2.0) permite usar sem abrir o código do jogo |
| 96 | O aviso leva uma palavra (`TURN`, `TRADE`, `AUCTION`, `SOON`, `OVER`), e o texto mora no aparelho | Ele passa pelo serviço de push do navegador e aparece na tela bloqueada. Não leva sala, apelido nem valor, nem cifrado. Para o clique abrir a sala certa, o próprio aparelho anota qual foi a última |
| 97 | A permissão de aviso só é pedida depois de um clique, oferecido no fim da partida ou em Preferências | Navegadores bloqueiam de vez o site que pergunta cedo, e quem acabou de chegar não sabe para que serve |
| 99 | Som e música vêm ligados, e um botão à vista silencia os dois. Quem pede ao navegador para economizar dados começa sem música. Se um arquivo não chegar, o jogo faz um toque na hora | Já começou desligado, porque seis aparelhos na mesma sala tocariam juntos. A decisão 153 resolveu isso, e quem hospeda preferiu o jogo com vida desde o começo. Nada é baixado na tela inicial. Os efeitos somam 160 KB e cada música, uns 940 KB, uma por vez |
| 151 | Só tem som o que pede atenção, e o volume segue a frequência: dados, obras e cartas ficam no fundo, e a sua vez, a dívida e o leilão, à frente. A festa soa quando muda de título, e as obras seguidas de outra pessoa soam uma vez | Contado em 60 partidas de quatro bots, uma pessoa ouviria 180 dados e 46 obras por partida. A festa sorteada, de antes, mudava 23 vezes e era muda; a de hoje muda umas quatro. Os tilintares de moeda saíram: a energia deles fica perto de 10 kHz, e cansavam |
| 150 | A música toca pela mesma saída dos efeitos (Web Audio), decodificada uma de cada vez a 24 kHz, e não em um tocador comum | O tocador pausaria a música de outro aplicativo no celular, poria um controle de mídia na tela de bloqueio e não deixaria mudar o volume no iPhone. A 24 kHz cada uma ocupa uns 23 MB na memória enquanto toca, metade do normal, e música de fundo quase não tem agudos |
| 153 | A ordem das músicas sai do código da sala, e o ponto em que ela está, de quando a sala abriu, pela hora do servidor. Os climas têm 4, 8 e 4 músicas | Na mesma sala, todos ouvem a mesma música no mesmo ponto, sem nenhuma mensagem a mais. Um teste com dois navegadores exige menos de um décimo de segundo de diferença. Contadas por um relógio fixo, uma em cada cinco salas abria em silêncio, e as outras no meio de uma música. Com duas na espera, toda sala abria com uma das mesmas duas |
| 154 | Três climas: espera, mesa e reta final (últimos 5 minutos, alguém a 85% da meta, ou três que viraram dois). A troca só acontece entre uma música e outra | Cortar uma música pela metade chama mais atenção do que o momento que ela anuncia |
| 111 | Tela acesa e vibração começam ligadas; o som, desligado | As duas só dizem respeito a quem segura o aparelho. O som, em uma sala com seis pessoas, tocaria para todas |
| 112 | A tela acesa solta depois de dez minutos sem jogada nem toque, e só existe para quem está jogando | Uma mesa abandonada não pode gastar a bateria de ninguém |
| 118 | O código e o estilo da página são comprimidos no build, e o servidor só escolhe a versão que o navegador entende | Eram 690 KB na primeira visita, e são uns 180 KB. Comprimir a cada pedido gastaria o processador do jogo, e pediria uma dependência. A página em si é pequena e continua sem compressão |
| 126 | A página pede ao navegador que não a traduza | O tradutor troca os nós de texto por outros, e o React continua atualizando os antigos, fora da tela. Quem não lê português perde a tradução, mas ela mostrava um jogo que não era o da mesa. Traduzir de verdade seria ter os textos em outra língua |
| 127 | A largura que separa a mesa de computador da de toque é medida em `rem` | Quem aumenta a letra do navegador precisa de mais largura para as mesmas colunas. Em um notebook com letra grande, a mesa de toque mostra tudo; com a letra de sempre, nada muda |
| 132 | Uma tela inicial escrita no próprio HTML, com o ícone e a letra do aparelho | Em um celular fraco com 4G lento, a página ficava vazia por 1,8 segundo; agora mostra algo em 0,7. Com o logotipo de verdade a letra dele atrasava o código em 0,2 segundo |
| 133 | As constantes ficam separadas dos esquemas, e só abrir um arquivo de replay baixa a biblioteca de validação | Ela era um oitavo do código da página e nada mais lá a usa: quem confere o que a página manda é o servidor. É o único pedaço carregado à parte, porque cada um é mais uma coisa que pode faltar depois de uma atualização |
| 149 | O histórico pessoal e as conquistas ficam no aparelho, e cada conquista se confere pelo fim da partida | No servidor pediriam uma conta, e guardariam por mais tempo o que se promete apagar em 30 dias. O custo é perdê-los ao trocar de aparelho. Não valem como prova: quem quiser pode inventar os seus |

## Operação

| # | Decisão | Motivo |
| --- | --- | --- |
| 46 | `npm start` continua aplicando as migrações, mas elas viraram um passo próprio (`db:deploy`) | Quem inicia à mão não pode esquecer delas. Quem usa supervisor roda uma vez por versão e reinicia só o servidor (`serve`) |
| 47 | `start:log` não religa o servidor que caiu | Religar esconderia o defeito, e no Windows não há quem olhe. As partidas estão no banco e voltam no próximo início |
| 48 | Ao fechar a janela do terminal no Windows, o servidor se desliga direito. No Linux esse sinal fica com o comportamento padrão | Tratá-lo lá desligaria o jogo de quem o deixou rodando com `nohup` |
| 70 | O `db:prune` pergunta antes de apagar e só mexe em arquivos com o nome que o jogo dá às cópias. Sem terminal e sem `--yes`, não apaga nada | É o único comando do projeto que destrói cópias. A tarefa agendada usa `--yes` e `--daily`, que desconta um dia: a cópia precisa sair antes de completar o prazo, e a próxima limpeza é só amanhã |
| 72 | Métricas com `prom-client`, no mesmo servidor, e sem OpenTelemetry | Escrever o formato e os histogramas à mão seria pior. Com um processo só, rastreamento distribuído não teria o que ligar |

## Ferramentas, testes e dependências

| # | Decisão | Motivo |
| --- | --- | --- |
| 12 | Sem biblioteca de estado, rotas ou animação | São duas rotas, um estado e transições CSS. O código próprio é menor que a integração |
| 16 | TypeScript 6.0, não 7 | O typescript-eslint ainda não aceita a versão 7 |
| 17 | Prisma 7.10.1 fixado | A etiqueta `latest` do pacote `prisma` aponta para um candidato da versão 8, enquanto o cliente está na 7 |
| 18 | Zod sem compilação dinâmica (`jitless`) | A política de segurança da página proíbe `eval` |
| 19 | `scripts/dev.mjs` no lugar do `concurrently` | No Windows, o `tsx watch` lê a entrada padrão herdada e o servidor nunca iniciava. O script não a repassa e só abre a interface com o servidor no ar |
| 21 | `effect` fixado em 3.22.1 por `overrides` | O Prisma 7.10.1 exige a 3.20.0, com falha alta (CVE-2026-121707). A 3.22.1 é a menor versão corrigida. Remover quando o Prisma 7 atualizar a dependência dele |
| 31 | `@axe-core/playwright` como dependência de desenvolvimento | Calcular nomes, papéis e contraste em código próprio seria claramente pior. Não vai para o jogo |
| 55 | `uqr` como dependência da página, para o QR Code do convite | Escrever a correção de erros e as máscaras do QR Code seria claramente pior. É pequena, sem outras dependências, e roda no aparelho: nenhum serviço externo recebe o convite |
| 59 | No GitHub rodam só três dos arquivos de teste no navegador | São os que cobrem entrar, jogar, cair, voltar e terminar. A bateria inteira gastaria os minutos da conta e depende de várias rodadas ao mesmo tempo para ser rápida |
| 100 | Propriedades com `fast-check`: 200 casos no `npm test` e 5 mil à noite | Escrever geradores que reduzem uma falha ao menor caso seria claramente pior. Uma mesa sorteada chega a combinações que ninguém montaria à mão, e já achou dois defeitos. Rodar os 5 mil sempre atrasaria cada mudança |
| 101 | Mutação só nas regras e nas tabelas, sem o juiz, a simulação e as propriedades | É ali que um erro muda dinheiro. Repetir partidas inteiras a cada estrago levaria horas. A nota mede os testes de cada regra sozinhos |
| 102 | Imagens de comparação feitas no Windows, conferidas à noite em uma máquina Windows do GitHub | As letras saem diferentes em cada sistema. Um segundo conjunto feito no Linux seria um que ninguém aqui consegue refazer nem olhar |
| 104 | A rodada da noite só acontece se houve mudança no dia | O repositório é privado, e cada minuto sai de uma conta gratuita |
| 106 | As licenças de terceiros saem do próprio build, em `/licencas.txt` | Uma lista escrita à mão ficaria velha na primeira atualização. As fontes (OFL) exigem o texto junto dos arquivos |
| 107 | O código do jogo fica com todos os direitos reservados, por enquanto | É o que vale quando não se diz nada, e dá para abrir depois. O contrário não tem volta |

## Vulnerabilidades de dependências

Situação em 28/12/2026: `npm audit` e `npm audit --omit=dev` sem ocorrências, com quatro versões fixadas em `overrides`, no `package.json`: duas chegam pelo `prisma` e duas pelo Stryker. Ao atualizar um deles, retire as dele e veja se o `npm audit` continua limpo.

**`engine.io`** (queda do servidor por uma conexão cortada no meio do aperto de mão, CVE-2026-160211, publicada em 26/12/2026). Atinge até a 6.6.13, a mais nova e a que usamos, e o `npm audit` ainda não a conhece. Só há brecha quando a conferência da conexão demora, e a nossa é imediata: 3.000 quedas não derrubaram o servidor. Mesmo assim `surviveBrokenUpgrades` fecha o intervalo. Quando sair uma versão corrigida, atualize.

**`minimatch` e `qs`** (travamento com entradas feitas para isso, GHSA-g3hv-75wg-m249 e GHSA-q8mj-m7cp-5q26, entre outras). Vêm com o `@stryker-mutator/core`, que só roda nos testes de mutação e nunca chega ao servidor. O Stryker 10.2.0 pede `minimatch` 10, que não tem conserto. Com a 11.0.19 a rodada completa funciona igual.

**`mysql2`** (injeção de SQL em servidores MySQL com `NO_BACKSLASH_ESCAPES`, GHSA-f763-mv98-7rv9). O jogo usa SQLite: nem a migração do banco nem o servidor carregam esse pacote, o que foi confirmado observando os dois. Fixá-lo mantém a verificação do GitHub útil. O conserto automático trocaria o Prisma pela versão 8.

**`effect`** (ReDoS em `Schema.TemplateLiteral`). A falha vinha por `prisma` > `@prisma/config` > `effect`. Uma versão antiga deste documento dizia que ela não fazia parte da produção. Isso estava impreciso: `@prisma/client` declara `prisma` como dependência opcional, então `npm ci --omit=dev` também a instala, e `npm start` executa `prisma migrate deploy`. O processo do servidor não a carrega, o que foi confirmado iniciando-o sem o pacote. O `@prisma/config` não usa a função vulnerável e só lê arquivos do próprio projeto.
