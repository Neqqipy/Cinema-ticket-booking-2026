import { useEffect, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, Building2, CheckCircle2, Clock, Info, ShieldAlert } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { USER_ROLES } from '@cinema/shared-schemas/auth';
import { z } from '@cinema/shared-schemas/openapi';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { isValidUuid } from '@/features/admin-users/api';
import { ROLE_LABELS } from '@/features/auth/roles';

const ROLE_DESCRIPTIONS = {
  customer: 'Đặt vé trực tuyến, quản lý hồ sơ cá nhân và lịch sử đặt chỗ.',
  staff: 'Soát vé mã QR và theo dõi danh sách khán giả tại cụm rạp được phân công.',
  manager: 'Quản lý suất chiếu, theo dõi đặt chỗ và xem báo cáo doanh thu của cụm rạp phụ trách.',
  admin: 'Toàn quyền quản trị cụm rạp, danh mục phim, bảng giá, báo cáo và phân quyền toàn hệ thống.',
};

const UserRoleFormSchema = z.object({
  role: z.enum(USER_ROLES, { error: 'Vai trò không hợp lệ' }),
  cinemaId: z
    .string()
    .optional()
    .default('')
    .refine((val) => val === '' || isValidUuid(val), 'Mã cụm rạp không đúng định dạng UUID'),
});

export function UserRoleDialog({
  open,
  onOpenChange,
  targetUser = null,
  cinemas = [],
  isCurrentUser = false,
  isPending = false,
  serverError = '',
  onClearError,
  onSubmit,
}) {
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(UserRoleFormSchema),
    defaultValues: {
      role: 'customer',
      cinemaId: '',
    },
  });

  useEffect(() => {
    if (!open || !targetUser) {
      return;
    }
    reset({
      role: targetUser.role ?? 'customer',
      cinemaId: targetUser.cinemaId ?? '',
    });
  }, [open, targetUser, reset]);

  const watchedRole = useWatch({ control, name: 'role' });
  const watchedCinemaId = useWatch({ control, name: 'cinemaId' });

  const cinemaOptions = useMemo(() => {
    const list = Array.isArray(cinemas) ? [...cinemas] : [];
    if (targetUser?.cinemaId && !list.some((item) => item.id === targetUser.cinemaId)) {
      list.unshift({
        id: targetUser.cinemaId,
        name: `Cụm rạp hiện tại (${targetUser.cinemaId.slice(0, 8)})`,
        city: '',
        isActive: true,
      });
    }
    return list;
  }, [cinemas, targetUser]);

  const isCinemaScopedRole = watchedRole === 'staff' || watchedRole === 'manager';
  const missingRecommendedCinema = isCinemaScopedRole && !watchedCinemaId;
  const isSelfDemotionSelected = isCurrentUser && watchedRole && watchedRole !== 'admin';
  const hasPermissionChanged =
    Boolean(targetUser) &&
    (watchedRole !== targetUser.role || (watchedCinemaId || null) !== (targetUser.cinemaId ?? null));

  const roleRegister = register('role', {
    onChange: () => onClearError?.(),
  });
  const cinemaRegister = register('cinemaId', {
    onChange: () => onClearError?.(),
  });

  function handleValidSubmit(values) {
    const normalizedCinemaId = values.cinemaId?.trim() ? values.cinemaId.trim() : null;
    onSubmit({
      role: values.role,
      cinemaId: normalizedCinemaId,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeLabel="Đóng biểu mẫu phân quyền người dùng">
        <DialogHeader>
          <DialogTitle>Phân quyền & Gán cụm rạp</DialogTitle>
          <DialogDescription>
            Cập nhật vai trò hệ thống và phạm vi cụm rạp phụ trách cho tài khoản đã chọn.
          </DialogDescription>
        </DialogHeader>

        {targetUser ? (
          <div className="rounded-xl border border-border bg-secondary/35 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="truncate text-sm font-bold text-foreground">{targetUser.fullName}</p>
                {isCurrentUser ? (
                  <Badge variant="accent" className="shrink-0 whitespace-nowrap">
                    Tài khoản của bạn
                  </Badge>
                ) : null}
              </div>
              <Badge
                variant={targetUser.emailVerified ? 'success' : 'secondary'}
                className="shrink-0 whitespace-nowrap"
              >
                {targetUser.emailVerified ? (
                  <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Clock className="size-3 shrink-0" aria-hidden="true" />
                )}
                {targetUser.emailVerified ? 'Đã xác thực email' : 'Chưa xác thực'}
              </Badge>
            </div>
            <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{targetUser.email}</p>
          </div>
        ) : null}

        <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <FormField
            id="admin-user-role"
            label="Vai trò tài khoản"
            required
            hint={ROLE_DESCRIPTIONS[watchedRole] ?? undefined}
            error={errors.role?.message}
          >
            <select
              id="admin-user-role"
              aria-invalid={Boolean(errors.role)}
              aria-describedby={errors.role ? 'admin-user-role-error' : 'admin-user-role-hint'}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              {...roleRegister}
            >
              {USER_ROLES.map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {ROLE_LABELS[roleKey] ?? roleKey} ({roleKey})
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            id="admin-user-cinema"
            label="Cụm rạp phụ trách"
            hint="Chọn cụm rạp cho Nhân viên rạp / Quản lý rạp, hoặc chọn Không gán cụm rạp để bỏ phân công."
            error={errors.cinemaId?.message}
          >
            <div className="relative">
              <Building2
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <select
                id="admin-user-cinema"
                aria-invalid={Boolean(errors.cinemaId)}
                aria-describedby={errors.cinemaId ? 'admin-user-cinema-error' : 'admin-user-cinema-hint'}
                className="flex h-10 w-full rounded-lg border border-input bg-card py-2 pr-3 pl-9 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                {...cinemaRegister}
              >
                <option value="">Không gán cụm rạp (Toàn hệ thống / Khách hàng)</option>
                {cinemaOptions.map((cinema) => (
                  <option key={cinema.id} value={cinema.id}>
                    {cinema.name}
                    {cinema.city ? ` · ${cinema.city}` : ''}
                    {cinema.isActive === false ? ' (Ngưng hoạt động)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </FormField>

          {missingRecommendedCinema ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs text-foreground">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                Tài khoản <strong className="font-semibold">{ROLE_LABELS[watchedRole]}</strong> chưa được chọn cụm rạp
                sẽ bị chặn thao tác nghiệp vụ tại rạp cho tới khi được phân công cụm rạp cụ thể.
              </p>
            </div>
          ) : null}

          {isSelfDemotionSelected ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs text-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                Bạn đang chọn hạ quyền tài khoản Quản trị viên của chính mình. Máy chủ sẽ từ chối thao tác này để tránh
                mất quyền quản trị hệ thống.
              </p>
            </div>
          ) : null}

          {hasPermissionChanged ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-border bg-secondary/30 px-3.5 py-2.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <p>
                Khi lưu thay đổi vai trò hoặc cụm rạp, các phiên đăng nhập hiện tại của tài khoản này sẽ tự động bị thu
                hồi để áp dụng quyền mới.
              </p>
            </div>
          ) : null}

          {serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive dark:text-red-400"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="whitespace-nowrap"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Hủy
            </Button>
            <Button type="submit" className="whitespace-nowrap" disabled={isPending}>
              {isPending ? 'Đang lưu...' : 'Lưu phân quyền'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
