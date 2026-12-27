import { Form, Link, Navigate, useActionData, useNavigation, useSearchParams } from 'react-router';
import { Mail, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/features/auth/auth-context';
import { isDevLoginEnabled } from '@/features/auth/dev-sessions';
import { FormAlert } from '@/features/auth/FormAlert';
import { GoogleSoonButton } from '@/features/auth/GoogleSoonButton';
import { resolvePostLoginPath } from '@/features/auth/login-route';
import { LoginForm } from '@/features/auth/LoginForm';
import { RegisterForm } from '@/features/auth/RegisterForm';
import { ROLE_LABELS, USER_ROLES } from '@/features/auth/roles';
import { PATHS, sanitizeRedirectPath } from '@/routes/paths';

function DevLoginPanel() {
  const actionData = useActionData();
  const isSubmitting = useNavigation().state === 'submitting';

  return (
    <div className="space-y-3 pt-1">
      <Separator />
      {actionData?.error ? <FormAlert>{actionData.error}</FormAlert> : null}
      <div className="space-y-1">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-warning">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          <span>Phiên thử nghiệm phân quyền (môi trường phát triển)</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Chọn vai trò để kiểm thử điều hướng. Phiên này không gọi được các API cần đăng nhập.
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
  );
}

const LOGIN_INTRO = {
  title: 'Đặt vé nhanh - Nhận mã QR ngay',
  description: 'Đăng nhập để xem lại vé đã mua và không phải nhập lại thông tin mỗi lần đặt.',
};
const REGISTER_INTRO = {
  title: 'Tạo tài khoản - Đặt vé dễ hơn',
  description: 'Đăng ký miễn phí để lưu vé và tự điền thông tin khi thanh toán.',
};

function IntroNote({ isLogin }) {
  if (isLogin) {
    return (
      <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        <strong>Dùng máy chung?</strong> Nhớ đăng xuất sau khi đặt vé xong.
      </p>
    );
  }
  return (
    <ul className="space-y-2.5 rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
      <li className="flex gap-2">
        <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
        <span>Mật khẩu cần ít nhất 8 ký tự, có cả chữ và số.</span>
      </li>
      <li className="flex gap-2">
        <Mail className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>Sau khi đăng ký, mở email và bấm vào link để kích hoạt tài khoản.</span>
      </li>
    </ul>
  );
}

function OrDivider() {
  return (
    <div className="flex items-center gap-3">
      <span className="h-px flex-1 bg-border" />
      <span className="text-xs text-muted-foreground">hoặc</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function AuthModeTabs({ isLogin, loginPath, registerPath }) {
  const activeClass = 'rounded-md bg-primary py-2 text-primary-foreground shadow-sm transition-colors';
  const inactiveClass =
    'rounded-md py-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

  return (
    <nav
      aria-label="Đăng nhập hoặc đăng ký"
      className="grid grid-cols-2 rounded-lg bg-secondary p-1 text-center text-xs font-bold"
    >
      {isLogin ? (
        <span aria-current="page" className={activeClass}>
          Đăng nhập
        </span>
      ) : (
        <Link to={loginPath} replace className={inactiveClass}>
          Đăng nhập
        </Link>
      )}
      {isLogin ? (
        <Link to={registerPath} replace className={inactiveClass}>
          Đăng ký
        </Link>
      ) : (
        <span aria-current="page" className={activeClass}>
          Đăng ký
        </span>
      )}
    </nav>
  );
}

function LoginPanel({ registerPath }) {
  return (
    <>
      <h2 className="sr-only">Đăng nhập CineVN</h2>
      <AuthModeTabs isLogin registerPath={registerPath} />
      <LoginForm />
      <OrDivider />
      <div className="space-y-2.5">
        <GoogleSoonButton>Đăng nhập bằng Google</GoogleSoonButton>
        <Button asChild variant="outline" className="w-full rounded-lg text-xs">
          <Link to={PATHS.showtimes}>Tiếp tục với tư cách khách</Link>
        </Button>
      </div>
      {isDevLoginEnabled() ? <DevLoginPanel /> : null}
    </>
  );
}

function RegisterPanel({ loginPath }) {
  return (
    <>
      <h2 className="sr-only">Đăng ký tài khoản CineVN</h2>
      <AuthModeTabs isLogin={false} loginPath={loginPath} />
      <RegisterForm />
      <OrDivider />
      <GoogleSoonButton>Đăng ký bằng Google</GoogleSoonButton>
    </>
  );
}

/** Trang Đăng nhập (`/login`) và Đăng ký (`/register`), giữ nguyên `redirectTo` khi chuyển qua lại. */
export function LoginPage({ mode = 'login' }) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const redirectTo = sanitizeRedirectPath(searchParams.get('redirectTo'));
  const search = redirectTo ? `?${new URLSearchParams({ redirectTo })}` : '';
  const isLogin = mode === 'login';
  const intro = isLogin ? LOGIN_INTRO : REGISTER_INTRO;

  // Áp dụng cho cả lúc vừa đăng nhập xong lẫn lúc phiên cũ được khôi phục sau khi trang đã mở.
  if (user) {
    return <Navigate to={resolvePostLoginPath(redirectTo, user.role)} replace />;
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 items-center gap-8 py-6 md:grid-cols-2 md:gap-12 md:py-10 lg:gap-16">
      <div className="w-full max-w-md space-y-4 justify-self-center md:justify-self-start">
        <Badge className="px-3 py-1 text-xs font-bold">Thành viên CineVN</Badge>
        <h1 className="text-2xl leading-tight font-black tracking-tight text-foreground sm:text-3xl">{intro.title}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {isLogin && redirectTo ? 'Bạn cần đăng nhập để xem trang này.' : intro.description}
        </p>
        <IntroNote isLogin={isLogin} />
      </div>

      <Card className="w-full max-w-md justify-self-center rounded-xl md:justify-self-end">
        <CardContent className="space-y-5 p-5 sm:p-6">
          {isLogin ? (
            <LoginPanel registerPath={`${PATHS.register}${search}`} />
          ) : (
            <RegisterPanel loginPath={`${PATHS.login}${search}`} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  return <LoginPage mode="register" />;
}
