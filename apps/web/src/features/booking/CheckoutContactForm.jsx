import { useEffect } from 'react';
import { BookingCustomerInputSchema } from '@cinema/shared-schemas/bookings';
import { zodResolver } from '@hookform/resolvers/zod';
import { CreditCard, UserCheck, UserRound } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { formatPhone, phoneRegistration } from '@/lib/phone';

/**
 * Biểu mẫu thông tin người nhận vé (react-hook-form + zod):
 * - Khách hàng đăng nhập: tự điền sẵn từ tài khoản, vẫn cho phép chỉnh sửa.
 * - Khách vãng lai (Guest Checkout): nhập mới họ tên, email (bắt buộc) và SĐT (tùy chọn).
 */
export function CheckoutContactForm({
  formId = 'booking-checkout-contact-form',
  syncKey = 'guest',
  isCustomer = false,
  defaultValues,
  onValuesChange,
  onSubmit,
  disabled = false,
}) {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(BookingCustomerInputSchema),
    mode: 'onBlur',
    defaultValues: {
      name: defaultValues?.name ?? '',
      email: defaultValues?.email ?? '',
      phone: formatPhone(defaultValues?.phone),
    },
  });

  const watchedValues = useWatch({ control });

  // Chỉ reset form khi đổi phiên tài khoản (syncKey thay đổi), tránh reset khi người dùng đang gõ
  useEffect(() => {
    reset({
      name: defaultValues?.name ?? '',
      email: defaultValues?.email ?? '',
      phone: formatPhone(defaultValues?.phone),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey, reset]);

  useEffect(() => {
    if (typeof onValuesChange !== 'function' || !isDirty || !watchedValues) return;
    onValuesChange({
      fullName: watchedValues.name ?? '',
      email: watchedValues.email ?? '',
      phone: watchedValues.phone ?? '',
    });
  }, [watchedValues, isDirty, onValuesChange]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {isCustomer ? (
              <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            <span>2. Thông tin người nhận vé</span>
          </CardTitle>
          <Badge
            variant="secondary"
            className={
              isCustomer ? '' : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }
          >
            {isCustomer ? 'Khách hàng đăng nhập' : 'Khách đặt nhanh'}
          </Badge>
        </div>
        <CardDescription>
          {isCustomer
            ? 'Thông tin được tự điền sẵn từ tài khoản của bạn. Vé điện tử và mã QR sẽ gửi tới email này.'
            : 'Vui lòng nhập họ tên và email chính xác để nhận mã đặt chỗ, vé QR và tra cứu đơn khi cần.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form
          id={formId}
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <FormField id="checkout-customer-name" label="Họ và tên" required error={errors.name?.message}>
            <Input
              id="checkout-customer-name"
              type="text"
              autoComplete="name"
              placeholder="Nguyễn Văn An"
              disabled={disabled}
              aria-invalid={errors.name ? 'true' : undefined}
              aria-describedby={errors.name ? 'checkout-customer-name-error' : undefined}
              {...register('name')}
            />
          </FormField>

          <FormField
            id="checkout-customer-phone"
            label="Số điện thoại (tùy chọn)"
            error={errors.phone?.message}
            hint="Ví dụ: 0901 234 567 hoặc +84 901 234 567"
          >
            <Input
              id="checkout-customer-phone"
              type="tel"
              autoComplete="tel"
              placeholder="0901 234 567"
              disabled={disabled}
              aria-invalid={errors.phone ? 'true' : undefined}
              aria-describedby={errors.phone ? 'checkout-customer-phone-error' : 'checkout-customer-phone-hint'}
              {...phoneRegistration(register('phone'))}
            />
          </FormField>

          <FormField
            id="checkout-customer-email"
            label="Email nhận vé QR"
            required
            error={errors.email?.message}
            hint="Dùng để nhận vé điện tử QR và tra cứu đơn đặt vé"
            className="sm:col-span-2"
          >
            <Input
              id="checkout-customer-email"
              type="email"
              autoComplete="email"
              placeholder="ban@example.com"
              disabled={disabled}
              aria-invalid={errors.email ? 'true' : undefined}
              aria-describedby={errors.email ? 'checkout-customer-email-error' : 'checkout-customer-email-hint'}
              {...register('email')}
            />
          </FormField>
        </form>

        <div className="space-y-2.5 pt-1">
          <p className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
            Phương thức thanh toán
          </p>
          <div className="flex items-start gap-3 rounded-xl border border-primary/60 bg-primary/10 px-4 py-3">
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Cổng thanh toán trực tuyến CineVN</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Giao dịch được xác thực an toàn; vé điện tử sẽ được gửi tự động tới email của bạn sau khi thanh toán.
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
