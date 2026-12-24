import { Settings } from 'lucide-react';
import { useState } from 'react';
import { PreferencesModal } from './PreferencesModal';

export function PreferencesButton({ className }: { className: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setIsOpen(true)}>
        <Settings className="size-4" aria-hidden="true" />
        Preferências
      </button>
      {isOpen && <PreferencesModal onClose={() => setIsOpen(false)} />}
    </>
  );
}
