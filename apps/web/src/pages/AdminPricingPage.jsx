import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Coffee, Pencil, Plus, Ticket, Trash2 } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import {
  formatPricingRuleDisplayName,
  formatShortTime,
  useConcessionsQuery,
  useCreateConcessionMutation,
  useCreatePricingRuleMutation,
  useDeleteConcessionMutation,
  useDeletePricingRuleMutation,
  usePricingRulesQuery,
  useUpdateConcessionMutation,
  useUpdatePricingRuleMutation,
} from '@/features/admin-pricing/api';
import { ConcessionFormDialog } from '@/features/admin-pricing/ConcessionFormDialog';
import { PricingRuleFormDialog } from '@/features/admin-pricing/PricingRuleFormDialog';
import { formatCurrency } from '@/lib/intl';
import { cn } from '@/lib/utils';

const RULE_SORTABLE_COLUMNS = ['name', 'format', 'seatType', 'dayType', 'priceVnd'];
const CONCESSION_SORTABLE_COLUMNS = ['name', 'priceVnd', 'createdAt'];
const PRICING_PAGE_SIZE_OPTIONS = [5, 10, 20];

const RULE_FILTER_DEFINITIONS = {
  format: { defaultValue: '', allowedValues: ['2D', '3D', 'IMAX'] },
  seatType: { defaultValue: '', allowedValues: ['standard', 'vip', 'couple'] },
  dayType: { defaultValue: '', allowedValues: ['weekday', 'weekend'] },
};

const CONCESSION_FILTER_DEFINITIONS = {
  isAvailable: { defaultValue: '', allowedValues: ['true', 'false'] },
};

const SEAT_TYPE_TEXT = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Ghế đôi',
};

function ComboThumb({ imageUrl, name }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl;

  return (
    <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
      {showImage ? (
        <img
          src={imageUrl}
          alt={`Ảnh combo ${name}`}
          width={44}
          height={44}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(imageUrl)}
          className="size-full object-cover"
        />
      ) : (
        <Coffee className="size-5" aria-hidden="true" />
      )}
    </div>
  );
}

