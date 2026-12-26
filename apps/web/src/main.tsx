import '@fontsource-variable/gabarito';
import '@fontsource-variable/sofia-sans-condensed';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CrashScreen } from './components/CrashScreen';
import { adoptOldLink } from './hooks/useRoute';
import { watchCrashes } from './services/crashReport';
import { watchKeepAwake } from './services/keepAwake';
import { watchKeyboard } from './services/keyboard';
import { registerWorker, watchNotices } from './services/notices';
import { applyPatterns } from './services/preferences';
import { watchMusic } from './services/music';
import { watchSound } from './services/sound';

adoptOldLink();
watchCrashes();
watchKeyboard();
applyPatterns();
watchSound();
watchMusic();
watchNotices();
watchKeepAwake();
registerWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
);
