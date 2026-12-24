# Documentação

## Por onde começar

1. **O que é e para quem:** [Produto](PRODUCT_BRIEF.md)
2. **Como as peças se encaixam:** [Arquitetura](ARCHITECTURE.md)
3. **Como se joga, com cada decisão anotada:** [Regras](RULEBOOK.md), com as palavras em [Glossário](GLOSSARY.md)
4. **Como saber que nada quebrou:** [Testes](TEST_PLAN.md)
5. **Como pôr para rodar:** [Rede local](LOCAL_NETWORK.md) em casa, [Publicar](DEPLOYMENT.md) fora dela

Para mudar algo, comece por [CONTRIBUTING.md](../CONTRIBUTING.md).

## Por área

| Área | Documento | Responde |
| --- | --- | --- |
| Produto | [PRODUCT_BRIEF](PRODUCT_BRIEF.md) | Para quem é, prioridades e identidade |
| | [LAUNCH_READINESS](LAUNCH_READINESS.md) | Dá para usar? O que falta |
| Jogo | [RULEBOOK](RULEBOOK.md) | Todas as regras. Vale mais que o código |
| | [ECONOMY](ECONOMY.md) | Valores, limites e o que as simulações mediram |
| | [GLOSSARY](GLOSSARY.md) | O nome de cada coisa, na tela e no código |
| Código | [ARCHITECTURE](ARCHITECTURE.md) | Mecanismo, servidor, interface e formato gravado |
| | [REALTIME_PROTOCOL](REALTIME_PROTOCOL.md) | Cada mensagem entre página e servidor, e os limites |
| | [DECISIONS](DECISIONS.md) | Por que foi feito assim, e o que se perdeu com isso |
| Qualidade | [TEST_PLAN](TEST_PLAN.md) | O que cada teste cobre, e o que nenhum cobre |
| | [ACCESSIBILITY](ACCESSIBILITY.md) | O que foi conferido e como avisar de um problema |
| | [AUDIT](AUDIT.md) | Os defeitos achados em dezembro de 2026 |
| Segurança | [THREAT_MODEL](THREAT_MODEL.md) | O que se protege, de quem e com o quê |
| | [PRIVACY](PRIVACY.md) | O que é guardado, por quanto tempo e como apagar |
| Operação | [LOCAL_NETWORK](LOCAL_NETWORK.md) | Jogar em casa, túnel, logs, cópias e restauração |
| | [DEPLOYMENT](DEPLOYMENT.md) | O que é preciso para publicar, métricas e avisos |
| | [DEPLOY_LOCAWEB](DEPLOY_LOCAWEB.md) | O roteiro para uma VPS, ainda sem prova real |
| | [RELEASE](RELEASE.md) | A lista a cumprir antes de cada versão |
| | [POSTMORTEM_TEMPLATE](POSTMORTEM_TEMPLATE.md) | O que escrever depois de um incidente |

O que mudou em cada versão está em [CHANGELOG.md](../CHANGELOG.md).
