import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '@/App';
import { authStore } from '@/features/auth/auth-store';
import { startAuth } from '@/features/auth/start-auth';
import '@/index.css';

startAuth(authStore);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
