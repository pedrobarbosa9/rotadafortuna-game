# Rota da Fortuna

Jogo de tabuleiro imobiliário brasileiro para navegador. De 2 a 6 pessoas, cada uma no seu aparelho, em tempo real.

## Começar

Precisa do [Node.js](https://nodejs.org) 22.12 ou mais novo.

```
npm install
npm run setup
npm run dev
```

Abra http://localhost:5173, crie uma partida e mande o código para quem vai jogar.

Para testar sozinho, abra o convite em uma janela anônima ou em outro navegador.

Funciona no computador e no celular Android, em pé ou deitado. Sem instalar nada: é só abrir o link.

## Jogar com outras pessoas

**Na mesma rede (Wi-Fi de casa).** Gere a versão final e inicie:

```
npm run build
npm start
```

O terminal mostra o endereço para os outros aparelhos. O passo a passo, com firewall, roteiro de teste e solução de problemas, está em [docs/LOCAL_NETWORK.md](docs/LOCAL_NETWORK.md).

**Com quem está em outra casa.** Um túnel da Cloudflare leva o jogo até lá sem abrir a porta do roteador. Leia antes [o que acontece se ele cair](docs/LOCAL_NETWORK.md#pela-internet-com-túnel-da-cloudflare).

**Publicado na internet.** Ainda não está. O que falta, o que escolher e os riscos estão em [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Não abra a porta do seu roteador para isso.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Desenvolvimento, com recarga |
| `npm run build` e `npm start` | Versão final, em um processo só |
| `npm test` | Testes das regras e do servidor |
| `npm run test:e2e` | Testes em navegadores reais (antes: `npx playwright install chromium webkit`) |
| `npm run test:e2e:partida` | Uma partida completa pela interface, com quedas e reinícios |
| `npm run check` | Tipos, lint, testes e build |
| `npm run simulate -- 150` | Mede o equilíbrio com partidas entre bots |
| `npm run start:log` | O mesmo que `npm start`, guardando em `data/logs` o que o servidor escreve e por que ele parou |
| `npm run db:backup` | Copia o banco, mesmo com o servidor ligado |
| `npm run db:restore -- copia.db` | Volta o banco para uma cópia, com o jogo desligado |
| `npm run db:check` | Antes de atualizar: diz se as partidas gravadas abrem nesta versão, sem alterar nada |
| `npm run db:stats` | Duração, ritmo e desfecho das partidas já jogadas, sem apelidos |

## Configuração

Tudo tem valor padrão. Para mudar, copie `.env.example` para `.env`.

As partidas ficam em `data/rota.db`. Salas paradas por 30 dias são apagadas, e lobbies em que nada começou, em 24 horas.

Cada envio à `main` e cada pull request rodam no GitHub o `npm run check`, os testes essenciais no navegador e o `npm audit` (`.github/workflows/ci.yml`).

## Documentação

- [Regras do jogo](docs/RULEBOOK.md)
- [Economia e tabelas](docs/ECONOMY.md)
- [Arquitetura](docs/ARCHITECTURE.md)
- [Protocolo em tempo real](docs/REALTIME_PROTOCOL.md)
- [Testes](docs/TEST_PLAN.md)
- [Jogar na rede local](docs/LOCAL_NETWORK.md)
- [Publicar na internet](docs/DEPLOYMENT.md)
- [Pronto para usar? O que falta](docs/LAUNCH_READINESS.md)
- [Auditoria de dezembro de 2026](docs/AUDIT.md)
- [Decisões](docs/DECISIONS.md)
- [Produto](docs/PRODUCT_BRIEF.md)