function PricingRulesTab({ onEditRule, onDeleteRule }) {
  const ruleTableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: PRICING_PAGE_SIZE_OPTIONS,
    sortableColumns: RULE_SORTABLE_COLUMNS,
    defaultSort: { key: 'format', direction: 'asc' },
    filterDefinitions: RULE_FILTER_DEFINITIONS,
  });

  const rulesQuery = usePricingRulesQuery(ruleTableState.queryParams);
  const rules = useMemo(() => rulesQuery.data?.data ?? [], [rulesQuery.data]);
  const rulesMeta = rulesQuery.data?.meta;

  const ruleColumns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Quy tắc giá',
        sortable: true,
        render: (row) => (
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold text-foreground">{formatPricingRuleDisplayName(row.name)}</span>
            <span className="text-xs text-muted-foreground">
              {{
                morning: 'Buổi sáng',
                afternoon: 'Buổi chiều',
                evening: 'Buổi tối',
                late: 'Suất khuya',
                all: 'Cả ngày',
              }[row.timeSlot] ?? row.timeSlot}
            </span>
          </div>
        ),
      },
      {
        key: 'format',
        header: 'Định dạng',
        sortable: true,
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <Badge variant="outline" className="font-mono whitespace-nowrap">
            {row.format}
          </Badge>
        ),
      },
      {
        key: 'seatType',
        header: 'Loại ghế',
        sortable: true,
        cellClassName: 'whitespace-nowrap',
        render: (row) => <span className="text-sm font-medium">{SEAT_TYPE_TEXT[row.seatType] ?? row.seatType}</span>,
      },
      {
        key: 'dayType',
        header: 'Loại ngày',
        sortable: true,
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <Badge variant={row.dayType === 'weekend' ? 'warning' : 'secondary'} className="shrink-0 whitespace-nowrap">
            {row.dayType === 'weekend' ? 'Cuối tuần' : 'Ngày thường'}
          </Badge>
        ),
      },
      {
        key: 'timeRange',
        header: 'Khung giờ',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="font-mono text-xs text-muted-foreground">
            {formatShortTime(row.startTime)} - {formatShortTime(row.endTime)}
          </span>
        ),
      },
      {
        key: 'priceVnd',
        header: 'Giá vé',
        sortable: true,
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="font-mono font-bold text-foreground tabular-nums">{formatCurrency(row.priceVnd)}</span>
        ),
      },
      {
        key: 'isActive',
        header: 'Trạng thái',
        render: (row) => (
          <Badge variant={row.isActive ? 'success' : 'secondary'} className="shrink-0 whitespace-nowrap">
            {row.isActive ? 'Áp dụng' : 'Tạm tắt'}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Chỉnh sửa quy tắc giá ${row.name}`}
              onClick={() => onEditRule(row)}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Xóa quy tắc giá ${row.name}`}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onDeleteRule(row)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [onEditRule, onDeleteRule],
  );

  return (
    <DataTable
      caption="Bảng quy tắc giá vé"
      columns={ruleColumns}
      data={rules}
      rowKey="id"
      isLoading={rulesQuery.isLoading}
      isFetching={rulesQuery.isFetching}
      error={rulesQuery.error}
      onRetry={() => rulesQuery.refetch()}
      sort={ruleTableState.state.sort}
      sortableColumns={RULE_SORTABLE_COLUMNS}
      onSortChange={ruleTableState.setSort}
      hasActiveFilters={ruleTableState.hasActiveFilters}
      onResetFilters={ruleTableState.resetFilters}
      filters={[
        {
          key: 'format',
          label: 'Định dạng',
          value: ruleTableState.state.filters.format ?? '',
          onChange: (value) => ruleTableState.setFilter('format', value),
          options: [
            { value: '', label: 'Tất cả định dạng' },
            { value: '2D', label: '2D' },
            { value: '3D', label: '3D' },
            { value: 'IMAX', label: 'IMAX' },
          ],
        },
        {
          key: 'seatType',
          label: 'Loại ghế',
          value: ruleTableState.state.filters.seatType ?? '',
          onChange: (value) => ruleTableState.setFilter('seatType', value),
          options: [
            { value: '', label: 'Tất cả loại ghế' },
            { value: 'standard', label: 'Thường' },
            { value: 'vip', label: 'VIP' },
            { value: 'couple', label: 'Ghế đôi' },
          ],
        },
        {
          key: 'dayType',
          label: 'Loại ngày',
          value: ruleTableState.state.filters.dayType ?? '',
          onChange: (value) => ruleTableState.setFilter('dayType', value),
          options: [
            { value: '', label: 'Tất cả ngày' },
            { value: 'weekday', label: 'Ngày thường' },
            { value: 'weekend', label: 'Cuối tuần' },
          ],
        },
      ]}
      pagination={
        rulesMeta
          ? {
              page: rulesMeta.page,
              pageSize: rulesMeta.pageSize,
              pageSizeOptions: PRICING_PAGE_SIZE_OPTIONS,
              totalItems: rulesMeta.total,
              onPageChange: ruleTableState.setPage,
              onPageSizeChange: ruleTableState.setPageSize,
            }
          : undefined
      }
      emptyState={{
        title: 'Chưa có quy tắc giá vé nào',
        description: 'Bấm "Thêm quy tắc giá" để thiết lập bảng giá theo loại ghế và khung giờ.',
      }}
    />
  );
}

