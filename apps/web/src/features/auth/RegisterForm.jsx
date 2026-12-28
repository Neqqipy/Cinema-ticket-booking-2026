import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, Mail, MailCheck, Phone, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { registerBodySchema } from '@cinema/shared-schemas/auth';
import { z } from '@cinema/shared-schemas/openapi';
import { registerAccount } from '@/features/auth/auth-api';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { ResendVerificationButton } from '@/features/auth/ResendVerification';
import { SubmitButton } from '@/features/auth/SubmitButton';
import { TextField } from '@/features/auth/TextField';
import { phoneRegistration } from '@/lib/phone';

const registerFormSchema = registerBodySchema
  .extend({ confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu') })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp',
  });

const EMPTY_VALUES = { fullName: '', email: '', phone: '', password: '', confirmPassword: '' };

export function RegisterForm() {
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [failure, setFailure] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(registerFormSchema), defaultValues: EMPTY_VALUES });

  async function onSubmit({ fullName, email, phone, password }) {
    setFailure('');
    try {
      await registerAccount({ fullName, email, phone, password });
      setRegisteredEmail(email);
    } catch (error) {
      if (error.code === 'EMAIL_ALREADY_EXISTS') {
        setError('email', { message: `${error.message}. Hãy đăng nhập hoặc dùng email khác.` }, { shouldFocus: true });
      } else if (!applyFieldErrors(error, setError, ['fullName', 'email', 'phone', 'password'])) {
        setFailure(error.message);
      }
    }
  }

  if (registeredEmail) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
        <MailCheck className="size-10 text-success" aria-hidden="true" />
        <h2 className="text-lg font-bold text-foreground">Kiểm tra email của bạn</h2>
        <p className="text-sm text-muted-foreground">
          Mở email gửi tới <strong className="break-all text-foreground">{registeredEmail}</strong> và bấm vào link
          trong 24 giờ để kích hoạt tài khoản.
        </p>
        <p className="text-sm text-muted-foreground">Chưa nhận được email?</p>
        <ResendVerificationButton email={registeredEmail} />
      </div>
    );
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <TextField
        id="register-full-name"
        label="Họ và tên"
        icon={User}
        placeholder="Nguyễn Minh Anh"
        autoComplete="name"
        required
        error={errors.fullName}
        registration={register('fullName')}
      />
      <TextField
        id="register-email"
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
        id="register-phone"
        label="Số điện thoại (không bắt buộc)"
        icon={Phone}
        type="tel"
        autoComplete="tel"
        placeholder="0901 234 567"
        hint="Ví dụ: 0901 234 567 hoặc +84 901 234 567."
        error={errors.phone}
        registration={phoneRegistration(register('phone'))}
      />
      <TextField
        id="register-password"
        label="Mật khẩu"
        icon={Lock}
        placeholder="Ít nhất 8 ký tự"
        type="password"
        autoComplete="new-password"
        hint="Ít nhất 8 ký tự, có cả chữ và số."
        required
        error={errors.password}
        registration={register('password')}
      />
      <TextField
        id="register-confirm-password"
        label="Nhập lại mật khẩu"
        icon={Lock}
        type="password"
        autoComplete="new-password"
        required
        error={errors.confirmPassword}
        registration={register('confirmPassword')}
      />
      <SubmitButton disabled={isSubmitting}>{isSubmitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}</SubmitButton>
    </form>
  );
}
