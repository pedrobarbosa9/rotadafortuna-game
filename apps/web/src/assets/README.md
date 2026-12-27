# Sons e músicas

Gerados com o ElevenLabs entre 25 e 27/12/2026, na conta de quem hospeda (plano Starter), e aparados aqui: silêncio do começo, cauda e volume.

- **Trocar um som:** ponha outro arquivo com o mesmo nome em `sons/`. Os nomes são os de `SOUNDS`, em `services/sound.ts`. Sem o arquivo, o jogo usa um toque feito na hora.
- **Antes de pôr outro som:** veja quantas vezes ele tocaria em uma partida e quanto dele passa de 5 kHz. Agudo e repetido cansa.
- **Acrescentar uma música:** ponha o arquivo na pasta do clima, em `musicas/espera`, `musicas/mesa` ou `musicas/final`, e o nome dela em `TRACK_NAMES` (`services/music.ts`). Até dois minutos, em 24 kHz, com o começo e o fim suaves.
- **Volume:** os efeitos têm de -32 LUFS (dados, cartas e obras, que se repetem) a -23 LUFS (vitória) nos 400 ms mais fortes. As músicas têm -27 LUFS e tocam a -30. Vídeos e serviços de música tocam a -14: o jogo fica sempre bem abaixo deles.

**Licença, lida em 25/12/2026.** Os [termos das músicas](https://elevenlabs.io/eleven-music-model-specific-terms) permitem o uso em jogos no plano Starter, sem crédito obrigatório, e o que foi gerado nele continua valendo depois. Os efeitos podem ser usados dentro de um jogo, e não distribuídos soltos. **Se o repositório ficar público, tire estes arquivos antes:** os termos não deixam oferecer uma coleção deles a terceiros.

**Relida em 27/12/2026, com o link de doação no jogo.** Os [termos das músicas](https://elevenlabs.io/music-terms) deixam de fora do Starter os jogos comercializados, mas não os independentes, que faturam menos de US$ 500 mil somando tudo. Eles não citam doações: esta é a nossa leitura. A mesma tabela limita o Starter a 30 minutos de música baixados e 17 gerados por mês, à parte dos créditos.
