import { BRAND } from '@rota/shared';
import { Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { PawnIcon } from '../../components/art/PawnIcon';
import { useGame } from '../../hooks/useGame';
import { copyText } from '../../services/share';
import { toast } from '../../services/store';
import { drawResult } from './resultImage';
import { resultText, type ResultSummary } from './resultText';

const FILE_NAME = 'resultado.png';

interface ShareResultProps {
  summary: ResultSummary;
  onClose: () => void;
}

/** Mostra a imagem antes de sair daqui: ela leva os apelidos, e quem compartilha precisa ver o que está mandando. */
export function ShareResult({ summary, onClose }: ShareResultProps) {
  const { players } = useGame();
  const canvas = useRef<HTMLCanvasElement>(null);
  const pawns = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<File | null>(null);

  useEffect(() => {
    let active = true;
    const target = canvas.current!;
    const drawings = pawns.current!.querySelectorAll('svg');
    void drawResult(target, { summary, pawns: Object.fromEntries(summary.standings.map(({ id }, i) => [id, drawings[i] ?? null])) }).then(() =>
      target.toBlob((blob) => {
        if (active && blob) setImage(new File([blob], FILE_NAME, { type: 'image/png' }));
      }, 'image/png'),
    );
    return () => {
      active = false;
    };
    // O resultado de uma partida terminada não muda; redesenhar só gastaria bateria.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const text = resultText(summary);
  const canShareImage = image !== null && navigator.canShare?.({ files: [image] }) === true;
  const share = (): void => {
    navigator.share({ files: [image!], text, title: BRAND.name }).catch((error: unknown) => {
      // Fechar a janela do sistema sem escolher ninguém não é um erro.
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast('Não foi possível compartilhar. Salve a imagem ou copie o texto.', 'error');
    });
  };
  const copy = async (): Promise<void> => {
    const copied = await copyText(text);
    toast(copied ? 'Resultado copiado. É só colar na conversa.' : 'Não foi possível copiar o resultado.', copied ? 'success' : 'error');
  };
  const save = (): void => {
    const url = URL.createObjectURL(image!);
    const link = document.createElement('a');
    link.href = url;
    link.download = FILE_NAME;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal title="Compartilhar resultado" onClose={onClose} width="26rem">
      <div className="px-5 pt-3 pb-5">
        <span ref={pawns} hidden>
          {summary.standings.map(({ id }) => (
            <PawnIcon key={id} pawn={players[id]!.pawn} color={players[id]!.color} />
          ))}
        </span>
        <canvas
          ref={canvas}
          role="img"
          aria-label={text}
          data-pronta={image !== null}
          className="mx-auto block h-auto max-h-[52dvh] w-auto max-w-full rounded-lg"
        />
        <p className="mt-3 text-sm leading-snug text-tinta-media">Vão os apelidos e o resultado. O código da sala, não.</p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          {canShareImage && (
            <button type="button" className="botao botao-ouro" onClick={share}>
              <Share2 className="size-4" aria-hidden="true" />
              Compartilhar
            </button>
          )}
          <button type="button" className={`botao ${canShareImage ? 'botao-papel' : 'botao-ouro'}`} onClick={() => void copy()}>
            <Copy className="size-4" aria-hidden="true" />
            Copiar texto
          </button>
          <button type="button" className="botao botao-papel" disabled={image === null} onClick={save}>
            <Download className="size-4" aria-hidden="true" />
            Salvar imagem
          </button>
        </div>
      </div>
    </Modal>
  );
}
