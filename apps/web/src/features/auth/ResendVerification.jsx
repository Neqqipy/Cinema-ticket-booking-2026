import { useMutation } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { resendVerificationBodySchema } from '@cinema/shared-schemas/auth';
import { Button } from '@/components/ui/button';
import { resendVerification } from '@/features/auth/auth-api';
import { FormAlert } from '@/features/auth/FormAlert';
import { TextField } from '@/features/auth/TextField';

function ResendResult({ mutation }) {
  if (mutation.isError) return <FormAlert>{mutation.error.message}</FormAlert>;
  if (mutation.isSuccess) {
    return (
      <FormAlert variant="success">
        <p>Nếu tài khoản chưa kích hoạt, bạn sẽ nhận được email mới sau ít phút. Nhớ xem cả mục Thư rác.</p>
      </FormAlert>
    );
  }
  return null;
}

/** Nút gửi lại liên kết xác thực khi đã biết email (sau đăng ký, hoặc đăng nhập bị từ chối vì chưa xác thực). */
export function ResendVerificationButton({ email }) {
  const mutation = useMutation({ mutationFn: () => resendVerification(email) });
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
        {mutation.isPending ? 'Đang gửi...' : 'Gửi lại email'}
      </Button>
      <ResendResult mutation={mutation} />
    </div>
  );
}

/** Biểu mẫu nhập email để nhận liên kết mới, dùng khi liên kết cũ đã hết hạn hoặc không hợp lệ. */
export function ResendVerificationForm() {
  const mutation = useMutation({ mutationFn: ({ email }) => resendVerification(email) });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(resendVerificationBodySchema), defaultValues: { email: '' } });

  return (
    <form noValidate className="space-y-3 text-left" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
      <TextField
        id="resend-email"
        label="Email đã đăng ký"
        icon={Mail}
        type="email"
        autoComplete="email"
        required
        error={errors.email}
        registration={register('email')}
      />
      <Button type="submit" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? 'Đang gửi...' : 'Gửi link mới'}
      </Button>
      <ResendResult mutation={mutation} />
    </form>
  );
}
