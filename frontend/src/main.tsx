import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './app/App.tsx';
import { AppErrorBoundary } from './resilience/ErrorBoundary';
import { AuthGate } from './auth/AuthGate';
import { MapSheetPage } from './components/mapSheet/MapSheetPage';
import '@fontsource-variable/rethink-sans';
import './styles/index.css';
import { installActivityTracker } from './services/activity';
import { BootScreen } from './components/BootScreen';
import { DicaGlobal } from './components/ui/DicaGlobal';
import { AtalhosGlobais } from './components/ui/AtalhosGlobais';

installActivityTracker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <AuthGate>
        <BrowserRouter>
          <BootScreen />
          <DicaGlobal />
          <AtalhosGlobais />
          <Routes>
            {/* Visão do mapa para leitura e exportação, com link próprio */}
            <Route path="/mapa/:id" element={<MapSheetPage />} />
            <Route path="*" element={<App />} />
          </Routes>
        </BrowserRouter>
      </AuthGate>
    </AppErrorBoundary>
  </StrictMode>,
);
