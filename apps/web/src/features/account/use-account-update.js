import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/auth-context';

export const PROFILE_QUERY_KEY = ['account', 'profile'];

/** Đưa tài khoản server vừa trả về vào phiên và cache. Trả `false` nếu phiên đã kết thúc hoặc đã đổi người dùng. */
export function useAccountUpdate() {
  const { updateUser } = useAuth();
  const queryClient = useQueryClient();
  return useCallback(
    (account) => {
      if (!updateUser(account)) return false;
      queryClient.setQueryData(PROFILE_QUERY_KEY, account);
      return true;
    },
    [updateUser, queryClient],
  );
}
