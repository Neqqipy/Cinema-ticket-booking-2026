import { Form, Link, useActionData, useNavigation, useSearchParams } from 'react-router';
import { LogIn, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ROLE_LABELS, USER_ROLES } from '@/features/auth/roles';
import { PATHS, sanitizeRedirectPath } from '@/routes/paths';

export function LoginPage() {
  const actionData = useActionData();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const redirectTo = sanitizeRedirectPath(searchParams.get('redirectTo'));
  const isSubmitting = navigation.state === 'submitting';

  return (
    <div className="mx-auto flex min-h-[65vh] w-full max-w-md items-center py-6">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant="accent">
              <LogIn className="size-3.5" aria-hidden="true" />
              <span>Xác thực tài khoản</span>
            </Badge>
          </div>
          <CardTitle className="text-2xl">Đăng nhập CineVN</CardTitle>
          <CardDescription>
            {redirectTo
              ? `Vui lòng đăng nhập với vai trò phù hợp để tiếp tục truy cập ${redirectTo}.`
              : 'Đăng nhập để quản lý lịch sử đặt vé hoặc truy cập khu vực vận hành theo vai trò.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {actionData?.error ? (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {actionData.error}
            </p>
          ) : null}

          <p className="rounded-lg border border-border bg-secondary/40 p-3 text-sm text-muted-foreground">
            Biểu mẫu đăng nhập bằng email và mật khẩu sẽ được nối với API xác thực ở bước tích hợp module Auth.
          </p>

          {import.meta.env.DEV ? (
            <div className="space-y-3">
              <Separator />
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-warning uppercase">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <span>Phiên thử nghiệm phân quyền (môi trường phát triển)</span>
                </p>
                <p className="text-xs text-muted-foreground">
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

        <CardFooter className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Chưa có tài khoản?</span>
          <Link to={PATHS.register} className="font-semibold text-primary hover:underline">
            Đăng ký tài khoản
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
