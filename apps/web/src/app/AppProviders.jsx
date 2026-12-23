import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth } from '@/features/auth/auth-context';
import { BookingProvider } from '@/features/booking/BookingProvider';

/**
 * Khi phiên kết thúc, xóa toàn bộ cache TanStack Query để dữ liệu cá nhân của tài khoản cũ
 * (lịch sử đặt vé, hồ sơ) không hiển thị lại cho người dùng kế tiếp trên cùng trình duyệt.
 */
function useClearQueryCacheOnSignOut(authStore, queryClient) {
  useEffect(() => {
    let previousUserId = authStore.getUser()?.id ?? null;
    return authStore.subscribe(() => {
      const currentUserId = authStore.getUser()?.id ?? null;
      if (previousUserId !== null && currentUserId !== previousUserId) {
        queryClient.clear();
      }
      previousUserId = currentUserId;
    });
  }, [authStore, queryClient]);
}

function BookingWithAuth({ children }) {
  const { user } = useAuth();
  return <BookingProvider user={user}>{children}</BookingProvider>;
}

export function AppProviders({ authStore, queryClient, defaultTheme, children }) {
  useClearQueryCacheOnSignOut(authStore, queryClient);

  return (
    <ThemeProvider defaultTheme={defaultTheme}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider store={authStore}>
          <ToastProvider>
            <BookingWithAuth>{children}</BookingWithAuth>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
