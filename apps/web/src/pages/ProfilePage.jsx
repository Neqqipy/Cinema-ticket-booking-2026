import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { updateProfileBodySchema } from '@cinema/shared-schemas/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PhoneField } from '@/components/ui/phone-field';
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
import { toPrefixedPhone } from '@/lib/phone';

const toFormValues = (profile) => ({ fullName: profile.fullName, phone: toPrefixedPhone(profile.phone) });

function ProfileForm({ profile }) {
  const applyAccount = useAccountUpdate();
  const toast = useToast();
  const [failure, setFailure] = useState('');
  const {
    control,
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

  const shouldBlockNavigation = isDirty && !isSubmitting;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => shouldBlockNavigation && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!shouldBlockNavigation) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [shouldBlockNavigation]);

  function handleReset() {
    setFailure('');
    reset(toFormValues(profile), { keepDirtyValues: false, keepDirty: false, keepErrors: false });
  }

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
    <>
      <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        <TextField
          id="profile-email"
          label="Email"
          value={profile.email}
          disabled
          readOnly
          hint="Không thể đổi email."
        />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField
            id="profile-full-name"
            label="Họ và tên"
            autoComplete="name"
            required
            error={errors.fullName}
            registration={register('fullName')}
          />
          <PhoneField
            id="profile-phone"
            control={control}
            label="Số điện thoại"
            placeholder="901 234 567"
            hint="Nhập số sau mã +84, ví dụ: 901 234 567. Để trống nếu muốn xóa số."
            error={errors.phone}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="w-full rounded-xl sm:w-auto" disabled={!isDirty || isSubmitting}>
            {isSubmitting ? 'Đang lưu...' : 'Lưu thay đổi'}
          </Button>
          {isDirty ? (
            <Button
              type="button"
              variant="outline"
              className="w-full rounded-xl sm:w-auto"
              disabled={isSubmitting}
              onClick={handleReset}
            >
              Hủy
            </Button>
          ) : null}
        </div>
      </form>

      <Dialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.state === 'blocked') blocker.reset();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Bỏ thay đổi chưa lưu?</DialogTitle>
            <DialogDescription>
              Bạn đang chỉnh sửa thông tin hồ sơ. Nếu rời khỏi trang này, các thay đổi chưa lưu sẽ bị mất.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (blocker.state === 'blocked') blocker.reset();
              }}
            >
              Ở lại tiếp tục sửa
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (blocker.state === 'blocked') blocker.proceed();
              }}
            >
              Rời đi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
