import { useCallback, useMemo, useState } from 'react';
import { Building2, CheckCircle2, DoorOpen, Grid3X3, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import {
  useAllAuditoriumsSummaryQuery,
  useAllCinemasSummaryQuery,
  useAuditoriumsQuery,
  useCinemasQuery,
  useCreateAuditoriumMutation,
  useCreateCinemaMutation,
  useDeleteAuditoriumMutation,
  useDeleteCinemaMutation,
  useUpdateAuditoriumMutation,
  useUpdateCinemaMutation,
} from '@/features/admin-cinemas/api';
import { AuditoriumFormDialog } from '@/features/admin-cinemas/AuditoriumFormDialog';
import { CinemaFormDialog } from '@/features/admin-cinemas/CinemaFormDialog';
import { SeatLayoutEditor } from '@/features/admin-cinemas/SeatLayoutEditor';
import { cn } from '@/lib/utils';

const CINEMA_SORTABLE_COLUMNS = ['name', 'city', 'createdAt'];

const CINEMA_FILTER_DEFINITIONS = {
  city: {
    defaultValue: '',
  },
  isActive: {
    defaultValue: '',
    allowedValues: ['true', 'false'],
  },
};

export function AdminCinemasPage() {
  const toast = useToast();

  const tableState = useDataTableUrlState({
    defaultPageSize: 5,
    sortableColumns: CINEMA_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: CINEMA_FILTER_DEFINITIONS,
  });

  const cinemasQuery = useCinemasQuery(tableState.queryParams);
  const allCinemasQuery = useAllCinemasSummaryQuery();
  const allAuditoriumsQuery = useAllAuditoriumsSummaryQuery();

  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const paginationMeta = cinemasQuery.data?.meta;

  const allCinemas = useMemo(() => allCinemasQuery.data?.data ?? cinemas, [allCinemasQuery.data, cinemas]);
  const allAuditoriums = useMemo(() => allAuditoriumsQuery.data?.data ?? [], [allAuditoriumsQuery.data]);

  const cityOptions = useMemo(() => {
    const cities = [...new Set(allCinemas.map((c) => c.city).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
    return [{ value: '', label: 'Tất cả thành phố' }, ...cities.map((city) => ({ value: city, label: city }))];
  }, [allCinemas]);

  const [selectedCinemaId, setSelectedCinemaId] = useState(null);
  const [selectedAuditoriumId, setSelectedAuditoriumId] = useState(null);
  const [seatEditorDirty, setSeatEditorDirty] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState(null);

  const [cinemaDialogOpen, setCinemaDialogOpen] = useState(false);
  const [editingCinema, setEditingCinema] = useState(null);
  const [deletingCinema, setDeletingCinema] = useState(null);

  const [auditoriumDialogOpen, setAuditoriumDialogOpen] = useState(false);
  const [editingAuditorium, setEditingAuditorium] = useState(null);
  const [deletingAuditorium, setDeletingAuditorium] = useState(null);

  const createCinemaMutation = useCreateCinemaMutation();
  const updateCinemaMutation = useUpdateCinemaMutation();
  const deleteCinemaMutation = useDeleteCinemaMutation();

  const createAuditoriumMutation = useCreateAuditoriumMutation();
  const updateAuditoriumMutation = useUpdateAuditoriumMutation();
  const deleteAuditoriumMutation = useDeleteAuditoriumMutation();

  const selectedCinema = useMemo(() => {
    if (cinemas.length === 0) {
      return null;
    }
    return cinemas.find((item) => item.id === selectedCinemaId) ?? cinemas[0];
  }, [cinemas, selectedCinemaId]);

  const effectiveCinemaId = selectedCinema?.id ?? null;

  const auditoriumsQuery = useAuditoriumsQuery(effectiveCinemaId);
  const auditoriums = useMemo(() => auditoriumsQuery.data?.data ?? [], [auditoriumsQuery.data]);

  const selectedAuditorium = useMemo(() => {
    if (auditoriums.length === 0) {
      return null;
    }
    return auditoriums.find((item) => item.id === selectedAuditoriumId) ?? auditoriums[0];
  }, [auditoriums, selectedAuditoriumId]);

  const effectiveAuditoriumId = selectedAuditorium?.id ?? null;

  const kpiStats = useMemo(() => {
    const totalCinemas = allCinemasQuery.data?.meta?.total ?? allCinemas.length;
    const activeCinemas = allCinemas.filter((c) => c.isActive).length;
    const totalAuditoriums = allAuditoriumsQuery.data?.meta?.total ?? allAuditoriums.length;
    const selectedCinemaAuditoriums = auditoriums.length;
    return [
      { label: 'Tổng cụm rạp', value: totalCinemas, icon: Building2, iconClass: 'text-primary' },
      { label: 'Đang hoạt động', value: activeCinemas, icon: CheckCircle2, iconClass: 'text-success' },
      { label: 'Tổng phòng chiếu', value: totalAuditoriums, icon: Layers, iconClass: 'text-warning' },
      { label: 'Phòng của rạp đang chọn', value: selectedCinemaAuditoriums, icon: DoorOpen, iconClass: 'text-sky-500' },
    ];
  }, [allCinemas, allCinemasQuery.data, allAuditoriums, allAuditoriumsQuery.data, auditoriums.length]);

  const requestSelectCinema = useCallback(
    (cinemaId) => {
      if (cinemaId === effectiveCinemaId) {
        return;
      }
      if (seatEditorDirty) {
        setPendingSwitch({ type: 'cinema', id: cinemaId });
        return;
      }
      setSelectedCinemaId(cinemaId);
      setSelectedAuditoriumId(null);
    },
    [effectiveCinemaId, seatEditorDirty],
  );

  const requestSelectAuditorium = useCallback(
    (auditoriumId) => {
      if (auditoriumId === effectiveAuditoriumId) {
        return;
      }
      if (seatEditorDirty) {
        setPendingSwitch({ type: 'auditorium', id: auditoriumId });
        return;
      }
      setSelectedAuditoriumId(auditoriumId);
    },
    [effectiveAuditoriumId, seatEditorDirty],
  );

  function handleConfirmDiscardDraft() {
    if (!pendingSwitch) {
      return;
    }
    setSeatEditorDirty(false);
    if (pendingSwitch.type === 'cinema') {
      setSelectedCinemaId(pendingSwitch.id);
      setSelectedAuditoriumId(null);
    } else {
      setSelectedAuditoriumId(pendingSwitch.id);
    }
    setPendingSwitch(null);
  }

  async function handleCinemaSubmit(values) {
    try {
      if (editingCinema) {
        await updateCinemaMutation.mutateAsync({ id: editingCinema.id, payload: values });
        toast.success('Đã cập nhật cụm rạp', values.name);
      } else {
        const res = await createCinemaMutation.mutateAsync(values);
        toast.success('Đã tạo cụm rạp mới', values.name);
        if (res?.data?.id) {
          setSelectedCinemaId(res.data.id);
        }
      }
      setCinemaDialogOpen(false);
      setEditingCinema(null);
    } catch (err) {
      toast.error(editingCinema ? 'Cập nhật cụm rạp thất bại' : 'Tạo cụm rạp thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteCinema() {
    if (!deletingCinema) {
      return;
    }
    try {
      await deleteCinemaMutation.mutateAsync(deletingCinema.id);
      toast.success('Đã xóa cụm rạp', deletingCinema.name);
      if (effectiveCinemaId === deletingCinema.id) {
        setSelectedCinemaId(null);
        setSelectedAuditoriumId(null);
        setSeatEditorDirty(false);
      }
      setDeletingCinema(null);
    } catch (err) {
      toast.error('Xóa cụm rạp thất bại', err?.message);
    }
  }

  async function handleAuditoriumSubmit(values) {
    if (!selectedCinema) {
      return;
    }
    try {
      if (editingAuditorium) {
        await updateAuditoriumMutation.mutateAsync({
          id: editingAuditorium.id,
          cinemaId: selectedCinema.id,
          payload: values,
        });
        toast.success('Đã cập nhật phòng chiếu', values.name);
      } else {
        const res = await createAuditoriumMutation.mutateAsync({
          ...values,
          cinemaId: selectedCinema.id,
        });
        toast.success('Đã tạo phòng chiếu mới', `${values.name} (${values.format})`);
        if (res?.data?.id) {
          setSelectedAuditoriumId(res.data.id);
        }
      }
      setAuditoriumDialogOpen(false);
      setEditingAuditorium(null);
    } catch (err) {
      toast.error(editingAuditorium ? 'Cập nhật phòng chiếu thất bại' : 'Tạo phòng chiếu thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteAuditorium() {
    if (!deletingAuditorium || !selectedCinema) {
      return;
    }
    try {
      await deleteAuditoriumMutation.mutateAsync({
        id: deletingAuditorium.id,
        cinemaId: selectedCinema.id,
      });
      toast.success('Đã xóa phòng chiếu', deletingAuditorium.name);
      if (effectiveAuditoriumId === deletingAuditorium.id) {
        setSelectedAuditoriumId(null);
        setSeatEditorDirty(false);
      }
      setDeletingAuditorium(null);
    } catch (err) {
      toast.error('Xóa phòng chiếu thất bại', err?.message);
    }
  }

  const cinemaColumns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Cụm rạp',
        sortable: true,
        render: (row) => {
          const isViewing = effectiveCinemaId === row.id;
          return (
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn('font-semibold', isViewing ? 'text-primary dark:text-rose-400' : 'text-foreground')}
                >
                  {row.name}
                </span>
                {isViewing ? (
                  <Badge variant="accent" className="whitespace-nowrap px-2 py-0 text-[11px]">
                    Đang xem
                  </Badge>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">{row.slug}</span>
            </div>
          );
        },
      },
      {
        key: 'address',
        header: 'Địa chỉ',
        render: (row) => <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">{row.address}</span>,
      },
      {
        key: 'city',
        header: 'Thành phố',
        sortable: true,
        render: (row) => <span className="text-sm whitespace-nowrap">{row.city}</span>,
      },
      {
        key: 'isActive',
        header: 'Trạng thái',
        render: (row) => (
          <Badge variant={row.isActive ? 'success' : 'secondary'} className="shrink-0 whitespace-nowrap">
            {row.isActive ? 'Đang hoạt động' : 'Ngưng hoạt động'}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Chỉnh sửa cụm rạp ${row.name}`}
              onClick={() => {
                setEditingCinema(row);
                setCinemaDialogOpen(true);
              }}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Xóa cụm rạp ${row.name}`}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeletingCinema(row)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [effectiveCinemaId],
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Tiêu đề trang & 4 thẻ thống kê tổng quan (theo thiết kế CineVN-UI) */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-balance text-foreground sm:text-3xl">
              Cụm rạp & Phòng chiếu
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Quản lý danh sách cụm rạp, phòng chiếu 2D/3D/IMAX và chỉnh sửa sơ đồ ghế chi tiết.
            </p>
          </div>
          <Button
            type="button"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => {
              setEditingCinema(null);
              setCinemaDialogOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            Thêm cụm rạp
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpiStats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="rounded-xl">
                <CardContent className="flex items-start justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                    <p className="mt-1.5 text-2xl font-black tracking-tight text-foreground tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                  <Icon className={cn('size-5 shrink-0', stat.iconClass)} aria-hidden="true" />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </header>

      {/* Phần 1: Quản lý Cụm rạp bằng DataTable */}
      <section aria-labelledby="admin-cinemas-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="admin-cinemas-heading" className="text-lg font-bold text-foreground">
            Danh sách cụm rạp
          </h2>
          <p className="text-sm text-muted-foreground">
            Nhấp vào một dòng để xem và quản lý danh sách phòng chiếu thuộc cụm rạp đó.
          </p>
        </div>

        <DataTable
          caption="Bảng danh sách cụm rạp"
          columns={cinemaColumns}
          data={cinemas}
          rowKey="id"
          isLoading={cinemasQuery.isLoading}
          isFetching={cinemasQuery.isFetching}
          error={cinemasQuery.error}
          onRetry={() => cinemasQuery.refetch()}
          onRowClick={(row) => requestSelectCinema(row.id)}
          sort={tableState.state.sort}
          sortableColumns={CINEMA_SORTABLE_COLUMNS}
          onSortChange={tableState.setSort}
          hasActiveFilters={tableState.hasActiveFilters}
          onResetFilters={tableState.resetFilters}
          search={{
            value: tableState.state.search,
            onChange: tableState.setSearch,
            placeholder: 'Tìm theo tên, slug, địa chỉ...',
            ariaLabel: 'Tìm kiếm cụm rạp',
          }}
          filters={[
            {
              key: 'city',
              label: 'Thành phố',
              value: tableState.state.filters.city ?? '',
              onChange: (value) => tableState.setFilter('city', value),
              options: cityOptions,
            },
            {
              key: 'isActive',
              label: 'Trạng thái',
              value: tableState.state.filters.isActive ?? '',
              onChange: (value) => tableState.setFilter('isActive', value),
              options: [
                { value: '', label: 'Tất cả trạng thái' },
                { value: 'true', label: 'Đang hoạt động' },
                { value: 'false', label: 'Ngưng hoạt động' },
              ],
            },
          ]}
          pagination={
            paginationMeta
              ? {
                  page: paginationMeta.page,
                  pageSize: paginationMeta.pageSize,
                  totalItems: paginationMeta.total,
                  onPageChange: tableState.setPage,
                  onPageSizeChange: tableState.setPageSize,
                }
              : undefined
          }
          emptyState={{
            title: 'Chưa có cụm rạp nào',
            description: 'Bấm "Thêm cụm rạp" để khởi tạo cụm rạp đầu tiên cho hệ thống.',
          }}
        />
      </section>

      {/* Phần 2: Phòng chiếu của cụm rạp đang chọn */}
      {selectedCinema ? (
        <section aria-labelledby="admin-auditoriums-heading" className="flex flex-col gap-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <CardTitle id="admin-auditoriums-heading" className="flex items-center gap-2">
                  <DoorOpen className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">Phòng chiếu · {selectedCinema.name}</span>
                </CardTitle>
                <CardDescription>
                  {selectedCinema.address} · Chọn &ldquo;Sơ đồ ghế&rdquo; để chỉnh loại ghế thường / VIP / đôi hoặc bảo
                  trì.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                className="shrink-0 whitespace-nowrap"
                onClick={() => {
                  setEditingAuditorium(null);
                  setAuditoriumDialogOpen(true);
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                Thêm phòng chiếu
              </Button>
            </CardHeader>

            <CardContent>
              {auditoriumsQuery.isLoading ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : auditoriumsQuery.isError ? (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm">
                  <p className="font-semibold text-destructive dark:text-red-400">
                    Không thể tải danh sách phòng chiếu.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{auditoriumsQuery.error?.message}</p>
                </div>
              ) : auditoriums.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center">
                  <p className="text-sm font-semibold text-foreground">Cụm rạp này chưa có phòng chiếu nào</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Tạo phòng chiếu 2D, 3D hoặc IMAX để hệ thống tự sinh ma trận ghế và bắt đầu chỉnh sửa.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {auditoriums.map((aud) => {
                    const isSelected = aud.id === effectiveAuditoriumId;
                    return (
                      <div
                        key={aud.id}
                        className={cn(
                          'flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors',
                          isSelected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/30',
                        )}
                      >
                        <div className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate font-bold text-foreground">{aud.name}</p>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Badge variant="accent" className="whitespace-nowrap">
                                {aud.format}
                              </Badge>
                              <Badge variant={aud.isActive ? 'success' : 'secondary'} className="whitespace-nowrap">
                                {aud.isActive ? 'Hoạt động' : 'Tạm khóa'}
                              </Badge>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 divide-x divide-border/70 rounded-lg border border-border/70 bg-secondary/30 py-2.5 text-center">
                            <div className="space-y-0.5 px-3">
                              <p className="text-[11px] font-medium text-muted-foreground">Kích thước</p>
                              <p className="font-mono text-sm font-bold text-foreground">
                                {aud.rowCount} × {aud.colCount}
                              </p>
                            </div>
                            <div className="space-y-0.5 px-3">
                              <p className="text-[11px] font-medium text-muted-foreground">Tổng số ghế</p>
                              <p className="font-mono text-sm font-bold text-foreground">
                                {aud.rowCount * aud.colCount} ghế
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? 'default' : 'outline'}
                            className="flex-1 whitespace-nowrap"
                            onClick={() => requestSelectAuditorium(aud.id)}
                          >
                            <Grid3X3 className="size-3.5" aria-hidden="true" />
                            {isSelected ? 'Đang chỉnh sơ đồ' : 'Sơ đồ ghế'}
                          </Button>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Chỉnh sửa phòng chiếu ${aud.name}`}
                              onClick={() => {
                                setEditingAuditorium(aud);
                                setAuditoriumDialogOpen(true);
                              }}
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Xóa phòng chiếu ${aud.name}`}
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setDeletingAuditorium(aud)}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Phần 3: Trình chỉnh sửa Sơ đồ ghế trực quan */}
          {selectedAuditorium ? (
            <SeatLayoutEditor
              key={selectedAuditorium.id}
              auditorium={selectedAuditorium}
              onDirtyChange={setSeatEditorDirty}
            />
          ) : null}
        </section>
      ) : null}

      {/* Hộp thoại cảnh báo mất bản nháp sơ đồ ghế khi đổi phòng / cụm rạp */}
      <ConfirmDialog
        open={Boolean(pendingSwitch)}
        onOpenChange={(open) => {
          if (!open) {
            setPendingSwitch(null);
          }
        }}
        title="Bỏ thay đổi sơ đồ ghế chưa lưu?"
        description="Sơ đồ ghế hiện tại đang có thay đổi chưa được lưu. Nếu chuyển sang phòng chiếu hoặc cụm rạp khác, các chỉnh sửa nháp sẽ bị mất."
        confirmLabel="Bỏ thay đổi và chuyển"
        cancelLabel="Tiếp tục chỉnh sửa"
        onConfirm={handleConfirmDiscardDraft}
      />

      {/* Hộp thoại biểu mẫu Cụm rạp */}
      <CinemaFormDialog
        open={cinemaDialogOpen}
        onOpenChange={(open) => {
          setCinemaDialogOpen(open);
          if (!open) {
            setEditingCinema(null);
          }
        }}
        cinema={editingCinema}
        isPending={createCinemaMutation.isPending || updateCinemaMutation.isPending}
        onSubmit={handleCinemaSubmit}
      />

      {/* Hộp thoại xác nhận xóa Cụm rạp */}
      <ConfirmDialog
        open={Boolean(deletingCinema)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingCinema(null);
          }
        }}
        title="Xác nhận xóa cụm rạp"
        description={
          deletingCinema
            ? `Bạn có chắc muốn xóa cụm rạp "${deletingCinema.name}"? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa cụm rạp"
        isPending={deleteCinemaMutation.isPending}
        onConfirm={handleConfirmDeleteCinema}
      />

      {/* Hộp thoại biểu mẫu Phòng chiếu */}
      <AuditoriumFormDialog
        open={auditoriumDialogOpen}
        onOpenChange={(open) => {
          setAuditoriumDialogOpen(open);
          if (!open) {
            setEditingAuditorium(null);
          }
        }}
        cinemaName={selectedCinema?.name}
        auditorium={editingAuditorium}
        isPending={createAuditoriumMutation.isPending || updateAuditoriumMutation.isPending}
        onSubmit={handleAuditoriumSubmit}
      />

      {/* Hộp thoại xác nhận xóa Phòng chiếu */}
      <ConfirmDialog
        open={Boolean(deletingAuditorium)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingAuditorium(null);
          }
        }}
        title="Xác nhận xóa phòng chiếu"
        description={
          deletingAuditorium
            ? `Bạn có chắc muốn xóa phòng chiếu "${deletingAuditorium.name}" cùng sơ đồ ghế của phòng? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa phòng chiếu"
        isPending={deleteAuditoriumMutation.isPending}
        onConfirm={handleConfirmDeleteAuditorium}
      />
    </div>
  );
}
