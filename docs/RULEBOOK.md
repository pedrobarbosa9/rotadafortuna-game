# Regras do jogo

Este é o documento de referência das regras. Onde a especificação deixava margem, a escolha está marcada com **Decisão**.
Valores vêm de [ECONOMY.md](ECONOMY.md); o código de cada regra está em `packages/game-engine/src/rules/`.

## 1. Objetivo e preparação

- De 2 a 6 jogadores. Sem limite de tempo, vence a última pessoa financeiramente ativa, a não ser que a mesa inteira decida parar antes (seção 14).
- Os valores deste documento são os da mesa Clássica. A seção 15 diz o que cada mesa pode mudar.
- Cada jogador recebe CR$ 1.500.000. O restante fica no banco.
- **Decisão:** a ordem de jogada é sorteada pelo servidor no início e não muda.
- Os dois baralhos são embaralhados. Todos partem do Início.

## 2. Turno

1. Lance os dois dados e avance a soma, no sentido horário.
2. Se completar a volta, receba o salário na hora.
3. Resolva a casa.
4. Se tirou dupla, jogue de novo. Se não, administre seus bens e encerre o turno.

**Duplas.** A jogada extra só vem depois de a casa estar totalmente resolvida. Na terceira dupla seguida o peão não anda: vai direto para a detenção, sem salário. Não é possível encerrar o turno devendo a jogada extra.

**Encerramento.** O turno termina quando o jogador encerra, ou sozinho quando ele é detido. No modo com tempo, também quando o prazo da decisão acaba (seção 14).

## 3. Casas

| Casa | Efeito |
| --- | --- |
| Início | Salário de CR$ 100.000 ao passar ou parar, uma vez por volta |
| Detenção | Quem para com os dados está só visitando |
| Praça Livre | Nada acontece, a não ser que a mesa ponha um prêmio nela (seção 15) |
| Vá para Detenção | Detido, sem salário, turno encerrado |
| Malha Fina | Paga CR$ 120.000 ao banco |
| Restituição | Recebe CR$ 80.000 do banco |
| Oportunidade e Contratempo | Tira a carta do topo do baralho |
| Propriedade ou empresa | Compra, aluguel ou nada |

**Decisão:** recuar por carta nunca paga salário, mesmo cruzando ou parando no Início.

## 4. Compra

- Parou em título livre: pode comprar pelo preço de tabela ou recusar.
- Sem saldo não compra, mas pode antes hipotecar ou vender construções, ainda na mesma decisão.
- Mesa sem leilão: recusado, o título continua livre.
- Mesa com leilão: recusado, vai a leilão (seção 10).

## 5. Aluguel

A cobrança é automática. Não há aluguel se o título é do próprio visitante ou está hipotecado. O dono detido continua recebendo.

**Propriedades**

- Com construções: o valor do título para aquele nível.
- Sem construções: aluguel básico, dobrado se o dono tem o grupo completo e **nenhuma** propriedade dele está hipotecada. Vale para cada terreno vazio, mesmo que outros do grupo já tenham casas.

**Empresas**

- Soma dos dados × taxa do título × multiplicador pela quantidade de empresas do dono (1, 2, 3, 5, 7, 10).
- **Decisão:** empresas hipotecadas não contam para o multiplicador, pela mesma lógica do grupo completo.
- **Decisão:** quem chega por carta paga com os dados que lançou no turno.

## 6. Cartas

- 16 de Oportunidade e 16 de Contratempo. A carta usada vai para o descarte; quando o monte acaba, o descarte é embaralhado.
- As duas cartas de saída da detenção ficam com o jogador até serem usadas ou negociadas. Enquanto isso, não estão em nenhum baralho.
- **Decisão:** carta que leva a outra casa aplica o efeito completo do destino, inclusive nova carta.
- **Decisão:** em cartas de cobrança coletiva, cada pagamento é uma dívida separada, resolvida na ordem de jogada.

## 7. Detenção

Entra-se por Vá para Detenção, terceira dupla ou carta. Sai-se de três formas, na própria vez:

1. **Fiança** de CR$ 50.000. Depois lança os dados normalmente, com direito a dupla.
2. **Dupla.** Anda a soma, mas não ganha jogada extra.
3. **Carta de saída.** Depois lança os dados normalmente.

São até três tentativas de dupla, uma por turno. Depois da terceira falha não há mais lançamentos naquele turno: o jogador administra seus bens e encerra. **No turno seguinte**, a fiança é obrigatória antes de lançar os dados.

