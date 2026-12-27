import { useContext, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { getAuthSession } from '@/features/auth/auth-session';
import { FormAlert } from '@/features/auth/FormAlert';
import { getGoogleClientId, loadGoogleIdentityScript, requestGoogleAuthCode } from '@/features/auth/google-gsi';

function GoogleIcon() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/**
 * Nút đăng nhập Google OAuth 2.0 (luồng popup Authorization Code) cho khách hàng.
 * Tự vô hiệu hóa nếu môi trường chưa cấu hình `VITE_GOOGLE_CLIENT_ID`.
 */
export function GoogleAuthButton({ children = 'Tiếp tục với Google', clientId = getGoogleClientId() }) {
  const store = useContext(AuthStoreContext);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const isConfigured = Boolean(clientId);

  // Tải sẵn script GIS ngay khi nút hiển thị để lần bấm đầu mở popup tức thì, tránh bị trình duyệt chặn popup khi mạng chậm.
  useEffect(() => {
    if (!isConfigured) return;
    loadGoogleIdentityScript().catch(() => {});
  }, [isConfigured]);

  async function handleClick() {
    if (!isConfigured || isLoading) return;
    setErrorMessage('');
    setIsLoading(true);
    try {
      const code = await requestGoogleAuthCode(clientId);
      await getAuthSession(store).loginWithGoogle({ code });
    } catch (error) {
      setErrorMessage(error?.message || 'Đăng nhập bằng Google thất bại. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-2.5">
      {errorMessage ? <FormAlert>{errorMessage}</FormAlert> : null}
      <Button
        type="button"
        variant="outline"
        disabled={!isConfigured || isLoading}
        aria-busy={isLoading}
        onClick={handleClick}
        className="w-full rounded-lg text-xs font-semibold"
      >
        {isLoading ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : <GoogleIcon />}
        <span>{isLoading ? 'Đang kết nối Google...' : children}</span>
      </Button>
      {!isConfigured ? (
        <p className="text-center text-xs text-pretty text-muted-foreground">
          Đăng nhập Google tạm thời chưa được kích hoạt trên môi trường này.
        </p>
      ) : null}
    </div>
  );
}
