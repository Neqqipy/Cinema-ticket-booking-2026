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
      endedByUser: session === null && store.wasEndedByUser(),
      /** Bỏ qua và trả `false` nếu phiên đã kết thúc hoặc đã đổi tài khoản trong lúc chờ server trả lời. */
      updateUser: (user) => {
        const current = store.getSession();
        if (current?.user.id !== user.id) return false;
        store.setSession({ ...current, user });
        return true;
      },
    }),
    [session, isRestoring, store],
  );
}
