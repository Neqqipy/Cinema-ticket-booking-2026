import { cn } from '@/lib/utils';

export function BrandLogo({ subtitle, variant = 'customer', className }) {
  const isOps = variant === 'ops';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <img
        src="/logo-mark.svg"
        alt=""
        aria-hidden="true"
        width={32}
        height={32}
        className={cn('shrink-0 object-contain', isOps ? 'size-7' : 'size-8')}
      />
      <span className={cn('flex flex-col', subtitle ? 'leading-tight' : 'leading-none')}>
        <span className={cn('font-extrabold tracking-tight text-foreground', isOps ? 'text-sm' : 'text-lg')}>
          {isOps ? (
            'CineVN Ops'
          ) : (
            <>
              Cine<span className="text-primary dark:text-rose-400">VN</span>
            </>
          )}
        </span>
        {subtitle ? <span className="text-[11px] font-medium text-muted-foreground">{subtitle}</span> : null}
      </span>
    </div>
  );
}
