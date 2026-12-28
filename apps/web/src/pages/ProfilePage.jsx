import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Phone, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { updateProfileBodySchema } from '@cinema/shared-schemas/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { AccountPageHeader } from '@/features/account/AccountPageHeader';
import { DeleteAccountCard } from '@/features/account/DeleteAccountCard';
import { LoadError } from '@/features/account/LoadError';
import { ProfileSummary } from '@/features/account/ProfileSummary';
import { SecurityCard } from '@/features/account/SecurityCard';
import { PROFILE_QUERY_KEY, useAccountUpdate } from '@/features/account/use-account-update';
import { fetchProfile, updateProfile } from '@/features/auth/auth-api';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { TextField } from '@/features/auth/TextField';
import { formatPhone, phoneRegistration } from '@/lib/phone';

const toFormValues = (profile) => ({ fullName: profile.fullName, phone: formatPhone(profile.phone) });

function ProfileForm({ profile }) {
  const applyAccount = useAccountUpdate();
  const toast = useToast();
  const [failure, setFailure] = useState('');
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm({
    resolver: zodResolver(updateProfileBodySchema),
    // Nhận dữ liệu mới khi hồ sơ được tải lại ngầm. `keepDirty` đi kèm `keepDirtyValues` để nút Lưu
    // không bị tắt trong lúc người dùng đang sửa dở.
    values: toFormValues(profile),
    resetOptions: { keepDirtyValues: true, keepDirty: true, keepErrors: true },
  });

  async function onSubmit(values) {
    setFailure('');
    try {
      const updated = await updateProfile(values);
      if (!applyAccount(updated)) return;
      // `reset` tự gộp `resetOptions` ở trên; phải tắt lại để ô nhập nhận giá trị server đã chuẩn hóa.
      reset(toFormValues(updated), { keepDirtyValues: false, keepDirty: false });
      toast.success('Đã lưu hồ sơ');
    } catch (error) {
      if (!applyFieldErrors(error, setError, ['fullName', 'phone'])) setFailure(error.message);
    }
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <TextField id="profile-email" label="Email" value={profile.email} disabled readOnly hint="Không thể đổi email." />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField
          id="profile-full-name"
          label="Họ và tên"
          autoComplete="name"
          required
          error={errors.fullName}
          registration={register('fullName')}
        />
        <TextField
          id="profile-phone"
          label="Số điện thoại"
          icon={Phone}
          type="tel"
          autoComplete="tel"
          placeholder="0901 234 567"
          hint="Ví dụ: 0901 234 567 hoặc +84 901 234 567. Để trống nếu muốn xóa số."
          error={errors.phone}
          registration={phoneRegistration(register('phone'))}
        />
      </div>
      <Button type="submit" className="w-full rounded-xl sm:w-auto" disabled={!isDirty || isSubmitting}>
        {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const query = useQuery({ queryKey: PROFILE_QUERY_KEY, queryFn: ({ signal }) => fetchProfile({ signal }) });
  const profile = query.data;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <AccountPageHeader title="Hồ sơ cá nhân" description="Xem và sửa thông tin của bạn." />
      {query.isPending ? (
        <div aria-busy="true" aria-label="Đang tải hồ sơ" className="space-y-6">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : null}
      {!profile && query.isError ? <LoadError error={query.error} onRetry={() => query.refetch()} /> : null}
      {profile ? (
        <>
          <ProfileSummary profile={profile} />
          <Card className="rounded-2xl">
            <CardContent className="space-y-5 p-5">
              <div className="space-y-1">
                <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
                  <User className="size-5 text-primary" aria-hidden="true" />
                  Thông tin cá nhân
                </h2>
                <p className="text-sm text-muted-foreground">Thông tin này được điền sẵn khi bạn đặt vé.</p>
              </div>
              <ProfileForm profile={profile} />
            </CardContent>
          </Card>
          <SecurityCard profile={profile} />
          <DeleteAccountCard profile={profile} />
        </>
      ) : null}
    </div>
  );
}
