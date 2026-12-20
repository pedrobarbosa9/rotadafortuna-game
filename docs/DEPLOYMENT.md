# Publicar na internet

Avaliação feita em dezembro de 2026. **Nada foi publicado nem contratado.**

## Recomendação

Um único servidor Node com **disco persistente**, SQLite e um proxy com HTTPS na frente. Não é preciso mudar a arquitetura nem migrar para PostgreSQL para começar.

## Situação de cada ponto

| Ponto | Situação | O que falta |
| --- | --- | --- |
| Hospedagem Node.js | Pronto. Um processo serve página e jogo na mesma porta. Testado com instalação só de produção | Escolher um serviço que mantenha o processo sempre ligado. Funções sob demanda ("serverless") não servem |
| WebSocket | Pronto, com volta automática para HTTP quando a rede bloqueia | Confirmar que o proxy repassa o cabeçalho `Upgrade` |
| HTTPS | O servidor fala só HTTP, de propósito | Proxy ou hospedagem que forneça o certificado e redirecione `http` para `https` |
| Configuração | Tudo por variáveis, com padrões seguros (`.env.example`) | Definir `HOST`, `TRUST_PROXY` e `DATABASE_URL` (abaixo) |
| Persistência | Cada jogada é gravada antes de aparecer para alguém | O arquivo do banco precisa estar em disco que sobreviva a novas versões |
| Backup | A receita abaixo foi testada com uma partida em andamento | Agendar e guardar a cópia em outro lugar |
| Recuperação | Reiniciar não perde partidas; testado no meio de compra, leilão e negociação | Um supervisor que religue o processo se ele cair |
| Logs | Erros vão para a saída padrão. Tokens nunca são registrados | Guardar, rotacionar e avisar alguém quando houver `[erro interno]` |
| Tratamento de erros | O jogador recebe mensagem pronta; o detalhe fica no log | Nada |
| Segurança das salas | Código de 6 caracteres (729 milhões de combinações) com limite de tentativas por IP; token de 256 bits guardado só como hash | Limite de **conexões** por IP, que hoje não existe. O proxy costuma resolver |
| Verificação de saúde | `GET /api/health` diz se o processo responde | Ela não testa o banco |
| Várias instâncias | **Não suportado** | Ver abaixo |

## Configuração atrás de um proxy na mesma máquina

```
HOST=127.0.0.1
TRUST_PROXY=true
DATABASE_URL=file:/caminho/persistente/rota.db
```

`HOST=127.0.0.1` importa: sem isso a porta 3001 continua aberta e alguém pode contornar o proxy, inventando o próprio IP em `X-Forwarded-For` para escapar dos limites. Se o proxy estiver em outra máquina, libere a porta só para ele no firewall.

## SQLite ou PostgreSQL

| Fique no SQLite se | Migre para PostgreSQL se |
| --- | --- |
| houver um servidor só | precisar de mais de uma instância |
| a hospedagem oferecer disco persistente | o disco for apagado a cada nova versão |
| um backup por cópia de arquivo bastar | quiser backup contínuo gerenciado |

**Capacidade medida** neste computador, com servidor e clientes disputando o mesmo processo (um servidor dedicado tende a render mais):

| Mesas de 4 pessoas | Todas agindo sem parar | Tempo de resposta (mediana) |
| --- | --- | --- |
| 10 | 192 ações/s | 51 ms |
| 50 | 201 ações/s | 246 ms |
| 150 | 200 ações/s | 739 ms |

O teto fica perto de 200 ações por segundo, limitado pela gravação em disco. Uma mesa de verdade faz cerca de uma ação a cada dois segundos: com 150 mesas nesse ritmo, a resposta mediana foi de 10 ms. Um começo pequeno usa uma fração disso.

Se migrar, os passos estão em [ARCHITECTURE.md](ARCHITECTURE.md#migrar-para-postgresql). Os testes de disputa já rodam com um banco lento, como seria um banco pela rede. Mesmo assim, **o jogo nunca foi executado com PostgreSQL**.

## Uma instância por vez

Filas, salas e relógios vivem na memória do processo. Duas instâncias no mesmo banco não corrompem dinheiro nem títulos (testado), mas quem estiver em uma não recebe as jogadas da outra.

Por isso, ao atualizar, **desligue a versão antiga antes de ligar a nova**. Muitas hospedagens fazem o contrário por padrão ("rolling" ou "zero downtime"). A pausa é de segundos e as telas reconectam sozinhas.

## Backup

Funciona com o servidor ligado. Copiar o arquivo com o sistema operacional durante uma gravação pode gerar uma cópia inválida.

```
node -e "const D=require('better-sqlite3');new D('data/rota.db',{readonly:true}).backup('backup.db')"
```

Para restaurar: pare o servidor, coloque a cópia no lugar de `rota.db`, apague `rota.db-journal` se existir e inicie. As partidas voltam ao ponto da cópia.

## Antes de abrir para desconhecidos

Jogar com amigos exige só o que está acima. Para público aberto, faltam ainda:

1. Limite de conexões por IP e proteção contra inundação, no proxy.
2. Monitoramento com alerta de queda e de erro interno.
3. Aviso de privacidade. O banco guarda apelidos e o histórico das partidas por 30 dias após a última atividade.
4. Uma política para apelidos ofensivos. Hoje só o formato é validado.
5. Testes com celulares de verdade em redes móveis, em especial iPhone.

## Roteiro quando você autorizar

1. Escolher hospedagem com processo contínuo e disco persistente.
2. `npm ci && npm run build`, e `npm start` como comando de início (ele aplica as migrações).
3. Configurar domínio, HTTPS e as variáveis acima.
4. Testar com duas pessoas em redes diferentes, incluindo uma em 4G.
5. Agendar o backup e restaurar uma cópia uma vez, para provar que funciona.
