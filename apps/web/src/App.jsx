import { useState } from 'react';
import { RouterProvider } from 'react-router/dom';
import { AppProviders } from '@/app/AppProviders';
import { authStore as defaultAuthStore } from '@/features/auth/auth-store';
import { createQueryClient } from '@/lib/query-client';
import { createAppRouter } from '@/routes/router';

export default function App({
  router: providedRouter,
  authStore = defaultAuthStore,
  queryClient: providedQueryClient,
  defaultTheme,
} = {}) {
  const [queryClient] = useState(() => providedQueryClient ?? createQueryClient());
  const [router] = useState(() => providedRouter ?? createAppRouter(authStore));

  return (
    <AppProviders authStore={authStore} queryClient={queryClient} defaultTheme={defaultTheme}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
