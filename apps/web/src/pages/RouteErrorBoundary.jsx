import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PATHS } from '@/routes/paths';

function resolveErrorCopy(error) {
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      return {
        code: '404',
        title: 'Không tìm thấy trang yêu cầu',
        description: 'Đường dẫn có thể đã thay đổi hoặc không tồn tại trên hệ thống CineVN.',
      };
    }
    if (error.status === 403) {
      return {
        code: '403',
        title: 'Không có quyền truy cập',
        description: 'Tài khoản hiện tại không được phép mở khu vực này.',
      };
    }
    return {
      code: String(error.status),
      title: error.statusText || 'Không thể tải trang',
      description: 'Yêu cầu chưa thể hoàn tất. Vui lòng thử lại hoặc quay về trang chủ.',
    };
  }

  return {
    code: 'Lỗi',
    title: 'Đã xảy ra sự cố ngoài ý muốn',
    description: 'Hệ thống gặp lỗi khi hiển thị nội dung. Vui lòng tải lại trang hoặc quay về trang chủ.',
  };
}

export function RouteErrorBoundary() {
  const error = useRouteError();
  const { code, title, description } = resolveErrorCopy(error);

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="items-center space-y-3">
          <span
            className="inline-flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"
            aria-hidden="true"
          >
            <AlertTriangle className="size-6" />
          </span>
          <p className="font-mono text-xs font-bold tracking-wider text-muted-foreground uppercase">{code}</p>
          <h1 className="text-xl leading-snug font-bold tracking-tight text-balance text-card-foreground">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent />
        <CardFooter className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button asChild>
            <Link to={PATHS.home}>
              <Home className="size-4" aria-hidden="true" />
              <span>Về trang chủ</span>
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>
            <RotateCcw className="size-4" aria-hidden="true" />
            <span>Tải lại</span>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
