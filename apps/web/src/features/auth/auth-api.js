import { apiRequest } from '@/lib/api-client';

const post = async (path, body, options) =>
  (await apiRequest(`/auth/${path}`, { method: 'POST', body, ...options }))?.data ?? null;

/** Các lời gọi `/api/v1/auth`. Refresh token nằm trong cookie HttpOnly nên JavaScript không bao giờ thấy nó. */
export const loginRequest = ({ email, password }) => post('login', { email, password });
export const loginWithGoogleRequest = ({ code }) => post('google', { code });
/** `keepalive`: vẫn nhận được cookie mới dù người dùng F5 hay đóng tab giữa chừng. */
export const refreshRequest = () => post('refresh', undefined, { keepalive: true });
export const logoutRequest = () => post('logout');
export const registerAccount = (values) => post('register', values);
export const verifyEmail = (token) => post('verify-email', { token });
export const resendVerification = (email) => post('resend-verification', { email });

export async function fetchProfile({ signal } = {}) {
  return (await apiRequest('/auth/me', { signal }))?.data ?? null;
}

export async function updateProfile(values) {
  return (await apiRequest('/auth/me', { method: 'PATCH', body: values }))?.data ?? null;
}
