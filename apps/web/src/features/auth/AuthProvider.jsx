import { AuthStoreContext } from '@/features/auth/auth-context';

export function AuthProvider({ store, children }) {
  return <AuthStoreContext.Provider value={store}>{children}</AuthStoreContext.Provider>;
}
