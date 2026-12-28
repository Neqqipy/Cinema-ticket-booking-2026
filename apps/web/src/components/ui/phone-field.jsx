import { Controller } from 'react-hook-form';
import { Phone } from 'lucide-react';
import { FormField } from '@/components/ui/form-field';
import { formatNationalPhone, toPrefixedPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';

/**
 * Ô nhập số điện thoại Việt Nam với tiền tố `+84` cố định (không thể xóa).
 * Giá trị hiển thị trong ô được chia nhóm khoảng cách (`901 234 567`),
 * còn giá trị lưu trong `react-hook-form` là `+84 901 234 567` (hoặc `''` khi để trống).
 */
export function PhoneField({
  id,
  name = 'phone',
  control,
  label,
  required,
  error,
  hint,
  placeholder = '901 234 567',
  disabled = false,
  showIcon = true,
  className,
}) {
  const errorMessage = typeof error === 'string' ? error : error?.message;
  const describedBy = errorMessage ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <FormField id={id} label={label} required={required} error={errorMessage} hint={hint} className={className}>
      <Controller
        name={name}
        control={control}
        render={({ field }) => {
          const displayValue = formatNationalPhone(field.value);
          return (
            <div
              className={cn(
                'flex h-10 w-full items-center overflow-hidden rounded-lg border border-input bg-background text-sm ring-offset-background transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
                errorMessage && 'border-destructive focus-within:ring-destructive',
                disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              <span
                aria-hidden="true"
                className="flex h-full shrink-0 items-center gap-1.5 border-r border-input bg-secondary/50 px-3 text-xs font-semibold text-foreground select-none tabular-nums"
              >
                {showIcon ? <Phone className="size-3.5 text-muted-foreground" /> : null}
                <span>+84</span>
              </span>
              <input
                ref={field.ref}
                id={id}
                name={field.name}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder={placeholder}
                disabled={disabled}
                aria-required={required || undefined}
                aria-invalid={Boolean(errorMessage) || undefined}
                aria-describedby={describedBy}
                value={displayValue}
                onBlur={field.onBlur}
                onChange={(event) => {
                  const raw = event.target.value;
                  const caret = event.target.selectionStart ?? raw.length;
                  const digitsAfterCaret = raw.slice(caret).replace(/\D/g, '').length;
                  const formatted = formatNationalPhone(raw);
                  field.onChange(toPrefixedPhone(formatted));

                  requestAnimationFrame(() => {
                    const input = event.target;
                    if (!input || document.activeElement !== input) return;
                    let nextCaret = formatted.length;
                    for (let left = digitsAfterCaret; left > 0 && nextCaret > 0; nextCaret -= 1) {
                      if (/\d/.test(formatted[nextCaret - 1])) left -= 1;
                    }
                    input.setSelectionRange(nextCaret, nextCaret);
                  });
                }}
                className="h-full w-full min-w-0 bg-transparent px-3 py-2 text-sm text-foreground tabular-nums placeholder:text-muted-foreground focus-visible:outline-none disabled:cursor-not-allowed"
              />
            </div>
          );
        }}
      />
    </FormField>
  );
}
