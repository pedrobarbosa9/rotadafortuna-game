import { encode } from 'uqr';
import { Modal } from '../../components/Modal';
import { inviteLink, isLocalAddress } from '../../services/share';

/** Margem clara em volta do código: sem ela, muitas câmeras não o encontram. */
const QUIET_ZONE = 4;

function QrCode({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: QUIET_ZONE });
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto w-full max-w-72 rounded-lg"
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR Code do convite"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

/** Para quem está na mesma sala: apontar a câmera evita digitar o endereço e o código. */
export function InviteQr({ code, onClose }: { code: string; onClose: () => void }) {
  return (
    <Modal title="Entrar pela câmera" onClose={onClose} width="24rem">
      <div className="px-5 pt-1 pb-6 leading-snug">
        {isLocalAddress() ? (
          <p>
            Você abriu o jogo por um endereço que só existe neste computador, e o celular não chegaria até ele. Abra pelo
            endereço de rede que o terminal mostra, e o QR Code aparece aqui.
          </p>
        ) : (
          <>
            <p className="text-tinta-media">Aponte a câmera do celular para o código e abra o endereço que aparecer.</p>
            <div className="mt-4">
              <QrCode text={inviteLink(code)} />
            </div>
            <p className="mt-3 text-center text-sm break-all text-tinta-media">
              {window.location.host}, código <strong className="text-tinta">{code}</strong>
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
