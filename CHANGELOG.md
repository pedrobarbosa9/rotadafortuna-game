# Mudanças

Quatro seções fixas por versão. **Regras** muda como se joga. **Formato da partida** diz se dá para voltar atrás. **Operação** interessa a quem hospeda. **Interface** é o que se vê.

## Ainda sem versão

### Regras

- Cada mesa escolhe um conjunto pronto (Clássica, Rápida ou Maratona) e, se quiser, muda sete coisas: meta, leilão, onde construir, Praça Livre, títulos do começo, dinheiro inicial e salário. Com relógio, também o prazo da decisão. Eram quinze, e o ajuste fino saiu da tela.
- Bots ocupam lugares livres ou jogam por quem caiu, até a volta.
- **Bots que jogam para vencer.** Propõem trocas, respondem com contraproposta, completam grupos e constroem. Não veem dados nem cartas, e não insistem com quem recusa. Os pesos deles saíram de torneios com milhares de partidas.
- **O bot diz o quanto uma proposta passou longe** quando recusa: "Faltou pouco", "Quero bem mais" ou "Nem pensar". As três frases valem também para gente.
- **Cada bot tem um jeito de jogar:** o Saci arrisca, a Iara negocia, o Curupira guarda títulos, o Boitatá poupa e a Cuca equilibra. São sorteados, sem repetir jeito enquanto dá, e o lobby diz qual é o de cada um.
- **Onde construir**, opcional: só no grupo completo, como sempre, também no terreno em que você parar, ou em qualquer terreno seu.
- **Títulos no começo**, opcional: cada pessoa começa com 2 ou 3 títulos sorteados, e o banco completa em dinheiro quem recebeu os mais baratos. As trocas e as casas vêm logo, o que combina com partidas curtas.
- **Festa na Praça Livre**, opcional: quem para na praça leva a festa para um título seu, que cobra aluguel em dobro até alguém levá-la para outro. Substitui o prêmio da praça e a festa sorteada. Uma partida em curso com uma delas continua, sem prêmio nem festa.
- **Placa "Vende-se":** pendure em um título seu para avisar que ouve propostas. A mesa inteira vê no tabuleiro, e os bots respondem na vez deles. "Negociar" já abre em quem tem uma. Não tem preço nem compromisso.
- **"Resolver por mim", na dívida:** o jogo hipoteca e vende só o que falta, e paga. Antes de confirmar, a tela diz o que sai e quanto sobra.
- O limite de três propostas abertas aparece antes de montar a quarta, e não só ao enviar.
- **Encerrar por acordo.** Qualquer pessoa propõe parar, com ou sem relógio. Se a mesa inteira concordar, vence quem tem o maior patrimônio.
- **Faliu e só restam bots?** Dá para encerrar ali e ver o resultado, sem assistir até o fim.
- **Meta de patrimônio**, opcional: vence quem começar a própria vez com o patrimônio combinado. Sozinha ou junto com o relógio.

### Formato da partida

- **Versão 8.** Partidas das versões 1 a 7 abrem e viram 8. Depois de jogadas aqui, o servidor anterior se recusa a abri-las, sem estragá-las.
- Os eventos passam a ter versão própria (`v`), hoje na 6.
- Cada jogada grava também um passo, para o replay. Partidas que já estavam em andamento terminam sem replay.
- Quatro migrações novas no banco: senha da sala, bots, passos da partida e avisos. O `npm start` as aplica sozinho.

### Operação

- `npm run db:prune`, `db:restore-drill` e `db:stats` novos ou ampliados, com `--json` no último.
- `GET /metrics` no formato do Prometheus, com `METRICS_TOKEN` opcional.
- `MAX_LOADED_ROOMS`: salas vazias saem da memória. Conexões que não dão conta de receber são fechadas.
- Avisos fora da tela, desligados até preencher `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
- Endereços que não existem respondem pelo jogo, em português e com a mesma política de segurança.
- `/.well-known/security.txt`, se `SECURITY_CONTACT` estiver preenchida, e `/licencas.txt`.
- O log troca apelidos e nunca mostra o código da sala.
- O código da sala passa a ir depois do `#` no convite. Links antigos continuam abrindo.
- A página sai do servidor já comprimida, em um terço do tamanho. Quem usa um proxy não precisa comprimir de novo.
- Dá para atualizar o jogo com partidas em andamento: a página aberta percebe a versão nova ao reconectar e se renova, sem perder o lugar. Vale desta versão em diante.
- A limpeza dos 30 dias não apaga mais uma sala com gente dentro, e uma conexão que muda de sala não deixa um lugar preso na anterior.
- A política de conteúdo só deixa a página falar com o servidor que a entregou.
- Propostas de troca e placas têm um limite próprio por pessoa: ninguém mais faz o aparelho dos outros tocar sem parar.
- **Segurança:** testar senhas de sala ficou 36 vezes mais lento para quem usava uma brecha, senhas óbvias como "1234" são recusadas ao criar, e quem inunda o servidor é cortado na hora. Antes, quatro conexões bastavam para parar todas as mesas.
- **Segurança:** `npm run dev` não entrega mais o banco, as cópias e o log a quem estiver na mesma rede. O jogo no ar, pelo `npm start`, nunca os entregou.
- **Nível dos bots:** espertos, como sempre, ou tranquilos, para aprender ou jogar leve. Escolha no lobby ou, se joga sozinho, em Preferências, no meio da partida.
- Na janela de troca, os títulos que ajudam a outra pessoa a fechar um grupo vêm primeiro e dizem por quê. Oferecer um deles convence bem mais do que dinheiro.
- Recusaram a sua proposta? Ela volta pronta para você melhorar, em vez de recomeçar pelo preço da escritura.
- Os bots se revezam para negociar com você: depois de uma proposta, são 8 turnos sem outra. Antes, com vários à mesa, podiam vir dez em cinco rodadas.
- No GitHub: testes por propriedades e de mutação à noite, PostgreSQL e comparação de imagens.