- **Decisão:** esgotadas as tentativas, a carta de saída ainda vale no lugar da fiança.
- **Decisão:** fiança obrigatória sem saldo vira dívida com o banco (seção 12). Fiança voluntária exige saldo.
- Detido, o jogador recebe aluguéis, negocia, constrói, vende e hipoteca normalmente.

## 8. Construções

- Exige o grupo completo e sem hipotecas. Só na própria vez, sem decisão pendente. A mesa pode escolher outra regra de onde construir (seção 15).
- **Uniformidade:** a diferença entre os terrenos do grupo nunca passa de um nível, ao construir e ao vender.
- Até quatro casas por terreno. O hotel é o quinto nível: exige quatro casas em todo o grupo e devolve ao banco as quatro do terreno.
- Estoque de 48 casas e 12 hotéis. Sem peça no banco, não se constrói.
- Venda ao banco pela metade do custo. Vender um hotel devolve quatro casas ao terreno, se o banco as tiver.
- **Decisão:** é possível vender de uma vez **todas** as construções de um grupo, sem depender do estoque de casas. Sem isso, faltar casas no banco poderia prender um devedor a hotéis invendáveis.

## 9. Hipoteca

- Vale 50% do preço. Só na própria vez, ou para pagar dívida.
- Proibida enquanto houver construções em qualquer terreno do grupo.
- Título hipotecado continua com o dono, não cobra aluguel e trava construções no grupo.
- Resgate: valor da hipoteca mais 20%.

## 10. Leilão (opcional)

- Participam todos os ativos, inclusive quem recusou a compra.
- Lance inicial de CR$ 10.000 e incrementos de pelo menos CR$ 10.000, sempre dentro do saldo.
- Dura 20 segundos. Cada um dos dez primeiros lances garante ao menos mais 10; os seguintes, mais 5.
- Termina pelo tempo ou quando ninguém além do dono do maior lance pode dar outro. Sem lances, o título continua livre.
- Quem sai do leilão não volta. Quem tem o maior lance não pode sair.
- **Decisão:** o leilão não espera por quem não tem saldo para o próximo lance. A pessoa não precisa clicar em nada. Se ninguém alcança nem o lance inicial, o leilão nem abre.
- **Decisão:** a redução do tempo não tem teto. Um limite fixo daria o título a quem clicasse no último instante, e isso premiaria a conexão mais rápida.
- **Queda durante o leilão:** o relógio continua enquanto houver alguém conectado, porque não dar lance não custa nada a ninguém. O maior lance de quem caiu continua valendo e pode vencer. Quem volta a tempo disputa normalmente. Se todos caem, o relógio para até alguém voltar.
- **Abandono durante o leilão:** se era o dono do maior lance, a disputa recomeça do zero, com 20 segundos. Quem tinha ficado para trás por falta de saldo volta; quem saiu por vontade, não.
- **Decisão:** durante o leilão não há negociação nem gestão de bens, para o saldo de cada um ser confiável.

## 11. Negociação

- Entre dois jogadores ativos, a qualquer momento, mesmo fora da vez. Só o leilão bloqueia.
- Cada lado pode incluir títulos, dinheiro e cartas de saída.
- Só vale com o aceite do destinatário, e acontece inteira ou não acontece.
- **Decisão:** os dois lados precisam entregar algo e ao menos um título ou carta deve estar envolvido. Isso impede doações e empréstimos.
- Terrenos de um grupo com construções não podem ser negociados.
- **Hipotecados:** continuam hipotecados. Quem recebe paga ao banco 10% do valor da hipoteca (taxa de cartório) e precisa declarar ciência antes de confirmar.
- **Decisão:** a proposta cai sozinha se um bem trocar de dono, se faltar saldo ou se a situação de hipoteca de algum título mudar. Assim ninguém aceita algo diferente do que viu.
- Até três propostas abertas por jogador.
- Contraproposta é uma proposta nova. A original só é recusada quando a nova é enviada; desistir no meio mantém a original.
- **Decisão:** a tela não diz se a troca é equilibrada nem para quem ela é melhor. Mostra o que muda de mãos, os preços da escritura, as hipotecas e quem completa um grupo. Avaliar o negócio, e cair ou não em um ruim, é parte do jogo.
- **Placa "Vende-se":** o dono pode pendurá-la em um título seu, a qualquer momento fora do leilão, e a mesa inteira a vê. Não cabe em título que não possa ser negociado por causa de construções. Cai quando ele ganha construções ou muda de dono, e o dono a tira quando quiser.
- **Decisão:** a placa é um aviso, e não um compromisso. Não tem preço, não obriga a aceitar nada e não muda aluguel nem patrimônio. Quem quer um valor o diz na proposta.
- **Decisão:** um devedor pode negociar livremente, inclusive vendendo barato. As regras não impedem que ele favoreça outra pessoa antes de falir.

