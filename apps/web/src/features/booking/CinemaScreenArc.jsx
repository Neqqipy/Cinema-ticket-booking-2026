import { useId } from 'react';
import { cn } from '@/lib/utils';

const SCREEN_CONFIGS = {
  '2D': {
    label: 'MÀN HÌNH CHIẾU 2D',
    arcPath: 'M 4 28 Q 240 8 476 28',
    glowPath: 'M 4 28 Q 240 8 476 28 L 460 54 Q 240 36 20 54 Z',
    strokeClass: 'stroke-primary',
    glowStart: 'rgba(225, 29, 72, 0.28)',
    glowEnd: 'rgba(225, 29, 72, 0)',
    badgeClass: 'border-primary/35 bg-primary/10 text-primary',
  },
  '3D': {
    label: 'MÀN HÌNH CHIẾU 3D',
    arcPath: 'M 4 32 Q 240 6 476 32',
    glowPath: 'M 4 32 Q 240 6 476 32 L 458 58 Q 240 34 22 58 Z',
    strokeClass: 'stroke-sky-500 dark:stroke-sky-400',
    glowStart: 'rgba(56, 189, 248, 0.30)',
    glowEnd: 'rgba(56, 189, 248, 0)',
    badgeClass: 'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-300',
  },
  IMAX: {
    label: 'MÀN HÌNH CONG IMAX',
    arcPath: 'M 4 40 Q 240 2 476 40',
    glowPath: 'M 4 40 Q 240 2 476 40 L 456 64 Q 240 30 24 64 Z',
    strokeClass: 'stroke-amber-500 dark:stroke-amber-400',
    glowStart: 'rgba(245, 158, 11, 0.32)',
    glowEnd: 'rgba(245, 158, 11, 0)',
    badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300',
  },
};

/**
 * Màn hình chiếu dạng cong mô phỏng rạp chiếu phim thực tế (2D / 3D / IMAX).
 */
export function CinemaScreenArc({ format = '2D', className }) {
  const uniqueId = useId();
  const normalized = String(format || '2D').toUpperCase();
  const config = SCREEN_CONFIGS[normalized] ?? SCREEN_CONFIGS['2D'];
  const gradientId = `cinema-screen-glow-${normalized.toLowerCase()}-${uniqueId.replace(/:/g, '')}`;

  return (
    <div className={cn('mx-auto w-full select-none', className)}>
      <svg
        viewBox="0 0 480 64"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="h-12 w-full overflow-visible sm:h-14"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={config.glowStart} />
            <stop offset="100%" stopColor={config.glowEnd} />
          </linearGradient>
        </defs>
        <path d={config.glowPath} fill={`url(#${gradientId})`} />
        <path d={config.arcPath} className={config.strokeClass} strokeWidth="4.5" strokeLinecap="round" />
      </svg>
      <div className="-mt-3 flex items-center justify-center gap-2">
        <span className="text-[11px] font-bold tracking-[0.22em] text-muted-foreground uppercase">{config.label}</span>
      </div>
    </div>
  );
}
