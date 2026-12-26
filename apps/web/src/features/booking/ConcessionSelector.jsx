import { useState } from 'react';
import { Minus, Plus, Popcorn, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/intl';

const MAX_QUANTITY_PER_ITEM = 20;

function ConcessionThumbnail({ src, alt }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/60 text-muted-foreground">
        <Popcorn className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width="64"
      height="64"
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-16 w-16 shrink-0 rounded-lg border border-border object-cover"
    />
  );
}

/**
 * Danh sách chọn combo bắp nước trong luồng đặt vé (cập nhật trực tiếp vào BookingContext).
 */
export function ConcessionSelector({
  items = [],
  selectedConcessions = [],
  onQuantityChange,
  isLoading = false,
  isError = false,
  errorMessage = '',
  onRetry,
  disabled = false,
}) {
  const qtyById = new Map(selectedConcessions.map((item) => [item.id, item.quantity]));

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Popcorn className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Chọn combo bắp nước (tùy chọn)</span>
        </CardTitle>
        <CardDescription>Thêm bắp nước ưu đãi trước khi thanh toán. Bạn có thể bỏ qua bước này.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Đang tải danh sách combo bắp nước">
            {[1, 2, 3, 4].map((key) => (
              <Skeleton key={key} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive dark:text-red-300"
          >
            <p>{errorMessage || 'Không thể tải danh sách combo bắp nước. Bạn vẫn có thể tiếp tục đặt vé.'}</p>
            {onRetry ? (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Thử lại
              </Button>
            ) : null}
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Hiện chưa có combo bắp nước nào mở bán.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => {
              const quantity = qtyById.get(item.id) ?? 0;
              return (
                <div
                  key={item.id}
                  className="flex items-start gap-3 rounded-xl border border-border bg-card p-3 transition-colors"
                >
                  <ConcessionThumbnail src={item.imageUrl} alt={item.name} />
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div>
                      <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                      {item.description ? (
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-primary">{formatCurrency(item.priceVnd)}</span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          disabled={disabled || quantity <= 0}
                          aria-label={`Giảm số lượng ${item.name}`}
                          onClick={() =>
                            onQuantityChange({
                              id: item.id,
                              name: item.name,
                              unitPriceVnd: item.priceVnd,
                              quantity: Math.max(0, quantity - 1),
                            })
                          }
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <span
                          className="w-6 text-center font-mono text-sm font-semibold text-foreground"
                          aria-label={`Số lượng ${item.name}`}
                        >
                          {quantity}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          disabled={disabled || quantity >= MAX_QUANTITY_PER_ITEM}
                          aria-label={`Tăng số lượng ${item.name}`}
                          onClick={() =>
                            onQuantityChange({
                              id: item.id,
                              name: item.name,
                              unitPriceVnd: item.priceVnd,
                              quantity: Math.min(MAX_QUANTITY_PER_ITEM, quantity + 1),
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