## 12. Dívida e falência

Se o saldo não cobre uma cobrança, nada é debitado e o jogo espera o devedor. Ele pode vender construções, hipotecar e negociar, e então pagar.

- **Decisão:** a falência só é aceita quando nem vendendo e hipotecando tudo a dívida seria coberta. Quem quer desistir antes pode abandonar a partida.

- **Decisão:** quem deve pode pedir ao jogo que resolva. Ele hipoteca e só depois vende construções, na mesma ordem de quando o prazo acaba (seção 14), para assim que o dinheiro chega e paga. A tela mostra antes o que sai e quanto sobra. Vale só para a dívida que está na mesa, e não aparece para quem nem vendendo tudo conseguiria pagar.

| Credor | Destino dos bens |
| --- | --- |
| Jogador | Construções são vendidas ao banco pela metade. O credor recebe todo o dinheiro, os títulos (hipotecados continuam assim, sem taxa) e as cartas |
| Banco | Construções e dinheiro voltam ao banco, títulos ficam livres e sem hipoteca, cartas vão para o descarte |

**Decisão:** se outra pessoa quebra fora da própria vez (por carta de cobrança coletiva), o turno de quem está jogando continua.

## 13. Ausência, demora e abandono

**Quem caiu**

- Quem cai mantém tudo. Ninguém decide por essa pessoa e nada é comprado, pago ou vendido em seu nome, a não ser que a mesa ponha um bot no lugar.
- No modo com tempo, o relógio da partida e o prazo da decisão param enquanto quem deve decidir estiver ausente.
- Se o servidor sair do ar ou o computador dele dormir, esse tempo não conta para ninguém: nem na partida, nem no leilão, nem na espera por quem caiu.
- Um lance dado antes de cair continua valendo, porque foi decisão da própria pessoa.
- Depois de 3 minutos de ausência (configurável), qualquer participante pode seguir sem ela ou deixar um bot jogar por ela. Nunca é automático.
- **Um bot no lugar:** joga até a pessoa voltar, com os bens e o saldo dela, e devolve tudo como estiver. Compra, constrói, paga e hipoteca. **Decisão:** ele recusa toda proposta e não faz nenhuma, porque uma troca não tem volta. Pode falir, se nem vendendo tudo a dívida couber. O histórico conta quando ele entra e quando sai.

**Quem está conectado e não age**

- **Decisão:** depois de 3 minutos de espera (configurável), qualquer participante pode seguir sem a pessoa, como se ela tivesse caído. Também nunca é automático, e no último minuto ela é avisada.
- A espera conta só enquanto a mesa depende dela, e soma de um turno para o outro. Qualquer ação dela, inclusive propor um negócio, recomeça a conta. Voltar à sala também.
- No leilão ninguém é esperado: ele tem o próprio relógio.

**Abandono**, voluntário ou não, equivale a falência com o banco. Se houver dívida com um jogador, ele é o credor.

**Bots como participantes**

- O anfitrião os adiciona no lobby. Cada um ocupa um lugar, com peão e cor, e segue as mesmas regras de todos.
- Eles sabem só o que está à vista de todos: nem os dados que vêm, nem a ordem dos baralhos. Calculam quanto cada título rende pelas casas em que mais se para, e com isso compram, disputam leilões, constroem, hipotecam e negociam.
- **Cada um tem um jeito de jogar**, que vem com o nome e aparece no lobby e na ficha dele: arrisca, negocia, guarda, poupa ou equilibra. Muda o quanto ele valoriza dinheiro, títulos e trocas, e não o que ele sabe ou pode fazer. O bot no lugar de uma pessoa sempre equilibra.
- **Dois níveis.** Os espertos, padrão, jogam para ganhar. Os tranquilos deixam passar metade das compras, menos a que fecha um grupo deles, e aceitam trocas um pouco piores para eles. Quem hospeda escolhe no lobby, e a mesa toda vê. **Decisão:** no meio da partida, o nível só muda para quem joga sozinho com bots.
- **Negociação:** propõem trocas que ajudam os dois lados, aceitam o que é bom para eles e respondem com uma contraproposta quando falta pouco. Ao recusar uma pessoa sem contrapropor, dizem se faltou pouco, se querem bem mais ou se nem todo o dinheiro dela bastaria. **Decisão:** eles não propõem o que, pela conta deles, seria pior para quem recebe. A conta não aparece para ninguém. Depois de uma recusa, esperam ao menos 12 turnos para voltar ao mesmo título, e o dobro a cada nova recusa. Quem ouviu uma proposta fica 8 turnos sem ouvir outra, de nenhum bot. A que ninguém respondeu cai quando a vez do bot volta. A placa "Vende-se" é um convite: os bots esquecem as recusas daquele título, não esperam esses turnos e, na vez deles, propõem o que não for ruim para nenhum dos dois.
- Sem nenhuma pessoa conectada, a mesa para.

