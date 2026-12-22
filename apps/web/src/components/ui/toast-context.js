import { createContext, useContext } from 'react';

export const ToastContext = createContext(null);

const NOOP_TOAST = Object.freeze({
  success: () => 0,
  error: () => 0,
  info: () => 0,
  dismiss: () => {},
});

export function useToast() {
  return useContext(ToastContext) ?? NOOP_TOAST;
}
