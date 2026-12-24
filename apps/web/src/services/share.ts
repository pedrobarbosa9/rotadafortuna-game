import { BRAND } from '@rota/shared';
import { roomPath, watchPath } from '../hooks/useRoute';
import { toast } from './store';

/** A área de transferência moderna exige https; pela rede local caímos no método antigo. */
export async function copyText(text: string): Promise<boolean> {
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

const inviteMessage = (code: string): string => `Vem jogar ${BRAND.name} comigo! Código ${code}:`;

export const copyInvite = (code: string): Promise<void> => copyLink(inviteLink(code), inviteMessage(code));

/** A folha de compartilhar do celular, que leva direto à conversa. No computador copiar é mais simples, e em `http` ela não existe. */
export const canSendInvite = (): boolean =>
  typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches && !isLocalAddress();

export async function sendInvite(code: string): Promise<void> {
  try {
    await navigator.share({ title: BRAND.name, text: inviteMessage(code), url: inviteLink(code) });
  } catch (error) {
    // Fechar a folha sem escolher ninguém não é um erro. Qualquer outra falha ainda deixa o convite à mão.
    if (!(error instanceof DOMException && error.name === 'AbortError')) await copyInvite(code);
  }
}

export const copyWatchLink = (code: string): Promise<void> =>
  copyLink(window.location.origin + watchPath(code), `Assista à nossa partida de ${BRAND.name}:`);

async function copyLink(link: string, message: string): Promise<void> {
  const copied = await copyText(`${message} ${link}`);
  if (copied && isLocalAddress()) {
    toast('Convite copiado, mas este link só abre neste computador. Para outros aparelhos, entre pelo endereço de rede que o terminal mostra.');
    return;
  }
  toast(copied ? 'Convite copiado. É só colar na conversa.' : `Não foi possível copiar. O link é ${link}`, copied ? 'success' : 'error');
}
