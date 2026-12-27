import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MailCheck, Phone, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { updateProfileBodySchema } from '@cinema/shared-schemas/auth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { AccountPageHeader } from '@/features/account/AccountPageHeader';
import { LoadError } from '@/features/account/LoadError';
import { fetchProfile, updateProfile } from '@/features/auth/auth-api';
import { useAuth } from '@/features/auth/auth-context';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { TextField } from '@/features/auth/TextField';
import { formatDate } from '@/lib/intl';

const PROFILE_QUERY_KEY = ['account', 'profile'];
const toFormValues = (profile) => ({ fullName: profile.fullName, phone: profile.phone ?? '' });

function ProfileForm({ profile }) {
  const { updateUser } = useAuth();
  const queryClient = useQueryClient();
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
      if (!updateUser(updated)) return;
      queryClient.setQueryData(PROFILE_QUERY_KEY, updated);
      reset(toFormValues(updated));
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
          placeholder="0901234567"
          hint="Ví dụ: 0901234567 hoặc +84901234567. Để trống nếu muốn xóa số."
          error={errors.phone}
          registration={register('phone')}
        />
      </div>
      <Button type="submit" className="w-full rounded-xl sm:w-auto" disabled={!isDirty || isSubmitting}>
        {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
      </Button>
    </form>
  );
}

function ProfileSummary({ profile }) {
  return (
    <Card className="rounded-2xl">
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="inline-flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-600 to-amber-500 text-xl font-extrabold text-white"
          >
            {profile.fullName.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-lg leading-snug font-extrabold break-words text-foreground">{profile.fullName}</p>
            <p className="text-sm break-all text-muted-foreground">{profile.email}</p>
            <p className="text-xs text-muted-foreground">Thành viên từ {formatDate(profile.createdAt)}</p>
          </div>
        </div>
        {profile.emailVerified ? (
          <Badge variant="success" className="self-start sm:self-center">
            <MailCheck className="size-3.5" aria-hidden="true" />
            Email đã xác thực
          </Badge>
        ) : null}
      </CardContent>
    </Card>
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
        </>
      ) : null}
    </div>
  );
}
