import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleX, Loader2, MailQuestion } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { verifyEmail } from '@/features/auth/auth-api';
import { ResendVerificationForm } from '@/features/auth/ResendVerification';
import { cn } from '@/lib/utils';
import { PATHS } from '@/routes/paths';

/** Mã sai/hết hạn (400) hoặc sai định dạng (422): thử lại vô ích, cần xin liên kết mới. */
const isInvalidLink = (error) => error?.status === 400 || error?.status === 422;

const TONES = {
  success: 'bg-success/10 text-success',
  error: 'bg-destructive/10 text-destructive',
  neutral: 'bg-secondary text-muted-foreground',
};

function LoginLink() {
  return (
    <Button asChild className="w-full rounded-xl">
      <Link to={PATHS.login}>Đăng nhập</Link>
    </Button>
  );
}

function getView({ token, query }) {
  if (!token) {
    return {
      icon: MailQuestion,
      tone: 'neutral',
      title: 'Link chưa đúng',
      message: 'Hãy bấm lại link trong email, hoặc nhập email để nhận link mới.',
      action: <ResendVerificationForm />,
    };
  }
  if (query.isSuccess) {
    return {
      icon: CircleCheck,
      tone: 'success',
      badge: { label: 'Hoàn tất', variant: 'success' },
      title: 'Xác thực email thành công!',
      message: (
        <>
          {query.data?.email ? <strong className="break-all text-foreground">{query.data.email}</strong> : 'Tài khoản'}{' '}
          đã được kích hoạt. Bạn có thể đăng nhập và đặt vé ngay.
        </>
      ),
      action: <LoginLink />,
    };
  }
  if (query.isFetching) {
    return { icon: Loader2, spin: true, tone: 'neutral', title: 'Đang kiểm tra', message: 'Vui lòng chờ một chút.' };
  }
  if (isInvalidLink(query.error)) {
    return {
      icon: CircleX,
      tone: 'error',
      badge: { label: 'Hết hạn', variant: 'warning' },
      title: 'Link không còn dùng được',
      message: 'Link đã được dùng hoặc quá 24 giờ. Nếu đã kích hoạt rồi, bạn chỉ cần đăng nhập.',
      action: (
        <>
          <LoginLink />
          <ResendVerificationForm />
        </>
      ),
    };
  }
  return {
    icon: CircleX,
    tone: 'error',
    title: 'Có lỗi xảy ra',
    message: query.error?.message,
    action: (
      <Button type="button" className="w-full rounded-xl" onClick={() => query.refetch()}>
        Thử lại
      </Button>
    ),
  };
}

/** Trang mở từ liên kết trong email: `/verify-email?token=...`. */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  // Dùng query thay cho mutation trong effect: mã chỉ dùng được một lần, cache theo mã giúp StrictMode không gửi hai lần.
  const query = useQuery({
    queryKey: ['auth', 'verify-email', token],
    queryFn: () => verifyEmail(token),
    enabled: token !== '',
    retry: false,
    staleTime: Infinity,
    refetchOnReconnect: false,
  });
  const view = getView({ token, query });

  const Icon = view.icon;

  return (
    <div className="flex flex-1 items-center justify-center py-6">
      <Card className="w-full max-w-lg rounded-2xl">
        <CardContent className="flex flex-col items-center gap-5 p-5 text-center">
          <div role="status" className="flex flex-col items-center gap-4">
            <span className={cn('inline-flex size-14 items-center justify-center rounded-2xl', TONES[view.tone])}>
              <Icon className={cn('size-7', view.spin && 'animate-spin')} aria-hidden="true" />
            </span>
            {view.badge ? <Badge variant={view.badge.variant}>{view.badge.label}</Badge> : null}
            <h1 className="text-2xl font-extrabold text-foreground">{view.title}</h1>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{view.message}</p>
          </div>
          {view.action ? <div className="w-full space-y-4">{view.action}</div> : null}
        </CardContent>
      </Card>
    </div>
  );
}
