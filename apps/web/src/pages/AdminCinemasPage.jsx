import { useMemo, useState } from 'react';
import { Building2, DoorOpen, Grid3X3, Pencil, Plus, Trash2 } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import {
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
  isActive: {
    defaultValue: '',
    allowedValues: ['true', 'false'],
  },
};

export function AdminCinemasPage() {
  const toast = useToast();

  const tableState = useDataTableUrlState({
    defaultPageSize: 10,
    sortableColumns: CINEMA_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: CINEMA_FILTER_DEFINITIONS,
  });

  const cinemasQuery = useCinemasQuery(tableState.queryParams);
  const cinemas = useMemo(() => cinemasQuery.data?.data ?? [], [cinemasQuery.data]);
  const paginationMeta = cinemasQuery.data?.meta;

  const [selectedCinemaId, setSelectedCinemaId] = useState(null);
  const [selectedAuditoriumId, setSelectedAuditoriumId] = useState(null);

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
      if (selectedCinemaId === deletingCinema.id) {
        setSelectedCinemaId(null);
        setSelectedAuditoriumId(null);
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
      if (selectedAuditoriumId === deletingAuditorium.id) {
        setSelectedAuditoriumId(null);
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
        render: (row) => (
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold text-foreground">{row.name}</span>
            <span className="text-xs text-muted-foreground">{row.slug}</span>
          </div>
        ),
      },
      {
        key: 'city',
        header: 'Thành phố',
        sortable: true,
        render: (row) => <span className="text-sm">{row.city}</span>,
      },
      {
        key: 'address',
        header: 'Địa chỉ',
        render: (row) => <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">{row.address}</span>,
      },
      {
        key: 'isActive',
        header: 'Trạng thái',
        render: (row) => (
          <Badge variant={row.isActive ? 'success' : 'secondary'}>{row.isActive ? 'Hoạt động' : 'Tạm ngưng'}</Badge>
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        render: (row) => (
          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              variant={effectiveCinemaId === row.id ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSelectedCinemaId(row.id)}
            >
              <DoorOpen className="size-3.5" aria-hidden="true" />
              Phòng chiếu
            </Button>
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
      {/* Phần 1: Quản lý Cụm rạp bằng DataTable */}
      <section aria-labelledby="admin-cinemas-heading" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="admin-cinemas-heading" className="flex items-center gap-2 text-lg font-bold text-foreground">
              <Building2 className="size-5 text-primary" aria-hidden="true" />
              Danh sách cụm rạp
            </h2>
            <p className="text-sm text-muted-foreground">
              Chọn một cụm rạp để quản lý danh sách phòng chiếu và chỉnh sửa sơ đồ ghế trực quan.
            </p>
          </div>

          <Button
            type="button"
            onClick={() => {
              setEditingCinema(null);
              setCinemaDialogOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            Thêm cụm rạp
          </Button>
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
          onRowClick={(row) => setSelectedCinemaId(row.id)}
          sort={tableState.state.sort}
          sortableColumns={CINEMA_SORTABLE_COLUMNS}
          onSortChange={tableState.setSort}
          hasActiveFilters={tableState.hasActiveFilters}
          onResetFilters={tableState.resetFilters}
          search={{
            value: tableState.state.search,
            onChange: tableState.setSearch,
            placeholder: 'Tìm theo tên, địa chỉ hoặc thành phố...',
            ariaLabel: 'Tìm kiếm cụm rạp',
          }}
          filters={[
            {
              key: 'isActive',
              label: 'Trạng thái',
              value: tableState.state.filters.isActive ?? '',
              onChange: (value) => tableState.setFilter('isActive', value),
              options: [
                { value: '', label: 'Tất cả trạng thái' },
                { value: 'true', label: 'Đang hoạt động' },
                { value: 'false', label: 'Tạm ngưng' },
              ],
            },
          ]}
          pagination={
            paginationMeta
              ? {
                  page: paginationMeta.page,
                  pageSize: paginationMeta.pageSize,
                  total: paginationMeta.total,
                  totalPages: paginationMeta.totalPages,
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
              <div>
                <CardTitle id="admin-auditoriums-heading" className="flex items-center gap-2">
                  <DoorOpen className="size-5 text-primary" aria-hidden="true" />
                  Phòng chiếu — {selectedCinema.name}
                </CardTitle>
                <CardDescription>
                  {selectedCinema.address} · Chọn một phòng chiếu để mở trình chỉnh sửa sơ đồ ghế bên dưới.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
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
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ) : auditoriumsQuery.isError ? (
                <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm">
                  <p className="font-semibold text-destructive">Không thể tải danh sách phòng chiếu.</p>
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
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{aud.name}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Lưới {aud.rowCount} hàng × {aud.colCount} cột ({aud.rowCount * aud.colCount} vị trí)
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge variant="accent">{aud.format}</Badge>
                            <Badge variant={aud.isActive ? 'success' : 'secondary'}>
                              {aud.isActive ? 'Mở' : 'Khóa'}
                            </Badge>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? 'default' : 'outline'}
                            onClick={() => setSelectedAuditoriumId(aud.id)}
                          >
                            <Grid3X3 className="size-3.5" aria-hidden="true" />
                            {isSelected ? 'Đang chỉnh sơ đồ ghế' : 'Sơ đồ ghế'}
                          </Button>
                          <div className="flex items-center gap-1">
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
          {selectedAuditorium ? <SeatLayoutEditor auditorium={selectedAuditorium} /> : null}
        </section>
      ) : null}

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
