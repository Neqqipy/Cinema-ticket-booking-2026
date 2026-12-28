import { Link } from 'react-router';
import { ArrowLeft, Home, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-context';
import { ROLE_LABELS } from '@/features/auth/roles';
import { getHomePathForRole, PATHS } from '@/routes/paths';

export function ForbiddenPage() {
  const { user } = useAuth();
  const roleHome = user ? getHomePathForRole(user.role) : PATHS.home;

  return (
    <div className="flex min-h-[60vh] items-center justify-center py-8">
      <Card className="w-full max-w-lg text-center">
        <CardHeader className="items-center space-y-3">
          <span
            className="inline-flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"
            aria-hidden="true"
          >
            <ShieldAlert className="size-6" />
          </span>
          <p className="font-mono text-xs font-bold tracking-wider text-destructive dark:text-red-400 uppercase">
            403 · Không có quyền truy cập
          </p>
          <h1 className="text-2xl leading-snug font-bold tracking-tight text-balance text-card-foreground">
            Bạn không có quyền truy cập khu vực này
          </h1>
          <CardDescription>
            {user
              ? `Tài khoản hiện tại có vai trò ${ROLE_LABELS[user.role] ?? user.role} và không nằm trong nhóm được phép mở trang vừa yêu cầu.`
              : 'Khu vực này yêu cầu quyền hạn phù hợp để truy cập.'}
          </CardDescription>
        </CardHeader>
        <CardContent />
        <CardFooter className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button asChild>
            <Link to={PATHS.home}>
              <Home className="size-4" aria-hidden="true" />
              <span>Về trang chủ</span>
            </Link>
          </Button>
          {user && roleHome !== PATHS.home ? (
            <Button asChild variant="outline">
              <Link to={roleHome}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Về khu vực của tôi</span>
              </Link>
            </Button>
          ) : null}
        </CardFooter>
      </Card>
    </div>
  );
}