**No lobby**, o anfitrião pode tirar qualquer pessoa, conectada ou não. Não há contas: quem saiu pode entrar de novo com o código.

## 14. Fim de partida

**Sem limite de tempo:** vence quem restar.

**Com tempo: prazo de cada decisão.** Lançar os dados, comprar ou recusar, sair da detenção, pagar e encerrar têm prazo. A primeira decisão do turno tem 90 segundos. As seguintes usam o que sobrou, com pelo menos 30. Sem isso, quem está na frente seguraria a vez até o relógio acabar.

- **Decisão:** cada decisão já teve 90 segundos próprios. Decidindo sempre no último instante, um turno comum chegava a 4 minutos e meio. Agora chega a 2 e meio.
- **Decisão:** construir, vender, hipotecar, resgatar e negociar não mexem no prazo. Do contrário bastaria hipotecar um título por vez.
- **Decisão:** acabado o prazo, o jogo conclui o turno pelo caminho obrigatório, sem gastar nada por vontade da pessoa: lança os dados que faltam, recusa a compra e encerra. Na detenção tenta a dupla; esgotadas as tentativas, usa a carta de saída ou paga a fiança.
- **Decisão:** com dívida, paga se houver saldo. Se não, hipoteca e só depois vende construções, sempre o mais barato que cubra o que falta ou, se nenhum cobre sozinho, o mais caro. Se nem tudo bastaria, declara a falência.
- Recusar em uma mesa com leilão abre o leilão normalmente. Quando ele acaba, a pessoa da vez tem sempre 30 segundos, mesmo que antes dele sobrasse mais.
- Se outra pessoa precisar resolver uma dívida no meio do turno, ela tem 90 segundos, e quem está na vez recebe outros 90 depois.
- No modo sem relógio não há prazo. Vale a espera da seção 13.

**Com tempo: fim.** Ao fim do prazo da partida ela para na hora. Compra ou leilão pendentes são ignorados (o maior lance não vale), as dívidas em aberto são quitadas e os ativos são ordenados pelo patrimônio:

- dinheiro em caixa
- \+ preço de compra de cada título livre
- \+ preço menos custo de resgate de cada título hipotecado
- \+ valor de venda ao banco das construções (metade do custo)

**Decisão:** as dívidas do fim são quitadas uma a uma, como quando o prazo da decisão acaba: paga, hipoteca, vende construções ou, se nem tudo bastaria, vai à falência. Já se cobrou só o que havia em caixa, e aí compensava dever e esperar o relógio, ou trocar o dinheiro por um título antes do fim.

**Meta de patrimônio.** A mesa pode combinar um patrimônio: 150%, 200% ou 300% do dinheiro inicial. Vence quem **começar a própria vez** com ele, na mesma conta do fim do tempo. A partida para ali, antes de lançar os dados.

- **Decisão:** chegar à meta não basta, é preciso começar a próxima vez com ela. A mesa tem uma volta para reagir com aluguéis, cartas e negócios, e ninguém vence por um lucro que ainda ia devolver no mesmo turno.
- **Decisão:** vence quem começou a vez na meta, mesmo que outra pessoa já tenha mais. Uma frase explica a regra, e o caso é raro: 3 em 174 partidas conferidas. Na classificação essa pessoa vem primeiro, e as outras seguem por patrimônio.
- **Decisão:** a vez só passa sem dívida nem leilão em aberto, então não há o que quitar antes da conta.
- **Decisão:** se só uma pessoa sobrou, ela venceu por isso, e não pela meta. Com relógio, vale o que vier antes.
- **Decisão:** um bot que está na meta não constrói nem oferece trocas. Construir vale metade do que custa, e ele jogaria a vitória fora.

