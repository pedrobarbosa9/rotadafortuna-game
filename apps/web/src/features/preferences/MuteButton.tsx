import { Volume2, VolumeX } from 'lucide-react';
import { toggleMuted, usePreferences } from '../../services/preferences';

/** Som e música ligados de fábrica pedem um silêncio a um toque, sem abrir janela. */
export function MuteButton({ className }: { className: string }) {
  const { sound, music, muted } = usePreferences();
  const isSilent = muted || !(sound || music);
  const Icon = isSilent ? VolumeX : Volume2;
  const label = isSilent ? 'Ligar o som' : 'Silenciar';
  return (
    <button type="button" className={className} onClick={toggleMuted} aria-label={label} title={label}>
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
