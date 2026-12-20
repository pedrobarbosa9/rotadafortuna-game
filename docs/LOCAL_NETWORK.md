# Jogar na rede local

Um computador hospeda. Os outros aparelhos só precisam do navegador e da mesma rede.

## 1. No computador que hospeda

```
npm run build
npm start
```

O terminal mostra dois endereços:

```
Rota da Fortuna 0.1.0 no ar em http://localhost:3001
Outros aparelhos da mesma rede: http://192.168.0.10:3001
```

**Abra o jogo pelo segundo endereço, inclusive neste computador.** Assim o convite copiado já serve para os outros. Se você abrir por `localhost`, o jogo avisa que o link não funciona fora daqui.

Se aparecer mais de um endereço, use o que começa igual ao do celular (veja nas configurações de Wi-Fi dele). Os demais costumam ser de máquinas virtuais ou VPN.

## 2. Firewall do Windows

Na primeira vez, o Windows pode perguntar se o Node.js tem acesso à rede. Permita em **redes privadas** e deixe as públicas desmarcadas. A rede da casa precisa estar como "Privada" em Configurações > Rede e Internet.

## 3. Nos outros aparelhos

Abra o endereço ou o link do convite. Cada pessoa usa o próprio aparelho.

Para testar com menos gente, cada janela abaixo vale como uma pessoa diferente:

- outro navegador (Chrome, Edge, Firefox);
- uma janela anônima;
- outra aba, escolhendo "Ou entre com outro apelido" em vez de "Voltar como...".

## Android pelo cabo

Para desenvolver ou testar sem depender do Wi-Fi. Exige a depuração USB ligada e o computador autorizado no aparelho.

```
adb devices
adb reverse tcp:3001 tcp:3001
```

Abra `http://localhost:3001` no Chrome do aparelho. Para ver erros da página, abra `chrome://inspect` no Chrome do computador. Ao terminar, `adb reverse --remove tcp:3001`.

O convite copiado assim aponta para `localhost` e só serve para aparelhos ligados do mesmo jeito.

## Roteiro de teste

1. Crie a sala no computador e entre pelo celular com o link.
2. Troque peão e cor nos dois e veja a mudança aparecer do outro lado.
3. Inicie e jogue duas rodadas. Compare saldos e posições nas telas.
4. Durante a vez de alguém, atualize a página dessa pessoa. Ela deve voltar ao mesmo lugar.
5. Bloqueie o celular por um minuto e desbloqueie. A conexão volta sozinha.
6. Desligue o Wi-Fi do celular no meio de uma compra e ligue de novo. A compra vale uma vez só.
7. Proponha uma troca fora da sua vez e faça uma contraproposta.
8. Pare o servidor (Ctrl+C), rode `npm start` de novo e veja todos voltarem à partida.

## Se não abrir

| Sintoma | Causa provável |
| --- | --- |
| O celular não carrega a página | Está no 4G, em uma rede de convidados, ou o firewall bloqueou |
| Abre no computador, mas não no celular | O roteador isola os aparelhos ("isolamento de AP" ou "rede de visitantes") |
| A página abre e fica "Sem conexão com o servidor" | Um proxy ou VPN no aparelho está no caminho |
| As cores aparecem escuras e trocadas no Samsung Internet | O modo escuro dele repinta a página. As faixas dos bairros mantêm a cor, em tom mais claro, mas o resto muda. Use o Chrome ou desligue o modo escuro do navegador |
| "A porta 3001 já está em uso" | Há outra cópia aberta. Feche-a ou defina `PORT` no arquivo `.env` |

Quem estiver desenvolvendo pode usar `npm run dev`: o Vite mostra o endereço de rede, na porta 5173.

## Segurança

Isto é para redes em que você confia. A conexão é `http`, sem criptografia, e qualquer pessoa na mesma rede pode abrir o endereço. Entrar em uma sala exige o código.

**Não redirecione a porta do roteador para jogar pela internet.** Veja [DEPLOYMENT.md](DEPLOYMENT.md).