### Interface

- **O dia passa na mesa:** o cenário do centro vira tarde e noite, com lua e janelas acesas, conforme as rodadas.
- **O celular trabalha 25 vezes menos com a mesa parada**, medido em um Galaxy A55: menos calor e menos bateria enquanto alguém pensa.
- No computador, "Meus títulos" aproveita o espaço que o histórico não usa, em vez de cortar um título ao meio.
- No fim do turno, uma frase só diz o que construir e por quê, no lugar de uma frase e uma dica quase iguais.
- No celular, a proposta que você enviou fica em "Negociar", com um número no botão. Antes, para cancelar, era preciso achá-la no menu. O atalho de trocas não sugere de novo a que ainda espera resposta.
- O selo "Na detenção" some no instante em que a pessoa sai, e não corta mais o nome dela.
- No computador, o lobby mostra o nome inteiro de quem está em cada vaga, e o tabuleiro fica centralizado também em janelas estreitas.
- A mesa só avisa por escrito que alguém caiu se a pessoa ficar mais de 10 segundos fora. Uma tela que apaga por um instante aparece só no cartão dela.
- Um link discreto para uma doação opcional, na página inicial e no fim da partida. Ela não muda nada no jogo.
- Em celular deitado e tablet, sobra mais tela para o lobby e para o tabuleiro.
- A cor de jogador Coral virou **Laranja**. Quem já jogava com ela continua com o mesmo peão, no tom novo.
- A imagem de "Compartilhar resultado" tem o visual da tela de vitória, com o peão de cada pessoa na classificação.
- "Ver o tabuleiro", no fim da partida, mostra mesmo o tabuleiro, e não a janela que estava aberta antes ou o aviso de quem saiu.
- Fechar essa janela com Esc, ou com o gesto de voltar no celular, não fecha mais também a tela de vitória.
- **Cada escritura mostra um marco da cidade dela**, os mesmos do cenário do tabuleiro: o farol de Salvador, a igreja de Olinda, a capela da Pampulha.
- **Cada carta tem um desenho.** São 32, um para cada Oportunidade e Contratempo.
- **O aluguel voa em cédulas**, do peão de quem paga até o cartão de quem recebe, e quanto maior o valor, mais cédulas.
- **Os dados têm a cor de quem joga.**
- No computador, o lobby ficou mais curto: as opções da sala vão para baixo de "Iniciar partida", onde sobrava espaço.
- A festa que muda de lugar tem um som curto, de tamborim e surdo.
- Os cantos do tabuleiro ganham desenho na faixa do celular, e a janela de cada casa mostra o mesmo desenho.
- Antes de lançar os dados, "Construir" aparece quando dá para construir. No celular, os botões do fim do turno não cobrem mais o tabuleiro.
- **O tabuleiro ganhou uma paisagem:** um horizonte com um marco de cada parada da rota, do mercado de Belém a Brasília, sobre a calçada que você escolhe. Os cantos são ilustrados, as casas têm telhado, e cartas e empresas têm papel de outra cor.
- **Mesa mais limpa:** regras, preferências, tela cheia, encerrar e abandonar ficam em um menu só, igual no computador e no celular.
- **O que acabou de acontecer aparece grande no meio da mesa:** quem pagou a quem, quanto e por quê, no aluguel, no leilão, na troca e nas cartas.
- **No fim do turno**, uma frase diz o que falta para construir e, se a peça está com alguém, um botão já abre a troca com ela.
- **O relógio do leilão acompanha o do servidor.** Antes, uma mensagem atrasada na rede fazia a tela mostrar segundos a mais, e a disputa acabava antes do zero. Quando ela acaba cedo porque ninguém mais cobre o lance, o resultado diz isso.
- **No leilão**, o preço de tabela fica sempre à vista, com quanto o lance já representa dele e quem tem o resto do grupo.
- **O nome do título abre a escritura** na compra, no leilão e na proposta recebida, com todos os aluguéis, sem sair do lugar.
- **"Construir", no fim do turno, abre a lista** do que dá para construir, para erguer uma casa atrás da outra. No computador também.
- **Bot construindo não segura mais a mesa:** da segunda casa em diante, a sequência passa em um terço do tempo. No meio da mesa e no histórico, ela aparece como uma coisa só, com o total e como cada terreno ficou.
- Negociar ganhou destaque, e abre com atalhos para as trocas que fecham um grupo seu. Quem pede um título de alguém parte do preço da escritura. A tela não diz se o negócio é bom: isso fica com você. As propostas mostram lado a lado o que você dá e o que recebe.
- **Som, ligado de fábrica:** quatorze efeitos suaves, para dados, compra, obra, carta, proposta recebida, troca, leilão, detenção, vitória e o dinheiro que você ganha ou perde. O que se repete muito toca mais baixo ou uma vez por sequência. Um botão no lobby e outro na mesa silenciam tudo de uma vez.
- **Música de fundo, também ligada:** dezesseis faixas brasileiras instrumentais, do choro à guitarrada, com quatro para a espera e quatro para a reta final. Todos na mesma sala ouvem a mesma, no mesmo ponto. Cada sala abre com uma diferente, sempre do começo.
- **Minhas partidas**, na página inicial: quantas você jogou e venceu, as últimas e treze conquistas. Fica só no aparelho, e dá para apagar.
- **Seis peões novos:** jacaré, caju, violão, café, bola e coco. Os bots pegam qualquer um, e a mesa não tem sempre as mesmas peças.
- **Piso da mesa**, em Preferências, embaixo da paisagem: calçadas de Copacabana, Ipanema, São Paulo e Curitiba, ou liso. Vale só no aparelho de quem escolheu.
- **Uma medalha para cada pessoa no fim**, pelo que ela fez mais que as outras: aluguel recebido, construções, trocas, voltas, detenções... Vai também no resultado em texto.
- O ritmo dos bots também muda no meio da partida, em Preferências, para quem hospeda.
- O lobby ficou menor: as regras menos usadas ficam recolhidas, e quem não é anfitrião lê o que está escolhido, sem botões que não funcionam.
- Senha da sala, bots, "Aprender jogando", dicas na primeira vez e um "?" em cada painel.
- Assistir sem jogar, se a sala deixar. Replay para rever, salvar e abrir de novo.
- Reações prontas, e o resultado em imagem ou texto.
- Dá para adicionar o jogo à tela de início, e ele abre sem rede. Avisos de "é sua vez" e padrões realçados ficam em Preferências, desligados de início.
- "Jogar contra bots" em um clique, e os lugares guardados neste navegador, na tela inicial. "Enviar convite" pela folha de compartilhar do celular.
- Quantos turnos faltam para a sua vez, o aluguel de hoje em cada título e o gráfico do patrimônio, no fim e no replay.
- No fim, junto do gráfico, os cinco títulos que mais renderam.
- Antes de lançar os dados, a chance de pagar aluguel e o pior caso, para decidir se vale construir agora ou guardar dinheiro.
- Placar da sala: quantas partidas cada um venceu, de revanche em revanche, no fim da partida e no lobby.
- Na partida com tempo, o relógio está sempre à vista também no celular, e a mesa é avisada quando faltam 5 minutos e 1 minuto.
- No computador, os saldos de todos ficam à vista mesmo com seis na mesa, e várias propostas ao mesmo tempo não empurram mais os títulos para fora da tela.
- A página abre mais depressa em celular fraco: mostra algo em menos da metade do tempo e baixa um oitavo a menos de código.
- Quem usa letra grande, no navegador ou no aparelho, joga em uma mesa que se ajusta a ela.
- No celular, a tela não se apaga durante a partida, e ele vibra quando a mesa espera por você. Em qualquer aparelho, animações rápidas para quem quiser. Os três em Preferências. Os bots ganham um ritmo mais rápido, que encurta a espera pela metade.
- Uma segunda tela aberta não toma mais o lugar da primeira sozinha, e o jogo abre mesmo com os cookies bloqueados.
- Aceitar uma troca pede um segundo clique, como hipotecar e vender.

## 0.1.0: 19 a 24/12/2026

### Regras

- Partida completa de 2 a 6 pessoas: 40 casas, 32 cartas, detenção, construções, hipotecas, negociação, falência, leilão opcional e partida com relógio.
- Com relógio, cada decisão tem prazo, e o jogo conclui o turno de quem não age. No fim do tempo, as dívidas em aberto são quitadas antes de somar o patrimônio.
- A mesa pode seguir sem quem caiu ou parou de agir.

### Formato da partida

- Versão 2, com migração da 1. Um servidor mais velho recusa a partida mais nova em vez de estragá-la.

### Operação

- Cópia de segurança, restauração, conferência (`db:check`) e log em arquivo no Windows. Kit para uma VPS em `deploy/`, ainda sem prova real.
- Salas apagadas somem também do arquivo do banco.

### Interface

- Mesa de computador e de celular, em pé e deitado. Convite por código, link e QR Code. Regras dentro do jogo.
