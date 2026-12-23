import { useState } from 'react';
import { Form, Link, useActionData, useNavigation, useSearchParams } from 'react-router';
import { Lock, Mail, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { isDevLoginEnabled } from '@/features/auth/dev-sessions';
import { ROLE_LABELS, USER_ROLES } from '@/features/auth/roles';
import { cn } from '@/lib/utils';
import { PATHS, sanitizeRedirectPath } from '@/routes/paths';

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

export function LoginPage() {
  const actionData = useActionData();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState('login');
  const [notice, setNotice] = useState('');

  const redirectTo = sanitizeRedirectPath(searchParams.get('redirectTo'));
  const isSubmitting = navigation.state === 'submitting';
  const isLogin = mode === 'login';

  function handleCredentialsSubmit(event) {
    event.preventDefault();
    setNotice(
      isLogin
        ? 'Biểu mẫu đăng nhập bằng email và mật khẩu sẽ được nối với API xác thực ở bước tích hợp Auth.'
        : 'Biểu mẫu đăng ký tài khoản sẽ được nối với API xác thực và gửi email ở bước tích hợp Auth.',
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 items-center gap-10 py-10 md:grid-cols-2 md:gap-12 lg:gap-16">
      <div className="w-full max-w-md space-y-4 justify-self-center md:justify-self-start">
        <Badge className="px-3 py-1 text-xs font-bold">Thành viên CineVN</Badge>
        <h1 className="text-3xl leading-tight font-black tracking-tight text-foreground">
          Đặt vé nhanh - Nhận mã QR tức thì
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {redirectTo
            ? `Vui lòng đăng nhập với vai trò phù hợp để tiếp tục truy cập ${redirectTo}.`
            : 'Quản lý lịch sử đặt vé, tự động điền thông tin khi thanh toán và hủy vé trực tuyến theo chính sách rạp.'}
        </p>
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-800 dark:border-amber-500/40 dark:text-amber-300">
          <strong>Bảo mật Auth:</strong> JWT Access Token 15 phút (lưu trong bộ nhớ) kết hợp Refresh Token rotation
          trong cookie HttpOnly và xác thực email qua Mailpit.
        </div>
      </div>

      <Card className="w-full max-w-md justify-self-center rounded-2xl md:justify-self-end">
        <CardContent className="space-y-5 p-6">
          <h2 className="sr-only">Đăng nhập CineVN</h2>
          <div className="grid grid-cols-2 rounded-xl bg-secondary p-1 text-xs font-bold dark:bg-black/40">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setNotice('');
              }}
              aria-pressed={isLogin}
              className={cn(
                'cursor-pointer rounded-lg py-2 transition-colors',
                isLogin
                  ? 'bg-card text-foreground shadow-sm dark:bg-[#24161c]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setNotice('');
              }}
              aria-pressed={!isLogin}
              className={cn(
                'cursor-pointer rounded-lg py-2 transition-colors',
                !isLogin
                  ? 'bg-card text-foreground shadow-sm dark:bg-[#24161c]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Đăng ký
            </button>
          </div>

          {actionData?.error ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {actionData.error}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground"
            >
              {notice}
            </p>
          ) : null}

          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-semibold text-foreground">
                Email *
              </label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="auth-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="ban@example.com"
                  className="rounded-xl pl-9 dark:bg-black/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-semibold text-foreground">
                Mật khẩu *
              </label>
              <div className="relative">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="auth-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  placeholder="Tối thiểu 8 ký tự"
                  className="rounded-xl pl-9 dark:bg-black/30"
                />
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="cta-glow w-full rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-sm font-bold text-white transition hover:opacity-95"
            >
              {isLogin ? 'Đăng nhập ngay' : 'Tạo tài khoản & Gửi mail xác thực'}
            </Button>
          </form>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[11px] font-medium text-muted-foreground">hoặc</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setNotice('Đăng nhập Google OAuth 2.0 sẽ được kích hoạt ở bước tích hợp module Auth.')}
              className="w-full rounded-xl text-xs font-bold"
            >
              <GoogleIcon />
              <span>{isLogin ? 'Đăng nhập bằng Google' : 'Đăng ký nhanh bằng Google'}</span>
            </Button>

            <Button asChild variant="outline" className="w-full rounded-xl text-xs font-semibold text-muted-foreground">
              <Link to={PATHS.showtimes}>Tiếp tục với tư cách Khách vãng lai (Guest)</Link>
            </Button>
          </div>

          {isDevLoginEnabled() ? (
            <div className="space-y-3 pt-1">
              <Separator />
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-warning uppercase">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <span>Phiên thử nghiệm phân quyền (môi trường phát triển)</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Chọn nhanh một vai trò để kiểm thử điều hướng và bảo vệ route trên Data Router.
                </p>
              </div>
              <Form method="post" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {USER_ROLES.map((role) => (
                  <Button
                    key={role}
                    type="submit"
                    name="role"
                    value={role}
                    variant="outline"
                    size="sm"
                    disabled={isSubmitting}
                    className="justify-start"
                  >
                    <span>{ROLE_LABELS[role]}</span>
                  </Button>
                ))}
              </Form>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
