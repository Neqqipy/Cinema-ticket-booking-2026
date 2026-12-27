import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, SORT_DIRECTIONS, useDataTableUrlState } from '@/components/data-table';

const SAMPLE_COLUMNS = [
  { key: 'title', header: 'Phim', sortable: true },
  { key: 'format', header: 'Định dạng' },
  { key: 'revenue', header: 'Doanh thu', sortable: true, align: 'right' },
];

const SAMPLE_ROWS = [
  { id: '1', title: 'Dune 2', format: 'IMAX', revenue: 48600000 },
  { id: '2', title: 'Mai', format: '2D', revenue: 26400000 },
  { id: '3', title: 'Interstellar', format: 'IMAX', revenue: 61200000 },
  { id: '4', title: 'Lật Mặt 8', format: '2D', revenue: 19800000 },
];

function UrlSyncedTableHarness() {
  const location = useLocation();
  const { state, hasActiveFilters, setPage, setPageSize, setSort, setSearch, setFilter, resetFilters } =
    useDataTableUrlState({
      defaultPageSize: 2,
      pageSizeOptions: [2, 5],
      sortableColumns: ['title', 'revenue'],
      filterDefinitions: {
        format: { defaultValue: 'all', allowedValues: ['all', 'IMAX', '2D'] },
      },
    });

  const filtered = SAMPLE_ROWS.filter((row) => {
    if (state.filters.format !== 'all' && row.format !== state.filters.format) {
      return false;
    }
    if (state.search && !row.title.toLowerCase().includes(state.search.toLowerCase())) {
      return false;
    }
    return true;
  });

  const start = (state.page - 1) * state.pageSize;
  const pageRows = filtered.slice(start, start + state.pageSize);

  return (
    <div>
      <output data-testid="current-search">{location.search}</output>
      <DataTable
        caption="Bảng kiểm thử đồng bộ URL"
        columns={SAMPLE_COLUMNS}
        data={pageRows}
        sort={state.sort}
        sortableColumns={['title', 'revenue']}
        onSortChange={setSort}
        search={{
          value: state.search,
          onChange: setSearch,
          placeholder: 'Tìm phim...',
          label: 'Tìm phim',
        }}
        filters={[
          {
            key: 'format',
            label: 'Định dạng',
            value: state.filters.format,
            options: [
              { value: 'all', label: 'Tất cả' },
              { value: 'IMAX', label: 'IMAX' },
              { value: '2D', label: '2D' },
            ],
            onChange: (value) => setFilter('format', value),
          },
        ]}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={resetFilters}
        pagination={{
          page: state.page,
          pageSize: state.pageSize,
          totalItems: filtered.length,
          pageSizeOptions: [2, 5],
          showSummary: true,
          showPageSize: true,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />
    </div>
  );
}

describe('DataTable component and URL state integration', () => {
  it('renders rows, supports whitelisted sorting with aria-sort, and ignores non-whitelisted columns', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();

    render(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={SAMPLE_ROWS.slice(0, 2)}
        sort={{ key: 'title', direction: SORT_DIRECTIONS.ASC }}
        sortableColumns={['title']}
        onSortChange={onSortChange}
      />,
    );

    const titleHeader = screen.getByRole('columnheader', { name: /Phim/i });
    expect(titleHeader).toHaveAttribute('aria-sort', 'ascending');

    await user.click(within(titleHeader).getByRole('button', { name: 'Sắp xếp theo Phim' }));
    expect(onSortChange).toHaveBeenCalledWith({ key: 'title', direction: SORT_DIRECTIONS.DESC });

    // Revenue is marked sortable in column definition but omitted from sortableColumns whitelist
    const revenueHeader = screen.getByRole('columnheader', { name: 'Doanh thu' });
    expect(within(revenueHeader).queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders Skeleton rows when isLoading is true', () => {
    const { container } = render(<DataTable columns={SAMPLE_COLUMNS} data={[]} isLoading skeletonRows={4} />);

    expect(container.querySelector('[data-slot="data-table"]')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelectorAll('[data-slot="data-table-skeleton-row"]')).toHaveLength(4);
  });

  it('renders EmptyState for no-data and filtered-empty scenarios with reset action', async () => {
    const user = userEvent.setup();
    const onResetFilters = vi.fn();

    const { rerender } = render(<DataTable columns={SAMPLE_COLUMNS} data={[]} />);
    expect(screen.getByText('Chưa có dữ liệu hiển thị')).toBeInTheDocument();

    rerender(<DataTable columns={SAMPLE_COLUMNS} data={[]} hasActiveFilters onResetFilters={onResetFilters} />);
    expect(screen.getByText('Không tìm thấy kết quả phù hợp')).toBeInTheDocument();

    const resetButtons = screen.getAllByRole('button', { name: 'Xóa bộ lọc' });
    await user.click(resetButtons[resetButtons.length - 1]);
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('renders friendly error state without internal business codes and triggers onRetry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={[]}
        error={new Error('BR-05 Không thể kết nối máy chủ')}
        onRetry={onRetry}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Không thể kết nối máy chủ');
    expect(alert).not.toHaveTextContent('BR-05');

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard activation on clickable rows via Enter and Space', async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();

    render(<DataTable columns={SAMPLE_COLUMNS} data={SAMPLE_ROWS.slice(0, 1)} onRowClick={onRowClick} />);

    const dataRow = screen.getByText('Dune 2').closest('tr');
    expect(dataRow).toHaveAttribute('tabindex', '0');

    dataRow.focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(onRowClick).toHaveBeenCalledTimes(2);
    expect(onRowClick).toHaveBeenLastCalledWith(SAMPLE_ROWS[0]);
  });

  it('syncs pagination, sorting, search, and filters to URL query params via useDataTableUrlState', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/admin/dashboard?tab=showtimes']}>
        <UrlSyncedTableHarness />
      </MemoryRouter>,
    );

    expect(screen.getByText('Dune 2')).toBeInTheDocument();
    expect(screen.queryByText('Interstellar')).not.toBeInTheDocument();

    // Go to page 2 -> URL updates with page=2 while preserving tab=showtimes
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(screen.getByTestId('current-search')).toHaveTextContent('?tab=showtimes&page=2');
    expect(screen.getByText('Interstellar')).toBeInTheDocument();

    // Sort by title -> resets page to 1 and writes sortBy/sortDir
    await user.click(screen.getByRole('button', { name: 'Sắp xếp theo Phim' }));
    expect(screen.getByTestId('current-search')).toHaveTextContent('?tab=showtimes&sortBy=title&sortDir=asc');

    // Filter by format=IMAX -> writes format=IMAX
    await user.selectOptions(screen.getByRole('combobox', { name: 'Định dạng' }), 'IMAX');
    expect(screen.getByTestId('current-search')).toHaveTextContent(
      '?tab=showtimes&sortBy=title&sortDir=asc&format=IMAX',
    );

    // Search -> writes q=Inter
    await user.type(screen.getByRole('searchbox', { name: 'Tìm phim' }), 'Inter');
    expect(screen.getByTestId('current-search')).toHaveTextContent(
      '?tab=showtimes&sortBy=title&sortDir=asc&format=IMAX&q=Inter',
    );
    expect(screen.getByText('Interstellar')).toBeInTheDocument();

    // Change pageSize -> writes pageSize=5
    await user.selectOptions(screen.getByRole('combobox', { name: 'Số dòng mỗi trang' }), '5');
    expect(screen.getByTestId('current-search')).toHaveTextContent(
      '?tab=showtimes&sortBy=title&sortDir=asc&format=IMAX&q=Inter&pageSize=5',
    );

    // Reset filters -> clears q and format while keeping sort, pageSize, and unrelated tab param
    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(screen.getByTestId('current-search')).toHaveTextContent(
      '?tab=showtimes&sortBy=title&sortDir=asc&pageSize=5',
    );
  });

  it('generates unique DOM ids when multiple DataTables render on the same page', () => {
    const sharedProps = {
      columns: SAMPLE_COLUMNS,
      data: SAMPLE_ROWS.slice(0, 1),
      search: { value: '', onChange: vi.fn(), label: 'Tìm kiếm' },
      filters: [
        {
          key: 'format',
          label: 'Định dạng',
          value: 'all',
          options: [
            { value: 'all', label: 'Tất cả' },
            { value: 'IMAX', label: 'IMAX' },
          ],
          onChange: vi.fn(),
        },
      ],
      pagination: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        pageSizeOptions: [10, 20, 200],
        showSummary: true,
        showPageSize: true,
        onPageChange: vi.fn(),
        onPageSizeChange: vi.fn(),
      },
    };

    const { container } = render(
      <div>
        <DataTable {...sharedProps} />
        <DataTable {...sharedProps} />
      </div>,
    );

    const searchInputs = screen.getAllByRole('searchbox', { name: 'Tìm kiếm' });
    expect(searchInputs[0].id).not.toBe(searchInputs[1].id);

    const formatSelects = screen.getAllByRole('combobox', { name: 'Định dạng' });
    expect(formatSelects[0].id).not.toBe(formatSelects[1].id);

    const pageSizeSelects = screen.getAllByRole('combobox', { name: 'Số dòng mỗi trang' });
    expect(pageSizeSelects[0].id).not.toBe(pageSizeSelects[1].id);

    // Ensure pageSizeOptions > 100 are filtered out of the dropdown
    expect(within(pageSizeSelects[0]).queryByRole('option', { name: '200 / trang' })).not.toBeInTheDocument();

    const allIds = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('cycles sort through asc -> desc -> cleared, supports custom sortKey, custom render, and function rowKey', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const columns = [
      { key: 'title', header: 'Phim', sortable: true },
      {
        key: 'displayRevenue',
        sortKey: 'revenue_vnd',
        header: 'Doanh thu ròng',
        sortable: true,
        align: 'right',
        render: (row, rowIndex) => `#${rowIndex + 1}: ${row.revenue.toLocaleString('en-US')} VND`,
      },
    ];

    const { rerender } = render(
      <DataTable
        columns={columns}
        data={SAMPLE_ROWS.slice(0, 2)}
        rowKey={(row) => `movie-${row.id}`}
        sort={{ key: null, direction: null }}
        sortableColumns={['title', 'revenue_vnd']}
        onSortChange={onSortChange}
      />,
    );

    expect(screen.getByText('#1: 48,600,000 VND')).toBeInTheDocument();
    expect(screen.getByText('#2: 26,400,000 VND')).toBeInTheDocument();

    const revenueHeader = screen.getByRole('columnheader', { name: /Doanh thu ròng/i });
    expect(revenueHeader).toHaveAttribute('aria-sort', 'none');

    await user.click(within(revenueHeader).getByRole('button', { name: 'Sắp xếp theo Doanh thu ròng' }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'revenue_vnd', direction: SORT_DIRECTIONS.ASC });

    rerender(
      <DataTable
        columns={columns}
        data={SAMPLE_ROWS.slice(0, 2)}
        rowKey={(row) => `movie-${row.id}`}
        sort={{ key: 'revenue_vnd', direction: SORT_DIRECTIONS.ASC }}
        sortableColumns={['title', 'revenue_vnd']}
        onSortChange={onSortChange}
      />,
    );
    expect(revenueHeader).toHaveAttribute('aria-sort', 'ascending');

    await user.click(within(revenueHeader).getByRole('button', { name: 'Sắp xếp theo Doanh thu ròng' }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'revenue_vnd', direction: SORT_DIRECTIONS.DESC });

    rerender(
      <DataTable
        columns={columns}
        data={SAMPLE_ROWS.slice(0, 2)}
        rowKey={(row) => `movie-${row.id}`}
        sort={{ key: 'revenue_vnd', direction: SORT_DIRECTIONS.DESC }}
        sortableColumns={['title', 'revenue_vnd']}
        onSortChange={onSortChange}
      />,
    );
    expect(revenueHeader).toHaveAttribute('aria-sort', 'descending');

    await user.click(within(revenueHeader).getByRole('button', { name: 'Sắp xếp theo Doanh thu ròng' }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: null, direction: null });
  });

  it('shows background refetch status banner while keeping existing rows visible and disabling pagination', () => {
    const { container } = render(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={SAMPLE_ROWS.slice(0, 2)}
        isFetching
        isLoading={false}
        pagination={{
          page: 1,
          pageSize: 2,
          totalItems: 4,
          pageSizeOptions: [2, 5],
          showPageSize: true,
          onPageChange: vi.fn(),
          onPageSizeChange: vi.fn(),
        }}
      />,
    );

    expect(container.querySelector('[data-slot="data-table"]')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Đang cập nhật dữ liệu...');
    expect(screen.getByText('Dune 2')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="data-table-skeleton-row"]')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Số dòng mỗi trang' })).toBeDisabled();
  });

  it('supports debounced search, clear search button, Escape key reset, and custom toolbar slot', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onSearchChange = vi.fn();

    try {
      const { rerender } = render(
        <DataTable
          columns={SAMPLE_COLUMNS}
          data={SAMPLE_ROWS.slice(0, 2)}
          search={{
            value: '',
            onChange: onSearchChange,
            debounceMs: 250,
            label: 'Tìm kiếm phim',
          }}
          toolbar={<button type="button">Xuất báo cáo</button>}
        />,
      );

      expect(screen.getByRole('button', { name: 'Xuất báo cáo' })).toBeInTheDocument();

      const searchInput = screen.getByRole('searchbox', { name: 'Tìm kiếm phim' });
      await user.type(searchInput, 'Dune');

      // Chưa hết thời gian debounce thì chưa bắn callback ra ngoài
      expect(onSearchChange).not.toHaveBeenCalled();

      vi.advanceTimersByTime(250);
      expect(onSearchChange).toHaveBeenCalledTimes(1);
      expect(onSearchChange).toHaveBeenLastCalledWith('Dune');

      // Nhấn nút xóa từ khóa (X) phải xóa ngay lập tức không chờ debounce
      await user.click(screen.getByRole('button', { name: 'Xóa từ khóa tìm kiếm' }));
      expect(onSearchChange).toHaveBeenLastCalledWith('');
      expect(searchInput).toHaveValue('');

      // Đồng bộ giá trị từ prop bên ngoài rồi nhấn phím Escape để xóa
      rerender(
        <DataTable
          columns={SAMPLE_COLUMNS}
          data={SAMPLE_ROWS.slice(0, 2)}
          search={{
            value: 'Mai',
            onChange: onSearchChange,
            debounceMs: 250,
            label: 'Tìm kiếm phim',
          }}
        />,
      );
      expect(searchInput).toHaveValue('Mai');

      searchInput.focus();
      await user.keyboard('{Escape}');
      expect(onSearchChange).toHaveBeenLastCalledWith('');
      expect(searchInput).toHaveValue('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('respects pagination visibility flags, single-page hiding, and multi-page ellipsis navigation', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();

    const { container, rerender } = render(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={SAMPLE_ROWS.slice(0, 2)}
        pagination={{
          page: 1,
          pageSize: 10,
          totalItems: 2,
          showSummary: false,
          showPageSize: false,
          hideWhenSinglePage: true,
          onPageChange,
        }}
      />,
    );

    // Khi chỉ có 1 trang và tắt cả summary + pageSize + hideWhenSinglePage thì ẩn hoàn toàn khối phân trang
    expect(container.querySelector('[data-slot="data-table-pagination"]')).not.toBeInTheDocument();

    // Khi có 10 trang và đang ở trang 5 -> hiển thị dấu ... ở hai phía và đánh dấu aria-current="page"
    rerender(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={SAMPLE_ROWS}
        pagination={{
          page: 5,
          pageSize: 10,
          totalItems: 95,
          onPageChange,
        }}
      />,
    );

    const currentPageBtn = screen.getByRole('button', { name: 'Trang 5' });
    expect(currentPageBtn).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByText('...')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Trang 10' }));
    expect(onPageChange).toHaveBeenCalledWith(10);

    // Trường hợp totalItems = 0 vẫn hiển thị thông báo rõ ràng
    rerender(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={[]}
        pagination={{
          page: 1,
          pageSize: 10,
          totalItems: 0,
          showSummary: true,
          onPageChange,
        }}
      />,
    );
    expect(screen.getByText('Không có mục nào')).toBeInTheDocument();
  });

  it('clamps skeletonRows bounds, supports custom emptyState action, and hides pagination on error', () => {
    const { container, rerender } = render(
      <DataTable columns={SAMPLE_COLUMNS} data={[]} isLoading skeletonRows={99} />,
    );
    expect(container.querySelectorAll('[data-slot="data-table-skeleton-row"]')).toHaveLength(20);

    rerender(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={[]}
        emptyState={{
          title: 'Chưa có suất chiếu mở bán',
          description: 'Tạo lịch chiếu mới cho cụm rạp để bắt đầu bán vé.',
          action: <button type="button">Tạo suất chiếu ngay</button>,
        }}
      />,
    );
    expect(screen.getByText('Chưa có suất chiếu mở bán')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo suất chiếu ngay' })).toBeInTheDocument();

    // Khi lỗi chỉ chứa mã quy tắc nội bộ, tự động hiển thị thông báo mặc định thân thiện và ẩn phân trang
    rerender(
      <DataTable
        columns={SAMPLE_COLUMNS}
        data={SAMPLE_ROWS}
        error={new Error('BR-09')}
        pagination={{
          page: 1,
          pageSize: 10,
          totalItems: 4,
          onPageChange: vi.fn(),
        }}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Không thể tải dữ liệu lúc này. Vui lòng thử lại sau.');
    expect(alert).not.toHaveTextContent('BR-09');
    expect(container.querySelector('[data-slot="data-table-pagination"]')).not.toBeInTheDocument();
  });
});
