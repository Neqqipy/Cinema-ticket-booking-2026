import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { loginBodySchema, passwordSchema } from '@cinema/shared-schemas/auth';
import { z } from '@cinema/shared-schemas/openapi';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast-context';
import { useAccountUpdate } from '@/features/account/use-account-update';
import { changePassword } from '@/features/auth/auth-api';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { getGoogleClientId, requestGoogleAuthCode } from '@/features/auth/google-gsi';
import { TextField } from '@/features/auth/TextField';

const matchesConfirmation = (schema) =>
  schema.refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp',
  });
const newPasswordShape = {
  newPassword: passwordSchema,
  confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu'),
};
const setPasswordSchema = matchesConfirmation(z.object(newPasswordShape));
const changePasswordSchema = matchesConfirmation(
  z.object({ currentPassword: loginBodySchema.shape.password, ...newPasswordShape }),
);

const EMPTY_VALUES = { currentPassword: '', newPassword: '', confirmPassword: '' };

/** Đổi mật khẩu; tài khoản tạo qua Google chưa có mật khẩu thì đặt lần đầu và xác nhận bằng cửa sổ Google. */
export function PasswordForm({ profile }) {
  const { hasPassword } = profile;
  const applyAccount = useAccountUpdate();
  const toast = useToast();
  const [failure, setFailure] = useState('');
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(hasPassword ? changePasswordSchema : setPasswordSchema),
    defaultValues: EMPTY_VALUES,
  });

  async function onSubmit({ currentPassword, newPassword }) {
    setFailure('');
    try {
      const proof = hasPassword
        ? { currentPassword }
        : { googleCode: await requestGoogleAuthCode(getGoogleClientId()) };
      const account = await changePassword({ ...proof, newPassword });
      if (!applyAccount(account)) return;
      reset(EMPTY_VALUES);
      toast.success(hasPassword ? 'Đã đổi mật khẩu' : 'Đã đặt mật khẩu', 'Các thiết bị khác cần đăng nhập lại.');
    } catch (error) {
      if (!applyFieldErrors(error, setError, ['currentPassword', 'newPassword'])) setFailure(error.message);
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-foreground">{hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}</h3>
        {hasPassword ? null : (
          <p className="text-sm text-muted-foreground">
            Đặt mật khẩu để đăng nhập được cả bằng email. Bạn sẽ chọn lại tài khoản Google để xác nhận.
          </p>
        )}
      </div>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      {hasPassword ? (
        <TextField
          id="current-password"
          label="Mật khẩu hiện tại"
          icon={Lock}
          type="password"
          autoComplete="current-password"
          required
          error={errors.currentPassword}
          registration={register('currentPassword')}
        />
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField
          id="new-password"
          label="Mật khẩu mới"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          hint="Ít nhất 8 ký tự, có cả chữ và số."
          required
          error={errors.newPassword}
          registration={register('newPassword')}
        />
        <TextField
          id="confirm-new-password"
          label="Nhập lại mật khẩu mới"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          required
          error={errors.confirmPassword}
          registration={register('confirmPassword')}
        />
      </div>
      <Button type="submit" className="w-full rounded-xl sm:w-auto" disabled={isSubmitting}>
        {isSubmitting ? 'Đang lưu...' : hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}
      </Button>
    </form>
  );
}
