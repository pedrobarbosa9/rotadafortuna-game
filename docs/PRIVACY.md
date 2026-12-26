# Privacidade

Não há cadastro, conta, anúncio nem medição de uso. Este é o inventário do que passa pelo servidor. As defesas estão em [THREAT_MODEL.md](THREAT_MODEL.md).

## O que fica no banco

| O quê | Para quê | Até quando |
| --- | --- | --- |
| Apelido, cor e peão | Mostrar quem é quem | Com a sala |
| Estado, histórico e ações da partida. O começo do replay tem os apelidos | Continuar depois de uma queda e rever no fim | Com a sala |
| Hash (SHA-256) do token de cada lugar | Devolver o lugar a quem voltou. O token em si só existe no aparelho | Com a sala |
| Hash (`scrypt`) da senha da sala, se houver | Conferir quem entra | Com a sala |
| Endereço de push do navegador e as chaves dele, só de quem ligou os avisos | Avisar "é sua vez" | Até desligar, sair da sala ou ela ser apagada |

**Uma sala parada por 30 dias é apagada inteira.** Um lobby em que nada começou, em 24 horas. O número é `ROOM_RETENTION_DAYS`, e o texto da página usa a mesma constante. O apagado some também do arquivo no disco.

**As cópias de segurança contam no prazo.** Uma cópia guarda o que havia no dia dela. Para a soma não passar de 30 dias, quem usa a cópia diária, guardada por 7, deve pôr `ROOM_RETENTION_DAYS=23`.

## O que passa e não é gravado

- **Endereço IP:** fica na memória enquanto serve para os limites de tentativa e some em minutos. Não vai para o banco nem para o log. Um proxy ou túnel na frente do jogo pode ter registros próprios.
- **Reações e quem está assistindo:** não são guardados. A plateia não tem apelido.

## O que vai para o log

O que o servidor fez e o que falhou, com a sala identificada por um número interno. Apelidos da sala, códigos e tokens são trocados antes de escrever. Um erro que derrube o programa fora de uma sala não passa por essa troca: leia um log antes de mostrá-lo a alguém. Com `npm run start:log` são até quatro arquivos de 5 MB.

## O que fica no aparelho de quem joga

O último apelido, o token de cada sala, as preferências, as dicas já vistas e os arquivos do jogo para abrir sem rede. Em "Minhas partidas" ficam os seus resultados e conquistas, sem o apelido de ninguém, até você apagar: o servidor não os recebe. Com os avisos ligados, também o endereço da última sala. O token de uma sala some do aparelho 30 dias depois do último uso, ou antes, se a tela inicial descobrir que ela não existe mais. Limpar os dados do site no navegador apaga tudo, e com o token vai embora o lugar em uma partida em andamento.

## Quem mais vê algo

- Quem está na mesa vê apelidos e jogadas. Quem assiste também, se a sala permitir.
- **O serviço de push do navegador** (Google, Mozilla, Microsoft ou Apple), só de quem ligou os avisos, sabe que um aviso foi entregue e quando. O conteúdo vai cifrado e diz apenas o que houve.
- **Um arquivo de replay** tem os apelidos da partida. Quem o salva decide a quem mandar.
- Letras, desenhos e sons vêm do próprio servidor. A página não busca nada em outro endereço.

## Pedir que apaguem

Não há conta para provar quem é quem, então o caminho é a sala:

1. **No lobby:** sair apaga o seu lugar na hora. Se era a última pessoa, a sala também.
2. **Depois de jogar:** o apelido continua no histórico da partida até a sala ser apagada, em até 30 dias.
3. **Antes disso:** peça a quem hospeda, com o código da sala. Com o jogo desligado, apagar a linha em `Room` leva tudo junto. As cópias de segurança desse período precisam ser apagadas também (`npm run db:prune`).
4. **No seu aparelho:** limpe os dados do site.
