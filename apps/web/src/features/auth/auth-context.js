import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';

export const AuthStoreContext = createContext(null);

export function useAuth() {
  const store = useContext(AuthStoreContext);
  if (!store) {
    throw new Error('useAuth phải được gọi bên trong AuthProvider');
  }

  const session = useSyncExternalStore(store.subscribe, store.getSession, store.getSession);

  return useMemo(
    () => ({
      user: session?.user ?? null,
      isAuthenticated: session !== null,
      signIn: store.setSession,
      signOut: store.clearSession,
    }),
    [session, store],
  );
}