**Encerrar por acordo.** Em qualquer mesa, com ou sem relógio, qualquer pessoa em jogo pode propor o fim. Se todas as que estão em jogo concordarem, a partida para na hora, com a mesma conta do fim do tempo: compra e leilão pendentes não valem, as dívidas são quitadas e vence o maior patrimônio.

- **Decisão:** precisa ser a mesa inteira. Por maioria, quem está na frente e um aliado encerrariam contra a vontade dos outros.
- **Decisão:** basta uma pessoa preferir continuar para a proposta cair. Quem já concordou pode voltar atrás enquanto falta alguém. Outra proposta espera uma volta completa, para ninguém insistir a cada jogada.
- **Decisão:** a ausência não conta como concordância. Se a pessoa não volta, a mesa usa a seção 13: deixa um bot no lugar ou segue sem ela.
- **Decisão:** quem sai da partida não decide mais. Se só faltava a resposta dela, vale a dos outros.
- **Decisão:** quando só restam bots em jogo, quem já saiu pode pedir o fim. Eles encerram por acordo na hora, e a mesa vê o resultado sem ter de assistir até a última falência. Se um bot só está no lugar de alguém, não vale: a pessoa pode voltar.
- **Decisão:** fora esse caso, bots não propõem. Eles concordam quando todas as pessoas já concordaram, inclusive o que está no lugar de alguém. Essa pessoa é classificada pelo que tem, o que é melhor do que ser deixada para trás.
- A proposta não mexe no prazo de ninguém nem segura a jogada de quem está na vez.

**Desempate:** mais dinheiro; depois mais títulos; depois quem joga mais tarde na ordem, por ter tido menos turnos.

Eliminados ficam atrás dos ativos, na ordem inversa de eliminação.

## 15. Presets e personalização

O anfitrião escolhe um conjunto pronto ao criar a sala ou no lobby, e pode mudar cada valor a partir dele. As regras ficam fixas quando a partida começa: elas são gravadas junto com ela.

| | Clássica | Rápida | Maratona |
| --- | --- | --- | --- |
| Dinheiro inicial | CR$ 1.500.000 | CR$ 1.000.000 | CR$ 2.000.000 |
| Salário | CR$ 100.000 | CR$ 70.000 | CR$ 120.000 |
| Título recusado | continua livre | vai a leilão, de 15 segundos | continua livre |
| Primeira decisão do turno, com relógio | 90 segundos | 45 segundos | 150 segundos |
| Duração sugerida | até restar um | 30 minutos | 2 horas |

O que mais se pode mudar, e o efeito de cada valor nas outras seções:

- **Fiança** (seção 7).
- **Grupo completo** (seção 5): o aluguel dos terrenos vazios dobra ou não. Sem dobrar, completar um grupo serve só para construir.
- **Onde construir** (seção 8): só no grupo completo, também onde parar, ou em qualquer terreno seu. Os detalhes estão logo abaixo.
- **Praça Livre** (seção 3): só descanso, ou com prêmio. Com ele, impostos, multas de cartas e fianças ficam ali, e quem parar leva tudo.
- **Títulos no começo**: nenhum, 2 ou 3 para cada pessoa. Os detalhes estão logo abaixo.
- **Festa nos bairros** (seção 5): sem festa, ou com um grupo sorteado que cobra aluguel em dobro. Os detalhes estão logo abaixo.
- **Casas antes do hotel** (seção 8): quatro ou três. Com três, o hotel exige três casas em todo o grupo, devolve três ao banco, e vendê-lo devolve três ao terreno.
- **Aluguel do hotel** (seção 5): de 100% a 200% do valor da escritura.
- **Tempo do leilão** (seção 10): cada um dos dez primeiros lances garante ao menos metade dele; os seguintes, um quarto, e nunca menos de 5 segundos.
- **Meta de patrimônio** (seção 14): nenhuma, ou 150%, 200% ou 300% do dinheiro inicial.
- **Quem está conectado e não age** (seção 13): sem relógio, a mesa pode escolher esperar para sempre.

**Onde construir.** Todos os conjuntos prontos vêm com o grupo completo. As outras duas opções são para mesas que querem construções mais cedo:

| Opção | Onde se constrói |
| --- | --- |
| Grupo completo | Em qualquer terreno do grupo, por igual, em toda vez sua |
| Também onde parar | O mesmo, e mais um nível no terreno seu em que o peão parar, até encerrar o turno |
| Qualquer terreno seu | Em qualquer terreno seu, em toda vez sua, com ou sem o grupo |

