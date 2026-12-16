import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/contexts/ThemeContext';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối';

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={cn('shrink-0', className)}
    >
      {isDark ? (
        <Sun className="size-4 text-warning" aria-hidden="true" />
      ) : (
        <Moon className="size-4 text-foreground" aria-hidden="true" />
      )}
    </Button>
  );
}
