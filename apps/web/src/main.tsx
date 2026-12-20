import '@fontsource-variable/gabarito';
import '@fontsource-variable/sofia-sans-condensed';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CrashScreen } from './components/CrashScreen';
import { watchKeyboard } from './services/keyboard';

watchKeyboard();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </StrictMode>,
);
