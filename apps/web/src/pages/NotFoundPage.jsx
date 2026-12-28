import { Link } from 'react-router';
import { Compass, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { PATHS } from '@/routes/paths';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center py-8">
      <Card className="w-full max-w-lg text-center">
        <CardHeader className="items-center space-y-3">
          <span
            className="inline-flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground"
            aria-hidden="true"
          >
            <Compass className="size-6" />
          </span>
          <p className="font-mono text-xs font-bold tracking-wider text-muted-foreground uppercase">
            404 · Không tìm thấy
          </p>
          <h1 className="text-2xl leading-snug font-bold tracking-tight text-balance text-card-foreground">
            Không tìm thấy trang
          </h1>
          <CardDescription>
            Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển sang khu vực khác.
          </CardDescription>
        </CardHeader>
        <CardContent />
        <CardFooter className="justify-center">
          <Button asChild>
            <Link to={PATHS.home}>
              <Home className="size-4" aria-hidden="true" />
              <span>Về trang chủ</span>
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
