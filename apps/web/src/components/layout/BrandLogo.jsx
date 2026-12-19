import { Clapperboard } from 'lucide-react';
import { cn } from '@/lib/utils';

export function BrandLogo({ subtitle, variant = 'customer', className }) {
  const isOps = variant === 'ops';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-amber-500 text-white shadow-sm"
        aria-hidden="true"
      >
        <Clapperboard className="size-4" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className={cn('font-extrabold tracking-tight text-foreground', isOps ? 'text-sm' : 'text-lg')}>
          {isOps ? (
            'CineVN Ops'
          ) : (
            <>
              Cine<span className="text-primary">VN</span>
            </>
          )}
        </span>
        {subtitle ? <span className="text-[11px] font-medium text-muted-foreground">{subtitle}</span> : null}
      </span>
    </div>
  );
}
