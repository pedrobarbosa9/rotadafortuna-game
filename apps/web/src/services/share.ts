import { BRAND } from '@rota/shared';
import { roomPath } from '../hooks/useRoute';
import { toast } from './store';

/** A área de transferência moderna exige https; pela rede local caímos no método antigo. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}

/** Endereços que só existem neste computador: o link copiado não abriria em nenhum outro aparelho. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
export const isLocalAddress = (): boolean => LOCAL_HOSTS.has(window.location.hostname);

export const inviteLink = (code: string): string => window.location.origin + roomPath(code);

export async function copyInvite(code: string): Promise<void> {
  const link = inviteLink(code);
  const copied = await copyText(`Vem jogar ${BRAND.name} comigo! Código ${code}: ${link}`);
  if (copied && isLocalAddress()) {
    toast('Convite copiado, mas este link só abre neste computador. Para outros aparelhos, entre pelo endereço de rede que o terminal mostra.');
    return;
  }
  toast(copied ? 'Convite copiado. É só colar na conversa.' : `Não foi possível copiar. O link é ${link}`, copied ? 'success' : 'error');
}
