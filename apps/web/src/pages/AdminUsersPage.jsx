import { useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { Building2, CheckCircle2, Clock, ShieldCheck, Users } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast-context';
import {
  useAdminCinemasOptionsQuery,
  useAdminUsersQuery,
  useUpdateAdminUserMutation,
} from '@/features/admin-users/api';
import { UserRoleDialog } from '@/features/admin-users/UserRoleDialog';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { authStore as defaultAuthStore } from '@/features/auth/auth-store';
import { ROLE_LABELS, ROLES } from '@/features/auth/roles';
import { formatDate, formatNumber } from '@/lib/intl';
import { cn } from '@/lib/utils';

const USER_SORTABLE_COLUMNS = ['fullName', 'email', 'role', 'createdAt'];
const USER_PAGE_SIZE_OPTIONS = [5, 10, 20];

const USER_FILTER_DEFINITIONS = {
  role: {
    defaultValue: '',
    allowedValues: [ROLES.CUSTOMER, ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN],
  },
  cinemaId: {
    defaultValue: '',
  },
  emailVerified: {
    defaultValue: '',
    allowedValues: ['true', 'false'],
  },
};

const ROLE_BADGE_META = {
  [ROLES.ADMIN]: { label: ROLE_LABELS[ROLES.ADMIN], variant: 'default' },
  [ROLES.MANAGER]: { label: ROLE_LABELS[ROLES.MANAGER], variant: 'accent' },
  [ROLES.STAFF]: { label: ROLE_LABELS[ROLES.STAFF], variant: 'outline' },
  [ROLES.CUSTOMER]: { label: ROLE_LABELS[ROLES.CUSTOMER], variant: 'secondary' },
};

const AVATAR_TONES = [
  'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
  'bg-sky-500/15 text-sky-800 dark:text-sky-400 border-sky-500/30',
  'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border-emerald-500/30',
  'bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/30',
];

function getInitials(fullName, email) {
  const source = typeof fullName === 'string' && fullName.trim() ? fullName.trim() : (email ?? '?');
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function useCurrentAuthUser() {
  const contextStore = useContext(AuthStoreContext);
  const store = contextStore ?? defaultAuthStore;
  const session = useSyncExternalStore(store.subscribe, store.getSession, store.getSession);
  return session?.user ?? null;
}

export function AdminUsersPage() {
  const toast = useToast();
  const currentUser = useCurrentAuthUser();
  const currentUserId = currentUser?.id ?? null;
  const currentUserEmail = currentUser?.email ?? null;

  const tableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: USER_PAGE_SIZE_OPTIONS,
    sortableColumns: USER_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: USER_FILTER_DEFINITIONS,
  });

  const usersQuery = useAdminUsersQuery(tableState.queryParams);
  const cinemasQuery = useAdminCinemasOptionsQuery();
  const updateUserMutation = useUpdateAdminUserMutation();

  const users = useMemo(() => usersQuery.data?.data ?? [], [usersQuery.data]);
  const paginationMeta = usersQuery.data?.meta;
  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);

  const cinemaById = useMemo(() => {
    const map = new Map();
    for (const cinema of cinemas) {
      map.set(cinema.id, cinema);
    }
    return map;
  }, [cinemas]);

  const cinemaFilterOptions = useMemo(
    () => [
      { value: '', label: 'Tất cả cụm rạp' },
      ...cinemas.map((cinema) => ({
        value: cinema.id,
        label: cinema.name,
      })),
    ],
    [cinemas],
  );

  const [editingUser, setEditingUser] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState('');

  async function handleRoleSubmit(payload) {
    if (!editingUser) {
      return;
    }
    setDialogError('');
    try {
      await updateUserMutation.mutateAsync({
        id: editingUser.id,
        payload,
      });
      const assignedCinema = payload.cinemaId ? cinemaById.get(payload.cinemaId)?.name : null;
      const roleLabel = ROLE_LABELS[payload.role] ?? payload.role;
      const summary = assignedCinema
        ? `${editingUser.fullName} · ${roleLabel} (${assignedCinema})`
        : `${editingUser.fullName} · ${roleLabel}`;
      toast.success('Đã cập nhật phân quyền', summary);
      setDialogOpen(false);
      setEditingUser(null);
    } catch (err) {
      const message = err?.message || 'Cập nhật phân quyền thất bại. Vui lòng thử lại.';
      setDialogError(message);
      toast.error('Cập nhật phân quyền thất bại', message);
    }
  }

  const userColumns = useMemo(
    () => [
      {
        key: 'fullName',
        header: 'Người dùng',
        sortable: true,
        headerClassName: 'whitespace-nowrap',
        render: (row, rowIndex) => {
          const isSelf = Boolean(currentUserId) && row.id === currentUserId;
          return (
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                  AVATAR_TONES[rowIndex % AVATAR_TONES.length],
                )}
              >
                {getInitials(row.fullName, row.email)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-foreground whitespace-nowrap">{row.fullName}</span>
                  {isSelf ? (
                    <Badge variant="accent" className="shrink-0 px-2 py-0 text-[11px] whitespace-nowrap">
                      Bạn
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground whitespace-nowrap">
                  {row.phone ? `SĐT: ${row.phone}` : 'Chưa cập nhật SĐT'}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        key: 'email',
        header: 'Email',
        sortable: true,
        headerClassName: 'whitespace-nowrap',
        render: (row) => (
          <div className="flex flex-col gap-1">
            <span className="font-mono text-xs text-foreground whitespace-nowrap sm:text-sm">{row.email}</span>
            <div className="flex items-center gap-1 text-xs">
              {row.emailVerified ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 whitespace-nowrap dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                  Đã xác thực
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-muted-foreground whitespace-nowrap">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  Chưa xác thực
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        key: 'role',
        header: 'Vai trò',
        sortable: true,
        headerClassName: 'whitespace-nowrap',
        cellClassName: 'whitespace-nowrap',
        render: (row) => {
          const meta = ROLE_BADGE_META[row.role] ?? { label: row.role, variant: 'secondary' };
          return (
            <Badge variant={meta.variant} className="shrink-0 whitespace-nowrap">
              {meta.label}
            </Badge>
          );
        },
      },
      {
        key: 'cinemaId',
        header: 'Cụm rạp phụ trách',
        headerClassName: 'whitespace-nowrap',
        render: (row) => {
          if (row.cinemaId) {
            const cinema = cinemaById.get(row.cinemaId);
            return (
              <div className="flex items-start gap-1.5">
                <Building2 className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground whitespace-nowrap">
                    {cinema ? cinema.name : `Cụm rạp ${row.cinemaId.slice(0, 8)}`}
                  </p>
                  {cinema?.city ? (
                    <p className="text-xs text-muted-foreground whitespace-nowrap">{cinema.city}</p>
                  ) : null}
                </div>
              </div>
            );
          }

          if (row.role === ROLES.ADMIN) {
            return <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Toàn hệ thống</span>;
          }

          if (row.role === ROLES.STAFF || row.role === ROLES.MANAGER) {
            return (
              <Badge variant="warning" className="shrink-0 whitespace-nowrap">
                Chưa gán cụm rạp
              </Badge>
            );
          }

          return <span className="text-xs text-muted-foreground whitespace-nowrap">-</span>;
        },
      },
      {
        key: 'createdAt',
        header: 'Ngày tạo',
        sortable: true,
        headerClassName: 'whitespace-nowrap',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="text-sm text-muted-foreground tabular-nums whitespace-nowrap">
            {formatDate(row.createdAt) || '-'}
          </span>
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        headerClassName: 'whitespace-nowrap',
        cellClassName: 'whitespace-nowrap',
        render: (row) => {
          const isSelf =
            (Boolean(currentUserId) && row.id === currentUserId) ||
            (Boolean(currentUserEmail) && row.email === currentUserEmail);
          if (isSelf || row.role === 'admin') {
            return (
              <span className="inline-flex items-center rounded-md border border-border/70 bg-secondary/40 px-2.5 py-1 text-xs font-medium text-muted-foreground whitespace-nowrap">
                {isSelf ? 'Tài khoản hiện tại' : 'Quản trị viên'}
              </span>
            );
          }
          return (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="whitespace-nowrap"
              aria-label={`Phân quyền người dùng ${row.fullName}`}
              onClick={() => {
                setEditingUser(row);
                setDialogError('');
                setDialogOpen(true);
              }}
            >
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Phân quyền</span>
            </Button>
          );
        },
      },
    ],
    [cinemaById, currentUserId, currentUserEmail],
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
            Quản lý Người dùng & Phân quyền
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tra cứu tài khoản, cập nhật vai trò hệ thống và phân công cụm rạp phụ trách cho Staff, Manager.
          </p>
        </div>

        {paginationMeta ? (
          <Badge variant="secondary" className="w-fit shrink-0 px-3 py-1 text-xs tabular-nums whitespace-nowrap">
            <Users className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>Tổng {formatNumber(paginationMeta.total)} tài khoản</span>
          </Badge>
        ) : null}
      </header>

      <DataTable
        caption="Bảng danh sách người dùng và phân quyền"
        columns={userColumns}
        data={users}
        rowKey="id"
        isLoading={usersQuery.isLoading}
        isFetching={usersQuery.isFetching}
        error={usersQuery.error}
        onRetry={() => usersQuery.refetch()}
        sort={tableState.state.sort}
        sortableColumns={USER_SORTABLE_COLUMNS}
        onSortChange={tableState.setSort}
        hasActiveFilters={tableState.hasActiveFilters}
        onResetFilters={tableState.resetFilters}
        search={{
          value: tableState.state.search,
          onChange: tableState.setSearch,
          placeholder: 'Tìm theo họ tên hoặc email...',
          label: 'Tìm kiếm người dùng',
        }}
        filters={[
          {
            key: 'role',
            label: 'Vai trò',
            value: tableState.state.filters.role ?? '',
            onChange: (value) => tableState.setFilter('role', value),
            options: [
              { value: '', label: 'Tất cả vai trò' },
              { value: ROLES.CUSTOMER, label: ROLE_LABELS[ROLES.CUSTOMER] },
              { value: ROLES.STAFF, label: ROLE_LABELS[ROLES.STAFF] },
              { value: ROLES.MANAGER, label: ROLE_LABELS[ROLES.MANAGER] },
              { value: ROLES.ADMIN, label: ROLE_LABELS[ROLES.ADMIN] },
            ],
          },
          {
            key: 'cinemaId',
            label: 'Cụm rạp',
            value: tableState.state.filters.cinemaId ?? '',
            onChange: (value) => tableState.setFilter('cinemaId', value),
            options: cinemaFilterOptions,
          },
          {
            key: 'emailVerified',
            label: 'Xác thực email',
            value: tableState.state.filters.emailVerified ?? '',
            onChange: (value) => tableState.setFilter('emailVerified', value),
            options: [
              { value: '', label: 'Tất cả xác thực' },
              { value: 'true', label: 'Đã xác thực email' },
              { value: 'false', label: 'Chưa xác thực' },
            ],
          },
        ]}
        pagination={
          paginationMeta
            ? {
                page: paginationMeta.page,
                pageSize: paginationMeta.pageSize,
                pageSizeOptions: USER_PAGE_SIZE_OPTIONS,
                totalItems: paginationMeta.total,
                onPageChange: tableState.setPage,
                onPageSizeChange: tableState.setPageSize,
              }
            : undefined
        }
        emptyState={{
          title: 'Chưa có người dùng nào',
          description: 'Danh sách tài khoản đăng ký trong hệ thống sẽ hiển thị tại đây.',
        }}
      />

      <UserRoleDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditingUser(null);
            setDialogError('');
          }
        }}
        targetUser={editingUser}
        cinemas={cinemas}
        isCurrentUser={Boolean(currentUserId && editingUser?.id === currentUserId)}
        isPending={updateUserMutation.isPending}
        serverError={dialogError}
        onClearError={() => setDialogError('')}
        onSubmit={handleRoleSubmit}
      />
    </div>
  );
}
