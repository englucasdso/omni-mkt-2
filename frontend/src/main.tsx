import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/App.tsx';
import { AppErrorBoundary } from './resilience/ErrorBoundary';
import { AuthGate } from './auth/AuthGate';
import '@fontsource-variable/rethink-sans';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <AuthGate>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AuthGate>
    </AppErrorBoundary>
  </StrictMode>,
);
