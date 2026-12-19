import { BRAND } from '@rota/shared';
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

export async function copyInvite(code: string): Promise<void> {
  const link = `${window.location.origin}/sala/${code}`;
  const copied = await copyText(`Vem jogar ${BRAND.name} comigo! Código ${code}: ${link}`);
  toast(copied ? 'Convite copiado. É só colar na conversa.' : `Não foi possível copiar. O link é ${link}`, copied ? 'success' : 'error');
}