function ConcessionsTab({ onEditConcession, onDeleteConcession }) {
  const concessionTableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: PRICING_PAGE_SIZE_OPTIONS,
    sortableColumns: CONCESSION_SORTABLE_COLUMNS,
    defaultSort: { key: 'name', direction: 'asc' },
    filterDefinitions: CONCESSION_FILTER_DEFINITIONS,
  });

  const concessionsQuery = useConcessionsQuery(concessionTableState.queryParams);
  const concessions = useMemo(() => concessionsQuery.data?.data ?? [], [concessionsQuery.data]);
  const concessionsMeta = concessionsQuery.data?.meta;

  const concessionColumns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Combo bắp nước',
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-3">
            <ComboThumb imageUrl={row.imageUrl} name={row.name} />
            <div className="min-w-0">
              <p className="truncate font-bold text-foreground">{row.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{row.code}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'description',
        header: 'Mô tả',
        render: (row) => (
          <span className="line-clamp-2 max-w-sm text-xs text-muted-foreground">
            {row.description || 'Không có mô tả'}
          </span>
        ),
      },
      {
        key: 'priceVnd',
        header: 'Giá bán',
        sortable: true,
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="font-mono font-bold text-foreground tabular-nums">{formatCurrency(row.priceVnd)}</span>
        ),
      },
      {
        key: 'isAvailable',
        header: 'Trạng thái',
        render: (row) => (
          <Badge variant={row.isAvailable ? 'success' : 'secondary'} className="shrink-0 whitespace-nowrap">
            {row.isAvailable ? 'Đang bán' : 'Tạm hết'}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Chỉnh sửa combo ${row.name}`}
              onClick={() => onEditConcession(row)}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Xóa combo ${row.name}`}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => onDeleteConcession(row)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [onEditConcession, onDeleteConcession],
  );

  return (
    <DataTable
      caption="Bảng danh mục combo bắp nước"
      columns={concessionColumns}
      data={concessions}
      rowKey="id"
      isLoading={concessionsQuery.isLoading}
      isFetching={concessionsQuery.isFetching}
      error={concessionsQuery.error}
      onRetry={() => concessionsQuery.refetch()}
      sort={concessionTableState.state.sort}
      sortableColumns={CONCESSION_SORTABLE_COLUMNS}
      onSortChange={concessionTableState.setSort}
      hasActiveFilters={concessionTableState.hasActiveFilters}
      onResetFilters={concessionTableState.resetFilters}
      search={{
        value: concessionTableState.state.search,
        onChange: concessionTableState.setSearch,
        placeholder: 'Tìm mã, tên combo...',
        ariaLabel: 'Tìm kiếm combo bắp nước',
      }}
      filters={[
        {
          key: 'isAvailable',
          label: 'Trạng thái',
          value: concessionTableState.state.filters.isAvailable ?? '',
          onChange: (value) => concessionTableState.setFilter('isAvailable', value),
          options: [
            { value: '', label: 'Tất cả trạng thái' },
            { value: 'true', label: 'Đang bán' },
            { value: 'false', label: 'Tạm hết' },
          ],
        },
      ]}
      pagination={
        concessionsMeta
          ? {
              page: concessionsMeta.page,
              pageSize: concessionsMeta.pageSize,
              pageSizeOptions: PRICING_PAGE_SIZE_OPTIONS,
              totalItems: concessionsMeta.total,
              onPageChange: concessionTableState.setPage,
              onPageSizeChange: concessionTableState.setPageSize,
            }
          : undefined
      }
      emptyState={{
        title: 'Chưa có combo bắp nước nào',
        description: 'Bấm "Thêm combo mới" để khởi tạo danh mục bán kèm.',
      }}
    />
  );
}

