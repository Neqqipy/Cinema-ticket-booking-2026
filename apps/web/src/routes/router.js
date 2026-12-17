import { createBrowserRouter } from 'react-router';
import { authStore } from '@/features/auth/auth-store';
import { createAppRoutes } from '@/routes/routes';

export function createAppRouter(store = authStore) {
  return createBrowserRouter(createAppRoutes(store));
}
