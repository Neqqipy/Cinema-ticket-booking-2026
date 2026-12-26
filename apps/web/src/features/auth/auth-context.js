import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';

export const AuthStoreContext = createContext(null);

export function useAuth() {
  const store = useContext(AuthStoreContext);
  if (!store) {
    throw new Error('useAuth phải được gọi bên trong AuthProvider');
  }

  const session = useSyncExternalStore(store.subscribe, store.getSession, store.getSession);

  const isRestoring = useSyncExternalStore(store.subscribe, store.isRestoring, store.isRestoring);

  return useMemo(
    () => ({
      user: session?.user ?? null,
      isAuthenticated: session !== null,
      isRestoring,
      updateUser: (user) => store.setSession({ ...store.getSession(), user }),
    }),
    [session, isRestoring, store],
  );
}
