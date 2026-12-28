# Modelo de ameaças

O que se protege, de quem, e com o quê. Serve para conferir uma mudança: se ela abre uma linha desta tabela, a defesa muda junto. Limites em números estão em [REALTIME_PROTOCOL.md](REALTIME_PROTOCOL.md#limites).

## O que vale a pena proteger

| Bem | Por quê |
| --- | --- |
| O resultado da partida | É o jogo. Ninguém pode ganhar mandando mensagens que a tela não mandaria |
| A ordem dos baralhos e os sorteios | Quem os conhece decide melhor que os outros |
| O token de cada pessoa | Quem o tem joga no lugar dela |
| O código da sala | É o convite: quem o tem entra |
| Os apelidos | São o único dado pessoal guardado, e a página promete apagá-los em 30 dias |
| O servidor no ar | Uma mesa parada é o pior defeito que se percebe |

**De quem:** um curioso na internet, um participante que abre as ferramentas do navegador, alguém que recebeu um log ou uma cópia do banco. **Fora do alcance:** quem controla o computador do servidor, uma inundação de rede em massa (é papel do proxy) e gente da mesa combinando jogadas por fora.

## Por área

As letras são do STRIDE: **S** se passar por outro, **T** adulterar, **R** negar o que fez, **I** revelar, **D** derrubar, **E** ganhar poder.

### Socket

| | Ameaça | Defesa |
| --- | --- | --- |
| S | Agir em nome de outra pessoa | A identidade fica amarrada à conexão pelo servidor. Nenhum comando a informa, e o token só entra em `room:resume` |
| T | Mandar preço, saldo, dado sorteado ou jogada fora da vez | O cliente só envia intenção. Esquemas Zod estritos recusam campo a mais, e as regras são conferidas no servidor |
| T | Repetir ou atrasar um comando | `requestId` gravado com o efeito e `expectedStep` nas ações de turno |
| R | "Não fui eu" | Cada ação executada fica gravada com quem a pediu, e o histórico é da mesa inteira |
| E | Encerrar a partida dos outros com `game:end-bots` | Só vale quando todos em jogo são bots de verdade. Com alguém ainda na partida, mesmo ausente, é recusado |
| I | Pedir o replay no meio da partida, que diria os sorteios | Só depois do fim |
| I | Receber a ordem dos baralhos ou o token alheio | `toPublicState` e `RoomView`. Todo teste de servidor confere cada aviso contra um esquema que recusa campo a mais |
| D | Uma conexão ocupando vários lugares, para prender salas na memória | Ela ocupa só o último que pediu. O anterior é solto na hora |
| D | Enxurrada do que o jogo ignora: eventos inventados, salas do protocolo que não existem | Tudo o que chega conta, e a conexão é cortada sem esperar resposta |
| D | Cair no meio do aperto de mão, para um erro sem dono derrubar o processo | `surviveBrokenUpgrades` |
| D | Mensagem enorme, enxurrada, conexão muda, conexão que não lê o que recebe | 16 KB por mensagem, frequência por conexão, 60 conexões por endereço, contagem antes do jogo, e quem acumula 64 mensagens sem receber é desconectado |
| E | Usar um comando do anfitrião | `NOT_HOST`, conferido na fila da sala |

### HTTP

| | Ameaça | Defesa |
| --- | --- | --- |
| T | Injetar código na página | Política de conteúdo sem código embutido nem de fora; o React escapa todo texto; apelidos sem caractere de controle |
| I | Código injetado mandar o token para fora | A página só pode se conectar ao endereço que a entregou (`connect-src` com o próprio host, e não `ws:` inteiro), e formulários não têm destino |
| T | Abrir o jogo dentro de outro site para roubar cliques | `frame-ancestors 'none'` |
| I | O link de doação contar ao outro site de que mesa a pessoa veio, ou mexer na aba do jogo | `noopener noreferrer`, em outra aba. Nada do serviço é carregado na página |
| I | Erro que mostra a pilha | `plainErrors`: o detalhe fica no log |
| I | Ler `/metrics` de fora | Sem token, só esta máquina, e nunca através de um proxy ou túnel. Com `METRICS_TOKEN`, ele é exigido de todos. Quem não pode vê o 404 de um endereço que não existe |
| D | Encher o log por `/api/client-error` | 4 KB por aviso, 3 por endereço e 30 no servidor inteiro, e a origem precisa ser a página |
| I | Ler o banco pelo servidor de desenvolvimento, que atende a rede local | `npm run dev` só entrega `apps/web`, `packages` e `node_modules` |
| S | Inventar o próprio endereço para escapar dos limites | `X-Forwarded-For` só vale com `TRUST_PROXY=true` e vindo desta máquina ou da rede dela, e só o último item |
| D | Outro site abrindo conexões pelo navegador de quem o visita | Origem conferida no aperto de mão |

### Banco e cópias

| | Ameaça | Defesa |
| --- | --- | --- |
| T | Partida gravada pela metade | Estado, eventos e comando em uma transação, com a versão anterior conferida |
| T | Abrir um estado adulterado ou de outra versão | `hydrateGameState` recusa o que não fecha, inclusive o dinheiro total |
| I | Banco ou cópia que vaza | Do token e da senha só há o hash. Apelidos e códigos de sala estão lá em texto: trate as cópias como dado pessoal |
| I | Apelido que sobrevive ao prazo | Prazo do banco somado ao das cópias, `secure_delete` e `-wal` esvaziado. `npm run db:prune` cuida das cópias |
| D | Cópia que não volta | `npm run db:restore-drill`, uma vez por semana |

### Logs

| | Ameaça | Defesa |
| --- | --- | --- |
| I | Token, hash ou código de sala no log | Sequências longas são apagadas; a sala aparece pelo número interno |
| I | Apelidos na mensagem de erro do banco | Os nomes da sala, e o de quem tentava entrar, são trocados pela posição na lista |
| T | Um aviso de tela que forja outra linha | Sem quebras nem caracteres de controle. A área `tela` é marcada como não confiável em [DEPLOYMENT.md](DEPLOYMENT.md#logs) |

**O que sobra:** um defeito que derruba o programa fora de uma sala vai para o log sem a lista de apelidos. Não publique um log sem ler.

### Convite e QR Code

| | Ameaça | Defesa |
| --- | --- | --- |
| I | O código no registro de um proxy, túnel ou servidor | O endereço o leva depois do `#`, que o navegador não envia. Links antigos ainda abrem, e aí o primeiro pedido o leva |
| I | O código no `Referer` de um link | `Referrer-Policy: no-referrer` |
| I | Convite indexado por um buscador | `robots.txt` e `X-Robots-Tag` nos endereços antigos |
| S | Adivinhar códigos | 729 milhões de combinações e limite de consultas por endereço |
| I | QR Code feito por um serviço de fora | É desenhado no aparelho |

Quem recebe o convite pode passá-lo adiante. Para isso existe a senha.

### Quem só assiste

| | Ameaça | Defesa |
| --- | --- | --- |
| I | Ver a mesa sem o conhecimento de quem joga | Desligado por padrão, e a mesa inteira vê quantos assistem. Com senha, ela é exigida |
| E | Jogar sem ter lugar | A conexão não tem identidade: todo comando de jogador responde `NOT_IN_ROOM` |
| D | Encher a sala de plateia | 10 por sala, e ninguém dela segura a sala na memória |

Quem assiste pode contar o que vê a alguém da mesa. Não há defesa contra isso, como não há contra dois jogadores combinados.

### Replay

| | Ameaça | Defesa |
| --- | --- | --- |
| T | Arquivo adulterado para quebrar a página ou mostrar uma mesa falsa | Esquema estrito com limites, números de identificação restritos, e cada ação executada pelas regras. Um arquivo coerente e inventado ainda é possível: ele não prova quem jogou |
| I | Apelidos no arquivo | Estão lá, como estavam na mesa. Quem o salva é quem escolhe para quem mandar |

### Avisos fora da tela

| | Ameaça | Defesa |
| --- | --- | --- |
| I | O aviso conta a sala ou quem joga, na tela bloqueada ou ao serviço de push | Só uma palavra fixa por situação, cifrada para o navegador |
| E | Usar o servidor para alcançar a rede interna, com um endereço de push inventado | Só `https`, sem porta nem usuário, e só os domínios dos serviços conhecidos |
| I | Banco ou cópia que vaza | O endereço de push identifica um navegador e não o nome de alguém. Some com a sala. Sem a chave privada do servidor, não dá para enviar nada a ele |
| I | A chave privada no log ou no repositório | Só no `.env`, que não é versionado. O erro da biblioteca, que traria o endereço da pessoa, não vai para o log |
| D | Chuva de avisos por propostas repetidas | 6 seguidos por pessoa, depois um a cada 10 segundos |

### Página guardada para abrir sem rede

| | Ameaça | Defesa |
| --- | --- | --- |
| T | Uma versão velha que não sai mais do aparelho | O servidor vem primeiro, `sw.js` nunca fica em cache e cada build apaga o depósito anterior |
| I | Estado ou token guardados pelo service worker | Ele só guarda os arquivos do build e, neste aparelho, o endereço da última sala |

### Reações

Lista fechada, sem texto. Uma a cada 2 segundos por pessoa e 20 por minuto na sala, e não são gravadas. As dos bots saem do servidor, uma por proposta de pessoa recusada: quem propõe sem parar esbarra antes no limite de propostas.

Propostas e placas "Vende-se" chamam a atenção dos outros, com som ou cartão, e têm um limite só delas: dez seguidas por pessoa e, depois, uma a cada 4 segundos. Sem ele, uma pessoa fazia tocar cinco propostas por segundo no aparelho de outra.

### Apelido

| | Ameaça | Defesa |
| --- | --- | --- |
| S | Passar-se por outra pessoa da mesa | Apelidos parecidos (caixa, acento, largura, letras de outros alfabetos) contam como repetidos |
| T | Caracteres invisíveis ou empilhados que quebram a tela | Recusados |
| — | Ofensa | Filtro leve de termos óbvios. O anfitrião tira alguém do lobby. Não há moderação além disso |

### Senha da sala

| | Ameaça | Defesa |
| --- | --- | --- |
| S | Testar senhas | Limite por endereço, com espera que dobra e que só perdoa quem acerta naquela sala, e outro por sala. Um endereço testa 300 por dia; todos juntos, 2.900 |
| S | Acertar de primeira | "1234", "0000", "senha" e parecidas são recusadas ao criar |
| I | Saber quem está na mesa sem a senha | A prévia só diz que a sala existe e tem senha |
| I | Ler a senha no banco ou na tela | `scrypt` com sal. Ela não volta para ninguém |
| D | Gastar o processador com senhas | O `scrypt` roda fora do laço de eventos, no máximo dois por vez, e o limite vem antes dele, para conferir e para criar |

### Poderes do anfitrião

| | Ameaça | Defesa |
| --- | --- | --- |
| E | Mexer na partida em andamento | Depois do início ele só tem, a mais que os outros, o ritmo dos bots, que não é regra. O nível deles só muda se ele for a única pessoa na mesa: com outras, ele os amansaria na hora do próprio negócio. Regras, senha e tirar gente são do lobby |
| E | Tirar um adversário que está jogando | "Seguir sem" é da mesa inteira, e só depois do prazo de ausência |
| D | Anfitrião que some | O papel passa adiante em 20 segundos |

## Quando rever

Um evento novo no protocolo, uma rota HTTP nova, um campo novo na sala, uma dependência nova no servidor ou na página, ou qualquer texto livre entre jogadores.
