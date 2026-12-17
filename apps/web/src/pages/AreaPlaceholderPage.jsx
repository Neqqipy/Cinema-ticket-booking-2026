import { Link, useLocation } from 'react-router';
import { ArrowLeft, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PATHS } from '@/routes/paths';

export function AreaPlaceholderPage({ areaLabel, title, description, allowedSummary }) {
  const location = useLocation();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">
            <Layers className="size-3.5" aria-hidden="true" />
            <span>{areaLabel}</span>
          </Badge>
          <Badge variant="outline" className="font-mono text-xs">
            {location.pathname}
          </Badge>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{title}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Trạng thái tích hợp phân khu</CardTitle>
          <CardDescription>
            Khung định tuyến và lớp bảo vệ quyền của trang này đã sẵn sàng để nối dữ liệu API ở các bước tiếp theo.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p>
            <span className="font-semibold text-foreground">Phạm vi truy cập:</span> {allowedSummary}
          </p>
        </CardContent>
        <CardFooter>
          <Button asChild variant="outline" size="sm">
            <Link to={PATHS.home}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Về trang chủ</span>
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
