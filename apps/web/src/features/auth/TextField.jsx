import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Ô nhập của `react-hook-form` kèm nhãn, gợi ý, lỗi và liên kết `aria` tương ứng.
 * `icon` hiện bên trái; ô mật khẩu có nút hiện/ẩn bên phải.
 */
export function TextField({ id, label, required, error, hint, icon: Icon, type, registration, ...inputProps }) {
  const [isVisible, setIsVisible] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const ToggleIcon = isVisible ? EyeOff : Eye;

  return (
    <FormField id={id} label={label} required={required} error={error?.message} hint={hint}>
      <div className="relative">
        {Icon ? (
          <Icon
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
        ) : null}
        <Input
          id={id}
          type={isPassword && isVisible ? 'text' : type}
          aria-required={required || undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={cn('rounded-lg', Icon && 'pl-9', isPassword && 'pr-11')}
          {...inputProps}
          {...registration}
        />
        {isPassword ? (
          <button
            type="button"
            aria-label={`${isVisible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
            aria-pressed={isVisible}
            onClick={() => setIsVisible((visible) => !visible)}
            className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ToggleIcon className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </FormField>
  );
}