export function AdminPricingPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'concessions' ? 'concessions' : 'rules';
  const tabRefs = useRef({ rules: null, concessions: null });

  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [deletingRule, setDeletingRule] = useState(null);

  const [concessionDialogOpen, setConcessionDialogOpen] = useState(false);
  const [editingConcession, setEditingConcession] = useState(null);
  const [deletingConcession, setDeletingConcession] = useState(null);

  const createRuleMutation = useCreatePricingRuleMutation();
  const updateRuleMutation = useUpdatePricingRuleMutation();
  const deleteRuleMutation = useDeletePricingRuleMutation();

  const createConcessionMutation = useCreateConcessionMutation();
  const updateConcessionMutation = useUpdateConcessionMutation();
  const deleteConcessionMutation = useDeleteConcessionMutation();

  function handleTabChange(nextTab) {
    if (nextTab === activeTab) {
      return;
    }
    // Xóa toàn bộ query params bảng (page, sort, q, filters) của tab cũ để tránh xung đột giữa 2 tab
    setSearchParams(nextTab === 'concessions' ? { tab: 'concessions' } : {}, { replace: true });
  }

  async function handleRuleSubmit(values) {
    try {
      if (editingRule) {
        await updateRuleMutation.mutateAsync({ id: editingRule.id, payload: values });
        toast.success('Đã cập nhật quy tắc giá vé', values.name);
      } else {
        await createRuleMutation.mutateAsync(values);
        toast.success('Đã thêm quy tắc giá vé mới', values.name);
      }
      setRuleDialogOpen(false);
      setEditingRule(null);
    } catch (err) {
      toast.error(editingRule ? 'Cập nhật quy tắc giá thất bại' : 'Thêm quy tắc giá thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteRule() {
    if (!deletingRule) {
      return;
    }
    try {
      await deleteRuleMutation.mutateAsync(deletingRule.id);
      toast.success('Đã xóa quy tắc giá vé', deletingRule.name);
      setDeletingRule(null);
    } catch (err) {
      toast.error('Xóa quy tắc giá thất bại', err?.message);
    }
  }

  async function handleConcessionSubmit(values) {
    try {
      if (editingConcession) {
        await updateConcessionMutation.mutateAsync({ id: editingConcession.id, payload: values });
        toast.success('Đã cập nhật combo bắp nước', values.name);
      } else {
        await createConcessionMutation.mutateAsync(values);
        toast.success('Đã thêm combo bắp nước mới', values.name);
      }
      setConcessionDialogOpen(false);
      setEditingConcession(null);
    } catch (err) {
      toast.error(editingConcession ? 'Cập nhật combo thất bại' : 'Thêm combo thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteConcession() {
    if (!deletingConcession) {
      return;
    }
    try {
      await deleteConcessionMutation.mutateAsync(deletingConcession.id);
      toast.success('Đã xóa combo bắp nước', deletingConcession.name);
      setDeletingConcession(null);
    } catch (err) {
      toast.error('Xóa combo thất bại', err?.message);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
              Bảng giá vé & Combo bắp nước
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Cấu hình giá vé VND theo loại ghế, định dạng phòng, ngày thường/cuối tuần và danh mục combo.
            </p>
          </div>

          {activeTab === 'rules' ? (
            <Button
              type="button"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                setEditingRule(null);
                setRuleDialogOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm quy tắc giá
            </Button>
          ) : (
            <Button
              type="button"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                setEditingConcession(null);
                setConcessionDialogOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm combo mới
            </Button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Phân mục bảng giá vé và combo bắp nước"
          className="inline-flex self-start rounded-xl border border-border bg-secondary/40 p-1"
        >
          <button
            id="pricing-tab-rules"
            ref={(el) => {
              tabRefs.current.rules = el;
            }}
            type="button"
            role="tab"
            aria-selected={activeTab === 'rules'}
            aria-controls="pricing-tabpanel"
            tabIndex={activeTab === 'rules' ? 0 : -1}
            onClick={() => handleTabChange('rules')}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                handleTabChange('concessions');
                tabRefs.current.concessions?.focus();
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeTab === 'rules'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Ticket className="size-4" aria-hidden="true" />
            <span>Bảng giá vé</span>
          </button>
          <button
            id="pricing-tab-concessions"
            ref={(el) => {
              tabRefs.current.concessions = el;
            }}
            type="button"
            role="tab"
            aria-selected={activeTab === 'concessions'}
            aria-controls="pricing-tabpanel"
            tabIndex={activeTab === 'concessions' ? 0 : -1}
            onClick={() => handleTabChange('concessions')}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                handleTabChange('rules');
                tabRefs.current.rules?.focus();
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeTab === 'concessions'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Coffee className="size-4" aria-hidden="true" />
            <span>Combo bắp nước</span>
          </button>
        </div>
      </header>

      <div
        id="pricing-tabpanel"
        role="tabpanel"
        aria-labelledby={activeTab === 'rules' ? 'pricing-tab-rules' : 'pricing-tab-concessions'}
      >
        {activeTab === 'rules' ? (
          <PricingRulesTab
            onEditRule={(row) => {
              setEditingRule(row);
              setRuleDialogOpen(true);
            }}
            onDeleteRule={(row) => setDeletingRule(row)}
          />
        ) : (
          <ConcessionsTab
            onEditConcession={(row) => {
              setEditingConcession(row);
              setConcessionDialogOpen(true);
            }}
            onDeleteConcession={(row) => setDeletingConcession(row)}
          />
        )}
      </div>

      <PricingRuleFormDialog
        open={ruleDialogOpen}
        onOpenChange={(open) => {
          setRuleDialogOpen(open);
          if (!open) setEditingRule(null);
        }}
        rule={editingRule}
        isPending={createRuleMutation.isPending || updateRuleMutation.isPending}
        onSubmit={handleRuleSubmit}
      />

      <ConfirmDialog
        open={Boolean(deletingRule)}
        onOpenChange={(open) => {
          if (!open) setDeletingRule(null);
        }}
        title="Xác nhận xóa quy tắc giá"
        description={
          deletingRule
            ? `Bạn có chắc muốn xóa quy tắc giá "${deletingRule.name}"? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa quy tắc giá"
        isPending={deleteRuleMutation.isPending}
        onConfirm={handleConfirmDeleteRule}
      />

      <ConcessionFormDialog
        open={concessionDialogOpen}
        onOpenChange={(open) => {
          setConcessionDialogOpen(open);
          if (!open) setEditingConcession(null);
        }}
        concession={editingConcession}
        isPending={createConcessionMutation.isPending || updateConcessionMutation.isPending}
        onSubmit={handleConcessionSubmit}
      />

      <ConfirmDialog
        open={Boolean(deletingConcession)}
        onOpenChange={(open) => {
          if (!open) setDeletingConcession(null);
        }}
        title="Xác nhận xóa combo bắp nước"
        description={
          deletingConcession
            ? `Bạn có chắc muốn xóa combo "${deletingConcession.name}"? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa combo"
        isPending={deleteConcessionMutation.isPending}
        onConfirm={handleConfirmDeleteConcession}
      />
    </div>
  );
}