- **Decisão:** em "Também onde parar", cada parada vale **uma** construção. Quem tira dupla e para em outro terreno seu ganha outra. Comprar não conta como parar: o terreno acabou de custar o preço cheio, e a casa logo em seguida só favoreceria quem já tem mais dinheiro.
- **Decisão:** fora do grupo completo não há uniformidade, porque os vizinhos podem ser de outra pessoa. Vale também para vender. Em "Também onde parar", quem tem o grupo e constrói longe do peão continua construindo por igual.
- **Decisão:** nas duas opções cada terreno responde por si. O que tem construções não pode ser hipotecado nem negociado, mas os outros da mesma cor podem. A hipoteca de um vizinho só impede a construção que depende do grupo.
- **Decisão:** sem o grupo completo, o hotel exige só as casas do próprio terreno.
- O aluguel de um terreno construído é o da escritura, com ou sem o grupo. A dobra do grupo completo continua só para os vazios.

**Prêmio da Praça Livre.** Desligado em todos os conjuntos prontos.

- **Decisão:** só entra o que se deve ao banco por obrigação: a Malha Fina, as cartas que mandam pagar ao banco e a fiança. Compras, construções, juros e taxas de cartório são escolhas, e não entram.
- **Decisão:** a dívida entra quando é paga. A de quem quebra não entra.
- **Decisão:** a praça começa vazia e volta a zero depois de cada prêmio. Um valor inicial faria a primeira parada valer mais que o jogo.
- O dinheiro continua no banco até alguém parar ali. Se a partida acabar antes, o prêmio não é de ninguém.

**Títulos no começo.** Desligado em todos os conjuntos prontos. Antes do primeiro turno, cada pessoa recebe 2 ou 3 títulos sorteados entre todos, um por vez, na ordem de jogada. Eles são dela como os comprados: cobram aluguel, e podem ser trocados e hipotecados.

- **Decisão:** o banco completa em dinheiro quem ficou com os mais baratos, até todos terem o mesmo patrimônio. O sorteio decide o que cada um tem, e não quem começa ganhando.
- **Decisão:** ninguém recebe um grupo completo. O título que o completaria volta para o sorteio, e sai o seguinte.
- **Decisão:** com meta de patrimônio, o valor recebido é somado à meta. Sem isso, a mesa começaria quase lá.

**Festa nos bairros.** Desligada em todos os conjuntos prontos. A partida começa com um grupo de terrenos em festa, sorteado entre os oito. O aluguel dele é cobrado em dobro por duas rodadas, e então a festa vai para outro grupo, também sorteado.

- O dobro vale sobre o que o terreno cobraria naquela hora, com construções ou com a dobra do grupo completo. Hipotecado continua sem cobrar, e as empresas ficam de fora.
- **Decisão:** a duração é contada em turnos, dois para cada pessoa que jogava quando a festa chegou. Se alguém sair no meio, a conta não muda.
- **Decisão:** ela pode chegar a um grupo sem dono. Sortear só entre os que já têm dono daria a primeira festa a quem comprasse primeiro.
- **Decisão:** ela nunca fica no mesmo grupo duas vezes seguidas. Todos sabem que aquela vantagem tem hora para acabar.
- **Decisão:** o sorteio acontece no começo do turno, antes dos dados. Quem joga sabe do perigo a tempo de construir, negociar ou guardar dinheiro.

Decisões:

- **Decisão:** o nome do conjunto vem dos valores. Mudou qualquer um, a mesa é Personalizada; voltou ao que era, volta a ter o nome. A duração, a meta e o número de jogadores não contam: são de cada partida, e não do jeito de jogar. Escolher um conjunto tira a meta.
- **Decisão:** com três casas por hotel, o aluguel de quatro casas deixa de existir naquela mesa, e o do hotel continua o da escritura. Baixá-lo tiraria a graça de chegar mais cedo.
- **Decisão:** o aluguel do hotel nunca fica abaixo do valor da escritura. Construir não pode piorar um terreno.
- **Decisão:** com relógio, sempre se pode seguir sem quem está parado. Lá o prazo já joga por essa pessoa, e a escolha não mudaria nada de bom para ela.
- **Decisão:** quem **caiu** pode ser deixado para trás em qualquer mesa, depois do prazo de reconexão. Do contrário uma queda definitiva prenderia todo mundo.
- **Decisão:** mudar uma regra no lobby desmarca quem estava pronto. Ninguém começa uma partida diferente da que aceitou.
