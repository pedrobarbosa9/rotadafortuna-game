# Documentação

| Quero | Leia |
| --- | --- |
| Saber como se joga | [RULEBOOK](RULEBOOK.md): todas as regras, com cada decisão anotada. Vale mais que o código |
| Pôr o jogo para rodar para os amigos | [HOSTING](HOSTING.md): rede de casa, túnel, atualização, cópias e o que fazer se algo falhar |
| Mudar uma regra, uma carta, um valor ou o protocolo | [CONTRIBUTING](../CONTRIBUTING.md): o passo a passo e os testes que cobram |
| Entender o código | [ARCHITECTURE](ARCHITECTURE.md): mecanismo, servidor, interface e formato gravado |

## Todas as páginas

**O jogo**

- [PRODUCT](PRODUCT.md): para quem é, prioridades e identidade
- [RULEBOOK](RULEBOOK.md): as regras
- [ECONOMY](ECONOMY.md): preços, limites e o que as simulações mediram
- [GLOSSARY](GLOSSARY.md): o nome de cada coisa, na tela e no código

**O código**

- [ARCHITECTURE](ARCHITECTURE.md): como as peças se encaixam
- [REALTIME_PROTOCOL](REALTIME_PROTOCOL.md): cada mensagem entre página e servidor
- [DECISIONS](DECISIONS.md): por que foi feito assim, por assunto
- [TESTING](TESTING.md): o que cada teste cobre, e o que nenhum cobre
- [ACCESSIBILITY](ACCESSIBILITY.md): o que foi conferido, e como avisar de um problema

**Segurança**

- [THREAT_MODEL](THREAT_MODEL.md): o que se protege, de quem e com o quê
- [PRIVACY](PRIVACY.md): o que é guardado, por quanto tempo e como apagar

**Operação**

- [HOSTING](HOSTING.md): hospedar no próprio computador
- [RELEASE](RELEASE.md): a lista a cumprir antes de cada versão
- [DEPLOYMENT](DEPLOYMENT.md): o que é preciso para um servidor na internet, com logs e métricas
- [deploy/README](../deploy/README.md): o roteiro para uma VPS com Ubuntu, ainda sem prova real

## Como escrever aqui

- Uma página descreve o que **é**, e não o que mudou. O que mudou vai para o [CHANGELOG](../CHANGELOG.md), e a história está no Git.
- Uma medida leva a data e o jeito de repeti-la.
- O que ninguém conferiu aparece escrito assim.
- `npm run docs:check` acusa link quebrado, e faz parte do `npm run check`.
