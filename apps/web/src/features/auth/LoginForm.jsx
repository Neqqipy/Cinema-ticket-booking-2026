import { useContext, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { loginBodySchema } from '@cinema/shared-schemas/auth';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { getAuthSession } from '@/features/auth/auth-session';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { ResendVerificationButton } from '@/features/auth/ResendVerification';
import { SubmitButton } from '@/features/auth/SubmitButton';
import { TextField } from '@/features/auth/TextField';

/** Đăng nhập bằng email và mật khẩu. Thành công thì phiên đổi và `LoginPage` tự chuyển trang. */
export function LoginForm() {
  const store = useContext(AuthStoreContext);
  const [failure, setFailure] = useState(null);
  const {
    register,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginBodySchema), defaultValues: { email: '', password: '' } });

  async function onSubmit(values) {
    setFailure(null);
    try {
      await getAuthSession(store).login(values);
    } catch (error) {
      if (applyFieldErrors(error, setError, ['email', 'password'])) return;
      if (error.code === 'INVALID_CREDENTIALS') resetField('password');
      setFailure({
        message: error.message,
        showGoogleHint: error.code === 'INVALID_CREDENTIALS',
        unverifiedEmail: error.code === 'EMAIL_NOT_VERIFIED' ? values.email : null,
      });
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
      {failure ? (
        <FormAlert>
          <p>{failure.message}</p>
          {failure.showGoogleHint ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Nếu bạn từng đăng nhập bằng Google, hãy bấm Tiếp tục với Google.
            </p>
          ) : null}
          {failure.unverifiedEmail ? (
            <ResendVerificationButton key={failure.unverifiedEmail} email={failure.unverifiedEmail} />
          ) : null}
        </FormAlert>
      ) : null}
      <TextField
        id="auth-email"
        label="Email"
        icon={Mail}
        type="email"
        autoComplete="email"
        placeholder="ban@example.com"
        required
        error={errors.email}
        registration={register('email')}
      />
      <TextField
        id="auth-password"
        label="Mật khẩu"
        icon={Lock}
        type="password"
        autoComplete="current-password"
        required
        error={errors.password}
        registration={register('password')}
      />
      <SubmitButton disabled={isSubmitting}>{isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập ngay'}</SubmitButton>
    </form>
  );
}
