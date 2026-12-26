import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Thông báo kết quả của cả biểu mẫu (lỗi từng ô do `FormField` hiển thị). */
export function FormAlert({ variant = 'error', children }) {
  const isError = variant === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm text-foreground',
        isError ? 'border-destructive/30 bg-destructive/10' : 'border-success/30 bg-success/10',
      )}
    >
      <Icon
        className={cn('mt-0.5 size-4 shrink-0', isError ? 'text-destructive' : 'text-success')}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
    </div>
  );
}
